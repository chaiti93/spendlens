import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fixture from '../../fixtures/advanzia-synthetic.items.json'
import { BackupError, exportBackup, importBackup, validateBackup } from './backup'
import { deleteAll, deleteStatement, listStatements, loadStatement, saveStatement, SpendLensDB } from './db'
import { parseStatement, UnsupportedStatementError } from './importer'
import type { TextItem } from './pdf/extract'
import type { Statement } from './statement'

const june = parseStatement(fixture as TextItem[])
const may: Statement = {
  ...june,
  id: 'advanzia-0000-2026-05-03',
  statementDate: '2026-05-03',
  periodStart: '2026-04-04',
  periodEnd: '2026-05-03',
  transactions: june.transactions.slice(0, 3),
}

let db: SpendLensDB
let n = 0
beforeEach(() => {
  db = new SpendLensDB(`test-${++n}`)
})
afterEach(async () => {
  await db.delete()
})

describe('storage', () => {
  it('round-trips a statement with its transactions in order', async () => {
    await saveStatement(db, june, { fileName: 'june.pdf', importedAt: '2026-06-05T10:00:00.000Z' })
    const loaded = await loadStatement(db, june.id)
    expect(loaded).toEqual({ ...june, fileName: 'june.pdf', importedAt: '2026-06-05T10:00:00.000Z' })
  })

  it('replaces a re-imported statement instead of duplicating it', async () => {
    expect(await saveStatement(db, june, { fileName: 'a.pdf' })).toEqual({ replaced: false })
    expect(await saveStatement(db, june, { fileName: 'b.pdf' })).toEqual({ replaced: true })
    expect(await db.statements.count()).toBe(1)
    expect(await db.transactions.count()).toBe(june.transactions.length)
    expect((await loadStatement(db, june.id))?.fileName).toBe('b.pdf')
  })

  it('lists newest period first and deletes one or all', async () => {
    await saveStatement(db, may, { fileName: 'may.pdf' })
    await saveStatement(db, june, { fileName: 'june.pdf' })
    expect((await listStatements(db)).map((s) => s.periodEnd)).toEqual(['2026-06-03', '2026-05-03'])

    await deleteStatement(db, june.id)
    expect((await listStatements(db)).map((s) => s.id)).toEqual([may.id])
    expect(await db.transactions.count()).toBe(3)

    await deleteAll(db)
    expect(await db.statements.count()).toBe(0)
    expect(await db.transactions.count()).toBe(0)
  })
})

describe('backup', () => {
  it('exports and restores everything', async () => {
    await saveStatement(db, may, { fileName: 'may.pdf' })
    await saveStatement(db, june, { fileName: 'june.pdf' })
    const backup = JSON.parse(JSON.stringify(await exportBackup(db)))
    expect(backup).toMatchObject({ app: 'spendlens', version: 1 })

    await deleteAll(db)
    expect(await importBackup(db, backup)).toEqual({ added: 2, replaced: 0 })
    expect(await loadStatement(db, june.id)).toEqual(backup.statements[0])
    expect(await importBackup(db, backup)).toEqual({ added: 0, replaced: 2 })
  })

  it('rejects files that are not a valid backup without touching storage', async () => {
    await saveStatement(db, june, { fileName: 'june.pdf' })
    expect(() => validateBackup({ hello: 'world' })).toThrow(BackupError)
    expect(() => validateBackup({ app: 'spendlens', version: 99, statements: [] })).toThrow(/version 99/)
    await expect(importBackup(db, { app: 'spendlens', version: 1, statements: [{ id: 'x' }] })).rejects.toThrow(/Statement 1/)
    expect(await db.statements.count()).toBe(1)
  })
})

describe('parseStatement', () => {
  it('explains PDFs it cannot read', () => {
    expect(() => parseStatement([])).toThrow(/no text layer/)
    expect(() => parseStatement([{ page: 1, x: 0, y: 0, str: 'Sparkasse Kontoauszug' }])).toThrow(UnsupportedStatementError)
  })
})
