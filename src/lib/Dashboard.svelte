<script lang="ts">
  import { analyseMonth, group } from './analysis'
  import { DEFAULT_CATEGORIES, UNCATEGORISED } from './categories'
  import CalendarHeatmap from './charts/CalendarHeatmap.svelte'
  import PlotChart from './charts/PlotChart.svelte'
  import { paymentDotsChart, runningTotalChart } from './charts/plots'
  import RankedBars from './charts/RankedBars.svelte'
  import { shortDate, utcDate } from './charts/theme'
  import { formatEuro } from './money'
  import type { Statement } from './statement'

  let {
    statements,
    overrides,
    onSetCategory,
  }: {
    statements: Statement[]
    overrides: ReadonlyMap<string, string>
    onSetCategory: (merchantKey: string, category: string) => void
  } = $props()

  let selectedId = $state<string | null>(null)
  let category = $state<string | null>(null)

  const statement = $derived(statements.find((s) => s.id === selectedId) ?? statements[0])
  const m = $derived(analyseMonth(statement, overrides))
  const monthName = (s: Statement) => utcDate(s.periodStart).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const periodDays = $derived((utcDate(m.periodEnd).getTime() - utcDate(m.periodStart).getTime()) / 86_400_000 + 1)

  const options = $derived([...new Set([...DEFAULT_CATEGORIES, ...overrides.values()])])
  const lines = $derived(category ? m.lines.filter((l) => l.category === category) : m.lines)
  const merchants = $derived(
    group(lines, (l) => l.merchantKey, (l) => l.merchant, (l) => l.amount)
      .slice(0, 8)
      .map((b) => ({ ...b, note: b.count > 1 ? `×${b.count}` : undefined })),
  )
  const places = $derived(group(lines.filter((l) => l.placeName), (l) => l.placeName, (l) => l.placeName, (l) => l.amount).slice(0, 8))
  const largestShare = $derived(m.largest && m.total > 0 ? Math.round((m.largest.amount / m.total) * 100) : 0)

  function toggleCategory(key: string) {
    category = category === key ? null : key
  }
</script>

<div class="filters">
  <label>
    <span class="sr">Month</span>
    <select
      value={statement.id}
      onchange={(e) => {
        selectedId = e.currentTarget.value
        category = null
      }}
    >
      {#each statements as s (s.id)}
        <option value={s.id}>{monthName(s)}</option>
      {/each}
    </select>
  </label>
  {#if category}
    <button class="chip" onclick={() => (category = null)}>{category} <span aria-hidden="true">×</span><span class="sr">clear filter</span></button>
  {/if}
</div>

<p class="lede">
  You spent <strong>{formatEuro(m.total)}</strong> across <strong>{m.purchaseCount}</strong> card payments
  between {shortDate(m.periodStart)} and {shortDate(m.periodEnd)}.
  {#if m.largest && largestShare >= 25}
    The largest, {m.largest.merchant}, was {formatEuro(m.largest.amount)}, {largestShare}% of the month.
  {/if}
</p>

<div class="tiles">
  <div class="tile"><span>Spent</span><strong>{formatEuro(m.total)}</strong></div>
  <div class="tile"><span>Purchases</span><strong>{m.purchaseCount}</strong></div>
  <div class="tile"><span>Per day</span><strong>{formatEuro(Math.round(m.total / periodDays))}</strong></div>
  <div class="tile">
    <span>Largest</span><strong>{m.largest ? formatEuro(m.largest.amount) : '–'}</strong>
    {#if m.largest}<small>{m.largest.merchant}</small>{/if}
  </div>
</div>

{#if m.uncategorised.length}
  <section class="card tosort">
    <h2>{m.uncategorised.length} merchant{m.uncategorised.length > 1 ? 's' : ''} to sort</h2>
    <p class="muted">Pick a category once and SpendLens remembers it for every payment there.</p>
    <ul>
      {#each m.uncategorised as u (u.key)}
        <li>
          <span class="who">{u.label}<small>{formatEuro(u.amount)}{u.count > 1 ? ` · ${u.count} payments` : ''}</small></span>
          <select aria-label={`Category for ${u.label}`} value="" onchange={(e) => onSetCategory(u.key, e.currentTarget.value)}>
            <option value="" disabled>Choose…</option>
            {#each options as c (c)}<option value={c}>{c}</option>{/each}
          </select>
        </li>
      {/each}
    </ul>
  </section>
{/if}

<section class="card">
  <h2>By category</h2>
  <p class="muted">Tap a category to highlight it in the charts below.</p>
  <RankedBars
    items={m.byCategory.map((b) => ({ ...b, note: `${Math.round(b.share * 100)}%` }))}
    selected={category}
    onSelect={toggleCategory}
  />
</section>

<section class="card">
  <h2>How the month built up</h2>
  <p class="muted">Running total of card spending, day by day.</p>
  <PlotChart label="Running total of spending through the month" render={(w) => runningTotalChart(m.days, w)} />
</section>

<section class="card">
  <h2>Daily spending</h2>
  <p class="muted">The stronger the blue, the more you spent that day.</p>
  <CalendarHeatmap days={m.days} />
</section>

<section class="card">
  <h2>Every payment{category ? ` · ${category} highlighted` : ''}</h2>
  <p class="muted">One dot per payment. Log scale, so small and large payments both show.</p>
  <PlotChart
    label="Every payment by date and amount"
    render={(w) => paymentDotsChart(m.lines, category, w, m.periodStart, m.periodEnd)}
  />
</section>

<div class="pair">
  <section class="card">
    <h2>Top merchants{category ? ` · ${category}` : ''}</h2>
    <RankedBars items={merchants} />
  </section>
  <section class="card">
    <h2>By place{category ? ` · ${category}` : ''}</h2>
    <p class="muted">Payments with a phone number or web address as place count as online.</p>
    <RankedBars items={places} emptyText="No places for this selection." />
  </section>
</div>

<section class="card">
  <h2>All payments{category ? ` · ${category}` : ''} <span class="muted">({lines.length})</span></h2>
  <p class="muted">Changing a category applies to every payment at that merchant.</p>
  <div class="table-wrap">
    <table>
      <thead>
        <tr><th>Date</th><th>Merchant and category</th><th class="num">Amount</th></tr>
      </thead>
      <tbody>
        {#each lines as l, i (i)}
          <tr>
            <td class="date">{shortDate(l.date)}</td>
            <td>
              {l.merchant}{#if l.placeName}<small>{l.placeName}</small>{/if}
              <select
                class:unsorted={l.category === UNCATEGORISED}
                aria-label={`Category for ${l.merchant}`}
                value={l.category}
                onchange={(e) => onSetCategory(l.merchantKey, e.currentTarget.value)}
              >
                {#if l.category === UNCATEGORISED}<option value={UNCATEGORISED} disabled>Choose…</option>{/if}
                {#each options as c (c)}<option value={c}>{c}</option>{/each}
              </select>
            </td>
            <td class="num amount">{formatEuro(l.amount)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</section>

<style>
  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
    margin: 1rem 0;
  }
  select {
    font: inherit;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 0.5rem 0.6rem;
    min-height: 44px;
    max-width: 100%;
  }
  .chip {
    border-radius: 999px;
    min-height: 36px;
    padding: 0.3rem 0.9rem;
  }
  .lede {
    font-size: 1.05rem;
    margin: 0 0 1rem;
  }
  .tiles {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 0.5rem;
  }
  @media (min-width: 640px) {
    .tiles {
      grid-template-columns: repeat(4, 1fr);
    }
    .pair {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.75rem;
    }
  }
  .tile {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 0.75rem;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .tile span {
    font-size: 0.8rem;
    color: var(--muted);
  }
  .tile strong {
    font-size: 1.35rem;
  }
  .tile small {
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 1rem;
    margin-top: 0.75rem;
    min-width: 0;
  }
  h2 {
    font-size: 1rem;
    margin: 0;
  }
  .card > p {
    margin: 0.15rem 0 0.75rem;
    font-size: 0.85rem;
  }
  .muted {
    color: var(--muted);
    font-weight: 400;
  }
  .tosort {
    border-left: 4px solid var(--warn);
  }
  .tosort ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.5rem;
  }
  .tosort li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
  }
  .who {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  small {
    display: block;
    font-size: 0.8rem;
    color: var(--muted);
  }
  .table-wrap {
    overflow-x: auto;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.875rem;
  }
  th {
    text-align: left;
    font-weight: 500;
    color: var(--muted);
    padding-bottom: 0.25rem;
  }
  td {
    border-top: 1px solid var(--border);
    padding: 0.35rem 0.5rem 0.35rem 0;
    vertical-align: middle;
  }
  td select {
    min-height: 36px;
    margin-top: 0.25rem;
    padding: 0.25rem 0.4rem;
    font-size: 0.85rem;
    max-width: 100%;
  }
  td {
    overflow-wrap: anywhere;
  }
  td.date,
  td.num {
    vertical-align: top;
  }
  select.unsorted {
    border-color: var(--warn);
  }
  .num {
    text-align: right;
  }
  .date {
    white-space: nowrap;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
  }
</style>
