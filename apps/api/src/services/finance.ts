import { randomUUID } from 'node:crypto'
import type { FinanceEntryInput, FinanceQuery } from '@screenvault/types'
import { errorCodes } from '@screenvault/types'
import type { Db } from '../db.js'
import { writeAudit } from '../auditLog.js'
import type { AuthContext } from '../context.js'
import { ApiError, notFound, unauthorized } from '../errors.js'
import { formatAmount } from '../payments/money.js'
import { ledgerAmounts, presentAmount, summarizeByUser, summarizeLedger } from '../financeLedger.js'
import { hashPassword, verifyPassword } from '../security.js'

type RequestMeta = { ipAddress: string | null; userAgent: string | null }

function validation(message: string): ApiError {
  return new ApiError(400, errorCodes.VALIDATION_ERROR, message)
}

function amountsOf(input: FinanceEntryInput) {
  try {
    return ledgerAmounts(input)
  } catch (error) {
    throw validation(error instanceof Error ? error.message : 'Enter a valid amount.')
  }
}

function present(row: {
  _id: string
  date: string
  userName: string
  currency?: string | null
  note: string
  incomeMinor?: string | null
  outcomeMinor?: string | null
}) {
  return {
    id: row._id,
    date: row.date,
    userName: row.userName,
    currency: row.currency ?? '',
    note: row.note ?? '',
    income: presentAmount(row.incomeMinor),
    outcome: presentAmount(row.outcomeMinor),
  }
}

async function rememberUser(db: Db, organizationId: string, name: string) {
  const trimmed = name.trim()
  if (!trimmed) return
  try {
    await db.FinanceUser.updateOne(
      { organizationId, name: trimmed },
      { $setOnInsert: { _id: randomUUID(), organizationId, name: trimmed } },
      { upsert: true },
    )
  } catch (error) {
    const code = (error as { code?: number }).code
    if (code !== 11000) throw error
  }
}

function presentSummary(rows: { incomeMinor?: string | null; outcomeMinor?: string | null }[]) {
  const summary = summarizeLedger(
    rows.map((row) => ({
      income: row.incomeMinor ? BigInt(row.incomeMinor) : null,
      outcome: row.outcomeMinor ? BigInt(row.outcomeMinor) : null,
    })),
  )
  return {
    income: formatAmount(summary.income),
    outcome: formatAmount(summary.outcome),
    net: formatAmount(summary.net),
    count: summary.count,
  }
}

export async function listFinance(db: Db, auth: AuthContext, query: FinanceQuery) {
  if (query.from > query.to) throw validation('The start date must be on or before the end date.')
  const ranged: Record<string, unknown> = {
    organizationId: auth.organizationId,
    date: { $gte: query.from, $lte: query.to },
  }
  const [inRange, saved, used, usedCurrencies] = await Promise.all([
    db.FinanceEntry.find(ranged).sort({ date: 1, createdAt: 1 }).limit(5_000).lean(),
    db.FinanceUser.find({ organizationId: auth.organizationId }).select('name').lean(),
    db.FinanceEntry.distinct('userName', { organizationId: auth.organizationId }),
    db.FinanceEntry.distinct('currency', { organizationId: auth.organizationId }),
  ])
  const known = new Set(saved.map((row) => row.name))
  const missing = used.map(String).filter((name) => name && !known.has(name))
  if (missing.length > 0) {
    await Promise.all(missing.map((name) => rememberUser(db, auth.organizationId, name)))
  }
  const users = [...new Set([...known, ...used.map(String), ...missing])]
    .filter(Boolean)
    .sort((left, right) => left.localeCompare(right))
  const currencies = usedCurrencies
    .map(String)
    .map((value) => value.trim())
    .filter(Boolean)
    .sort((left, right) => left.localeCompare(right))
  const matched = query.user ? inRange.filter((row) => row.userName === query.user) : inRange
  const items = query.date ? matched.filter((row) => row.date === query.date) : matched
  const byUser = summarizeByUser(
    users,
    inRange.map((row) => ({
      userName: row.userName,
      income: row.incomeMinor ? BigInt(row.incomeMinor) : null,
      outcome: row.outcomeMinor ? BigInt(row.outcomeMinor) : null,
    })),
  ).map((row) => ({
    userName: row.userName,
    income: formatAmount(row.income),
    outcome: formatAmount(row.outcome),
    net: formatAmount(row.net),
  }))
  return {
    items: items.map(present),
    users,
    currencies,
    summary: presentSummary(inRange),
    byUser,
  }
}

export async function createFinanceEntry(
  db: Db,
  auth: AuthContext,
  input: FinanceEntryInput,
  meta: RequestMeta,
) {
  const amounts = amountsOf(input)
  const userName = input.userName.trim()
  await rememberUser(db, auth.organizationId, userName)
  const created = await db.FinanceEntry.create({
    organizationId: auth.organizationId,
    date: input.date,
    userName,
    currency: input.currency?.trim() ?? '',
    note: input.note?.trim() ?? '',
    incomeMinor: amounts.income?.toString() ?? null,
    outcomeMinor: amounts.outcome?.toString() ?? null,
    createdByUserId: auth.userId,
  })
  await writeAudit(db, {
    organizationId: auth.organizationId,
    actorUserId: auth.userId,
    action: 'finance.created',
    resourceType: 'finance',
    resourceId: created._id,
    metadata: { date: input.date, userName },
    ...meta,
  })
  return present({
    _id: created._id,
    date: created.date,
    userName: created.userName,
    currency: created.currency,
    note: created.note,
    incomeMinor: created.incomeMinor,
    outcomeMinor: created.outcomeMinor,
  })
}

export async function updateFinanceEntry(
  db: Db,
  auth: AuthContext,
  id: string,
  input: FinanceEntryInput,
  meta: RequestMeta,
) {
  const amounts = amountsOf(input)
  const userName = input.userName.trim()
  await rememberUser(db, auth.organizationId, userName)
  const updated = await db.FinanceEntry.findOneAndUpdate(
    { _id: id, organizationId: auth.organizationId },
    {
      $set: {
        date: input.date,
        userName,
        currency: input.currency?.trim() ?? '',
        note: input.note?.trim() ?? '',
        incomeMinor: amounts.income?.toString() ?? null,
        outcomeMinor: amounts.outcome?.toString() ?? null,
      },
    },
    { new: true },
  ).lean()
  if (!updated) throw notFound()
  await writeAudit(db, {
    organizationId: auth.organizationId,
    actorUserId: auth.userId,
    action: 'finance.updated',
    resourceType: 'finance',
    resourceId: id,
    metadata: { date: input.date, userName },
    ...meta,
  })
  return present(updated)
}

export async function deleteFinanceEntry(
  db: Db,
  auth: AuthContext,
  id: string,
  meta: RequestMeta,
) {
  const existing = await db.FinanceEntry.findOneAndDelete({
    _id: id,
    organizationId: auth.organizationId,
  }).lean()
  if (!existing) throw notFound()
  await writeAudit(db, {
    organizationId: auth.organizationId,
    actorUserId: auth.userId,
    action: 'finance.deleted',
    resourceType: 'finance',
    resourceId: id,
    metadata: { date: existing.date, userName: existing.userName },
    ...meta,
  })
  return { ok: true }
}

function passwordConfigured(hash: unknown): hash is string {
  return typeof hash === 'string' && hash.length > 0
}

export async function financePasswordStatus(db: Db, auth: AuthContext) {
  const org = await db.Organization.findById(auth.organizationId).select('financePasswordHash').lean()
  return { configured: passwordConfigured(org?.financePasswordHash) }
}

export async function setFinancePassword(
  db: Db,
  auth: AuthContext,
  password: string,
  currentPassword: string | undefined,
  meta: RequestMeta,
) {
  const existing = await db.Organization.findById(auth.organizationId).select('financePasswordHash').lean()
  if (!existing) throw notFound()
  if (passwordConfigured(existing.financePasswordHash)) {
    if (!currentPassword?.trim()) throw validation('Enter the current Finance password.')
    const matches = await verifyPassword(existing.financePasswordHash as string, currentPassword)
    if (!matches) throw unauthorized('The current Finance password is not correct.')
  }
  const updated = await db.Organization.findByIdAndUpdate(
    auth.organizationId,
    { $set: { financePasswordHash: await hashPassword(password) } },
    { new: true },
  ).lean()
  if (!updated) throw notFound()
  await writeAudit(db, {
    organizationId: auth.organizationId,
    actorUserId: auth.userId,
    action: 'finance.password_set',
    resourceType: 'organization',
    resourceId: auth.organizationId,
    metadata: {},
    ...meta,
  })
  return { configured: true }
}

export async function verifyFinancePassword(db: Db, auth: AuthContext, password: string) {
  const org = await db.Organization.findById(auth.organizationId).select('financePasswordHash').lean()
  const hash = org?.financePasswordHash
  if (!passwordConfigured(hash)) throw validation('Set a Finance password first.')
  const matches = await verifyPassword(hash, password)
  if (!matches) throw unauthorized('That Finance password is not correct.')
  return { ok: true }
}
