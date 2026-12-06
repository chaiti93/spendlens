import type { Transaction } from './statement'

export const UNCATEGORISED = 'Uncategorised'

export const DEFAULT_CATEGORIES = [
  'Groceries',
  'Eating out',
  'Travel & transport',
  'Shopping',
  'Personal care',
  'Health',
  'Entertainment',
  'Subscriptions',
  'Home & utilities',
  'Fees & services',
  'Cash',
  'Other',
] as const

export type CategorySource = 'override' | 'rule' | 'hint' | 'none'

export interface Categorised extends Transaction {
  merchant: string
  /** Lower-case merchant name; user overrides are keyed on this */
  merchantKey: string
  placeName: string
  category: string
  categorySource: CategorySource
}

// Payment processors that prefix the real merchant name.
const PROCESSOR_PREFIX = /^(?:EDK|UBR|SQ|SUMUP|IZ|ZTL|PAYPAL[_ ]?)\s?\*\s*/i
const THANKS_SUFFIX = /\s+sagt\s+danke$/i
// Payments in another currency end with the original amount and rate: " - Usd 19,52 (kurs 1,1309)".
const FOREIGN_CURRENCY = /\s*-\s*[a-z]{3}\s+[\d.,]+\s*\(kurs\s+[\d.,]+\)?\s*$/i
// Trailing store numbers, terminal ids and hashes: "302023", "10", "b4ec8".
const CODE_TOKEN = /^(?:\d+|(?=[a-z]*\d)[a-z0-9]{4,})$/i

const ALIASES: [RegExp, string][] = [
  [/uber/i, 'Uber'],
  [/^db vertrieb/i, 'Deutsche Bahn'],
  [/^dm drogerie/i, 'dm Drogerie'],
  [/^tuev\b/i, 'TÜV'],
]

const KEEP_UPPER = new Set(['AG', 'DB', 'DM', 'UG', 'C', 'A', 'H&M', 'RTL', 'TÜV', 'USA', 'UK'])

function titleCase(text: string): string {
  if (text !== text.toUpperCase()) return text
  return text
    .split(' ')
    .map((w) => (KEEP_UPPER.has(w) ? w : w === 'GMBH' ? 'GmbH' : w.charAt(0) + w.slice(1).toLowerCase()))
    .join(' ')
}

/** Turn a raw statement description into a readable merchant name. */
export function normaliseMerchant(description: string): string {
  let name = description
    .trim()
    .replace(/^GUTSCHRIFT\s+/i, '') // refund lines repeat the merchant after this word
    .replace(FOREIGN_CURRENCY, '')
    .replace(PROCESSOR_PREFIX, '')
    .replace(THANKS_SUFFIX, '')
    .replace(/\s+/g, ' ')
  const tokens = name.split(' ')
  while (tokens.length > 1 && CODE_TOKEN.test(tokens[tokens.length - 1])) tokens.pop()
  name = tokens.join(' ')
  for (const [re, alias] of ALIASES) if (re.test(name)) return alias
  return titleCase(name)
}

const CITY_FIXES: Record<string, string> = {
  koeln: 'Köln',
  koln: 'Köln',
  duesseldorf: 'Düsseldorf',
  muenchen: 'München',
  nuernberg: 'Nürnberg',
  'frankfurt am': 'Frankfurt',
  'frankfurt am main': 'Frankfurt',
}

/** The place column, cleaned. Phone numbers, ids and "Product" mean an online payment. */
export function normalisePlace(place: string): string {
  const p = place.trim()
  if (!p) return ''
  if (/^[\d\s+]+$/.test(p) || /^product$/i.test(p) || /\.(com|de|net|org)$/i.test(p)) return 'Online'
  const fixed = CITY_FIXES[p.toLowerCase()]
  if (fixed) return fixed
  return p === p.toUpperCase() ? p.charAt(0) + p.slice(1).toLowerCase() : p
}

/** Match any of the alternatives as whole words (letters/digits may not touch either end). */
const words = (alternatives: string) => new RegExp(`(?<![\\p{L}\\d])(?:${alternatives})(?![\\p{L}\\d])`, 'iu')

// Layer 3: keyword rules on the merchant name. First match wins.
const RULES: [RegExp, string][] = [
  [/^edk\*/i, 'Groceries'], // EDEKA stores report as "EDK*<owner name>"
  [words('rewe|edeka|aldi|lidl|netto|penny|kaufland|norma|tegut|globus|denns|alnatura|go asia|asia shop|asia markt'), 'Groceries'],
  [words('dm drogerie|rossmann|m(ü|ue)ller drogerie|douglas|friseur'), 'Personal care'],
  [words('apotheke|pharmacy|arzt|praxis|klinik'), 'Health'],
  // Airline tickets often show as "AIR-" plus a cut-off carrier name.
  [/^air-[a-z]/i, 'Travel & transport'],
  [words('deutsche bahn|db vertrieb|air[ -]?india|lufthansa|eurowings|ryanair|easyjet|wizz ?air|condor|uber|bolt|free ?now|flixbus|taxi|bvg|kvb|vrs|mvg|hvv|sixt|share now|aral|shell|esso|total ?energies|airalo|holafly'), 'Travel & transport'],
  [words('ufa-palast|kino|cinemaxx|cineplex|kinotickets|eventim|getyourguide|viator|tiqets|theater|museum|zoo|steam|playstation|nintendo'), 'Entertainment'],
  [words('spotify|netflix|disney\\+?|prime video|apple\\.com|icloud|youtube|audible|chatgpt|openai|anthropic'), 'Subscriptions'],
  [words('b(ä|ae)ckerei|backstube|backwerk|kamps|ditsch|heberer|le crobag|rest\\.|restaurant|restoran|ristorante|restauracja|l?osteria|pizzeria|pizza|burger|mcdonald\'?s|kfc|subway|starbucks|caf(é|e)|imbiss|d(ö|oe)ner|sushi|cater\\w*|bistro|kantine'), 'Eating out'],
  [words('primark|c ?& ?a|h ?& ?m|zara|tk ?maxx|thalia|lovisa|heinemann|lindt|chocoladefabriken|amazon|zalando|ikea|saturn|media ?markt|decathlon|deichmann|tedi|woolworth'), 'Shopping'],
  [words('t(ü|ue)v|deutsche post|dhl|hermes|dpd|rundfunk|beitragsservice|b(ü|ue)rgeramt'), 'Fees & services'],
  [words('obi|hornbach|bauhaus|toom|stadtwerke|telekom|vodafone|o2'), 'Home & utilities'],
  [words('geldautomat|atm|bargeld'), 'Cash'],
]

// Layer 4: weaker hint words anywhere in the name, tried only when no rule matched.
const HINTS: [RegExp, string][] = [
  [/(weihnachtsmarkt|cafe|grill|kitchen|food|essen|pavillon|express|gelato|kiosk|bar\b)/i, 'Eating out'],
  [/(supermarkt|lebensmittel|markt)/i, 'Groceries'],
  [/(shop|store|laden|mode|fashion|buch)/i, 'Shopping'],
  [/(hotel|hostel|airbnb|booking|reise|travel|parken|parking|shuttle|terminal|airport|flughafen)/i, 'Travel & transport'],
]

/**
 * Layered categorisation:
 * 1. the user's own choice for this merchant, 2-3. keyword rules on the cleaned name,
 * 4. hint words, 5. otherwise Uncategorised (the app asks once and remembers).
 */
export function categorise(tx: Transaction, overrides: ReadonlyMap<string, string>): Categorised {
  const merchant = normaliseMerchant(tx.description)
  const merchantKey = merchant.toLowerCase()
  const base = { ...tx, merchant, merchantKey, placeName: normalisePlace(tx.place) }

  if (tx.kind === 'fee' || tx.kind === 'interest') return { ...base, category: 'Fees & services', categorySource: 'rule' }
  const override = overrides.get(merchantKey)
  if (override) return { ...base, category: override, categorySource: 'override' }
  const names = [tx.description, merchant]
  for (const [re, category] of RULES) if (names.some((n) => re.test(n))) return { ...base, category, categorySource: 'rule' }
  for (const [re, category] of HINTS) if (names.some((n) => re.test(n))) return { ...base, category, categorySource: 'hint' }
  return { ...base, category: UNCATEGORISED, categorySource: 'none' }
}

/** Spending lines only: payments into the card are not spending. */
export function categoriseSpending(transactions: Transaction[], overrides: ReadonlyMap<string, string>): Categorised[] {
  return transactions.filter((t) => t.kind !== 'payment').map((t) => categorise(t, overrides))
}
