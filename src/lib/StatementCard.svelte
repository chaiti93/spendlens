<script lang="ts">
  import type { CheckResult } from './checks'
  import { formatEuro } from './money'
  import type { Statement } from './statement'

  let {
    statement,
    checks,
    onDelete,
  }: { statement: Statement & { fileName: string }; checks: CheckResult[]; onDelete: () => void } = $props()

  const purchases = $derived(statement.transactions.filter((t) => t.kind === 'purchase'))
  const spent = $derived(purchases.reduce((a, t) => a + t.amount, 0))
  const problems = $derived(checks.filter((c) => c.severity === 'error' || c.severity === 'warning'))
  // A period like 4 Nov – 3 Dec is "November": name it after the month it starts in.
  const month = $derived(
    new Date(`${statement.periodStart}T00:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
  )
</script>

<article>
  <div class="head">
    <div>
      <h3>{month}</h3>
      <p class="muted">{statement.product} ·· {statement.cardLast4}<br />{statement.periodStart} – {statement.periodEnd}</p>
    </div>
    <span class="badge" class:bad={problems.length}>
      {problems.length ? `${problems.length} to check` : 'Adds up'}
    </span>
  </div>

  <dl>
    <div><dt>Spent</dt><dd class="amount">{formatEuro(spent)}</dd></div>
    <div><dt>Purchases</dt><dd>{purchases.length}</dd></div>
    <div><dt>New balance</dt><dd class="amount">{formatEuro(statement.closingBalance)}</dd></div>
    <div><dt>Due {statement.dueDate}</dt><dd class="amount">min. {formatEuro(statement.minimumPayment)}</dd></div>
  </dl>

  <details open={problems.length > 0}>
    <summary>Statement checks</summary>
    <table>
      <thead><tr><th>Check</th><th>Printed</th><th>Recomputed</th></tr></thead>
      <tbody>
        {#each checks as c (c.id)}
          <tr class={c.severity}>
            <td>
              <span class="dot" aria-label={c.severity}></span>{c.label}
              {#if c.detail}<div class="muted small">{c.detail}</div>{/if}
            </td>
            <td class="amount">{c.printed === undefined ? '' : formatEuro(c.printed)}</td>
            <td class="amount">{c.computed === undefined ? '' : formatEuro(c.computed)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </details>

  <div class="foot">
    <span class="muted small">{statement.fileName}</span>
    <button class="danger" onclick={onDelete}>Delete</button>
  </div>
</article>

<style>
  article {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 1rem;
    margin-bottom: 0.75rem;
  }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.75rem;
  }
  h3 {
    margin: 0;
    font-size: 1.1rem;
  }
  p {
    margin: 0.15rem 0 0;
    font-size: 0.875rem;
  }
  .muted {
    color: var(--muted);
  }
  .small {
    font-size: 0.8rem;
  }
  .badge {
    flex: none;
    font-size: 0.8rem;
    font-weight: 600;
    padding: 0.2rem 0.6rem;
    border-radius: 999px;
    color: var(--ok);
    border: 1px solid currentColor;
  }
  .badge.bad {
    color: var(--warn);
  }
  dl {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 0.75rem;
    margin: 1rem 0;
  }
  dt {
    font-size: 0.8rem;
    color: var(--muted);
  }
  dd {
    margin: 0;
    font-size: 1.1rem;
    font-weight: 600;
  }
  summary {
    cursor: pointer;
    font-weight: 600;
    min-height: 44px;
    display: flex;
    align-items: center;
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
  }
  th:not(:first-child),
  td:not(:first-child) {
    text-align: right;
    padding-left: 0.5rem;
  }
  td {
    padding: 0.4rem 0;
    border-top: 1px solid var(--border);
    vertical-align: top;
  }
  .dot {
    display: inline-block;
    width: 0.55rem;
    height: 0.55rem;
    border-radius: 50%;
    margin-right: 0.4rem;
    background: var(--ok);
  }
  tr.warning .dot {
    background: var(--warn);
  }
  tr.error .dot {
    background: var(--error);
  }
  tr.info .dot {
    background: var(--info);
  }
  .foot {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    margin-top: 0.75rem;
  }
  .foot span {
    overflow-wrap: anywhere;
  }
</style>
