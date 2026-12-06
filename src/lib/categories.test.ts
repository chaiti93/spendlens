import { describe, expect, it } from 'vitest'
import fixture from '../../fixtures/advanzia-synthetic.items.json'
import { analyseMonth } from './analysis'
import { categorise, normaliseMerchant, normalisePlace, UNCATEGORISED } from './categories'
import { parseStatement } from './importer'
import type { TextItem } from './pdf/extract'
import type { Transaction } from './statement'

const tx = (description: string, place = 'Hamburg', amount = 1000, kind: Transaction['kind'] = 'purchase'): Transaction => ({
  date: '2026-05-10',
  description,
  place,
  amount,
  kind,
})
const none = new Map<string, string>()
const cat = (description: string) => categorise(tx(description), none)

describe('normaliseMerchant', () => {
  it.each([
    ['EDK*EDEKA MUSTERMANN', 'Edeka Mustermann'],
    ['DM DROGERIE SAGT DANKE', 'dm Drogerie'],
    ['Lidl sagt Danke', 'Lidl'],
    ['UBR* PENDING.UBER.COM', 'Uber'],
    ['PayPal_*Beispiel Shop', 'Beispiel Shop'],
    ['KAMPS HAMBURG 100001', 'Kamps Hamburg'],
    ['Spotify P2F3A9C1D7', 'Spotify'],
    ['LOsteria Hamburg a1b2c', 'LOsteria Hamburg'],
    ['Rest. Beispielhaus 10', 'Rest. Beispielhaus'],
    ['DB Vertrieb GmbH', 'Deutsche Bahn'],
    ['C & A', 'C & A'],
    ['UFA-PALAST STUTTGART', 'Ufa-Palast Stuttgart'],
    ['GUTSCHRIFT PayPal_*Beispiel Shop', 'Beispiel Shop'],
    ['Musterladen - Usd 12,34 (kurs 1,1000)', 'Musterladen'],
    ['Beispiel Cafe - Chf 8,50 (kurs 0,94', 'Beispiel Cafe'],
  ])('%s -> %s', (raw, expected) => {
    expect(normaliseMerchant(raw)).toBe(expected)
  })
})

describe('normalisePlace', () => {
  it.each([
    ['Muenchen', 'München'],
    ['DUESSELDORF', 'Düsseldorf'],
    ['Frankfurt am', 'Frankfurt'],
    ['HAMBURG', 'Hamburg'],
    ['069123456789', 'Online'],
    ['Product', 'Online'],
    ['', ''],
  ])('%s -> %s', (raw, expected) => {
    expect(normalisePlace(raw)).toBe(expected)
  })
})

describe('categorise', () => {
  it.each([
    ['REWE Hamburg-Altona Fr', 'Groceries'],
    ['EDK*MAX MUSTERMANN', 'Groceries'],
    ['go asia', 'Groceries'],
    ['Backwerk Hbf Hamburg', 'Eating out'],
    ['c/o Rest. Beispiel Hamburg', 'Eating out'],
    ['PayPal_*Muster Cateri', 'Eating out'],
    ['UFA-PALAST STUTTGART', 'Entertainment'],
    ['AIR-FRAN', 'Travel & transport'],
    ['TUeV Nord - Start', 'Fees & services'],
    ['Spotify P2F3A9C1D7', 'Subscriptions'],
    ['THALIA DEUTSCHLAND 101', 'Shopping'],
    ['WIZZ AIR 1234567', 'Travel & transport'],
    ['Restoran Primjer', 'Eating out'],
    ['GetYourGuide', 'Entertainment'],
  ])('%s -> %s', (description, category) => {
    expect(cat(description)).toMatchObject({ category, categorySource: 'rule' })
  })

  it('does not match keywords inside other words', () => {
    expect(cat('Ditsch Hauptbahnhof Hamburg').category).toBe('Eating out')
    expect(cat('Sparkasse Bahnhofstr').category).toBe(UNCATEGORISED)
  })

  it('falls back to hint words, then Uncategorised', () => {
    expect(cat('Weihnachtsmarkt Beispi')).toMatchObject({ category: 'Eating out', categorySource: 'hint' })
    expect(cat('Mol*CBV E DE 26 000001')).toMatchObject({ category: UNCATEGORISED, categorySource: 'none' })
  })

  it("lets the user's choice win, keyed on the cleaned merchant", () => {
    const overrides = new Map([['kamps hamburg', 'Groceries']])
    expect(categorise(tx('KAMPS HAMBURG 100001'), overrides)).toMatchObject({ category: 'Groceries', categorySource: 'override' })
    expect(categorise(tx('KAMPS HAMBURG 200002'), overrides).category).toBe('Groceries')
  })

  it('puts card fees and interest under fees', () => {
    expect(categorise(tx('SOLLZINSEN', '', 250, 'interest'), none).category).toBe('Fees & services')
  })
})

describe('analyseMonth (synthetic statement)', () => {
  const statement = parseStatement(fixture as TextItem[])
  const m = analyseMonth(statement, none)

  it('nets purchases, refunds and fees, leaving out the card payment', () => {
    expect(m.total).toBe(204279)
    expect(m.lines.some((l) => l.kind === 'payment')).toBe(false)
    expect(m.purchaseCount).toBe(33)
    expect(m.largest).toMatchObject({ merchant: 'Lufthansa', amount: 124350 })
  })

  it('splits by category with shares that add to 100%', () => {
    expect(m.byCategory[0]).toMatchObject({ label: 'Travel & transport', amount: 124350 + 1460 + 8990 })
    expect(m.byCategory.reduce((a, b) => a + b.amount, 0)).toBe(m.total)
    expect(m.byCategory.reduce((a, b) => a + b.share, 0)).toBeCloseTo(1)
  })

  it('combines repeat visits per merchant and groups online payments', () => {
    expect(m.byMerchant.find((b) => b.label === 'Spotify')).toMatchObject({ amount: 2198, count: 2, category: 'Subscriptions' })
    expect(m.byPlace.find((b) => b.label === 'Online')).toMatchObject({ amount: 8990 + 3500 + 2199, count: 3 })
  })

  it('has a running total for every day, ending at the month total', () => {
    expect(m.days[0].date).toBe('2026-05-03')
    expect(m.days.at(-1)).toMatchObject({ date: '2026-06-03', running: m.total })
    expect(m.days).toHaveLength(32)
  })

  it('lists the merchants still waiting for a category, biggest first', () => {
    // The refund line is cut to "PayPal_*Bei" on the statement, so it cannot be matched to its shop.
    expect(m.uncategorised.map((b) => b.label)).toEqual(['Mol*CBV E DE', 'ckn.Nord', 'Bei'])
  })

  it('applies a remembered category to the whole month', () => {
    const sorted = analyseMonth(statement, new Map([['ckn.nord', 'Shopping']]))
    expect(sorted.uncategorised.map((b) => b.label)).toEqual(['Mol*CBV E DE', 'Bei'])
    expect(sorted.byCategory.find((b) => b.label === 'Shopping')!.amount).toBe(m.byCategory.find((b) => b.label === 'Shopping')!.amount + 2199)
  })
})
