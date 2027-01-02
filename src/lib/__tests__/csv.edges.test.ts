import { describe, expect, it } from 'vitest';
import { parseCSV, sniffDelimiter, toCSV } from '../import/csv';
import { findDuplicates, fingerprint } from '../import/dedupe';
import { data, savings, spending, txn } from './fixtures';

const lines = (...l: string[]) => l.join('\n');

describe('the delimiter, at the edges', () => {
  it('is a comma when nothing in the text separates anything', () => {
    expect(sniffDelimiter('abc')).toBe(',');
    expect(sniffDelimiter('')).toBe(',');
  });
  it('is not counted inside quotes', () => {
    expect(sniffDelimiter(lines('"a,b";"c,d"', '"e,f";"g,h"'))).toBe(';');
  });
  it('is read line by line, whatever ends the lines', () => {
    expect(sniffDelimiter(lines('a;b;c', '1,5;2,5;3,5', '4,5;5,5;6,5'))).toBe(';');
  });
  it('goes by the count most lines share, not by the first or the last line', () => {
    const body = ['a;b', '1,5;2', '3,5;4', '5,5;6'];
    expect(sniffDelimiter(lines('Statement; for; account; 123', ...body))).toBe(';');
    expect(sniffDelimiter(lines(...body, 'Total; of; all; lines'))).toBe(';');
    expect(sniffDelimiter(lines('x;y;z;w', '7,5;8', ...body, 'Total; of; all; lines'))).toBe(';');
  });
  it('prefers the delimiter that makes more columns, and the comma when they tie', () => {
    expect(sniffDelimiter(lines('1,5;a;b;c', '2,5;d;e;f'))).toBe(';');
    expect(sniffDelimiter(lines('a,b;c', '1,2;3'))).toBe(',');
  });
  it('does not count a line that holds only a byte-order mark', () => {
    const semicolons = Array<string>(10).fill('a;b');
    const commas = Array<string>(10).fill('x,y');
    expect(sniffDelimiter(lines('\uFEFF', ...semicolons, ...commas))).toBe(',');
  });
  it('looks at the first twenty lines that hold anything', () => {
    const semicolons = Array<string>(20).fill('a;b');
    const commas = Array<string>(30).fill('x,y');
    expect(sniffDelimiter(lines(...semicolons, ...commas))).toBe(';');
    const blanks = Array<string>(25).fill('   ');
    expect(sniffDelimiter(lines('a;b', ...blanks, ...commas))).toBe(',');
  });
});

describe('reading CSV, at the edges', () => {
  it('keeps a quote that does not open a field', () => {
    expect(parseCSV('5" disk,1\n')).toEqual([['5" disk', '1']]);
  });
  it('opens a quoted field after spaces', () => {
    expect(parseCSV('a, "b,c"\n')).toEqual([['a', 'b,c']]);
  });
  it('trims every cell: after a delimiter, at a line end and at the end of the text', () => {
    expect(parseCSV(' a , b \n c , d ')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
  });
  it('reads a last line that has no line end and no delimiter', () => {
    expect(parseCSV('a,b\nlast')).toEqual([['a', 'b'], ['last']]);
  });
  it('ends a row at a lone carriage return, and at a line feed before one', () => {
    expect(parseCSV('a,b\r1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(parseCSV('a,b\n\r1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });
  it('drops a byte-order mark only from the very start', () => {
    expect(parseCSV('\uFEFFa,b\nx\uFEFFy,2')).toEqual([
      ['a', 'b'],
      ['x\uFEFFy', '2'],
    ]);
    expect(parseCSV('a,b\nx\uFEFFy,2')).toEqual([
      ['a', 'b'],
      ['x\uFEFFy', '2'],
    ]);
  });
});

describe('writing CSV, at the edges', () => {
  it('quotes only what needs it', () => {
    expect(toCSV([['a', 1, 'two words']])).toBe('a,1,two words\r\n');
    expect(toCSV([[' a', 'b ', 'c,d', 'say "hi"', 'x\ny']])).toBe(
      '" a","b ","c,d","say ""hi""","x\ny"\r\n',
    );
  });
});

describe('duplicates, at the edges', () => {
  it('keeps forty letters and digits of a description', () => {
    expect(fingerprint('acc', '2026-11-01', -500, '東京ガス 2026')).toBe(
      'acc|2026-11-01|-500|東京ガス2026',
    );
    expect(fingerprint('acc', '2026-11-01', -500, 'مطعم البحر')).not.toBe(
      fingerprint('acc', '2026-11-01', -500, 'مطعم النور'),
    );
    // One bank prints the accent in its PDF and leaves it out of its CSV.
    expect(fingerprint('acc', '2026-11-01', -500, 'Café Zoë')).toBe(
      fingerprint('acc', '2026-11-01', -500, 'CAFE ZOE'),
    );
    expect(fingerprint('acc', '2026-11-01', -500, `${'A'.repeat(39)} B-C`)).toBe(
      `acc|2026-11-01|-500|${'A'.repeat(39)}B`,
    );
  });

  const row = (date: string) => ({ date, amount: -500, fingerprint: 'new' });
  const find = (rowDate: string, ...dates: string[]) => {
    const txns = dates.map((date) => txn({ date, amount: 500 }));
    const out = findDuplicates(data({ accounts: [spending], txns }), 'cur', [row(rowDate)]);
    return { out: out[0]!, txns };
  };

  it('matches an entry made by hand up to three days away, and no further', () => {
    const near = find('2026-11-05', '2026-11-02');
    expect(near.out).toEqual({ exact: false, match: near.txns[0] });
    expect(find('2026-11-05', '2026-11-08').out.match).toBeDefined();
    expect(find('2026-11-05', '2026-11-01').out).toEqual({ exact: false });
    expect(find('2026-11-05', '2026-11-09').out).toEqual({ exact: false });
  });
  it('matches the nearest entry, and the first of two equally near', () => {
    const a = find('2026-11-05', '2026-11-05', '2026-11-07');
    expect(a.out.match).toBe(a.txns[0]);
    const b = find('2026-11-05', '2026-11-07', '2026-11-05');
    expect(b.out.match).toBe(b.txns[1]);
    const c = find('2026-11-05', '2026-11-04', '2026-11-06');
    expect(c.out.match).toBe(c.txns[0]);
  });
  it('does not match an entry in another account', () => {
    const elsewhere = txn({ date: '2026-11-05', amount: 500, accountId: 'sav' });
    const d = data({ accounts: [spending, savings], txns: [elsewhere] });
    expect(
      findDuplicates(d, 'cur', [{ date: '2026-11-05', amount: 0, fingerprint: 'new' }]),
    ).toEqual([{ exact: false }]);
  });
  it('does not match a line imported before under another fingerprint', () => {
    const imported = txn({ date: '2026-11-05', amount: 500, fingerprint: 'old' });
    const d = data({ accounts: [spending], txns: [imported] });
    expect(findDuplicates(d, 'cur', [row('2026-11-05')])).toEqual([{ exact: false }]);
    expect(findDuplicates(d, 'cur', [{ ...row('2026-11-05'), fingerprint: 'old' }])).toEqual([
      { exact: true },
    ]);
  });
});
