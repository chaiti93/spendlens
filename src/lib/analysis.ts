import { categorise, UNCATEGORISED, type Categorised } from './categories'
import type { Cents } from './money'
import type { Statement } from './statement'

export interface SpendingLine extends Categorised {
  /** `${statementId}#${position on statement}`, stable across re-imports */
  ref: string
  /** Large, unusual payment kept apart from everyday spending */
  oneOff: boolean
}

/** What the user has said about one-offs: ref -> true (is one) / false (is not). */
export type OneOffChoices = ReadonlyMap<string, boolean>

/** A payment counts as a one-off from this size, unless the user says otherwise. */
export const ONE_OFF_MIN: Cents = 15000

/** Spending lines of a statement (card payments left out), categorised and marked. */
export function spendingLines(statement: Statement, overrides: ReadonlyMap<string, string>, oneOffs: OneOffChoices = new Map()): SpendingLine[] {
  const lines: SpendingLine[] = []
  statement.transactions.forEach((t, i) => {
    if (t.kind === 'payment') return
    const ref = `${statement.id}#${i}`
    const auto = t.kind === 'purchase' && t.amount >= ONE_OFF_MIN
    lines.push({ ...categorise(t, overrides), ref, oneOff: oneOffs.get(ref) ?? auto })
  })
  return lines
}

export interface Bucket {
  key: string
  label: string
  amount: Cents
  count: number
}

export interface DayTotal {
  /** ISO date */
  date: string
  amount: Cents
  count: number
  /** Cumulative spend up to and including this day */
  running: Cents
}

export interface MonthAnalysis {
  statementId: string
  /** e.g. "2026-11": the month the statement period starts in */
  month: string
  periodStart: string
  periodEnd: string
  /** Every spending line (purchases, refunds, fees), categorised */
  lines: SpendingLine[]
  /** Net spend: purchases minus refunds plus fees */
  total: Cents
  purchaseCount: number
  largest: Categorised | undefined
  byCategory: (Bucket & { share: number })[]
  byMerchant: (Bucket & { category: string })[]
  byPlace: Bucket[]
  /** One entry per calendar day from the first line (or period start) to the period end */
  days: DayTotal[]
  /** Merchants still waiting for a category, biggest first */
  uncategorised: Bucket[]
}

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Sum items into buckets, biggest first. */
export function group<T>(items: T[], key: (t: T) => string, label: (t: T) => string, amount: (t: T) => Cents): Bucket[] {
  const map = new Map<string, Bucket>()
  for (const item of items) {
    const k = key(item)
    const b = map.get(k) ?? { key: k, label: label(item), amount: 0, count: 0 }
    b.amount += amount(item)
    b.count++
    map.set(k, b)
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label))
}

export function analyseMonth(statement: Statement, overrides: ReadonlyMap<string, string>, oneOffs: OneOffChoices = new Map()): MonthAnalysis {
  const lines = spendingLines(statement, overrides, oneOffs)
  const total = lines.reduce((a, l) => a + l.amount, 0)
  const purchases = lines.filter((l) => l.kind === 'purchase')

  const byCategory = group(lines, (l) => l.category, (l) => l.category, (l) => l.amount)
    .filter((b) => b.amount !== 0)
    .map((b) => ({ ...b, share: total > 0 ? b.amount / total : 0 }))

  const merchants = group(lines, (l) => l.merchantKey, (l) => l.merchant, (l) => l.amount)
  const categoryOf = new Map(lines.map((l) => [l.merchantKey, l.category]))
  const byMerchant = merchants.map((b) => ({ ...b, category: categoryOf.get(b.key) ?? UNCATEGORISED }))

  const byPlace = group(
    lines.filter((l) => l.placeName),
    (l) => l.placeName,
    (l) => l.placeName,
    (l) => l.amount,
  )

  const first = lines.reduce((min, l) => (l.date < min ? l.date : min), statement.periodStart)
  const perDay = new Map<string, { amount: Cents; count: number }>()
  for (const l of lines) {
    const d = perDay.get(l.date) ?? { amount: 0, count: 0 }
    d.amount += l.amount
    d.count++
    perDay.set(l.date, d)
  }
  const days: DayTotal[] = []
  let running = 0
  for (let date = first; date <= statement.periodEnd; date = addDays(date, 1)) {
    const d = perDay.get(date) ?? { amount: 0, count: 0 }
    running += d.amount
    days.push({ date, amount: d.amount, count: d.count, running })
  }

  return {
    statementId: statement.id,
    month: statement.periodStart.slice(0, 7),
    periodStart: statement.periodStart,
    periodEnd: statement.periodEnd,
    lines,
    total,
    purchaseCount: purchases.length,
    largest: purchases.reduce<Categorised | undefined>((max, l) => (!max || l.amount > max.amount ? l : max), undefined),
    byCategory,
    byMerchant,
    byPlace,
    days,
    uncategorised: byMerchant.filter((m) => m.category === UNCATEGORISED),
  }
}
