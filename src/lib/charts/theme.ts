/** Read chart colours from the CSS tokens, so SVG charts follow light/dark mode. */
export function chartTheme() {
  const css = getComputedStyle(document.documentElement)
  const v = (name: string) => css.getPropertyValue(name).trim()
  return {
    series: v('--series-1'),
    series2: v('--series-2'),
    muted: v('--mark-muted'),
    grid: v('--grid'),
    axis: v('--axis'),
    text: v('--text'),
    surface: v('--surface'),
  }
}

// Same German number format as formatEuro, so axes match the amounts printed elsewhere.
export const euroShort = (euros: number) =>
  euros.toLocaleString('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })

/** ISO date -> Date at UTC midnight (Plot's utc scale). */
export const utcDate = (iso: string) => new Date(`${iso}T00:00:00Z`)

/** "2026-11" -> "Nov 2026" (or "Nov" with short = true) */
export const monthLabel = (month: string, short = false) =>
  utcDate(`${month}-01`).toLocaleDateString(undefined, { month: short ? 'short' : 'long', year: short ? undefined : 'numeric', timeZone: 'UTC' })

export const shortDate = (iso: string) =>
  utcDate(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' })
