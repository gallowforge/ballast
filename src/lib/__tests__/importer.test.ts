import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { findDuplicates, fingerprint, withOccurrence } from '../import/dedupe';
import {
  buildReview,
  currencyOf,
  detectCurrency,
  hasHistoryBefore,
  mappingFor,
  readStatement,
  sourceFromCSV,
  summarize,
  type Source,
} from '../import/importer';
import { applyImport, setRate, undoImport } from '../store/ops';
import { backupJSON, parseBackup } from '../backup';
import { cycleSummary } from '../calc/cycle';
import { balance } from '../ledger';
import type { LedgerData } from '../model';
import { MAX_AMOUNT } from '../money/money';
import { data, fixture, savings, spending, txn, wallet } from './fixtures';

const csv = readFileSync(fixture('sample-statement.csv'), 'utf8');
const expected = JSON.parse(readFileSync(fixture('sample-statement.json'), 'utf8'));

describe('amounts larger than anyone has', () => {
  it('are listed as unread, and the rest of the statement is imported', () => {
    const huge = '90071992547409.91';
    const source = sourceFromCSV(
      `Date,Description,Debit,Credit\n2026-11-02,Shop A,${huge},\n2026-11-03,Shop B,${huge},\n2026-11-04,Shop C,100000000000.00,\n2026-11-05,Shop D,5.00,\n`,
      'a.csv',
    );
    const st = readStatement(source, mappingFor(source), 'USD')!;
    expect(st.rows.map((r) => r.amount)).toEqual([-MAX_AMOUNT, -500]);
    expect(st.reconciliation.unread).toEqual([2, 3]);
    const d = data({ accounts: [savings, spending] });
    const { op } = applyImport(buildReview(d, 'cur', st, 'USD'), {
      kind: 'csv',
      profile: 'generic',
      fileName: 'a.csv',
      accountId: 'cur',
      from: st.from!,
      to: st.to!,
    });
    expect(cycleSummary(op(d), '2026-11-08').spent).toBe(MAX_AMOUNT + 500);
  });
});

describe('lines in a script other than Latin', () => {
  // As they were stored before letters of every script counted: nothing left of the name.
  const old = txn({
    id: 'old',
    date: '2026-11-02',
    amount: 4_250,
    payee: 'مطعم البحر',
    source: 'import',
    fingerprint: 'cur|2026-11-02|-4250|#1',
  });
  const d = data({ accounts: [savings, spending], txns: [old] });
  const line = (description: string) => ({
    date: '2026-11-02',
    amount: -4_250,
    fingerprint: withOccurrence([fingerprint('cur', '2026-11-02', -4_250, description)])[0]!,
  });
  it('are found again when they were imported by an earlier version', () => {
    expect(findDuplicates(d, 'cur', [line('مطعم البحر')])).toEqual([{ exact: true }]);
    const noted = { ...d, txns: [{ ...old, payee: 'Fish place', note: 'مطعم البحر' }] };
    expect(findDuplicates(noted, 'cur', [line('مطعم البحر')])).toEqual([{ exact: true }]);
  });
  it('are not taken for another payee with the same date and amount', () => {
    expect(findDuplicates(d, 'cur', [line('مطعم النور')])).toEqual([{ exact: false }]);
  });
});

describe('what a statement says about itself', () => {
  it('reads every statement the same way, whatever bank its banner names', () => {
    const plain = sourceFromCSV(csv, 'sample-statement.csv');
    const named = sourceFromCSV(`Example Bank\nStatement of account\n${csv}`, 'named.csv');
    expect(named.currency).toBeUndefined();
    expect(mappingFor(named).columns).toEqual(mappingFor(plain).columns);
    const [a, b] = [plain, named].map((s) => readStatement(s, mappingFor(s), 'USD'));
    const lines = (s: typeof a) => s!.rows.map((r) => [r.date, r.amount, r.description]);
    expect(lines(b)).toEqual(lines(a));
    expect(b!.reconciliation).toEqual(a!.reconciliation);
  });
  it('reads the statement currency, and leaves it unknown when the text does not say', () => {
    expect(detectCurrency('Account currency: EUR')).toBe('EUR');
    expect(detectCurrency('Currency: GBP')).toBe('GBP');
    expect(detectCurrency('Statement currency JPY')).toBe('JPY');
    expect(detectCurrency('nothing here')).toBeUndefined();
    // Three letters that are not a currency Ballast knows are not taken for one.
    expect(detectCurrency('Currency: ALL accounts')).toBeUndefined();
    // Nor do they hide the one that comes later.
    expect(detectCurrency('Foreign currency fee 1.5%\nAccount currency: EUR')).toBe('EUR');
  });
  it('takes the currency from the file, or leaves it to the account', () => {
    expect(sourceFromCSV(csv, 'sample-statement.csv').currency).toBeUndefined();
    const named = sourceFromCSV(`Currency: EUR\n${csv}`, 'x.csv');
    expect(named.currency).toBe('EUR');
  });
});

describe('a currency column', () => {
  const read = (lines: string[], code = 'USD') => {
    const source = sourceFromCSV(['Date,Description,Amount,Currency', ...lines].join('\n'), 'x');
    const mapping = mappingFor(source);
    return {
      currency: currencyOf(source, mapping),
      rows: buildReview(
        data({ accounts: [savings, spending] }),
        'cur',
        readStatement(source, mapping, code),
        code,
      ),
    };
  };
  const euros = ['2026-11-02,Bakery,-4.20,EUR', '2026-11-03,Market,-18.00,eur'];

  it('says what the statement is in when every row agrees', () => {
    expect(read(euros).currency).toBe('EUR');
    expect(read([...euros, '2026-11-04,Cinema,-9.00,USD']).currency).toBeUndefined();
    expect(read(['2026-11-02,Bakery,-4.20,', '2026-11-03,Market,-18.00,']).currency).toBe(
      undefined,
    );
    // Filled only where a purchase abroad was paid in another currency, it says nothing of the rest.
    const abroad = read([
      '2026-11-02,Bakery,-4.20,',
      '2026-11-03,Hotel,-18.00,EUR',
      '2026-11-04,Cinema,-9.00,',
    ]);
    expect(abroad.currency).toBeUndefined();
    expect(abroad.rows.map((r) => r.include)).toEqual([true, false, true]);
    // The column goes before the words above the table.
    const source = sourceFromCSV(
      `Account currency: USD\nDate,Description,Amount,Currency\n${euros.join('\n')}`,
      'x',
    );
    expect(currencyOf(source, mappingFor(source))).toBe('EUR');
    const plain = sourceFromCSV(`Currency: GBP\n${csv}`, 'x');
    expect(currencyOf(plain, mappingFor(plain))).toBe('GBP');
  });
  it('may be the first column', () => {
    const source = sourceFromCSV(
      'Currency,Date,Description,Amount\nEUR,2026-11-02,Bakery,-4.20\nEUR,2026-11-03,Market,-18.00',
      'x',
    );
    expect(currencyOf(source, mappingFor(source))).toBe('EUR');
  });
  it('speaks for the statement once more than half of its lines are filled, blank ones aside', () => {
    const named = (...rows: string[][]) => {
      const table = [['Date', 'Description', 'Amount', 'Currency'], ...rows];
      const source: Source = { kind: 'pdf', fileName: 'x', table, currency: 'GBP' };
      return currencyOf(source, mappingFor(source));
    };
    const bakery = ['2026-11-02', 'Bakery', '-4.20', 'EUR'];
    const market = ['2026-11-03', 'Market', '-18.00', ''];
    expect(named(bakery, market)).toBe('GBP');
    expect(named(bakery, market, ['2026-11-04', 'Cinema', '-9.00', 'EUR'])).toBe('EUR');
    expect(named(bakery, ['', '', '', ''], [' ', ' ', ' ', ' '])).toBe('EUR');
  });
  it('says nothing where it holds a dash or a word instead of a code', () => {
    const { currency, rows } = read(['2026-11-02,Bakery,-4.20,-', '2026-11-03,Market,-18.00,-']);
    expect(currency).toBeUndefined();
    expect(rows.map((r) => [r.otherCurrency, r.include])).toEqual([
      [undefined, true],
      [undefined, true],
    ]);
  });
  it('is held against the account the statement goes into', () => {
    const source = sourceFromCSV(
      ['Date,Description,Amount,Currency', ...euros, '2026-11-04,Cinema,-9.00,USD'].join('\n'),
      'x',
    );
    const d = data({ accounts: [spending, wallet] });
    const others = (accountId: string) =>
      buildReview(d, accountId, readStatement(source, mappingFor(source), 'EUR')).map(
        (r) => r.otherCurrency,
      );
    expect(others('eur')).toEqual([undefined, undefined, 'USD']);
    expect(others('cur')).toEqual(['EUR', 'EUR', undefined]);
    // An account that is not there yet has no currency to differ from.
    expect(others('new')).toEqual([undefined, undefined, undefined]);
  });
  it('still names another currency when the balance holds and every row agrees on it', () => {
    const source = sourceFromCSV(
      [
        'Date,Description,Amount,Balance,Currency',
        '2026-11-02,Bakery,-4.20,95.80,EUR',
        '2026-11-03,Market,-18.00,77.80,EUR',
      ].join('\n'),
      'x',
    );
    const statement = readStatement(source, mappingFor(source), 'USD');
    expect(statement.reconciliation).toMatchObject({ checked: 1, mismatched: [] });
    const rows = buildReview(data({ accounts: [savings, spending] }), 'cur', statement);
    expect(rows.map((r) => [r.otherCurrency, r.include])).toEqual([
      ['EUR', false],
      ['EUR', false],
    ]);
  });
  it('leaves out the rows that are not in the account’s currency, and counts them', () => {
    const { rows } = read([...euros, '2026-11-04,Cinema,-9.00,USD']);
    expect(rows.map((r) => [r.otherCurrency, r.include])).toEqual([
      ['EUR', false],
      ['EUR', false],
      [undefined, true],
    ]);
    expect(summarize(rows)).toMatchObject({ count: 1, out: 900, foreign: 2 });
    expect(read(euros, 'EUR').rows.every((r) => r.include && !r.otherCurrency)).toBe(true);
  });
  it('is only what was paid in when one running balance holds across it', () => {
    const source = sourceFromCSV(
      [
        'Date,Description,Amount,Balance,Currency',
        '2026-11-02,Bakery,-4.20,95.80,EUR',
        '2026-11-03,Market,-18.00,77.80,USD',
        '2026-11-04,Cinema,-9.00,68.80,GBP',
      ].join('\n'),
      'x',
    );
    const statement = readStatement(source, mappingFor(source), 'USD');
    expect(statement.reconciliation).toMatchObject({ mismatched: [] });
    const rows = buildReview(data({ accounts: [savings, spending] }), 'cur', statement);
    expect(rows.every((r) => r.include && !r.otherCurrency)).toBe(true);
  });
});

describe('duplicates', () => {
  it('numbers identical lines within one statement', () => {
    expect(withOccurrence(['a', 'b', 'a'])).toEqual(['a#1', 'b#1', 'a#2']);
  });
  it('builds a stable fingerprint', () => {
    expect(fingerprint('cur', '2026-11-02', -4250, 'Pos Uber *Eats, NL')).toBe(
      'cur|2026-11-02|-4250|POSUBEREATSNL',
    );
  });
  it('finds exact repeats and entries added by hand, claiming each once', () => {
    const d = data({
      accounts: [savings, spending],
      txns: [
        txn({ date: '2026-11-02', amount: 4250, fingerprint: 'k1#1' }),
        txn({ id: 'manual', date: '2026-11-04', amount: 1500 }),
        txn({
          id: 'salary',
          date: '2026-11-01',
          amount: 200000,
          kind: 'transfer',
          accountId: 'sav',
          toAccountId: 'cur',
        }),
      ],
    });
    const dups = findDuplicates(d, 'cur', [
      { date: '2026-11-02', amount: -4250, fingerprint: 'k1#1' },
      { date: '2026-11-03', amount: -1500, fingerprint: 'k2#1' },
      { date: '2026-11-03', amount: -1500, fingerprint: 'k2#2' },
      { date: '2026-11-01', amount: 200000, fingerprint: 'k3#1' },
      { date: '2026-11-20', amount: -1500, fingerprint: 'k4#1' },
    ]);
    expect(dups.map((x) => (x.exact ? 'exact' : (x.match?.id ?? 'new')))).toEqual([
      'exact',
      'manual',
      'new',
      'salary',
      'new',
    ]);
  });
});

describe('importing the sample CSV', () => {
  const source = sourceFromCSV(csv, 'sample-statement.csv');
  const mapping = mappingFor(source);
  const statement = readStatement(source, mapping, 'USD');

  it('reads and reconciles it', () => {
    expect(statement.rows).toHaveLength(expected.rows);
    expect(statement.reconciliation).toMatchObject({
      mismatched: [],
      opening: expected.opening,
      closing: expected.closing,
    });
  });

  it('cleans payees, guesses categories and skips the salary already posted', () => {
    const d = data({
      accounts: [savings, spending],
      salary: {
        active: true,
        amount: 310_000,
        fromAccountId: 'sav',
        toAccountId: 'cur',
        autoPost: true,
        startedOn: '2026-10-01',
      },
      txns: [
        txn({
          id: 'pay',
          date: '2026-10-01',
          amount: 310_000,
          kind: 'transfer',
          accountId: 'sav',
          toAccountId: 'cur',
          source: 'salary',
        }),
      ],
    });
    const rows = buildReview(d, 'cur', statement);
    const first = rows[0]!;
    expect(first).toMatchObject({ kind: 'transfer', include: false, transferHint: true });
    expect(first.duplicate.match?.id).toBe('pay');
    const delivery = rows.find((r) => r.raw.includes('FOOD DELIVERY'))!;
    expect(delivery).toMatchObject({
      payee: 'Hot Plate Food Delivery',
      categoryId: 'delivery',
      kind: 'expense',
      include: true,
    });
    expect(rows.find((r) => r.raw.includes('RENT'))).toMatchObject({
      categoryId: 'home',
      amount: -135_000,
    });
    const s = summarize(rows);
    expect(s.count).toBe(expected.rows - 1);
    expect(s.duplicates).toBe(1);
    expect(s.out).toBe(expected.debit);
  });

  it('leaves out guesses for categories this money life does not have', () => {
    const d = data({
      accounts: [savings, spending],
      categories: data().categories.filter((c) => c.id !== 'home'),
    });
    const rent = buildReview(d, 'cur', statement).find((r) => r.raw.includes('RENT'))!;
    expect(rent.categoryId).toBeUndefined();
  });

  it('commits, matches the bank to the cent, and undoes cleanly', () => {
    const d = data({ accounts: [savings, { ...spending, opening: 0 }] });
    const rows = buildReview(d, 'cur', statement);
    const { op, id } = applyImport(rows, {
      kind: 'csv',
      profile: 'generic',
      fileName: 'sample-statement.csv',
      accountId: 'cur',
      from: statement.from!,
      to: statement.to!,
      closing: statement.reconciliation.closing,
      opening: { amount: statement.reconciliation.opening!, on: statement.from! },
    });
    const after = op(d);
    expect(after.txns).toHaveLength(expected.rows);
    expect(after.imports[0]).toMatchObject({ id, count: expected.rows, skipped: 0 });
    expect(balance(after, 'cur')).toBe(expected.closing);
    expect(after.txns.every((t) => t.source === 'import' && t.fingerprint)).toBe(true);
    // Importing the same file again finds every line already there.
    const again = buildReview(after, 'cur', statement);
    expect(again.every((r) => r.duplicate.exact && !r.include)).toBe(true);
    const undone = undoImport(id)(after);
    expect(undone.txns).toHaveLength(0);
    expect(undone.imports).toHaveLength(0);
  });

  it('can record a line as a transfer to another account', () => {
    const d = data({ accounts: [savings, spending] });
    const rows = buildReview(d, 'cur', statement).map((r, i) =>
      i === 0 ? { ...r, kind: 'transfer' as const, toAccountId: 'sav', include: true } : r,
    );
    const after = applyImport(rows, {
      kind: 'csv',
      profile: 'generic',
      fileName: 'x',
      accountId: 'cur',
      from: '2026-10-01',
      to: '2026-10-31',
    }).op(d);
    const t = after.txns[0]!;
    // Money came in to the current account from savings.
    expect(t).toMatchObject({
      kind: 'transfer',
      accountId: 'sav',
      toAccountId: 'cur',
      amount: 310_000,
    });
  });

  it('knows when an account already has older history', () => {
    const d = data({ accounts: [spending], txns: [txn({ date: '2026-09-01', amount: 1 })] });
    expect(hasHistoryBefore(d, 'cur', '2026-10-01')).toBe(true);
    expect(hasHistoryBefore(d, 'cur', '2026-08-01')).toBe(false);
  });
});

describe('undoing imports in any order', () => {
  const first = { opening: 500, openedOn: '2026-01-01' };
  const start = data({ accounts: [savings, { ...spending, ...first }] });
  const bring = (d: LedgerData, month: string, amount: number) => {
    const { op, id } = applyImport([], {
      kind: 'csv',
      profile: 'generic',
      fileName: month,
      accountId: 'cur',
      from: `${month}-01`,
      to: `${month}-28`,
      opening: { amount, on: `${month}-01` },
    });
    return { d: op(d), id };
  };
  const cur = (d: LedgerData) => d.accounts.find((a) => a.id === 'cur')!;

  it('keeps the starting balance a later import has set since', () => {
    const november = bring(start, '2026-11', 9_000);
    const october = bring(november.d, '2026-10', 7_000);
    const left = undoImport(november.id)(october.d);
    expect(cur(left)).toMatchObject({ opening: 7_000, openedOn: '2026-10-01' });
    // What is left goes back to the start, not to the balance of an import that is gone.
    expect(cur(undoImport(october.id)(left))).toMatchObject(first);
  });
  it('goes back one step at a time in the usual order', () => {
    const november = bring(start, '2026-11', 9_000);
    const october = bring(november.d, '2026-10', 7_000);
    const back = undoImport(october.id)(october.d);
    expect(cur(back)).toMatchObject({ opening: 9_000, openedOn: '2026-11-01' });
    expect(cur(undoImport(november.id)(back))).toMatchObject(first);
  });
  it('keeps a starting balance typed since', () => {
    const november = bring(start, '2026-11', 9_000);
    const typed = {
      ...november.d,
      accounts: november.d.accounts.map((a) => (a.id === 'cur' ? { ...a, opening: 9_100 } : a)),
    };
    expect(cur(undoImport(november.id)(typed)).opening).toBe(9_100);
  });
  it('knows an import from before this was kept by its first day', () => {
    const old = (d: LedgerData) => ({
      ...d,
      imports: d.imports.map(({ opening: _, ...b }) => b),
    });
    const november = bring(start, '2026-11', 9_000);
    expect(cur(undoImport(november.id)(old(november.d)))).toMatchObject(first);
    const october = bring(november.d, '2026-10', 7_000);
    const left = undoImport(november.id)(old(october.d));
    expect(cur(left).opening).toBe(7_000);
    expect(cur(undoImport(october.id)(left))).toMatchObject(first);
  });
  it('is the same after a backup and restore', () => {
    const november = bring(start, '2026-11', 9_000);
    const back = parseBackup(backupJSON(november.d));
    const { opening, prevOpening } = november.d.imports[0]!;
    expect(opening).toEqual({ amount: 9_000, on: '2026-11-01' });
    expect(back).toMatchObject({ ok: true, data: { imports: [{ opening, prevOpening }] } });
  });
});

describe('undo and transfers', () => {
  it('undoing an import gives the account back its old starting balance', () => {
    const source = sourceFromCSV(csv, 'sample-statement.csv');
    const statement = readStatement(source, mappingFor(source), 'USD');
    const d = data({
      accounts: [savings, { ...spending, opening: 12_345, openedOn: '2026-01-01' }],
    });
    const rows = buildReview(d, 'cur', statement);
    const { op, id } = applyImport(rows, {
      kind: 'csv',
      profile: 'generic',
      fileName: 'x',
      accountId: 'cur',
      from: statement.from!,
      to: statement.to!,
      opening: { amount: statement.reconciliation.opening!, on: statement.from! },
    });
    const after = op(d);
    expect(after.accounts.find((a) => a.id === 'cur')!.opening).toBe(expected.opening);
    const undone = undoImport(id)(after);
    expect(undone.accounts.find((a) => a.id === 'cur')).toMatchObject({
      opening: 12_345,
      openedOn: '2026-01-01',
    });
  });

  it('money in from an account in another currency is converted on the sending side', () => {
    const wallet = {
      id: 'eur',
      name: 'Wallet',
      role: 'other' as const,
      currency: 'EUR',
      opening: 0,
      openedOn: '2026-01-01',
    };
    const d = data({
      accounts: [savings, spending, wallet],
      rates: { EUR: { rate: '1.1', on: '2026-11-01' } },
    });
    const row = {
      key: 'k',
      line: 2,
      date: '2026-11-02',
      raw: 'TRANSFER FROM WALLET',
      amount: 11_000,
      payee: 'Transfer',
      kind: 'transfer' as const,
      toAccountId: 'eur',
      include: true,
      duplicate: { exact: false },
      fingerprint: 'f',
      transferHint: true,
    };
    const { op } = applyImport([row], {
      kind: 'csv',
      profile: 'generic',
      fileName: 'x',
      accountId: 'cur',
      from: '2026-11-02',
      to: '2026-11-02',
    });
    const moved = {
      kind: 'transfer',
      accountId: 'eur',
      toAccountId: 'cur',
      amount: 10_000,
      toAmount: 11_000,
      base: 11_000,
    };
    expect(op(d).txns[0]).toMatchObject(moved);
    // Without a rate only what arrived is known, and the first rate says what left.
    const unrated = op({ ...d, rates: {} });
    expect(unrated.txns[0]).toMatchObject({ amount: 0, toAmount: 11_000, base: 0 });
    expect(setRate('EUR', '1.1', '2026-11-03')(unrated).txns[0]).toMatchObject(moved);
    // An earlier version put the same figure on both sides.
    const bare = { ...unrated.txns[0]!, amount: 11_000, base: 11_000 };
    expect(setRate('EUR', '1.1', '2026-11-03')({ ...unrated, txns: [bare] }).txns[0]).toMatchObject(
      moved,
    );
  });
});
