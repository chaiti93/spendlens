import { spendingLines, type OneOffChoices, type SpendingLine } from './analysis'
import { UNCATEGORISED } from './categories'
import type { Cents } from './money'
import type { Statement } from './statement'

export interface MonthTotals {
  /** "2026-11": the month the statement period starts in */
  month: string
  statementId: string
  total: Cents
  everyday: Cents
  oneOff: Cents
  /** Everyday spend per category */
  byCategory: Map<string, Cents>
  lines: SpendingLine[]
}

/** One entry per stored statement, oldest first. */
export function monthlyHistory(statements: Statement[], overrides: ReadonlyMap<string, string>, oneOffs: OneOffChoices = new Map()): MonthTotals[] {
  return [...statements]
    .sort((a, b) => a.periodStart.localeCompare(b.periodStart))
    .map((s) => {
      const lines = spendingLines(s, overrides, oneOffs)
      const byCategory = new Map<string, Cents>()
      let everyday = 0
      let oneOff = 0
      for (const l of lines) {
        if (l.oneOff) {
          oneOff += l.amount
        } else {
          everyday += l.amount
          byCategory.set(l.category, (byCategory.get(l.category) ?? 0) + l.amount)
        }
      }
      return { month: s.periodStart.slice(0, 7), statementId: s.id, total: everyday + oneOff, everyday, oneOff, byCategory, lines }
    })
}

/** Categories by total everyday spend across all months, biggest first. */
export function categoryOrder(history: MonthTotals[]): string[] {
  const totals = new Map<string, Cents>()
  for (const m of history) for (const [c, v] of m.byCategory) totals.set(c, (totals.get(c) ?? 0) + v)
  return [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c)
}

export interface Recurring {
  merchantKey: string
  merchant: string
  category: string
  /** Months it was charged in, oldest first */
  months: string[]
  typical: Cents
  latest: Cents
  previous: Cents
  /** Latest charge compared with the one before, as a fraction (0.1 = 10% more) */
  change: number
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

const dayOfMonth = (iso: string) => Number(iso.slice(8, 10))

/**
 * Payments that come back month after month at a similar amount: the same merchant
 * at most twice a month, each within 15% (or €2) of its usual amount, in at least
 * three months — or, while only two months are stored, in both and on about the
 * same day of the month (±5 days). That tells a subscription apart from a café
 * you happen to visit now and then.
 */
export function findRecurring(history: MonthTotals[]): Recurring[] {
  const byMerchant = new Map<string, { line: SpendingLine; month: string }[]>()
  for (const m of history) {
    for (const l of m.lines) {
      if (l.kind !== 'purchase') continue
      const list = byMerchant.get(l.merchantKey) ?? []
      list.push({ line: l, month: m.month })
      byMerchant.set(l.merchantKey, list)
    }
  }

  const needed = Math.min(3, Math.max(2, history.length))
  const out: Recurring[] = []
  for (const [merchantKey, charges] of byMerchant) {
    const months = [...new Set(charges.map((c) => c.month))]
    if (months.length < needed) continue
    if (months.some((mo) => charges.filter((c) => c.month === mo).length > 2)) continue
    const amounts = charges.map((c) => c.line.amount)
    const typical = median(amounts)
    if (!amounts.every((a) => Math.abs(a - typical) <= Math.max(200, typical * 0.15))) continue
    const sorted = [...charges].sort((a, b) => a.line.date.localeCompare(b.line.date))
    if (months.length < 3) {
      const firstDays = months.map((mo) => dayOfMonth(sorted.find((c) => c.month === mo)!.line.date))
      const usualDay = median(firstDays)
      if (!firstDays.every((d) => Math.abs(d - usualDay) <= 5)) continue
    }
    const latest = sorted[sorted.length - 1].line
    const previous = sorted[sorted.length - 2].line
    out.push({
      merchantKey,
      merchant: latest.merchant,
      category: latest.category,
      months,
      typical: Math.round(typical),
      latest: latest.amount,
      previous: previous.amount,
      change: previous.amount ? (latest.amount - previous.amount) / previous.amount : 0,
    })
  }
  return out.sort((a, b) => b.typical - a.typical)
}

export interface Unusual {
  category: string
  amount: Cents
  usual: Cents
}

/**
 * Categories noticeably above their usual level in a month: at least 50% and €50 more
 * than the average of the other months. Needs three months to say what "usual" is.
 */
export function unusualCategories(history: MonthTotals[], month = history[history.length - 1]?.month): Unusual[] {
  if (history.length < 3) return []
  const target = history.find((m) => m.month === month)
  if (!target) return []
  const others = history.filter((m) => m !== target)
  const out: Unusual[] = []
  for (const [category, amount] of target.byCategory) {
    if (category === UNCATEGORISED) continue
    const usual = Math.round(others.reduce((a, m) => a + (m.byCategory.get(category) ?? 0), 0) / others.length)
    if (amount >= usual * 1.5 && amount - usual >= 5000) out.push({ category, amount, usual })
  }
  return out.sort((a, b) => b.amount - b.usual - (a.amount - a.usual))
}
