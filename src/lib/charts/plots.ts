import * as Plot from '@observablehq/plot'
import type { DayTotal } from '../analysis'
import type { Categorised } from '../categories'
import { formatEuro } from '../money'
import { chartTheme, euroShort, shortDate, utcDate } from './theme'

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
