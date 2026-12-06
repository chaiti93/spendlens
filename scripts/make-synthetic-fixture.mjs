// Build a made-up Advanzia statement as pdfjs-style text items, using the real
// statement layout (column x positions, row spacing, right-aligned amounts).
// Every merchant line, date and amount here is invented; it contains no real data.
// Usage: node scripts/make-synthetic-fixture.mjs fixtures/advanzia-synthetic.items.json
import { writeFile } from 'node:fs/promises'

const [output] = process.argv.slice(2)

// [date, description, place, cents]
const lines = [
  ['03.05.2026', 'Backwerk Hbf Hamburg', 'Hamburg', 345],
  ['03.05.2026', 'Backwerk Hbf Hamburg', 'Hamburg', 120],
  ['04.05.2026', 'EDK*EDEKA MUSTERMANN', 'HAMBURG', 1873],
  ['05.05.2026', 'EINZAHLUNG', '', -51240],
  ['05.05.2026', 'REWE Hamburg-Altona Fr', 'Hamburg', 2416],
  ['06.05.2026', 'DM DROGERIE SAGT DANKE', 'Hamburg', 1295],
  ['07.05.2026', 'UBR* PENDING.UBER.COM', 'AMSTERDAM', 1460],
  ['08.05.2026', 'kinotickets.online', 'Bremen', 2400],
  ['09.05.2026', 'ALDI SUED', 'Hamburg', 3157],
  ['10.05.2026', 'PayPal_*Beispiel Shop', 'Luxembourg', 4999],
  ['11.05.2026', 'Lidl sagt Danke', 'Hamburg', 1788],
  ['12.05.2026', 'Spotify P2F3A9C1D7', 'Stockholm', 1099],
  ['13.05.2026', 'Baeckerei Konditorei M', 'Hamburg', 410],
  ['14.05.2026', 'DB Vertrieb GmbH', '069123456789', 8990],
  ['15.05.2026', 'Mol*CBV E DE 26 000001', '49300000000', 3500],
  ['16.05.2026', 'ckn.Nord', 'Product', 2199],
  ['17.05.2026', 'GUTSCHRIFT PayPal_*Bei', 'Luxembourg', -4999],
  ['18.05.2026', 'go asia', 'Hamburg', 2264],
  ['19.05.2026', 'TUeV Nord - Start', 'Hamburg', 13100],
  ['20.05.2026', 'Asia Shop', 'Hamburg', 1530],
  ['21.05.2026', 'UFA-PALAST STUTTGART', 'Stuttgart', 1890],
  ['22.05.2026', 'KAMPS HAMBURG 100001', 'Hamburg', 525],
  ['23.05.2026', 'REWE Hamburg-Altona Fr', 'Hamburg', 6745],
  ['24.05.2026', 'Heinemann', 'Frankfurt am', 8450],
  ['24.05.2026', 'LUFTHANSA 2201234567', 'FRANKFURT', 124350],
  ['25.05.2026', 'THALIA DEUTSCHLAND 101', 'Hamburg', 1499],
  ['26.05.2026', 'Deutsche Post AG', 'Hamburg', 95],
  ['27.05.2026', 'C & A', 'Hamburg', 2999],
  ['28.05.2026', 'PRIMARK HAMBURG', 'HAMBURG', 1800],
  ['29.05.2026', 'Spotify P2F3A9C1D7', 'Stockholm', 1099],
  ['30.05.2026', 'Lovisa Hamburg', 'Hamburg', 1900],
  ['31.05.2026', 'Chocoladefabriken Lind', 'Hamburg', 799],
  ['01.06.2026', 'Weihnachtsmarkt Beispi', 'Hamburg', 800],
  ['02.06.2026', 'EDK*EDEKA MUSTERMANN', 'HAMBURG', 632],
  ['03.06.2026', 'Rest. Beispielhaus 10', 'Hamburg', 2750],
]

const opening = 51240
const limit = 500000
const closing = opening + lines.reduce((a, l) => a + l[3], 0)
const minimum = Math.ceil((closing * 3) / 100)

const fmt = (cents) => {
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(cents)
  const euros = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${sign}${euros},${String(abs % 100).padStart(2, '0')}`
}
// Helvetica 10pt advance widths, so amounts end at the same right edge as in the real PDF.
const width = (s) => [...s].reduce((w, c) => w + (c === ',' || c === '.' ? 2.78 : c === '-' ? 3.33 : 5.56), 0)
const RIGHT = 547.3
const r1 = (n) => Math.round(n * 10) / 10

const items = []
const add = (page, x, y, str) => items.push({ page, x: r1(x), y: r1(y), str })
const amount = (page, y, cents) => add(page, RIGHT - width(fmt(cents)), y, fmt(cents))

const pageHeader = (page) => {
  add(page, 42.5, 772.6, 'RECHNUNG')
  add(page, 122.6, 42.7, 'Gesetzliche Vertreter: Beispiel - RC Lux: B 000000')
  add(page, 543.1, 42.7, String(page))
}

pageHeader(1)
add(1, 78.5, 710, 'Wenn unzustellbar zurück an Postfach')
add(1, 78.5, 700.2, 'Advanzia Bank S.A., Postfach 4108, D-54231 Trier')
add(1, 376.6, 651.4, 'Kontakt')
add(1, 42.5, 579.4, 'Rechnung Gebührenfrei Mastercard Gold (Kreditkartennummer: ************0000)')
add(1, 48, 557.5, 'Abrechnung vom 04.05.2026 bis 03.06.2026')
add(1, 303.1, 557.5, 'Rechnung vom 03.06.2026')
add(1, 48, 540, 'Datum')
add(1, 118.8, 540, 'Beschreibung')
add(1, 402.4, 540, 'Ort')
add(1, 491.3, 540, 'Betrag EUR')
add(1, 118.8, 524.9, 'ALTER SALDO')
amount(1, 524.9, opening)

const PER_PAGE_1 = 25
let page = 1
let y = 512.6
lines.forEach(([date, desc, place, cents], i) => {
  if (i === PER_PAGE_1) {
    page = 2
    pageHeader(2)
    y = 734
  }
  add(page, 48, y, date)
  add(page, 118.9, y, desc)
  if (place) add(page, 402.1, y, place)
  amount(page, y, cents)
  y -= 11.35
})

add(page, 47.9, y, '03.06.2026')
add(page, 118.8, y, 'NEUER SALDO')
amount(page, y, closing)
y -= 11.1
add(page, 118.8, y, 'Mindestbetrag fällig am')
add(page, 227.8, y, '21.06.2026')
amount(page, y, minimum)
y -= 25.8
const box = [
  ['Kreditlimit', `${fmt(limit)} EUR`],
  ['Verfügbar', `${fmt(limit - closing)} EUR`],
  ['Saldo', `${fmt(closing)} EUR`],
  ['Mindestbetrag', `${fmt(minimum)} EUR`],
  ['Fällig am', '21.06.2026'],
]
box.forEach(([label, value], i) => {
  add(page, 47.9 + i * 102.05, y, label)
  add(page, 47.9 + i * 102.05, y - 13.4, value)
})
add(page, 42.5, y - 33.8, 'Bitte überweisen Sie auf unsere unten genannte Bankverbindung.')
add(page, 42.5, y - 60, 'Begünstigter: KARTENINHABER')
add(page, 42.5, y - 73.4, 'IBAN: LU00REDACTED - BIC: ADVZLULL')

await writeFile(output, JSON.stringify(items).replace(/\},\{/g, '},\n{') + '\n')
console.log(`Wrote ${items.length} items; closing ${fmt(closing)}, minimum ${fmt(minimum)}`)
