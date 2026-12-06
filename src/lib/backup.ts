import { loadAllStatements, saveStatement, type CategoryOverride, type SpendLensDB } from './db'
import type { Statement } from './statement'

/** v1: statements only. v2: adds the user's merchant categories. */
export const BACKUP_VERSION = 2

export interface BackupStatement extends Statement {
  importedAt: string
  fileName: string
}

export interface Backup {
  app: 'spendlens'
  version: typeof BACKUP_VERSION
  exportedAt: string
  statements: BackupStatement[]
  overrides: CategoryOverride[]
}

export class BackupError extends Error {}

export async function exportBackup(db: SpendLensDB): Promise<Backup> {
  return {
    app: 'spendlens',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    statements: await loadAllStatements(db),
    overrides: await db.overrides.toArray(),
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

/** Check a parsed JSON value looks like a SpendLens backup before touching the database. */
export function validateBackup(data: unknown): Backup {
  if (!isObject(data) || data.app !== 'spendlens') throw new BackupError('Not a SpendLens backup file.')
  if (data.version !== 1 && data.version !== BACKUP_VERSION) throw new BackupError(`Unsupported backup version ${String(data.version)}.`)
  if (!Array.isArray(data.statements)) throw new BackupError('Backup has no statements list.')
  data.statements.forEach((s, i) => {
    const ok =
      isObject(s) &&
      typeof s.id === 'string' &&
      typeof s.periodStart === 'string' &&
      typeof s.periodEnd === 'string' &&
      typeof s.closingBalance === 'number' &&
      Array.isArray(s.transactions) &&
      s.transactions.every((t) => isObject(t) && typeof t.date === 'string' && typeof t.amount === 'number')
    if (!ok) throw new BackupError(`Statement ${i + 1} in the backup is incomplete.`)
  })
  const overrides = data.overrides ?? []
  if (!Array.isArray(overrides) || !overrides.every((o) => isObject(o) && typeof o.merchantKey === 'string' && typeof o.category === 'string')) {
    throw new BackupError('Backup has an invalid list of merchant categories.')
  }
  return { ...(data as unknown as Backup), version: BACKUP_VERSION, overrides: overrides as CategoryOverride[] }
}

/**
 * Restore a backup. Statements and merchant categories in the backup replace stored
 * ones with the same id; anything stored that is not in the backup is kept.
 */
export async function importBackup(db: SpendLensDB, data: unknown): Promise<{ added: number; replaced: number }> {
  const backup = validateBackup(data)
  let added = 0
  let replaced = 0
  for (const { importedAt, fileName, ...statement } of backup.statements) {
    const result = await saveStatement(db, statement, { importedAt, fileName })
    if (result.replaced) replaced++
    else added++
  }
  await db.overrides.bulkPut(backup.overrides)
  return { added, replaced }
}
