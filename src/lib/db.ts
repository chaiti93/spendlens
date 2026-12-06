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

export class SpendLensDB extends Dexie {
  statements!: EntityTable<StoredStatement, 'id'>
  transactions!: EntityTable<StoredTransaction, 'id'>

  constructor(name = 'spendlens') {
    super(name)
    this.version(1).stores({
      statements: 'id, periodEnd, cardLast4',
      transactions: 'id, statementId, date',
    })
  }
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
  await db.transaction('rw', db.statements, db.transactions, async () => {
    await db.transactions.where('statementId').equals(id).delete()
    await db.statements.delete(id)
  })
}

export async function deleteAll(db: SpendLensDB): Promise<void> {
  await db.transaction('rw', db.statements, db.transactions, async () => {
    await db.transactions.clear()
    await db.statements.clear()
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
