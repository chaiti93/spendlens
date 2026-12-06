import { describe, expect, it } from 'vitest'
import { checkSeries, checkStatement, expectedMinimum } from './checks'
import { parseGermanAmount } from './money'
import type { Statement } from './statement'

function statement(overrides: Partial<Statement>): Statement {
  return {
    id: 'advanzia-0000-2026-12-03',
    issuer: 'advanzia',
    product: 'Test',
    cardLast4: '0000',
    statementDate: '2026-12-03',
    periodStart: '2026-11-04',
    periodEnd: '2026-12-03',
    openingBalance: 10000,
    closingBalance: 5000,
    creditLimit: 100000,
    available: 95000,
    minimumPayment: 3000,
    dueDate: '2026-12-21',
    summaryBalance: 5000,
    transactions: [
      { date: '2026-11-05', description: 'EINZAHLUNG', place: '', amount: -10000, kind: 'payment' },
      { date: '2026-11-10', description: 'SHOP', place: 'Hamburg', amount: 5000, kind: 'purchase' },
    ],
    warnings: [],
    ...overrides,
  }
}

const problems = (s: Statement) => checkStatement(s).filter((r) => r.severity !== 'ok' && r.severity !== 'info')

describe('money', () => {
  it('parses German amounts', () => {
    expect(parseGermanAmount('1.234,56')).toBe(123456)
    expect(parseGermanAmount('-512,40')).toBe(-51240)
    expect(parseGermanAmount('5.000,00 EUR')).toBe(500000)
    expect(parseGermanAmount('0,07')).toBe(7)
    expect(parseGermanAmount('49303440440')).toBeNull()
  })
})

describe('checkStatement', () => {
  it('takes 3% rounded up to the next cent', () => {
    expect(expectedMinimum(204279)).toBe(6129) // 61.2837
    expect(expectedMinimum(100001)).toBe(3001) // 30.0003
  })

  it('asks for at least €30, or the whole balance if that is less', () => {
    expect(expectedMinimum(99999)).toBe(3000) // 3% would be 29.9997
    expect(expectedMinimum(51240)).toBe(3000)
    expect(expectedMinimum(1999)).toBe(1999)
    expect(expectedMinimum(0)).toBe(0)
  })

  it('accepts a consistent statement', () => {
    expect(problems(statement({}))).toEqual([])
  })

  it('flags a balance that does not add up', () => {
    expect(problems(statement({ closingBalance: 5001, summaryBalance: 5001 })).map((r) => r.id)).toContain('balance')
  })

  it('flags partial payment and interest', () => {
    const s = statement({
      closingBalance: 10250,
      summaryBalance: 10250,
      available: 89750,
      minimumPayment: 3000,
      transactions: [
        { date: '2026-11-05', description: 'EINZAHLUNG', place: '', amount: -5000, kind: 'payment' },
        { date: '2026-11-10', description: 'SHOP', place: 'Hamburg', amount: 5000, kind: 'purchase' },
        { date: '2026-12-03', description: 'SOLLZINSEN', place: '', amount: 250, kind: 'interest' },
      ],
    })
    expect(problems(s).map((r) => r.id)).toEqual(['previous-paid', 'fees'])
  })
})

describe('checkSeries', () => {
  const nov = statement({ id: 'a-nov', periodStart: '2026-10-04', periodEnd: '2026-11-03', closingBalance: 10000 })
  const dec = statement({ id: 'a-dec' })

  it('accepts consecutive statements whose balances carry over', () => {
    expect(checkSeries([dec, nov]).map((r) => r.severity)).toEqual(['ok'])
  })

  it('flags a balance that does not carry over', () => {
    expect(checkSeries([nov, statement({ id: 'a-dec', openingBalance: 9999 })])[0].severity).toBe('error')
  })

  it('flags duplicates and missing months', () => {
    const feb = statement({ id: 'a-feb', periodStart: '2027-01-04', periodEnd: '2027-02-03' })
    const ids = checkSeries([nov, dec, dec, feb]).map((r) => r.id)
    expect(ids).toEqual(['duplicate:a-dec', 'continuity:2026-11-04', 'gap:2026-12-03'])
  })
})
