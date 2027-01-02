import { describe, expect, it } from 'vitest';
import { categorize } from '../import/categorize';
import { fingerprint } from '../import/dedupe';
import { FILE_MESSAGES, StatementFileError } from '../import/file';
import {
  buildReview,
  hasHistoryBefore,
  mappingFor,
  readStatement,
  sourceFromCSV,
  sourceFromPdf,
  sourceFromText,
  summarize,
  type ReviewRow,
} from '../import/importer';
import type { TextItem } from '../import/pdf-layout';
import type { ParsedStatement, StatementRow } from '../import/statement';
import { data, savings, spending, txn } from './fixtures';

const utf8 = (text: string) => new Uint8Array(Buffer.from(text));
const item = (str: string, x: number, y: number): TextItem => ({
  str,
  x,
  y,
  w: str.length * 5,
  h: 9,
  page: 1,
});
const statementOf = (...rows: Omit<StatementRow, 'line'>[]): ParsedStatement => ({
  rows: rows.map((r, i) => ({ line: i + 2, ...r })),
  skipped: [],
  reconciliation: {
    checked: 0,
    matched: 0,
    mismatched: [],
    inferred: 0,
    unverified: [],
    unread: [],
  },
  descending: false,
});

describe('a source, at the edges', () => {
  it('is a CSV with the currency its first twelve rows name, in one cell or two', () => {
    const rows = (n: number) => Array.from({ length: n }, (_, i) => `note ${i},x`).join('\n');
    expect(sourceFromCSV('Account,Currency,EUR\nDate,Amount\n', 'a.csv')).toMatchObject({
      kind: 'csv',
      fileName: 'a.csv',
      currency: 'EUR',
    });
    expect(sourceFromCSV(`${rows(11)}\nCurrency: EUR,x\n`, 'a.csv').currency).toBe('EUR');
    expect(sourceFromCSV(`${rows(12)}\nCurrency: EUR,x\n`, 'a.csv').currency).toBeUndefined();
  });
  it('needs two rows that each hold two cells with something in them', () => {
    expect(sourceFromText(utf8('Date,Amount\n01/11/2026,1.50\n'), 'a.csv').table).toHaveLength(2);
    for (const text of ['Date,Amount\n', 'a,\nb,\nc,\n', 'one sentence\nand another\n']) {
      let message = '';
      try {
        sourceFromText(utf8(text), 'a.csv');
      } catch (e) {
        expect(e).toBeInstanceOf(StatementFileError);
        message = (e as Error).message;
      }
      expect(message, text).toBe(FILE_MESSAGES.noRows);
    }
  });
  it('is a PDF when its text holds a table, and nothing when it does not', () => {
    const source = sourceFromPdf(
      [
        item('Currency: EUR', 40, 5),
        item('Date', 40, 20),
        item('Description', 120, 20),
        item('Amount', 300, 20),
        item('02/11/2026', 40, 40),
        item('Coffee', 120, 40),
        item('-1.50', 305, 40),
      ],
      'a.pdf',
    );
    expect(source).toMatchObject({ kind: 'pdf', fileName: 'a.pdf', currency: 'EUR' });
    expect(source!.table).toHaveLength(2);
    expect(sourceFromPdf([], 'a.pdf')).toBeNull();
    expect(sourceFromPdf([item('Hello', 40, 20)], 'a.pdf')).toBeNull();
  });
  it('is read with the decimals of the account’s currency, and flipped when asked', () => {
    const source = sourceFromCSV('Date,Description,Credit\n01/11/2026,Pay,1.234\n', 'a.csv');
    const amounts = (code: string, invert?: boolean) =>
      readStatement(source, mappingFor(source), code, invert).rows.map((r) => r.amount);
    expect(amounts('KWD')).toEqual([1234]);
    expect(amounts('USD')).toEqual([123_400]);
    expect(amounts('JPY')).toEqual([1234]);
    expect(amounts('KWD', true)).toEqual([-1234]);
  });
});

describe('review rows, at the edges', () => {
  const d = data({ accounts: [savings, spending] });

  it('carry a fingerprint made of the account, the date, the amount and the text', () => {
    const rows = buildReview(
      d,
      'cur',
      statementOf(
        { date: '2026-11-02', description: 'COFFEE BAR', amount: -350 },
        { date: '2026-11-02', description: 'COFFEE BAR', amount: -350 },
      ),
    );
    const key = fingerprint('cur', '2026-11-02', -350, 'COFFEE BAR');
    expect(rows.map((r) => r.fingerprint)).toEqual([`${key}#1`, `${key}#2`]);
    expect(rows.map((r) => r.key)).toEqual([`${key}#1`, `${key}#2`]);
  });
  it('are money in or money out by the sign, and guessed for that direction', () => {
    const text = 'SALARY ACME CORP';
    const coming = categorize(text, 'in', d.rules);
    const going = categorize(text, 'out', d.rules);
    expect(coming.categoryId).toBeDefined();
    expect(coming.categoryId).not.toBe(going.categoryId);

    const [plus, minus] = buildReview(
      d,
      'cur',
      statementOf(
        { date: '2026-11-01', description: text, amount: 310_000 },
        { date: '2026-11-02', description: text, amount: -310_000 },
      ),
    );
    expect(plus).toMatchObject({ kind: 'income', categoryId: coming.categoryId, include: true });
    expect(minus!.kind).toBe('expense');
    expect(minus!.categoryId).toBe(going.categoryId);
  });
});

describe('the summary of an import', () => {
  const row = (p: Partial<ReviewRow>): ReviewRow => ({
    key: 'k',
    line: 2,
    date: '2026-11-02',
    raw: 'x',
    amount: -100,
    payee: 'x',
    kind: 'expense',
    include: true,
    duplicate: { exact: false },
    fingerprint: 'k',
    transferHint: false,
    ...p,
  });

  it('adds money in and money out apart, and counts what still needs a category', () => {
    const rows = [
      row({ amount: -100, categoryId: 'food' }),
      row({ amount: -10, categoryId: 'food' }),
      row({ amount: -250 }),
      row({ amount: 4_000, kind: 'income', categoryId: 'salary' }),
      row({ amount: 600, kind: 'income' }),
      row({ amount: -900, kind: 'transfer' }),
      row({ amount: 900, kind: 'transfer', categoryId: 'moved' }),
      row({ amount: -70, include: false, duplicate: { exact: true } }),
      row({
        amount: 80,
        include: false,
        duplicate: { exact: false, match: txn({ date: '2026-11-02', amount: 80 }) },
      }),
      row({ amount: 5, include: false }),
    ];
    expect(summarize(rows)).toEqual({
      count: 7,
      out: 1_260,
      in: 5_500,
      duplicates: 2,
      foreign: 0,
      uncategorised: 2,
    });
  });
});

describe('history before a statement', () => {
  const has = (...txns: Parameters<typeof txn>[0][]) =>
    hasHistoryBefore(
      data({ accounts: [savings, spending], txns: txns.map(txn) }),
      'cur',
      '2026-11-01',
    );

  it('is an entry of this account dated before its first day', () => {
    expect(has({ date: '2026-10-31', amount: 100 })).toBe(true);
    expect(has({ date: '2026-11-01', amount: 100 })).toBe(false);
    expect(has({ date: '2026-11-05', amount: 100 }, { date: '2026-10-05', amount: 100 })).toBe(
      true,
    );
    expect(has()).toBe(false);
  });
  it('counts a transfer into the account, and nothing of another account', () => {
    expect(has({ date: '2026-10-31', amount: 100, accountId: 'sav' })).toBe(false);
    expect(
      has({
        date: '2026-10-31',
        amount: 100,
        kind: 'transfer',
        accountId: 'sav',
        toAccountId: 'cur',
      }),
    ).toBe(true);
    expect(
      has({
        date: '2026-10-31',
        amount: 100,
        kind: 'transfer',
        accountId: 'sav',
        toAccountId: 'eur',
      }),
    ).toBe(false);
  });
});
