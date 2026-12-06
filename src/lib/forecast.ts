import type { Cents } from './money'
import type { MonthTotals } from './trends'

/**
 * Forecast of everyday spending, kept deliberately simple and explainable:
 * - the expected amount per category is a weighted average of recent months
 *   (the latest month counts most), and the categories add up to the total;
 * - the range is an 80% prediction interval from how much past months varied,
 *   so it is wide with little history and narrows as months are added;
 * - one-offs (flights, big purchases) are not forecast, only their monthly average shown;
 * - seasonal patterns are left out until a full year is stored.
 */

export interface ForecastMonth {
  month: string
  expected: Cents
  low: Cents
  high: Cents
}

export interface Forecast {
  months: ForecastMonth[]
  byCategory: { category: string; expected: Cents }[]
  /** Average one-off spending per month so far, kept outside the range */
  oneOffAverage: Cents
  /** How many months the forecast is based on */
  basedOn: number
  backtest: { checked: number; inside: number }
}

/** Use at most this many recent months. */
export const WINDOW = 6

// Two-sided 80% t-quantiles by degrees of freedom; beyond the table the normal value.
const T80 = [Infinity, 3.078, 1.886, 1.638, 1.533, 1.476, 1.44, 1.415, 1.397, 1.383, 1.372]
const t80 = (df: number) => (df < T80.length ? T80[df] : 1.282)

export const nextMonth = (month: string, n = 1) => {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return d.toISOString().slice(0, 7)
}

/** Weights 1, 2, 3 … for oldest … newest. */
function weightedMean(values: number[]): number {
  const weights = values.map((_, i) => i + 1)
  const total = weights.reduce((a, b) => a + b, 0)
  return values.reduce((a, v, i) => a + v * weights[i], 0) / total
}

function sampleSd(values: number[]): number {
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  return Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / (values.length - 1))
}

/** Expected everyday spend for the month after `history`, with its 80% range. */
export function expectedRange(history: MonthTotals[]): { expected: number; low: number; high: number } {
  const recent = history.slice(-WINDOW)
  const everyday = recent.map((m) => m.everyday)
  const expected = weightedMean(everyday)
  // With one month there is no spread to measure: show ±50%.
  const spread = recent.length < 2 ? expected * 0.5 : t80(recent.length - 1) * sampleSd(everyday) * Math.sqrt(1 + 1 / recent.length)
  const half = Math.max(spread, expected * 0.1)
  return { expected, low: Math.max(0, expected - half), high: expected + half }
}

export function forecast(history: MonthTotals[], horizon?: number): Forecast | null {
  if (!history.length) return null
  const recent = history.slice(-WINDOW)
  const { expected, low, high } = expectedRange(history)
  const steps = horizon ?? (history.length >= 6 ? 6 : 3)
  const last = history[history.length - 1].month

  const categories = new Set(recent.flatMap((m) => [...m.byCategory.keys()]))
  const byCategory = [...categories]
    .map((category) => ({ category, expected: Math.round(weightedMean(recent.map((m) => m.byCategory.get(category) ?? 0))) }))
    .filter((c) => c.expected > 0)
    .sort((a, b) => b.expected - a.expected)

  // Backtest: predict each past month from the months before it (needs two earlier months).
  let checked = 0
  let inside = 0
  for (let k = 2; k < history.length; k++) {
    const r = expectedRange(history.slice(0, k))
    const actual = history[k].everyday
    checked++
    if (actual >= r.low && actual <= r.high) inside++
  }

  return {
    months: Array.from({ length: steps }, (_, i) => ({
      month: nextMonth(last, i + 1),
      expected: Math.round(expected),
      low: Math.round(low),
      high: Math.round(high),
    })),
    byCategory,
    oneOffAverage: Math.round(history.reduce((a, m) => a + m.oneOff, 0) / history.length),
    basedOn: recent.length,
    backtest: { checked, inside },
  }
}
