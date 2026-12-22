'use client'

import { AutoComplete, Select } from 'antd'
import Link from 'next/link'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { PageFrame } from '../../components/PageFrame'
import { api, type SessionUser } from '../../lib/api'
import {
  buildFinancePdf,
  buildFinanceWorkbook,
  downloadBlob,
  financeExportName,
} from '../../lib/financeExport'

type Entry = {
  id: string
  date: string
  userName: string
  currency: string
  note: string
  income: string | null
  outcome: string | null
}

type UserStat = {
  userName: string
  income: string
  outcome: string
  net: string
}

type Ledger = {
  items: Entry[]
  users: string[]
  currencies: string[]
  summary: { income: string; outcome: string; net: string; count: number }
  byUser: UserStat[]
}

type Draft = {
  date: string
  income: string
  outcome: string
  userName: string
  currency: string
  note: string
}

const blankRows = 12

export default function FinancePage() {
  const today = localDate()
  const [statsFrom, setStatsFrom] = useState(monthStart)
  const [statsTo, setStatsTo] = useState(today)
  const [user, setUser] = useState('')
  const [ledger, setLedger] = useState<Ledger | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [role, setRole] = useState<SessionUser['role'] | null>(null)
  const [passwordSet, setPasswordSet] = useState<boolean | null>(null)
  const [unlocked, setUnlocked] = useState(false)
  const [gatePassword, setGatePassword] = useState('')
  const [gateError, setGateError] = useState<string | null>(null)
  const [checkingPassword, setCheckingPassword] = useState(false)
  const [exporting, setExporting] = useState<'excel' | 'pdf' | null>(null)

  function load(next?: { from?: string; to?: string; user?: string }) {
    const from = next?.from ?? statsFrom
    const to = next?.to ?? statsTo
    const person = next?.user ?? user
    const params = new URLSearchParams({ from, to })
    if (person) params.set('user', person)
    return api<Ledger>(`/api/v1/finance?${params.toString()}`)
      .then((body) => {
        setLedger(body)
        setSelectedId((current) => (body.items.some((item) => item.id === current) ? current : null))
        setError(null)
      })
      .catch((caught: Error) => setError(caught.message))
  }

  useEffect(() => {
    let cancelled = false
    void Promise.all([
      api<SessionUser>('/api/v1/auth/me'),
      api<{ configured: boolean }>('/api/v1/finance/password', { cache: 'no-store' }),
    ])
      .then(([me, lock]) => {
        if (cancelled) return
        setRole(me.role)
        setPasswordSet(lock.configured === true)
        if (me.role !== 'OWNER') setUnlocked(true)
      })
      .catch((caught: Error) => {
        if (!cancelled) setGateError(caught.message)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!unlocked) return
    void load()
    // The filters are the query. Reloading from their current values is the page data source.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlocked, statsFrom, statsTo, user])

  useEffect(() => {
    if (!draft) return
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setDraft(null)
      setEditingId(null)
      setError(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [draft])

  const selected = ledger?.items.find((item) => item.id === selectedId) ?? null
  const rows = useMemo(() => {
    const items = ledger?.items ?? []
    return Array.from({ length: Math.max(blankRows, items.length) }, (_, index) => items[index] ?? null)
  }, [ledger])

  function openAdd() {
    setEditingId(null)
    setDraft({
      date: statsTo || today,
      income: '',
      outcome: '',
      userName: user,
      currency: '',
      note: '',
    })
    setError(null)
  }

  function openEdit() {
    if (!selected) return
    setEditingId(selected.id)
    setDraft({
      date: selected.date,
      income: plainAmount(selected.income),
      outcome: plainAmount(selected.outcome),
      userName: selected.userName,
      currency: selected.currency ?? '',
      note: selected.note,
    })
    setError(null)
  }

  async function save() {
    if (!draft) return
    if (!draft.userName.trim()) {
      setError('Enter a user.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await api(editingId ? `/api/v1/finance/${editingId}` : '/api/v1/finance', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify({
          date: draft.date,
          userName: draft.userName.trim(),
          currency: draft.currency.trim(),
          note: draft.note,
          income: draft.income.trim() || null,
          outcome: draft.outcome.trim() || null,
        }),
      })
      setDraft(null)
      setEditingId(null)
      await load()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The transaction could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!selected) return
    const label = `${sheetDate(selected.date)} · ${selected.userName}`
    if (!window.confirm(`Delete the transaction for ${label}?`)) return
    setError(null)
    try {
      await api(`/api/v1/finance/${selected.id}`, { method: 'DELETE' })
      setSelectedId(null)
      await load()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The transaction could not be deleted.')
    }
  }

  const summary = ledger?.summary

  function currentReport() {
    if (!ledger) return null
    return { from: statsFrom, to: statsTo, user, ledger }
  }

  function exportExcel() {
    const report = currentReport()
    if (!report) return
    setError(null)
    try {
      downloadBlob(buildFinanceWorkbook(report), financeExportName(report, 'xlsx'))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The Excel file could not be created.')
    }
  }

  async function exportPdf() {
    const report = currentReport()
    if (!report) return
    setExporting('pdf')
    setError(null)
    try {
      downloadBlob(await buildFinancePdf(report), financeExportName(report, 'pdf'))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The PDF could not be created.')
    } finally {
      setExporting(null)
    }
  }

  async function unlock(event: FormEvent) {
    event.preventDefault()
    setCheckingPassword(true)
    setGateError(null)
    try {
      await api('/api/v1/finance/password/verify', {
        method: 'POST',
        body: JSON.stringify({ password: gatePassword }),
      })
      setGatePassword('')
      setUnlocked(true)
    } catch (caught) {
      setGateError(caught instanceof Error ? caught.message : 'That Finance password is not correct.')
    } finally {
      setCheckingPassword(false)
    }
  }

  if (role === null || passwordSet === null) {
    return (
      <PageFrame title="Finance" subtitle="Record money coming in and money going out." icon={<WalletIcon />}>
        <p className="text-sm text-[var(--sv-muted)]">{gateError ?? 'Loading…'}</p>
      </PageFrame>
    )
  }

  if (role === 'OWNER' && !passwordSet) {
    return (
      <PageFrame title="Finance" subtitle="Record money coming in and money going out." icon={<WalletIcon />}>
        <section className="max-w-lg rounded-3xl border border-[#e6ece8] bg-white px-6 py-8 shadow-[0_18px_40px_-28px_rgba(22,56,47,0.55)]">
          <h2 className="text-lg font-semibold tracking-tight">Set a Finance password first</h2>
          <p className="mt-2 text-sm text-[var(--sv-muted)]">
            Finance is locked until the Owner has a password. Open People, find the Owner, and choose Set password.
          </p>
          <Link
            href="/users"
            className="mt-5 inline-flex rounded-xl bg-[#1f8a5b] px-3.5 py-2 text-sm font-semibold text-white"
          >
            Go to People
          </Link>
        </section>
      </PageFrame>
    )
  }

  if (role === 'OWNER' && !unlocked) {
    return (
      <PageFrame title="Finance" subtitle="Record money coming in and money going out." icon={<WalletIcon />}>
        <form
          className="max-w-md rounded-3xl border border-[#e6ece8] bg-white px-6 py-8 shadow-[0_18px_40px_-28px_rgba(22,56,47,0.55)]"
          onSubmit={(event) => void unlock(event)}
        >
          <h2 className="text-lg font-semibold tracking-tight">Enter the Finance password</h2>
          <p className="mt-2 text-sm text-[var(--sv-muted)]">The Owner enters this password each time Finance is opened.</p>
          <label className="mt-5 grid gap-1 text-sm">
            Password
            <input
              autoFocus
              required
              type="password"
              autoComplete="current-password"
              className={fieldClass}
              value={gatePassword}
              onChange={(event) => setGatePassword(event.target.value)}
            />
          </label>
          {gateError ? <p className="mt-3 text-sm text-[var(--sv-danger)]">{gateError}</p> : null}
          <button type="submit" className={`${primaryButton} mt-5`} disabled={checkingPassword}>
            {checkingPassword ? 'Checking…' : 'Continue'}
          </button>
        </form>
      </PageFrame>
    )
  }

  return (
    <PageFrame
      title="Finance"
      subtitle="Record money coming in and money going out."
      icon={<WalletIcon />}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={quietButton} disabled={!ledger || exporting !== null} onClick={exportExcel}>
            Export Excel
          </button>
          <button
            type="button"
            className={quietButton}
            disabled={!ledger || exporting !== null}
            onClick={() => void exportPdf()}
          >
            {exporting === 'pdf' ? 'Exporting…' : 'Export PDF'}
          </button>
        </div>
      }
    >
      <section className="overflow-hidden rounded-3xl border border-[#e6ece8] bg-white shadow-[0_18px_40px_-28px_rgba(22,56,47,0.55)]">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#eef2ef] px-5 py-4">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.16em] text-[#1f8a5b] uppercase">Statistics</p>
            <h2 className="mt-1 text-lg font-semibold tracking-tight">
              {sheetDate(statsFrom)} – {sheetDate(statsTo)}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="grid gap-1 text-xs text-[var(--sv-muted)]">
              From
              <input
                type="date"
                className={fieldClass}
                value={statsFrom}
                onChange={(event) => setStatsFrom(event.target.value)}
              />
            </label>
            <span className="mt-5 text-[var(--sv-muted)]">–</span>
            <label className="grid gap-1 text-xs text-[var(--sv-muted)]">
              To
              <input
                type="date"
                className={fieldClass}
                value={statsTo}
                onChange={(event) => setStatsTo(event.target.value)}
              />
            </label>
          </div>
        </div>
        <div className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Income" value={cellAmount(summary?.income ?? null)} tone="in" />
          <Stat label="Outcome" value={cellAmount(summary?.outcome ?? null, true)} tone="out" />
          <Stat label="Net" value={signedAmount(summary?.net ?? null)} tone={netTone(summary?.net)} />
          <Stat label="Transactions" value={String(summary?.count ?? 0)} tone="plain" />
        </div>
        {ledger?.byUser?.length ? (
          <div className="border-t border-[#eef2ef] px-5 pt-4 pb-5">
            <p className="mb-3 text-sm font-semibold">By user</p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[32rem] border-collapse text-sm">
                <thead>
                  <tr className="text-xs text-[var(--sv-muted)]">
                    <th className="border-b border-[#e6ece8] px-3 py-2 text-left font-medium">User</th>
                    <th className="border-b border-[#e6ece8] px-3 py-2 text-right font-medium">Income</th>
                    <th className="border-b border-[#e6ece8] px-3 py-2 text-right font-medium">Outcome</th>
                    <th className="border-b border-[#e6ece8] px-3 py-2 text-right font-medium">Net</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.byUser.map((row) => (
                    <tr key={row.userName} className="border-b border-[#f0f4f1] last:border-b-0">
                      <td className="px-3 py-2.5">
                        <span className="flex items-center gap-2.5 font-medium">
                          <Initial name={row.userName} />
                          {row.userName}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-[#1f8a5b]">
                        <Amount value={row.income} />
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-[#b42318]">
                        <Amount value={row.outcome} negative />
                      </td>
                      <td className={`px-3 py-2.5 text-right font-medium tabular-nums ${netClass(row.net)}`}>
                        {signedAmount(row.net)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-[#f7faf8] text-sm font-semibold">
                    <td className="rounded-l-xl px-3 py-2.5">Total</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-[#1f8a5b]">
                      {cellAmount(summary?.income ?? null)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-[#b42318]">
                      {cellAmount(summary?.outcome ?? null, true)}
                    </td>
                    <td className={`rounded-r-xl px-3 py-2.5 text-right tabular-nums ${netClass(summary?.net)}`}>
                      {signedAmount(summary?.net ?? null)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        ) : null}
      </section>

      <section className="mt-4 overflow-hidden rounded-3xl border border-[#e6ece8] bg-white shadow-[0_18px_40px_-28px_rgba(22,56,47,0.55)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eef2ef] px-5 py-3">
          <div>
            <h2 className="text-base font-semibold tracking-tight">History</h2>
            <p className="text-xs text-[var(--sv-muted)]">
              {ledger?.items.length ?? 0} transaction{ledger?.items.length === 1 ? '' : 's'}
              {user ? ` · ${user}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={user}
              style={{ width: 168 }}
              options={[
                { value: '', label: 'All users' },
                ...(ledger?.users ?? []).map((name) => ({ value: name, label: name })),
              ]}
              onChange={(value) => setUser(value)}
            />
            <button type="button" className={primaryButton} onClick={openAdd}>
              Add
            </button>
            <button type="button" className={quietButton} disabled={!selected} onClick={openEdit}>
              Edit
            </button>
            <button type="button" className={dangerButton} disabled={!selected} onClick={() => void remove()}>
              Delete
            </button>
          </div>
        </div>
        {error ? <p className="px-5 pt-3 text-sm text-[var(--sv-danger)]">{error}</p> : null}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[46rem] border-collapse text-sm">
            <thead>
              <tr className="bg-[#f7faf8] text-[11px] tracking-[0.12em] text-[var(--sv-muted)] uppercase">
                <th className="w-28 border-b border-[#e6ece8] px-4 py-2.5 text-left font-semibold">Date</th>
                <th className="w-36 border-b border-[#e6ece8] px-4 py-2.5 text-right font-semibold">Income</th>
                <th className="w-36 border-b border-[#e6ece8] px-4 py-2.5 text-right font-semibold">Outcome</th>
                <th className="w-40 border-b border-[#e6ece8] px-4 py-2.5 text-left font-semibold">User</th>
                <th className="w-28 border-b border-[#e6ece8] px-4 py-2.5 text-left font-semibold">Currency</th>
                <th className="border-b border-[#e6ece8] px-4 py-2.5 text-left font-semibold">Note</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                const active = row != null && row.id === selectedId
                return (
                  <tr
                    key={row?.id ?? `blank-${index}`}
                    className={
                      active
                        ? 'bg-[#e8f6ef] shadow-[inset_3px_0_0_#1f8a5b]'
                        : row
                          ? 'cursor-pointer bg-white hover:bg-[#f6fbf8]'
                          : 'bg-white'
                    }
                    onClick={() => {
                      if (row) setSelectedId(row.id)
                    }}
                  >
                    <td className={sheetCell}>{row ? sheetDate(row.date) : ''}</td>
                    <td className={`${sheetCell} text-right tabular-nums text-[#1f8a5b]`}>
                      {cellAmount(row?.income ?? null)}
                    </td>
                    <td className={`${sheetCell} text-right tabular-nums text-[#b42318]`}>
                      {cellAmount(row?.outcome ?? null, true)}
                    </td>
                    <td className={sheetCell}>
                      {row ? (
                        <span className="inline-flex items-center gap-2">
                          <Initial name={row.userName} />
                          {row.userName}
                        </span>
                      ) : (
                        ''
                      )}
                    </td>
                    <td className={`${sheetCell} text-[var(--sv-ink)]`}>{row?.currency ?? ''}</td>
                    <td className={`${sheetCell} max-w-[18rem] truncate text-[var(--sv-ink)]`}>
                      {row ? <NoteText value={row.note} /> : ''}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      {draft ? (
        <div className="fixed inset-0 z-40 grid place-items-center bg-[#10241c]/45 p-4 backdrop-blur-[2px]">
          <form
            className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-[0_24px_60px_-24px_rgba(16,36,28,0.55)]"
            onSubmit={(event) => {
              event.preventDefault()
              void save()
            }}
          >
            <div className="border-b border-[#eef2ef] px-5 py-4">
              <h2 className="text-lg font-semibold tracking-tight">
                {editingId ? 'Edit transaction' : 'Add transaction'}
              </h2>
              <p className="mt-1 text-sm text-[var(--sv-muted)]">
                Enter income, outcome, or both. Outcome is money going out.
              </p>
            </div>
            <div className="grid gap-3 px-5 py-4">
              <label className="grid gap-1 text-sm">
                Date
                <input
                  required
                  type="date"
                  className={fieldClass}
                  value={draft.date}
                  onChange={(event) => setDraft({ ...draft, date: event.target.value })}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="grid gap-1 text-sm">
                  <span className="text-[#1f8a5b]">Income</span>
                  <input
                    inputMode="decimal"
                    className={fieldClass}
                    placeholder="250"
                    value={draft.income}
                    onChange={(event) => setDraft({ ...draft, income: event.target.value })}
                  />
                </label>
                <label className="grid gap-1 text-sm">
                  <span className="text-[#b42318]">Outcome</span>
                  <input
                    inputMode="decimal"
                    className={fieldClass}
                    placeholder="100"
                    value={draft.outcome}
                    onChange={(event) => setDraft({ ...draft, outcome: event.target.value })}
                  />
                </label>
              </div>
              <label className="grid gap-1 text-sm">
                User
                <AutoComplete
                  style={{ width: '100%' }}
                  value={draft.userName}
                  options={(ledger?.users ?? []).map((name) => ({ value: name }))}
                  placeholder="Type a name or choose a saved user"
                  filterOption={(inputValue, option) =>
                    String(option?.value ?? '')
                      .toLowerCase()
                      .includes(inputValue.trim().toLowerCase())
                  }
                  onChange={(value) => setDraft({ ...draft, userName: value })}
                />
              </label>
              <label className="grid gap-1 text-sm">
                Currency
                <AutoComplete
                  style={{ width: '100%' }}
                  value={draft.currency}
                  options={(ledger?.currencies ?? []).map((name) => ({ value: name }))}
                  placeholder="Type a currency or choose a saved one"
                  filterOption={(inputValue, option) =>
                    String(option?.value ?? '')
                      .toLowerCase()
                      .includes(inputValue.trim().toLowerCase())
                  }
                  onChange={(value) => setDraft({ ...draft, currency: value })}
                />
              </label>
              <label className="grid gap-1 text-sm">
                Note
                <input
                  className={fieldClass}
                  placeholder="Optional note"
                  value={draft.note}
                  onChange={(event) => setDraft({ ...draft, note: event.target.value })}
                />
              </label>
              {error ? <p className="text-sm text-[var(--sv-danger)]">{error}</p> : null}
            </div>
            <div className="flex justify-end gap-2 border-t border-[#eef2ef] bg-[#f7faf8] px-5 py-3">
              <button
                type="button"
                className={quietButton}
                onClick={() => {
                  setDraft(null)
                  setEditingId(null)
                  setError(null)
                }}
              >
                Cancel
              </button>
              <button type="submit" className={primaryButton} disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </PageFrame>
  )
}

const fieldClass = 'rounded-xl border border-[#e6ece8] bg-white px-3 py-2 text-sm'
const sheetCell = 'h-11 border-b border-[#f0f4f1] px-4'
const primaryButton =
  'rounded-xl bg-[#1f8a5b] px-3.5 py-2 text-sm font-semibold text-white shadow-[0_8px_16px_-12px_#1f8a5b] disabled:opacity-50'
const quietButton =
  'rounded-xl border border-[#e6ece8] bg-white px-3.5 py-2 text-sm font-semibold disabled:opacity-45'
const dangerButton =
  'rounded-xl border border-rose-200 bg-white px-3.5 py-2 text-sm font-semibold text-[var(--sv-danger)] disabled:opacity-45'

function Stat({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone: 'in' | 'out' | 'net' | 'plain'
}) {
  const toneClass =
    tone === 'in'
      ? 'bg-[#f3faf6] text-[#1f8a5b]'
      : tone === 'out'
        ? 'bg-[#fdf4f3] text-[#b42318]'
        : 'bg-[#f6f8f7] text-[#16382f]'
  return (
    <div className={`rounded-2xl px-4 py-3.5 ${toneClass}`}>
      <p className="text-xs font-medium opacity-75">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{value || '0'}</p>
    </div>
  )
}

function Initial({ name }: { name: string }) {
  const letter = name.trim().charAt(0).toUpperCase() || '?'
  return (
    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#e7f3ec] text-xs font-semibold text-[#1f8a5b]">
      {letter}
    </span>
  )
}

function NoteText({ value }: { value: string }) {
  const href = linkHref(value)
  if (!href) return <>{value}</>
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="finance-note-link"
      title={value}
      onClick={(event) => event.stopPropagation()}
    >
      {value}
    </a>
  )
}

function linkHref(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  try {
    const url = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (!trimmed.includes('.') && !trimmed.includes('://')) return null
    if (!/^[a-z0-9.-]+\.[a-z]{2,}/i.test(url.hostname)) return null
    return url.toString()
  } catch {
    return null
  }
}

function Amount({ value, negative = false }: { value: string | null; negative?: boolean }) {
  const text = negative ? cellAmount(value, true) : cellAmount(value)
  const quiet = !text || text === '0'
  return <span className={quiet ? 'text-[#b7c3bb]' : undefined}>{text || '0'}</span>
}

function netClass(value: string | null | undefined): string {
  if (value?.startsWith('-')) return 'text-[#b42318]'
  if (!value || plainAmount(value) === '0') return 'text-[#16382f]'
  return 'text-[#1f8a5b]'
}

function WalletIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <rect x="3" y="6" width="18" height="14" rx="2" />
      <path d="M3 10h18" />
      <circle cx="16" cy="15" r="1" fill="currentColor" />
    </svg>
  )
}

function localDate(date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function monthStart(): string {
  const now = new Date()
  return localDate(new Date(now.getFullYear(), now.getMonth(), 1))
}

function sheetDate(value: string): string {
  const [year, month, day] = value.split('-')
  if (!year || !month || !day) return value
  return `${Number(month)}/${Number(day)}`
}

function plainAmount(value: string | null): string {
  if (!value) return ''
  return value.replace(/\.00$/, '').replace(/^-/, '')
}

function cellAmount(value: string | null, negative = false): string {
  if (!value) return ''
  const amount = plainAmount(value)
  if (!amount || amount === '0') return '0'
  return negative ? `-${amount}` : amount
}

function signedAmount(value: string | null): string {
  if (!value) return '0'
  const negative = value.startsWith('-')
  const amount = plainAmount(value)
  if (!amount || amount === '0') return '0'
  return negative ? `-${amount}` : amount
}

function netTone(value: string | null | undefined): 'in' | 'out' | 'net' {
  if (!value || value.startsWith('-')) return value?.startsWith('-') ? 'out' : 'net'
  return 'in'
}
