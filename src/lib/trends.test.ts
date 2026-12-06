import { describe, expect, it } from 'vitest'
import { expectedRange, forecast, nextMonth } from './forecast'
import type { Statement, Transaction } from './statement'
import { categoryOrder, findRecurring, monthlyHistory, unusualCategories } from './trends'

// An invented three-month history with round numbers, so expectations can be checked by hand.
function statement(month: string, lines: [string, number][]): Statement {
  const transactions: Transaction[] = [
    { date: `${month}-05`, description: 'EINZAHLUNG', place: '', amount: -50000, kind: 'payment' },
    ...lines.map(([description, amount], i): Transaction => ({
      date: `${month}-${String(6 + (i % 20)).padStart(2, '0')}`,
      description,
      place: 'Hamburg',
      amount,
      kind: 'purchase',
    })),
  ]
  return {
    id: `advanzia-0000-${month}`,
    issuer: 'advanzia',
    product: 'Test',
    cardLast4: '0000',
    statementDate: `${month}-28`,
    periodStart: `${month}-04`,
    periodEnd: `${month}-28`,
    openingBalance: 0,
    closingBalance: 0,
    creditLimit: 0,
    available: 0,
    minimumPayment: 0,
    dueDate: `${month}-28`,
    summaryBalance: 0,
    transactions,
    warnings: [],
  }
}
const groceries = (each: number): [string, number][] => Array.from({ length: 10 }, () => ['REWE Hamburg', each])

const jan = statement('2026-01', [...groceries(9900), ['Spotify AB', 1000]])
const feb = statement('2026-02', [...groceries(11900), ['Spotify AB', 1000]])
const mar = statement('2026-03', [...groceries(10080), ['Spotify AB', 1200], ['UFA-PALAST HAMBURG', 8000], ['AIR-FRAN 123456', 45000]])
const none = new Map<string, string>()
const history = monthlyHistory([mar, jan, feb], none)

describe('monthlyHistory', () => {
  it('orders months and keeps one-offs apart from everyday spending', () => {
    expect(history.map((m) => [m.month, m.everyday, m.oneOff])).toEqual([
      ['2026-01', 100000, 0],
      ['2026-02', 120000, 0],
      ['2026-03', 110000, 45000],
    ])
    expect(history[2].byCategory.get('Travel & transport')).toBeUndefined()
  })

  it("respects the user's one-off choices", () => {
    const flightRef = history[2].lines.find((l) => l.merchant.startsWith('Air-'))!.ref
    const changed = monthlyHistory([jan, feb, mar], none, new Map([[flightRef, false]]))
    expect(changed[2]).toMatchObject({ everyday: 155000, oneOff: 0 })
  })

  it('orders categories by total everyday spend', () => {
    expect(categoryOrder(history)).toEqual(['Groceries', 'Entertainment', 'Subscriptions'])
  })
})

describe('findRecurring', () => {
  it('finds monthly charges at a similar amount and shows the price change', () => {
    expect(findRecurring(history)).toEqual([
      expect.objectContaining({ merchant: 'Spotify AB', months: ['2026-01', '2026-02', '2026-03'], typical: 1000, latest: 1200, previous: 1000, change: 0.2 }),
    ])
  })

  it('ignores shops visited many times a month', () => {
    expect(findRecurring(history).some((r) => r.merchant.startsWith('REWE'))).toBe(false)
  })

  it('needs three months once three are stored', () => {
    const twoOfThree = monthlyHistory([jan, feb, statement('2026-03', groceries(10080))], none)
    expect(findRecurring(twoOfThree)).toEqual([])
  })

  it('with two months stored, ignores a café visited on different days', () => {
    const cafe = (month: string, day: string) => {
      const s = statement(month, [['Beispiel Cafe', 450]])
      s.transactions[1].date = `${month}-${day}`
      return s
    }
    expect(findRecurring(monthlyHistory([cafe('2026-01', '06'), cafe('2026-02', '24')], none))).toEqual([])
    expect(findRecurring(monthlyHistory([cafe('2026-01', '06'), cafe('2026-02', '09')], none))).toHaveLength(1)
  })
})

describe('unusualCategories', () => {
  it('flags categories well above their usual level', () => {
    expect(unusualCategories(history)).toEqual([{ category: 'Entertainment', amount: 8000, usual: 0 }])
  })

  it('needs three months to know what is usual', () => {
    expect(unusualCategories(history.slice(0, 2))).toEqual([])
  })
})

describe('forecast', () => {
  const f = forecast(history)!

  it('weights recent months more and adds categories up to the total', () => {
    // (100000·1 + 120000·2 + 110000·3) / 6
    expect(f.months[0]).toMatchObject({ month: '2026-04', expected: 111667 })
    expect(f.byCategory).toEqual([
      { category: 'Groceries', expected: 106567 },
      { category: 'Entertainment', expected: 4000 },
      { category: 'Subscriptions', expected: 1100 },
    ])
  })

  it('gives an 80% range from how much the months varied', () => {
    // sd 10000, t(80%, df 2) 1.886, × √(1 + 1/3)
    expect(f.months[0]).toMatchObject({ low: 89889, high: 133444 })
  })

  it('looks three months ahead and reports one-offs separately', () => {
    expect(f.months.map((m) => m.month)).toEqual(['2026-04', '2026-05', '2026-06'])
    expect(f.oneOffAverage).toBe(15000)
    expect(f.basedOn).toBe(3)
  })

  it('checks itself against past months', () => {
    // March (110000) predicted from January and February: 113333 ± 53311
    expect(f.backtest).toEqual({ checked: 1, inside: 1 })
  })

  it('uses a ±50% range with a single month and returns nothing without data', () => {
    expect(expectedRange(history.slice(0, 1))).toEqual({ expected: 100000, low: 50000, high: 150000 })
    expect(forecast([])).toBeNull()
  })

  it('rolls months over the year end', () => {
    expect(nextMonth('2026-11', 2)).toBe('2027-01')
  })
})
