import Dexie, { type EntityTable } from 'dexie'
import type { Statement, Transaction } from './statement'

/** A statement as stored: header fields only, transactions live in their own table. */
export interface StoredStatement extends Omit<Statement, 'transactions'> {
  importedAt: string
  fileName: string
}

export interface StoredTransaction extends Transaction {
  /** `${statementId}#${seq}` */
  id: string
  statementId: string
  /** Position on the statement, so order survives storage */
  seq: number
}

/** The user's own category for a merchant; always wins over the built-in rules. */
export interface CategoryOverride {
  merchantKey: string
  category: string
  updatedAt: string
}

/** The user's answer to "is this payment a one-off?", where it differs from the automatic guess. */
export interface OneOffChoice {
  /** Spending line ref: `${statementId}#${position}` */
  ref: string
  oneOff: boolean
}

export class SpendLensDB extends Dexie {
  statements!: EntityTable<StoredStatement, 'id'>
  transactions!: EntityTable<StoredTransaction, 'id'>
  overrides!: EntityTable<CategoryOverride, 'merchantKey'>
  oneOffs!: EntityTable<OneOffChoice, 'ref'>

  constructor(name = 'spendlens') {
    super(name)
    this.version(1).stores({
      statements: 'id, periodEnd, cardLast4',
      transactions: 'id, statementId, date',
    })
    this.version(2).stores({
      overrides: 'merchantKey, category',
    })
    this.version(3).stores({
      oneOffs: 'ref',
    })
  }
}

export async function loadOneOffs(db: SpendLensDB): Promise<Map<string, boolean>> {
  const rows = await db.oneOffs.toArray()
  return new Map(rows.map((r) => [r.ref, r.oneOff]))
}

export async function setOneOff(db: SpendLensDB, ref: string, oneOff: boolean): Promise<void> {
  await db.oneOffs.put({ ref, oneOff })
}

export async function loadOverrides(db: SpendLensDB): Promise<Map<string, string>> {
  const rows = await db.overrides.toArray()
  return new Map(rows.map((r) => [r.merchantKey, r.category]))
}

/** Remember a category for every payment to this merchant, past and future. */
export async function setOverride(db: SpendLensDB, merchantKey: string, category: string): Promise<void> {
  await db.overrides.put({ merchantKey, category, updatedAt: new Date().toISOString() })
}

export async function clearOverride(db: SpendLensDB, merchantKey: string): Promise<void> {
  await db.overrides.delete(merchantKey)
}

export interface SaveResult {
  replaced: boolean
}

/** Store a statement, replacing any earlier import of the same statement. */
export async function saveStatement(
  db: SpendLensDB,
  statement: Statement,
  meta: { fileName: string; importedAt?: string },
): Promise<SaveResult> {
  const { transactions, ...header } = statement
  return db.transaction('rw', db.statements, db.transactions, async () => {
    const replaced = (await db.statements.get(statement.id)) !== undefined
    await db.transactions.where('statementId').equals(statement.id).delete()
    await db.statements.put({ ...header, fileName: meta.fileName, importedAt: meta.importedAt ?? new Date().toISOString() })
    await db.transactions.bulkAdd(
      transactions.map((t, seq) => ({ ...t, id: `${statement.id}#${seq}`, statementId: statement.id, seq })),
    )
    return { replaced }
  })
}

/** Stored statements, newest period first, without their transactions. */
export function listStatements(db: SpendLensDB): Promise<StoredStatement[]> {
  return db.statements.orderBy('periodEnd').reverse().toArray()
}

const stripStored = ({ id: _id, statementId: _s, seq: _q, ...t }: StoredTransaction): Transaction => t

/** A stored statement with its transactions, in the shape the parser produced. */
export async function loadStatement(db: SpendLensDB, id: string): Promise<(Statement & { importedAt: string; fileName: string }) | undefined> {
  const header = await db.statements.get(id)
  if (!header) return undefined
  const rows = await db.transactions.where('statementId').equals(id).sortBy('seq')
  return { ...header, transactions: rows.map(stripStored) }
}

export async function loadAllStatements(db: SpendLensDB) {
  const headers = await listStatements(db)
  return Promise.all(headers.map((h) => loadStatement(db, h.id))).then((all) => all.filter((s) => s !== undefined))
}

export async function deleteStatement(db: SpendLensDB, id: string): Promise<void> {
  await db.transaction('rw', db.statements, db.transactions, db.oneOffs, async () => {
    await db.transactions.where('statementId').equals(id).delete()
    await db.oneOffs.filter((o) => o.ref.startsWith(`${id}#`)).delete()
    await db.statements.delete(id)
  })
}

export async function deleteAll(db: SpendLensDB): Promise<void> {
  await db.transaction('rw', [db.statements, db.transactions, db.overrides, db.oneOffs], async () => {
    await db.transactions.clear()
    await db.statements.clear()
    await db.overrides.clear()
    await db.oneOffs.clear()
  })
}

/** Ask the browser not to evict our data under storage pressure. Best effort. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}
