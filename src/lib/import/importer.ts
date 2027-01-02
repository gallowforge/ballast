import type { ISODate } from '../dates';
import { currency, isCurrency } from '../money/currency';
import type { LedgerData, Txn, TxnKind } from '../model';
import { categorize } from './categorize';
import { parseCSV } from './csv';
import { findDuplicates, fingerprint, withOccurrence, type Duplicate } from './dedupe';
import { detectMapping, type Mapping } from './detect';
import { FILE_MESSAGES, StatementFileError, decodeText } from './file';
import { groupLines, linesToTable, pageText, type TextItem } from './pdf-layout';
import { parseStatement, type ParsedStatement } from './statement';

export interface Source {
  kind: 'csv' | 'pdf';
  fileName: string;
  table: string[][];
  /** Statement currency as the file states it; unknown otherwise. */
  currency?: string;
}

/**
 * The statement currency when the text names one ("Currency: EUR", "Account currency USD").
 * Unknown otherwise, and the statement is then taken to be in your main currency. Every statement
 * is read the same way: nothing depends on which bank printed it.
 */
export function detectCurrency(text: string): string | undefined {
  for (const m of text.matchAll(/\b(?:currency|ccy)\b[\s:]*([A-Z]{3})\b/gi)) {
    const code = m[1]!.toUpperCase();
    if (isCurrency(code)) return code;
  }
  return undefined;
}

/** A currency code as a currency column holds it; undefined for anything else. */
function codeIn(cell: string | undefined): string | undefined {
  const code = cell?.trim().toUpperCase();
  return code && isCurrency(code) ? code : undefined;
}

/**
 * The statement's currency: the one most lines of its currency column repeat, or else the one the
 * text names. A column that is filled only now and then says what a purchase abroad was paid in.
 */
export function currencyOf(source: Source, mapping: Mapping): string | undefined {
  const i = mapping.columns.indexOf('currency');
  if (i < 0) return source.currency;
  const lines = source.table.slice(mapping.header + 1).filter((r) => r.some((v) => v.trim()));
  const named = lines.flatMap((r) => codeIn(r[i]) ?? []);
  return new Set(named).size === 1 && named.length * 2 > lines.length ? named[0] : source.currency;
}

export function sourceFromCSV(text: string, fileName: string): Source {
  const table = parseCSV(text);
  const head = table
    .slice(0, 12)
    .map((r) => r.join(' '))
    .join('\n');
  return { kind: 'csv', fileName, table, currency: detectCurrency(head) };
}

/**
 * A CSV (or any text export) from its bytes. Throws a StatementFileError in plain words when the
 * file is binary, empty, or holds no rows of transactions.
 */
export function sourceFromText(bytes: Uint8Array, fileName: string): Source {
  const src = sourceFromCSV(decodeText(bytes), fileName);
  // At least a heading and one line, each with two or more cells: a sentence is not a table.
  if (src.table.filter((r) => r.filter((c) => c).length >= 2).length < 2)
    throw new StatementFileError(FILE_MESSAGES.noRows);
  return src;
}

export function sourceFromPdf(items: readonly TextItem[], fileName: string): Source | null {
  const table = linesToTable(groupLines(items));
  if (!table) return null;
  return { kind: 'pdf', fileName, table, currency: detectCurrency(pageText(items, 1)) };
}

export function mappingFor(source: Source): Mapping {
  return detectMapping(source.table);
}

export function readStatement(
  source: Source,
  mapping: Mapping,
  accountCurrency: string,
  invert = false,
): ParsedStatement {
  return parseStatement(source.table, mapping, { exp: currency(accountCurrency).exp, invert });
}

export interface ReviewRow {
  key: string;
  line: number;
  date: ISODate;
  raw: string;
  /** Signed minor units in the account's currency. */
  amount: number;
  balance?: number;
  /** The currency the statement gives for this row, when it is not the account's. */
  otherCurrency?: string;
  payee: string;
  categoryId?: string;
  kind: TxnKind;
  toAccountId?: string;
  include: boolean;
  duplicate: Duplicate;
  fingerprint: string;
  transferHint: boolean;
}

/** Everything the review screen needs: a clean payee, a category guess and duplicate checks. */
export function buildReview(
  data: LedgerData,
  accountId: string,
  statement: ParsedStatement,
  /** The account's currency, for one that is not created yet. */
  code = data.accounts.find((a) => a.id === accountId)?.currency,
): ReviewRow[] {
  const keys = withOccurrence(
    statement.rows.map((r) => fingerprint(accountId, r.date, r.amount, r.description)),
  );
  const dups = findDuplicates(
    data,
    accountId,
    statement.rows.map((r, i) => ({ date: r.date, amount: r.amount, fingerprint: keys[i]! })),
  );
  const categories = new Set(data.categories.map((c) => c.id));
  // Several currencies under one running balance that holds: the column names what was paid in,
  // and the amounts are the account's all the same.
  const { checked, mismatched } = statement.reconciliation;
  const oneBalance =
    checked > 0 &&
    !mismatched.length &&
    new Set(statement.rows.map((r) => codeIn(r.currency))).size > 1;
  return statement.rows.map((r, i) => {
    const named = oneBalance ? undefined : codeIn(r.currency);
    const otherCurrency = code && named !== code ? named : undefined;
    const dir = r.amount < 0 ? 'out' : 'in';
    const guess = categorize(r.description, dir, data.rules);
    // A guess only counts when the category exists here (older data may not have every default).
    if (guess.categoryId && !categories.has(guess.categoryId)) guess.categoryId = undefined;
    const dup = dups[i]!;
    const matchedTransfer = dup.match?.kind === 'transfer';
    return {
      key: keys[i]!,
      line: r.line,
      date: r.date,
      raw: r.description,
      amount: r.amount,
      balance: r.balance,
      otherCurrency,
      payee: guess.payee,
      categoryId: guess.categoryId,
      kind: matchedTransfer ? 'transfer' : r.amount < 0 ? 'expense' : 'income',
      include: !dup.exact && !dup.match && !otherCurrency,
      duplicate: dup,
      fingerprint: keys[i]!,
      transferHint: guess.transfer,
    };
  });
}

export interface ImportSummary {
  count: number;
  out: number;
  in: number;
  duplicates: number;
  /** Rows in another currency than the account's. */
  foreign: number;
  uncategorised: number;
}

export function summarize(rows: readonly ReviewRow[]): ImportSummary {
  const kept = rows.filter((r) => r.include);
  return {
    count: kept.length,
    out: kept.filter((r) => r.amount < 0).reduce((s, r) => s - r.amount, 0),
    in: kept.filter((r) => r.amount > 0).reduce((s, r) => s + r.amount, 0),
    duplicates: rows.filter((r) => r.duplicate.exact || r.duplicate.match).length,
    foreign: rows.filter((r) => r.otherCurrency).length,
    uncategorised: kept.filter((r) => r.kind !== 'transfer' && !r.categoryId).length,
  };
}

/** True when an account already holds entries dated before the statement starts. */
export function hasHistoryBefore(data: LedgerData, accountId: string, from: ISODate): boolean {
  return data.txns.some(
    (t: Txn) => (t.accountId === accountId || t.toAccountId === accountId) && t.date < from,
  );
}
