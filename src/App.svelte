<script lang="ts">
  import { onMount } from 'svelte'
  import { exportBackup, importBackup } from './lib/backup'
  import { checkSeries, checkStatement, type CheckResult } from './lib/checks'
  import {
    deleteAll,
    deleteStatement,
    loadAllStatements,
    loadOneOffs,
    loadOverrides,
    requestPersistentStorage,
    setOneOff,
    setOverride,
    SpendLensDB,
  } from './lib/db'
  import { formatEuro } from './lib/money'
  import StatementCard from './lib/StatementCard.svelte'

  const db = new SpendLensDB()

  type Loaded = Awaited<ReturnType<typeof loadAllStatements>>[number]
  let statements = $state<Loaded[]>([])
  let overrides = $state(new Map<string, string>())
  let oneOffs = $state(new Map<string, boolean>())
  let view = $state<'month' | 'trends' | 'statements'>('month')
  let busy = $state(false)
  let messages = $state<{ kind: 'ok' | 'error'; text: string }[]>([])
  let pdfInput: HTMLInputElement
  let backupInput = $state<HTMLInputElement>()

  const seriesIssues = $derived(checkSeries(statements).filter((r) => r.severity !== 'ok'))
  const issueCount = (checks: CheckResult[]) => checks.filter((c) => c.severity === 'error' || c.severity === 'warning').length
  const issueTotal = $derived(
    statements.reduce((n, s) => n + issueCount(checkStatement(s)), 0) +
      seriesIssues.filter((r) => r.severity === 'error' || r.severity === 'warning').length,
  )

  async function refresh() {
    ;[statements, overrides, oneOffs] = await Promise.all([loadAllStatements(db), loadOverrides(db), loadOneOffs(db)])
  }

  async function markOneOff(ref: string, oneOff: boolean) {
    await setOneOff(db, ref, oneOff)
    oneOffs = await loadOneOffs(db)
  }

  async function setCategory(merchantKey: string, category: string) {
    if (!category) return
    await setOverride(db, merchantKey, category)
    overrides = await loadOverrides(db)
  }

  onMount(refresh)

  async function run(task: () => Promise<void>) {
    busy = true
    messages = []
    try {
      await task()
    } catch (e) {
      messages.push({ kind: 'error', text: e instanceof Error ? e.message : String(e) })
    } finally {
      busy = false
      await refresh()
    }
  }

  function onPdfs(event: Event) {
    const files = [...((event.target as HTMLInputElement).files ?? [])]
    pdfInput.value = ''
    run(async () => {
      if (!statements.length) await requestPersistentStorage()
      const { importPdf } = await import('./lib/importPdfBrowser')
      for (const file of files) {
        try {
          const result = await importPdf(db, new Uint8Array(await file.arrayBuffer()), file.name)
          const issues = issueCount(result.checks)
          const s = result.statement
          messages.push({
            kind: 'ok',
            text:
              `${file.name}: ${s.periodStart} – ${s.periodEnd}, ${s.transactions.length} lines, new balance ${formatEuro(s.closingBalance)}` +
              (result.replaced ? ' (replaced earlier import)' : '') +
              (issues ? `, ${issues} check(s) need a look` : ', all checks pass'),
          })
        } catch (e) {
          messages.push({ kind: 'error', text: `${file.name}: ${e instanceof Error ? e.message : String(e)}` })
        }
      }
    })
  }

  function onBackupFile(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0]
    if (backupInput) backupInput.value = ''
    if (!file) return
    run(async () => {
      let data: unknown
      try {
        data = JSON.parse(await file.text())
      } catch {
        throw new Error(`${file.name} is not a JSON file.`)
      }
      const { added, replaced } = await importBackup(db, data)
      messages.push({ kind: 'ok', text: `Restored ${added + replaced} statement(s): ${added} new, ${replaced} replaced.` })
    })
  }

  function downloadBackup() {
    run(async () => {
      const backup = await exportBackup(db)
      const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `spendlens-backup-${backup.exportedAt.slice(0, 10)}.json`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      messages.push({ kind: 'ok', text: `Backup with ${backup.statements.length} statement(s) saved to your downloads.` })
    })
  }

  function removeAll() {
    if (!confirm('Delete every stored statement from this device? This cannot be undone unless you have a backup.')) return
    run(async () => {
      await deleteAll(db)
      messages.push({ kind: 'ok', text: 'All statements deleted from this device.' })
    })
  }

  function removeOne(id: string, label: string) {
    if (!confirm(`Delete the statement ${label} from this device?`)) return
    run(() => deleteStatement(db, id))
  }
</script>

<main>
  <header>
    <h1>SpendLens</h1>
    <p class="muted">Your statements are read and stored only on this device. Nothing is uploaded.</p>
  </header>

  <section class="actions">
    <button class="primary" disabled={busy} onclick={() => pdfInput.click()}>
      {busy ? 'Working…' : 'Import statement PDF'}
    </button>
    <input bind:this={pdfInput} type="file" accept="application/pdf,.pdf" multiple hidden onchange={onPdfs} />
  </section>

  {#if messages.length}
    <ul class="messages" aria-live="polite">
      {#each messages as m, i (i)}
        <li class={m.kind}>{m.text}</li>
      {/each}
    </ul>
  {/if}

  {#if statements.length}
    <nav aria-label="Views">
      <button aria-pressed={view === 'month'} onclick={() => (view = 'month')}>Month</button>
      <button aria-pressed={view === 'trends'} onclick={() => (view = 'trends')}>Trends</button>
      <button aria-pressed={view === 'statements'} onclick={() => (view = 'statements')}>
        Statements{issueTotal ? ` · ${issueTotal}` : ''}
      </button>
    </nav>
  {/if}

  {#if view === 'month' && statements.length}
    {#await import('./lib/Dashboard.svelte') then { default: Dashboard }}
      <Dashboard {statements} {overrides} onSetCategory={setCategory} />
    {/await}
  {:else if view === 'trends' && statements.length}
    {#await import('./lib/Trends.svelte') then { default: Trends }}
      <Trends {statements} {overrides} {oneOffs} onSetOneOff={markOneOff} />
    {/await}
  {:else}
  {#if seriesIssues.length}
    <section class="series">
      <h2>Across statements</h2>
      <ul>
        {#each seriesIssues as issue (issue.id)}
          <li class={issue.severity}>
            <strong>{issue.label}</strong>
            {#if issue.detail}<span class="muted"> · {issue.detail}</span>{/if}
            {#if issue.printed !== undefined && issue.computed !== undefined}
              <span class="muted"> · opening {formatEuro(issue.printed)}, previous closing {formatEuro(issue.computed)}</span>
            {/if}
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  <section>
    <h2>Statements <span class="muted">({statements.length})</span></h2>
    {#if !statements.length}
      <p class="muted">No statements yet. Import a monthly statement PDF from your card provider to begin.</p>
    {/if}
    {#each statements as s (s.id)}
      <StatementCard statement={s} checks={checkStatement(s)} onDelete={() => removeOne(s.id, `${s.periodStart} – ${s.periodEnd}`)} />
    {/each}
  </section>

  <section class="data">
    <h2>Your data</h2>
    <div class="row">
      <button disabled={busy || !statements.length} onclick={downloadBackup}>Export backup</button>
      <button disabled={busy} onclick={() => backupInput?.click()}>Restore backup</button>
      <input bind:this={backupInput} type="file" accept="application/json,.json" hidden onchange={onBackupFile} />
      <button class="danger" disabled={busy || !statements.length} onclick={removeAll}>Delete all</button>
    </div>
    <p class="muted small">The backup is one JSON file with all statements, transactions and your merchant categories. Keep it somewhere private.</p>
  </section>
  {/if}
</main>

<style>
  main {
    max-width: 44rem;
    margin: 0 auto;
    padding: 1.25rem 1rem 3rem;
  }
  h1 {
    margin: 0;
    font-size: 1.75rem;
  }
  h2 {
    font-size: 1.1rem;
    margin: 2rem 0 0.75rem;
  }
  header p {
    margin: 0.25rem 0 0;
  }
  .muted {
    color: var(--muted);
  }
  .small {
    font-size: 0.875rem;
  }
  .actions {
    margin-top: 1.5rem;
  }
  .actions button {
    width: 100%;
  }
  nav {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 4px;
    margin-top: 1rem;
    padding: 4px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
  }
  nav button {
    border: 0;
    background: none;
    min-height: 40px;
    padding: 0.4rem;
  }
  nav button[aria-pressed='true'] {
    background: var(--bg);
    font-weight: 600;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .messages {
    margin-top: 1rem;
    display: grid;
    gap: 0.5rem;
  }
  .messages li,
  .series li {
    padding: 0.6rem 0.8rem;
    border-radius: 10px;
    background: var(--surface);
    border-left: 4px solid var(--info);
    overflow-wrap: anywhere;
  }
  .messages li.ok {
    border-left-color: var(--ok);
  }
  .messages li.error,
  .series li.error {
    border-left-color: var(--error);
  }
  .series li.warning {
    border-left-color: var(--warn);
  }
  .series ul {
    display: grid;
    gap: 0.5rem;
  }
</style>
