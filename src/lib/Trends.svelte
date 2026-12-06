<script lang="ts">
  import { ONE_OFF_MIN } from './analysis'
  import PlotChart from './charts/PlotChart.svelte'
  import { monthlyTrendChart } from './charts/plots'
  import { monthLabel, shortDate } from './charts/theme'
  import { forecast } from './forecast'
  import { formatEuro } from './money'
  import type { Statement } from './statement'
  import { categoryOrder, findRecurring, monthlyHistory, unusualCategories } from './trends'

  let {
    statements,
    overrides,
    oneOffs,
    onSetOneOff,
  }: {
    statements: Statement[]
    overrides: ReadonlyMap<string, string>
    oneOffs: ReadonlyMap<string, boolean>
    onSetOneOff: (ref: string, oneOff: boolean) => void
  } = $props()

  const history = $derived(monthlyHistory(statements, overrides, oneOffs))
  const f = $derived(forecast(history))
  const latest = $derived(history[history.length - 1])
  const shown = $derived(history.slice(-6))
  const categories = $derived(categoryOrder(shown))
  const recurring = $derived(findRecurring(history))
  const unusual = $derived(unusualCategories(history))
  // One-offs plus large-ish everyday payments that could be marked as one-offs.
  const oneOffLines = $derived(
    history
      .flatMap((m) => m.lines.filter((l) => l.oneOff || (l.kind === 'purchase' && l.amount >= ONE_OFF_MIN / 2)))
      .sort((a, b) => b.date.localeCompare(a.date)),
  )
  const lastMonthByCategory = $derived(latest?.byCategory ?? new Map())
  const pct = (x: number) => `${x > 0 ? '+' : ''}${Math.round(x * 100)}%`
</script>

{#if f && latest}
  {@const next = f.months[0]}
  <section class="card headline">
    <h2>Forecast for {monthLabel(next.month)}</h2>
    <p class="big">{formatEuro(next.low)} – {formatEuro(next.high)}</p>
    <p>
      Likely everyday spending (80% range), around <strong>{formatEuro(next.expected)}</strong>.
      {#if f.oneOffAverage > 0}
        One-offs like flights come on top: so far they averaged {formatEuro(f.oneOffAverage)} a month.
      {/if}
    </p>
    <p class="muted small">
      Based on {f.basedOn} month{f.basedOn === 1 ? '' : 's'}, recent months weighted more.
      {#if f.backtest.checked}
        Checked against your history: {f.backtest.inside} of {f.backtest.checked} past month{f.backtest.checked === 1 ? '' : 's'} fell inside the predicted range.
      {/if}
      {#if history.length < 6}
        With few months the range is wide; it narrows as you import more statements.
      {/if}
      {#if history.length < 12}
        Seasonal patterns (such as December) are added once 12 months are stored.
      {/if}
    </p>
  </section>

  <section class="card">
    <h2>Spending by month</h2>
    <div class="legend">
      <span><i class="sw everyday"></i>Everyday</span>
      <span><i class="sw oneoff"></i>One-offs</span>
      <span><i class="sw range"></i>Forecast, everyday (80% range)</span>
    </div>
    <PlotChart label="Monthly spending with forecast" render={(w) => monthlyTrendChart(history, f.months, w)} />
  </section>

  {#if unusual.length}
    <section class="card attention">
      <h2>Higher than usual in {monthLabel(latest.month)}</h2>
      <ul class="plain">
        {#each unusual as u (u.category)}
          <li><strong>{u.category}</strong>: {formatEuro(u.amount)}, usually about {formatEuro(u.usual)}</li>
        {/each}
      </ul>
    </section>
  {/if}

  <section class="card">
    <h2>Categories by month</h2>
    <p class="muted">Everyday spending; one-offs are left out.</p>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Category</th>
            {#each shown as m (m.month)}<th class="num">{monthLabel(m.month, true)}</th>{/each}
            <th class="num">Next</th>
          </tr>
        </thead>
        <tbody>
          {#each categories as c (c)}
            <tr>
              <td>{c}</td>
              {#each shown as m (m.month)}
                <td class="num amount">{formatEuro(m.byCategory.get(c) ?? 0)}</td>
              {/each}
              <td class="num amount muted">{formatEuro(f.byCategory.find((b) => b.category === c)?.expected ?? 0)}</td>
            </tr>
          {/each}
          <tr class="total">
            <td>Everyday total</td>
            {#each shown as m (m.month)}<td class="num amount">{formatEuro(m.everyday)}</td>{/each}
            <td class="num amount muted">{formatEuro(next.expected)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>

  <section class="card">
    <h2>Recurring payments</h2>
    <p class="muted">Charged in several months at about the same amount.</p>
    {#if recurring.length}
      <ul class="plain rows">
        {#each recurring as r (r.merchantKey)}
          <li>
            <span>{r.merchant}<small>{r.category} · {r.months.length} months</small></span>
            <span class="num">
              {formatEuro(r.latest)}
              {#if Math.abs(r.change) >= 0.02}
                <small class:up={r.change > 0}>{r.change > 0 ? '▲' : '▼'} {pct(r.change)} vs {formatEuro(r.previous)}</small>
              {/if}
            </span>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="muted">None found yet. They show up once a charge repeats in two or more months.</p>
    {/if}
  </section>

  <section class="card">
    <h2>One-offs</h2>
    <p class="muted">
      Payments of {formatEuro(ONE_OFF_MIN)} or more count as one-offs and stay out of the forecast.
      Tick or untick to change that for a payment; larger everyday payments are listed too.
    </p>
    {#if oneOffLines.length}
      <ul class="plain rows">
        {#each oneOffLines as l (l.ref)}
          <li>
            <label class="check">
              <input type="checkbox" checked={l.oneOff} onchange={(e) => onSetOneOff(l.ref, e.currentTarget.checked)} />
              <span>{l.merchant}<small>{shortDate(l.date)} · {l.category}</small></span>
            </label>
            <span class="num amount">{formatEuro(l.amount)}</span>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="muted">No large payments yet.</p>
    {/if}
  </section>

  <section class="card">
    <h2>Next month by category</h2>
    <ul class="plain rows">
      {#each f.byCategory as c (c.category)}
        {@const last = lastMonthByCategory.get(c.category) ?? 0}
        <li>
          <span>{c.category}<small>{monthLabel(latest.month, true)}: {formatEuro(last)}</small></span>
          <span class="num amount">{formatEuro(c.expected)}</span>
        </li>
      {/each}
    </ul>
  </section>
{/if}

<style>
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
    font-size: 0.875rem;
  }
  .headline {
    margin-top: 1rem;
  }
  .big {
    font-size: 1.75rem;
    font-weight: 700;
    margin: 0.25rem 0 !important;
  }
  .muted {
    color: var(--muted);
  }
  .small {
    font-size: 0.8rem !important;
  }
  .attention {
    border-left: 4px solid var(--warn);
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 1rem;
    margin: 0.4rem 0 0.5rem;
    font-size: 0.8rem;
    color: var(--muted);
  }
  .legend span {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }
  .sw {
    display: inline-block;
    width: 12px;
    height: 12px;
    border-radius: 3px;
  }
  .sw.everyday {
    background: var(--series-1);
  }
  .sw.oneoff {
    background: var(--series-2);
  }
  .sw.range {
    width: 2px;
    height: 14px;
    border-radius: 0;
    background: var(--series-1);
  }
  .plain {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .rows li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    padding: 0.45rem 0;
    border-top: 1px solid var(--border);
  }
  .rows li:first-child {
    border-top: 0;
  }
  .rows span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  small {
    display: block;
    font-size: 0.8rem;
    color: var(--muted);
  }
  small.up {
    color: var(--warn);
  }
  .check {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    min-height: 44px;
    cursor: pointer;
  }
  .check input {
    width: 20px;
    height: 20px;
    flex: none;
  }
  .num {
    text-align: right;
  }
  .table-wrap {
    overflow-x: auto;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.85rem;
  }
  th {
    text-align: left;
    font-weight: 500;
    color: var(--muted);
    white-space: nowrap;
  }
  th.num {
    text-align: right;
  }
  td {
    border-top: 1px solid var(--border);
    padding: 0.35rem 0 0.35rem 0.6rem;
    white-space: nowrap;
  }
  td:first-child {
    padding-left: 0;
    white-space: normal;
  }
  tr.total td {
    font-weight: 600;
  }
</style>
