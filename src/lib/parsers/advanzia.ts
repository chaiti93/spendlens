import { isGermanAmount, parseGermanAmount, parseGermanDate, type Cents } from '../money'
import type { TextItem } from '../pdf/extract'
import type { Statement, Transaction, TransactionKind } from '../statement'

/**
 * Parser for Advanzia Bank statements (Gebührenfrei Mastercard Gold).
 *
 * pdfjs yields positioned text runs. We group them into rows by page + y, then
 * split each row into columns using the x positions of the table header
 * ("Datum | Beschreibung | Ort | Betrag EUR").
 */

interface Row {
  page: number
  y: number
  items: TextItem[]
}

interface Columns {
  description: number
  place: number
  amount: number
}

const ROW_TOLERANCE = 2
const DEFAULT_COLUMNS: Columns = { description: 110, place: 395, amount: 460 }
const SUMMARY_LABELS = ['Kreditlimit', 'Verfügbar', 'Saldo', 'Mindestbetrag', 'Fällig am'] as const

export class StatementParseError extends Error {}

/** True if the text items look like an Advanzia statement. */
export function isAdvanzia(items: TextItem[]): boolean {
  return items.some((i) => /Advanzia Bank/.test(i.str)) && items.some((i) => i.str === 'ALTER SALDO')
}

export function groupRows(items: TextItem[]): Row[] {
  const sorted = [...items].sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x)
  const rows: Row[] = []
  for (const item of sorted) {
    const last = rows[rows.length - 1]
    if (last && last.page === item.page && Math.abs(last.y - item.y) <= ROW_TOLERANCE) {
      last.items.push(item)
    } else {
      rows.push({ page: item.page, y: item.y, items: [item] })
    }
  }
  for (const row of rows) row.items.sort((a, b) => a.x - b.x)
  return rows
}

function findColumns(rows: Row[]): Columns {
  for (const row of rows) {
    const x = (label: string) => row.items.find((i) => i.str.trim() === label)?.x
    const description = x('Beschreibung')
    const place = x('Ort')
    const amount = x('Betrag EUR')
    if (description !== undefined && place !== undefined && amount !== undefined) {
      // Amounts are right-aligned, so wide values start well left of the header.
      return { description: description - 5, place: place - 5, amount: place + 60 }
    }
  }
  return DEFAULT_COLUMNS
}

function splitRow(row: Row, cols: Columns) {
  const pick = (from: number, to: number) =>
    row.items
      .filter((i) => i.x >= from && i.x < to)
      .map((i) => i.str.trim())
      .join(' ')
      .trim()
  const last = row.items[row.items.length - 1]
  const amountText = last && last.x >= cols.amount && isGermanAmount(last.str) ? last.str : ''
  return {
    date: pick(-Infinity, cols.description),
    description: pick(cols.description, cols.place),
    place: pick(cols.place, amountText ? last.x : Infinity),
    amount: amountText ? parseGermanAmount(amountText) : null,
  }
}

function classify(description: string, amount: Cents): TransactionKind {
  const d = description.toUpperCase()
  if (/^EINZAHLUNG|^ZAHLUNG|ÜBERWEISUNG/.test(d)) return 'payment'
  if (/ZINS/.test(d)) return 'interest'
  if (/GEBÜHR|GEBUEHR|ENTGELT|AUSLANDSEINSATZ/.test(d)) return 'fee'
  if (amount < 0) return 'credit'
  return 'purchase'
}

function matchAll(items: TextItem[], re: RegExp): RegExpExecArray | null {
  for (const i of items) {
    const m = re.exec(i.str)
    if (m) return m
  }
  return null
}

function required<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new StatementParseError(`Could not find ${what}`)
  return value
}

/** Read the summary box: a row of labels with the values printed directly beneath. */
function readSummary(rows: Row[]): Map<string, string> {
  const out = new Map<string, string>()
  const labelIndex = rows.findIndex((r) => r.items.filter((i) => SUMMARY_LABELS.includes(i.str.trim() as never)).length >= 3)
  if (labelIndex < 0) return out
  const labels = rows[labelIndex]
  const values = rows[labelIndex + 1]
  if (!values || values.page !== labels.page) return out
  for (const label of labels.items) {
    const value = values.items.find((v) => Math.abs(v.x - label.x) <= 3)
    if (value) out.set(label.str.trim(), value.str.trim())
  }
  return out
}

export function parseAdvanzia(items: TextItem[]): Statement {
  const rows = groupRows(items)
  const cols = findColumns(rows)

  const period = required(matchAll(items, /Abrechnung vom (\d{2}\.\d{2}\.\d{4}) bis (\d{2}\.\d{2}\.\d{4})/), 'statement period')
  const statementDate = required(matchAll(items, /^Rechnung vom (\d{2}\.\d{2}\.\d{4})/), 'statement date')
  const header = matchAll(items, /^Rechnung (.+?) \(Kreditkartennummer: \**(\d{4})\)/)

  let openingBalance: Cents | null = null
  let closingBalance: Cents | null = null
  let minimumPayment: Cents | null = null
  let dueDate: string | null = null
  const transactions: Transaction[] = []
  const warnings: string[] = []

  for (const row of rows) {
    const cells = splitRow(row, cols)
    if (cells.description === 'ALTER SALDO') {
      openingBalance = cells.amount
      continue
    }
    if (cells.description === 'NEUER SALDO') {
      closingBalance = cells.amount
      continue
    }
    if (cells.description.startsWith('Mindestbetrag fällig am')) {
      minimumPayment = cells.amount
      dueDate = parseGermanDate(cells.description.replace('Mindestbetrag fällig am', ''))
      continue
    }
    const date = parseGermanDate(cells.date)
    if (!date) continue
    if (cells.amount === null) {
      warnings.push(`Page ${row.page}: dated line without an amount: ${row.items.map((i) => i.str).join(' ')}`)
      continue
    }
    transactions.push({
      date,
      description: cells.description,
      place: cells.place,
      amount: cells.amount,
      kind: classify(cells.description, cells.amount),
    })
  }

  const summary = readSummary(rows)
  const summaryAmount = (label: string) => {
    const text = summary.get(label)
    return text === undefined ? null : parseGermanAmount(text)
  }

  const cardLast4 = header?.[2] ?? '0000'
  const periodEnd = parseGermanDate(period[2])!
  return {
    id: `advanzia-${cardLast4}-${periodEnd}`,
    issuer: 'advanzia',
    product: header?.[1] ?? 'Advanzia Mastercard',
    cardLast4,
    statementDate: parseGermanDate(statementDate[1])!,
    periodStart: parseGermanDate(period[1])!,
    periodEnd,
    openingBalance: required(openingBalance, 'ALTER SALDO'),
    closingBalance: required(closingBalance, 'NEUER SALDO'),
    creditLimit: required(summaryAmount('Kreditlimit'), 'Kreditlimit'),
    available: required(summaryAmount('Verfügbar'), 'Verfügbar'),
    minimumPayment: required(minimumPayment ?? summaryAmount('Mindestbetrag'), 'Mindestbetrag'),
    dueDate: required(dueDate ?? parseGermanDate(summary.get('Fällig am') ?? ''), 'Fällig am'),
    summaryBalance: required(summaryAmount('Saldo'), 'Saldo'),
    transactions,
    warnings,
  }
}
