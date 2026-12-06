import * as Plot from '@observablehq/plot'
import type { DayTotal } from '../analysis'
import type { Categorised } from '../categories'
import type { ForecastMonth } from '../forecast'
import { formatEuro } from '../money'
import type { MonthTotals } from '../trends'
import { chartTheme, euroShort, monthLabel, shortDate, utcDate } from './theme'

function baseStyle() {
  const t = chartTheme()
  return {
    t,
    style: { background: 'transparent', color: t.axis, fontSize: '12px', fontFamily: 'inherit', overflow: 'visible' },
  }
}

/** Running total through the month as a step line, with the final total labelled. */
export function runningTotalChart(days: DayTotal[], width: number) {
  const { t, style } = baseStyle()
  const last = days[days.length - 1]
  return Plot.plot({
    width,
    height: 220,
    marginLeft: 56,
    marginRight: 16,
    marginTop: 24,
    style,
    x: { type: 'utc', label: null, ticks: width < 500 ? 4 : 7, tickFormat: (d: Date) => shortDate(d.toISOString().slice(0, 10)) },
    y: { label: null, grid: true, tickFormat: euroShort, ticks: 4 },
    marks: [
      Plot.gridY({ stroke: t.grid, strokeOpacity: 1, ticks: 4 }),
      Plot.ruleY([0], { stroke: t.axis }),
      Plot.areaY(days, { x: (d) => utcDate(d.date), y: (d) => d.running / 100, curve: 'step-after', fill: t.series, fillOpacity: 0.12 }),
      Plot.lineY(days, { x: (d) => utcDate(d.date), y: (d) => d.running / 100, curve: 'step-after', stroke: t.series, strokeWidth: 2 }),
      last
        ? Plot.text([last], {
            x: (d) => utcDate(d.date),
            y: (d) => d.running / 100,
            text: (d) => formatEuro(d.running),
            dy: -10,
            textAnchor: 'end',
            fill: t.text,
            fontWeight: 600,
          })
        : null,
      Plot.tip(
        days,
        Plot.pointerX({
          x: (d) => utcDate(d.date),
          y: (d) => d.running / 100,
          fill: t.surface,
          stroke: t.grid,
          title: (d) => `${shortDate(d.date)}\nThat day: ${formatEuro(d.amount)}\nSo far: ${formatEuro(d.running)}`,
        }),
      ),
    ],
  })
}

/**
 * Past months as stacked bars (everyday below, one-offs on top), then the forecast
 * months as an expected-value dot on a vertical 80% range.
 */
export function monthlyTrendChart(history: MonthTotals[], forecastMonths: ForecastMonth[], width: number) {
  const { t, style } = baseStyle()
  const label = (m: string) => monthLabel(m, true) + (m.endsWith('-01') ? ` ${m.slice(2, 4)}` : '')
  const bars = history.flatMap((m) => [
    { month: label(m.month), kind: 'Everyday', value: m.everyday / 100 },
    { month: label(m.month), kind: 'One-offs', value: m.oneOff / 100 },
  ])
  const ahead = forecastMonths.map((f) => ({ ...f, label: label(f.month) }))
  return Plot.plot({
    width,
    height: 260,
    marginLeft: 56,
    marginRight: 8,
    style,
    x: { type: 'band', label: null, domain: [...history.map((m) => label(m.month)), ...ahead.map((f) => f.label)], padding: 0.3 },
    y: { label: null, grid: true, tickFormat: euroShort, ticks: 4 },
    color: { domain: ['Everyday', 'One-offs'], range: [t.series, t.series2] },
    marks: [
      Plot.gridY({ stroke: t.grid, strokeOpacity: 1, ticks: 4 }),
      Plot.barY(bars, { x: 'month', y: 'value', fill: 'kind', order: ['Everyday', 'One-offs'], insetTop: 1 }),
      Plot.ruleY([0], { stroke: t.axis }),
      Plot.ruleX(ahead, { x: 'label', y1: (f) => f.low / 100, y2: (f) => f.high / 100, stroke: t.series, strokeWidth: 2 }),
      Plot.tickY(ahead, { x: 'label', y: (f) => f.low / 100, stroke: t.series, strokeWidth: 2, inset: 12 }),
      Plot.tickY(ahead, { x: 'label', y: (f) => f.high / 100, stroke: t.series, strokeWidth: 2, inset: 12 }),
      Plot.dot(ahead, { x: 'label', y: (f) => f.expected / 100, r: 5, fill: t.surface, stroke: t.series, strokeWidth: 2 }),
      // One tooltip layer for past and forecast months, so only one shows at a time.
      Plot.tip(
        [
          ...history.map((m) => ({
            x: label(m.month),
            y: m.total / 100,
            title: `${monthLabel(m.month)}\nEveryday: ${formatEuro(m.everyday)}\nOne-offs: ${formatEuro(m.oneOff)}`,
          })),
          ...ahead.map((f) => ({
            x: f.label,
            y: f.high / 100,
            title: `${monthLabel(f.month)} (forecast)\nLikely ${formatEuro(f.low)} – ${formatEuro(f.high)}\nExpected ${formatEuro(f.expected)}`,
          })),
        ],
        Plot.pointerX({ x: 'x', y: 'y', title: 'title', fill: t.surface, stroke: t.grid }),
      ),
    ],
  })
}

/** Every payment as a dot on a log scale; the selected category is highlighted, the rest muted. */
export function paymentDotsChart(lines: Categorised[], selected: string | null, width: number, periodStart: string, periodEnd: string) {
  const { t, style } = baseStyle()
  const dots = lines.filter((l) => l.amount > 0)
  const isOn = (l: Categorised) => selected === null || l.category === selected
  // Draw highlighted dots last so they sit on top.
  const ordered = [...dots].sort((a, b) => Number(isOn(a)) - Number(isOn(b)))
  const start = dots.reduce((min, l) => (l.date < min ? l.date : min), periodStart)
  // Gridlines only at powers of ten; a log axis otherwise draws one per minor step.
  const maxEuros = Math.max(1, ...dots.map((l) => l.amount / 100))
  // Grid marks also widen the scale, so stop at the largest power of ten the data reaches.
  const decades = Array.from({ length: Math.floor(Math.log10(maxEuros)) + 1 }, (_, i) => 10 ** i)
  return Plot.plot({
    width,
    height: 260,
    marginLeft: 56,
    marginRight: 16,
    style,
    x: { type: 'utc', label: null, domain: [utcDate(start), utcDate(periodEnd)], ticks: width < 500 ? 4 : 7, tickFormat: (d: Date) => shortDate(d.toISOString().slice(0, 10)) },
    y: { type: 'log', label: null, ticks: decades, tickFormat: euroShort },
    marks: [
      Plot.gridY(decades, { stroke: t.grid, strokeOpacity: 1 }),
      Plot.dot(ordered, {
        x: (l) => utcDate(l.date),
        y: (l) => l.amount / 100,
        r: 5,
        fill: (l) => (isOn(l) ? t.series : t.muted),
        stroke: t.surface,
        strokeWidth: 2,
      }),
      Plot.tip(
        dots,
        Plot.pointer({
          x: (l) => utcDate(l.date),
          y: (l) => l.amount / 100,
          fill: t.surface,
          stroke: t.grid,
          title: (l) => `${l.merchant}\n${shortDate(l.date)} · ${l.category}\n${formatEuro(l.amount)}`,
        }),
      ),
    ],
  })
}
