import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fixture from '../../fixtures/advanzia-synthetic.items.json'
import { BackupError, exportBackup, importBackup, validateBackup } from './backup'
import {
  deleteAll,
  deleteStatement,
  listStatements,
  loadOneOffs,
  loadOverrides,
  loadStatement,
  saveStatement,
  setOneOff,
  setOverride,
  SpendLensDB,
} from './db'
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

describe('schema upgrade', () => {
  it('keeps statements stored by version 1 when the overrides table is added', async () => {
    const name = `upgrade-${++n}`
    const v1 = new Dexie(name)
    v1.version(1).stores({ statements: 'id, periodEnd, cardLast4', transactions: 'id, statementId, date' })
    await v1.table('statements').put({ id: 'a', periodEnd: '2026-06-03', cardLast4: '0000' })
    await v1.table('transactions').put({ id: 'a#0', statementId: 'a', date: '2026-05-10' })
    v1.close()

    const v2 = new SpendLensDB(name)
    expect(await v2.statements.count()).toBe(1)
    expect(await v2.transactions.count()).toBe(1)
    expect(await v2.overrides.count()).toBe(0)
    await v2.delete()
  })
})

describe('backup', () => {
  it('exports and restores everything, including categories and one-off choices', async () => {
    await saveStatement(db, may, { fileName: 'may.pdf' })
    await saveStatement(db, june, { fileName: 'june.pdf' })
    await setOverride(db, 'ckn.nord', 'Shopping')
    await setOneOff(db, `${june.id}#24`, false)
    const backup = JSON.parse(JSON.stringify(await exportBackup(db)))
    expect(backup).toMatchObject({
      app: 'spendlens',
      version: 3,
      overrides: [{ merchantKey: 'ckn.nord', category: 'Shopping' }],
      oneOffs: [{ ref: `${june.id}#24`, oneOff: false }],
    })

    await deleteAll(db)
    expect(await loadOverrides(db)).toEqual(new Map())
    expect(await loadOneOffs(db)).toEqual(new Map())
    expect(await importBackup(db, backup)).toEqual({ added: 2, replaced: 0 })
    expect(await loadStatement(db, june.id)).toEqual(backup.statements[0])
    expect(await loadOverrides(db)).toEqual(new Map([['ckn.nord', 'Shopping']]))
    expect(await loadOneOffs(db)).toEqual(new Map([[`${june.id}#24`, false]]))
    expect(await importBackup(db, backup)).toEqual({ added: 0, replaced: 2 })
  })

  it("drops a statement's one-off choices when the statement is deleted", async () => {
    await saveStatement(db, may, { fileName: 'may.pdf' })
    await saveStatement(db, june, { fileName: 'june.pdf' })
    await setOneOff(db, `${june.id}#1`, true)
    await setOneOff(db, `${may.id}#1`, true)
    await deleteStatement(db, june.id)
    expect([...(await loadOneOffs(db)).keys()]).toEqual([`${may.id}#1`])
  })

  it('still restores version 1 and 2 backups', async () => {
    await saveStatement(db, june, { fileName: 'june.pdf' })
    const { overrides: _o, oneOffs: _x, ...v1 } = JSON.parse(JSON.stringify(await exportBackup(db)))
    await deleteAll(db)
    expect(await importBackup(db, { ...v1, version: 1 })).toEqual({ added: 1, replaced: 0 })
    expect(await importBackup(db, { ...v1, version: 2, overrides: [] })).toEqual({ added: 0, replaced: 1 })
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
