import type { Cents } from './money'

export type TransactionKind = 'purchase' | 'payment' | 'credit' | 'fee' | 'interest'

export interface Transaction {
  /** ISO date, yyyy-mm-dd */
  date: string
  /** Description exactly as printed (the bank truncates it to ~22 characters) */
  description: string
  /** Place as printed; may be a phone number or "Product" for online merchants */
  place: string
  /** Positive = charged to the card, negative = money credited to the card */
  amount: Cents
  kind: TransactionKind
}

export interface Statement {
  /** Stable id used to detect duplicate imports */
  id: string
  issuer: 'advanzia'
  product: string
  cardLast4: string
  statementDate: string
  periodStart: string
  periodEnd: string
  openingBalance: Cents
  closingBalance: Cents
  creditLimit: Cents
  available: Cents
  minimumPayment: Cents
  dueDate: string
  /** Balance as printed in the summary box (should equal closingBalance) */
  summaryBalance: Cents
  transactions: Transaction[]
  /** Lines the parser saw but could not interpret */
  warnings: string[]
}
