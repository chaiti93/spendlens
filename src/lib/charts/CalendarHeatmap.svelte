<script lang="ts">
  import type { DayTotal } from '../analysis'
  import { formatEuro } from '../money'
  import { utcDate } from './theme'

  // Daily spend as a Monday-first calendar. Colour is a one-hue ramp on a log scale,
  // so a €2 coffee day and a €1,000 flight day both stay readable.
  let { days }: { days: DayTotal[] } = $props()

  const STEPS = 7
  const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

  const positive = $derived(days.filter((d) => d.amount > 0).map((d) => d.amount))
  const lo = $derived(Math.log(Math.max(1, Math.min(...positive))))
  const hi = $derived(Math.log(Math.max(2, ...positive)))

  function step(amount: number): number {
    if (amount <= 0) return 0
    if (hi === lo) return STEPS
    return 1 + Math.min(STEPS - 1, Math.floor(((Math.log(amount) - lo) / (hi - lo)) * STEPS))
  }

  // Pad the start so the first day lands under its weekday.
  const offset = $derived(days.length ? (utcDate(days[0].date).getUTCDay() + 6) % 7 : 0)
  const legend = $derived(
    Array.from({ length: STEPS }, (_, i) => Math.round(Math.exp(lo + ((hi - lo) * i) / STEPS) / 100)),
  )
</script>

<div class="calendar" role="grid" aria-label="Daily spending calendar">
  {#each WEEKDAYS as w (w)}
    <div class="weekday" role="columnheader">{w}</div>
  {/each}
  {#each Array(offset) as _, i (i)}
    <div></div>
  {/each}
  {#each days as d (d.date)}
    {@const s = step(d.amount)}
    {@const date = utcDate(d.date)}
    <div
      class="day"
      role="gridcell"
      style:background={s ? `var(--seq-${s})` : 'var(--empty-cell)'}
      style:color={s ? `var(--seq-ink-${s})` : 'var(--text)'}
      title={`${date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}: ${d.count ? `${formatEuro(d.amount)} in ${d.count} payment(s)` : 'no spending'}`}
    >
      <span class="num">{date.getUTCDate()}</span>
      {#if d.amount > 0}<span class="amt">€{Math.round(d.amount / 100)}</span>{/if}
    </div>
  {/each}
</div>

<div class="legend" aria-hidden="true">
  <span>Less</span>
  {#each legend as _, i (i)}
    <span class="swatch" style:background={`var(--seq-${i + 1})`}></span>
  {/each}
  <span>More (log scale)</span>
</div>

<style>
  .calendar {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 3px;
  }
  .weekday {
    font-size: 0.75rem;
    color: var(--muted);
    text-align: center;
  }
  .day {
    aspect-ratio: 1;
    min-height: 38px;
    border-radius: 6px;
    padding: 3px 4px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    overflow: hidden;
  }
  .num {
    font-size: 0.7rem;
    opacity: 0.8;
  }
  .amt {
    font-size: 0.72rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .legend {
    display: flex;
    align-items: center;
    gap: 3px;
    margin-top: 0.5rem;
    font-size: 0.75rem;
    color: var(--muted);
  }
  .legend span:first-child {
    margin-right: 4px;
  }
  .legend span:last-child {
    margin-left: 4px;
  }
  .swatch {
    width: 14px;
    height: 10px;
    border-radius: 2px;
  }
</style>
