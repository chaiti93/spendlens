import type { Cents } from './money'
import type { Statement } from './statement'

export type Severity = 'ok' | 'info' | 'warning' | 'error'

export interface CheckResult {
  id: string
  label: string
  severity: Severity
  /** Figure printed on the statement, when the check compares amounts */
  printed?: Cents
  /** Figure recomputed from the transaction lines */
  computed?: Cents
  detail?: string
}

const sum = (xs: Cents[]) => xs.reduce((a, b) => a + b, 0)

function compare(id: string, label: string, printed: Cents, computed: Cents, detail?: string): CheckResult {
  return { id, label, printed, computed, severity: printed === computed ? 'ok' : 'error', detail }
}

/** Advanzia asks for at least this much, unless the balance itself is smaller. */
export const MINIMUM_FLOOR: Cents = 3000

/** Minimum payment: 3% of the new balance rounded up to the next cent, but at least €30 (or the whole balance if less). */
export function expectedMinimum(balance: Cents): Cents {
  if (balance <= 0) return 0
  return Math.min(balance, Math.max(MINIMUM_FLOOR, Math.ceil((balance * 3) / 100)))
}

/** Checks that only need one statement. */
export function checkStatement(s: Statement): CheckResult[] {
  const results: CheckResult[] = []
  const tx = s.transactions

  results.push(
    compare(
      'balance',
      'New balance (old − payments + purchases)',
      s.closingBalance,
      s.openingBalance + sum(tx.map((t) => t.amount)),
    ),
  )
  results.push(compare('summary-balance', 'Balance in summary box matches NEUER SALDO', s.summaryBalance, s.closingBalance))
  results.push(compare('available', 'Available credit (limit − balance)', s.available, s.creditLimit - s.closingBalance))
  results.push(compare('minimum', 'Minimum payment (3% of balance, at least €30)', s.minimumPayment, expectedMinimum(s.closingBalance)))

  const paid = -sum(tx.filter((t) => t.kind === 'payment').map((t) => t.amount))
  results.push({
    id: 'previous-paid',
    label: 'Previous balance paid in full',
    printed: s.openingBalance,
    computed: paid,
    severity: paid >= s.openingBalance ? 'ok' : 'warning',
    detail: paid >= s.openingBalance ? undefined : 'Interest may be charged on the unpaid part.',
  })

  const charges = tx.filter((t) => t.kind === 'fee' || t.kind === 'interest')
  results.push({
    id: 'fees',
    label: 'Interest and card fees',
    computed: sum(charges.map((t) => t.amount)),
    severity: charges.length ? 'warning' : 'ok',
    detail: charges.length ? charges.map((t) => `${t.date} ${t.description}`).join('; ') : undefined,
  })

  const early = tx.filter((t) => t.date < s.periodStart || t.date > s.periodEnd)
  if (early.length) {
    results.push({
      id: 'outside-period',
      label: 'Payments dated outside the statement period',
      severity: 'info',
      detail: `${early.length} line(s) dated outside ${s.periodStart}…${s.periodEnd}; usually bookings that arrived after the last statement closed.`,
    })
  }

  if (s.warnings.length) {
    results.push({ id: 'unparsed', label: 'Lines the parser could not read', severity: 'warning', detail: s.warnings.join('\n') })
  }
  return results
}

const nextDay = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

/** Checks across all stored statements of one card: duplicates, gaps and balance continuity. */
export function checkSeries(statements: Statement[]): CheckResult[] {
  const results: CheckResult[] = []
  const seen = new Set<string>()
  const unique: Statement[] = []
  for (const s of statements) {
    if (seen.has(s.id)) {
      results.push({ id: `duplicate:${s.id}`, label: 'Statement imported twice', severity: 'warning', detail: `${s.periodStart}…${s.periodEnd}` })
    } else {
      seen.add(s.id)
      unique.push(s)
    }
  }
  unique.sort((a, b) => a.periodStart.localeCompare(b.periodStart))
  for (let i = 1; i < unique.length; i++) {
    const prev = unique[i - 1]
    const cur = unique[i]
    if (cur.periodStart !== nextDay(prev.periodEnd)) {
      results.push({
        id: `gap:${prev.periodEnd}`,
        label: 'Missing statement',
        severity: 'warning',
        detail: `Nothing stored between ${prev.periodEnd} and ${cur.periodStart}.`,
      })
    } else {
      results.push(compare(`continuity:${cur.periodStart}`, `Opening balance equals previous closing (${cur.periodStart})`, cur.openingBalance, prev.closingBalance))
    }
  }
  return results
}
