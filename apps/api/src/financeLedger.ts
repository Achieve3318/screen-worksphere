import { formatAmount, parseAmount } from './payments/money.js'

export type LedgerAmounts = { income: bigint | null; outcome: bigint | null }

export function ledgerAmounts(input: {
  income?: string | null
  outcome?: string | null
}): LedgerAmounts {
  const income = cleanAmount(input.income)
  const outcome = cleanAmount(input.outcome)
  if (!income && !outcome) {
    throw new Error('Enter income or outcome.')
  }
  return {
    income: income ? parseAmount(income) : null,
    outcome: outcome ? parseAmount(outcome) : null,
  }
}

export function summarizeLedger(rows: LedgerAmounts[]): {
  income: bigint
  outcome: bigint
  net: bigint
  count: number
} {
  let income = 0n
  let outcome = 0n
  for (const row of rows) {
    income += row.income ?? 0n
    outcome += row.outcome ?? 0n
  }
  return { income, outcome, net: income - outcome, count: rows.length }
}

export function summarizeByUser(
  names: string[],
  rows: Array<LedgerAmounts & { userName: string }>,
) {
  return names.map((userName) => ({
    userName,
    ...summarizeLedger(rows.filter((row) => row.userName === userName)),
  }))
}

export function presentAmount(minor: string | null | undefined): string | null {
  if (!minor) return null
  return formatAmount(BigInt(minor))
}

function cleanAmount(value: string | null | undefined): string | null {
  if (value == null) return null
  const trimmed = value.trim().replace(/^[+-]/, '')
  return trimmed ? trimmed : null
}
