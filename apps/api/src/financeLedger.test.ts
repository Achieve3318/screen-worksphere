import { describe, expect, it } from 'vitest'
import { ledgerAmounts, summarizeByUser, summarizeLedger } from './financeLedger.js'

describe('finance ledger', () => {
  it('keeps income and outcome in separate columns', () => {
    const row = ledgerAmounts({ income: '250', outcome: '' })
    expect(row.income).toBe(250n * 100_000_000n)
    expect(row.outcome).toBeNull()
    const spent = ledgerAmounts({ income: null, outcome: '-100' })
    expect(spent.outcome).toBe(100n * 100_000_000n)
  })

  it('totals a date range as income minus outcome', () => {
    const summary = summarizeLedger([
      ledgerAmounts({ income: '250' }),
      ledgerAmounts({ outcome: '100' }),
    ])
    expect(summary.count).toBe(2)
    expect(summary.net).toBe(150n * 100_000_000n)
  })

  it('adds a statistics row for each saved user', () => {
    const rows = summarizeByUser(
      ['Zack', 'Apo', 'New'],
      [
        { userName: 'Zack', ...ledgerAmounts({ income: '250' }) },
        { userName: 'Apo', ...ledgerAmounts({ outcome: '100' }) },
      ],
    )
    expect(rows.map((row) => row.userName)).toEqual(['Zack', 'Apo', 'New'])
    expect(rows[0]?.net).toBe(250n * 100_000_000n)
    expect(rows[1]?.outcome).toBe(100n * 100_000_000n)
    expect(rows[1]?.net).toBe(-100n * 100_000_000n)
    expect(rows[2]?.income).toBe(0n)
    expect(rows[2]?.count).toBe(0)
  })

  it('rejects a row with no amount', () => {
    expect(() => ledgerAmounts({ income: ' ', outcome: '' })).toThrow(/income or outcome/)
  })
})
