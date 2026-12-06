import { checkStatement, type CheckResult } from './checks'
import { saveStatement, type SpendLensDB } from './db'
import { isAdvanzia, parseAdvanzia } from './parsers/advanzia'
import { extractTextItems, type TextItem } from './pdf/extract'
import type { Statement } from './statement'

export class UnsupportedStatementError extends Error {}

export interface ImportResult {
  fileName: string
  statement: Statement
  checks: CheckResult[]
  replaced: boolean
}

/** Pick a parser for the extracted text. More banks plug in here. */
export function parseStatement(items: TextItem[]): Statement {
  if (isAdvanzia(items)) return parseAdvanzia(items)
  if (!items.length) throw new UnsupportedStatementError('This PDF has no text layer (it may be a scan or a screenshot).')
  throw new UnsupportedStatementError('This does not look like a supported statement. Only Advanzia / Gebührenfrei Mastercard is supported so far.')
}

/** Read, parse, check and store one statement PDF. Statements that fail checks are still stored. */
export async function importPdf(db: SpendLensDB, data: Uint8Array, fileName: string): Promise<ImportResult> {
  const statement = parseStatement(await extractTextItems(data))
  const { replaced } = await saveStatement(db, statement, { fileName })
  return { fileName, statement, checks: checkStatement(statement), replaced }
}
