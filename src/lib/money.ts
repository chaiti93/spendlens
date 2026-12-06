// All amounts are integer euro cents to avoid floating-point drift.
export type Cents = number

const GERMAN_AMOUNT = /^(-?)(\d{1,3}(?:\.\d{3})*|\d+),(\d{2})(?:\s*EUR)?$/

/** Parse a German-formatted amount such as "1.234,56", "-512,40" or "5.000,00 EUR". */
export function parseGermanAmount(text: string): Cents | null {
  const m = GERMAN_AMOUNT.exec(text.trim())
  if (!m) return null
  const cents = Number(m[2].replace(/\./g, '')) * 100 + Number(m[3])
  return m[1] ? -cents : cents
}

export function isGermanAmount(text: string): boolean {
  return GERMAN_AMOUNT.test(text.trim())
}

const DATE = /^(\d{2})\.(\d{2})\.(\d{4})$/

/** "03.12.2026" -> "2026-12-03" */
export function parseGermanDate(text: string): string | null {
  const m = DATE.exec(text.trim())
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null
}

export function formatEuro(cents: Cents): string {
  return (cents / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })
}
