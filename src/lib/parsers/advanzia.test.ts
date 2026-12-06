import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
// Invented statement in the real layout; regenerate with scripts/make-synthetic-fixture.mjs
import fixture from '../../../fixtures/advanzia-synthetic.items.json'
import { checkSeries, checkStatement } from '../checks'
import { extractTextItems } from '../pdf/extract'
import type { TextItem } from '../pdf/extract'
import { isAdvanzia, parseAdvanzia } from './advanzia'

const items = fixture as TextItem[]
const s = parseAdvanzia(items)
const ofKind = (kind: string) => s.transactions.filter((t) => t.kind === kind)
const total = (xs: { amount: number }[]) => xs.reduce((a, t) => a + t.amount, 0)

describe('Advanzia statement (synthetic)', () => {
  it('is recognised as Advanzia', () => {
    expect(isAdvanzia(items)).toBe(true)
  })

  it('reads the header and summary', () => {
    expect(s).toMatchObject({
      id: 'advanzia-0000-2026-06-03',
      product: 'Gebührenfrei Mastercard Gold',
      statementDate: '2026-06-03',
      periodStart: '2026-05-04',
      periodEnd: '2026-06-03',
      openingBalance: 51240,
      closingBalance: 204279,
      summaryBalance: 204279,
      creditLimit: 500000,
      available: 295721,
      minimumPayment: 6129,
      dueDate: '2026-06-21',
      warnings: [],
    })
  })

  it('reads purchases, the payment and the refund across both pages', () => {
    expect(ofKind('purchase')).toHaveLength(33)
    expect(total(ofKind('purchase'))).toBe(209278)
    expect(ofKind('payment')).toEqual([
      { date: '2026-05-05', description: 'EINZAHLUNG', place: '', amount: -51240, kind: 'payment' },
    ])
    expect(ofKind('credit')).toMatchObject([{ description: 'GUTSCHRIFT PayPal_*Bei', amount: -4999 }])
  })

  it('keeps columns apart, including thousands and odd places', () => {
    expect(s.transactions[0]).toEqual({ date: '2026-05-03', description: 'Backwerk Hbf Hamburg', place: 'Hamburg', amount: 345, kind: 'purchase' })
    expect(s.transactions.find((t) => t.description.startsWith('LUFTHANSA'))).toMatchObject({ place: 'FRANKFURT', amount: 124350 })
    expect(s.transactions.find((t) => t.description === 'DB Vertrieb GmbH')?.place).toBe('069123456789')
    expect(s.transactions.find((t) => t.description === 'Heinemann')?.place).toBe('Frankfurt am')
    expect(s.transactions.at(-1)).toMatchObject({ date: '2026-06-03', description: 'Rest. Beispielhaus 10', amount: 2750 })
  })

  it('passes every statement check', () => {
    const results = checkStatement(s)
    expect(results.filter((r) => r.severity === 'error' || r.severity === 'warning')).toEqual([])
    expect(results.find((r) => r.id === 'outside-period')?.detail).toMatch(/^2 line/)
  })
})

// Real statements stay in fixtures/private (gitignored) and are only tested locally.
const privateDir = new URL('../../../fixtures/private/', import.meta.url)
const privatePdfs = existsSync(privateDir) ? readdirSync(privateDir).filter((f) => f.toLowerCase().endsWith('.pdf')) : []

describe.skipIf(!privatePdfs.length)('real statements (local only)', () => {
  it.each(privatePdfs)('%s parses cleanly and adds up', async (file) => {
    const pdfItems = await extractTextItems(new Uint8Array(readFileSync(new URL(file, privateDir))))
    if (!isAdvanzia(pdfItems)) return
    const real = parseAdvanzia(pdfItems)
    expect(real.warnings).toEqual([])
    expect(real.transactions.length).toBeGreaterThan(0)
    expect(checkStatement(real).filter((r) => r.severity === 'error')).toEqual([])
  })

  it('carries balances over between consecutive statements', async () => {
    const statements = []
    for (const file of privatePdfs) {
      const pdfItems = await extractTextItems(new Uint8Array(readFileSync(new URL(file, privateDir))))
      if (isAdvanzia(pdfItems)) statements.push(parseAdvanzia(pdfItems))
    }
    expect(checkSeries(statements).filter((r) => r.severity !== 'ok')).toEqual([])
  })
})
