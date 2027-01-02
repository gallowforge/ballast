import { describe, expect, it } from 'vitest';
import type { Mapping, Role } from '../import/detect';
import { isSound, namesBalance, parseStatement } from '../import/statement';
import { phrases } from '../import/words';

const HEAD: Record<Role, string> = {
  date: 'Date',
  valueDate: 'Value date',
  description: 'Description',
  debit: 'Debit',
  credit: 'Credit',
  amount: 'Amount',
  balance: 'Balance',
  currency: 'Currency',
  reference: 'Reference',
  type: 'Type',
  ignore: '',
};

/** Reads rows under the given columns, with the mapping stated instead of worked out. */
function read(columns: Role[], rows: string[][], more: Partial<Mapping> & { exp?: number } = {}) {
  const { exp = 3, ...mapping } = more;
  return parseStatement(
    [columns.map((c) => HEAD[c]), ...rows],
    { header: 0, columns, dateOrder: 'dmy', decimal: '.', ...mapping },
    { exp },
  );
}
const amounts = (s: ReturnType<typeof read>) => s.rows.map((r) => r.amount);

const DDCB: Role[] = ['date', 'description', 'debit', 'credit', 'balance'];
const DAB: Role[] = ['date', 'description', 'amount', 'balance'];

describe('columns, at the edges', () => {
  it('signs debit and credit columns with no balance to lean on', () => {
    const s = read(
      ['date', 'description', 'debit', 'credit'],
      [
        ['02/11/2026', 'A', '4.250', ''],
        ['03/11/2026', 'B', '', '1.000'],
      ],
    );
    expect(amounts(s)).toEqual([-4250, 1000]);
    expect(s.reconciliation.closing).toBeUndefined();
    expect(s.reconciliation.opening).toBeUndefined();
  });
  it('reads a statement with only a debit column, or only a credit column', () => {
    expect(amounts(read(['date', 'description', 'debit'], [['02/11/2026', 'A', '4.250']]))).toEqual(
      [-4250],
    );
    expect(
      amounts(read(['date', 'description', 'credit'], [['02/11/2026', 'A', '4.250']])),
    ).toEqual([4250]);
  });
  it('reads money from the first column', () => {
    expect(amounts(read(['debit', 'date', 'description'], [['4.250', '02/11/2026', 'A']]))).toEqual(
      [-4250],
    );
    expect(
      amounts(read(['credit', 'date', 'description'], [['4.250', '02/11/2026', 'A']])),
    ).toEqual([4250]);
    expect(
      amounts(read(['amount', 'date', 'description'], [['-4.250', '02/11/2026', 'A']])),
    ).toEqual([-4250]);
  });
  it('goes by debit and credit when there is an amount column as well', () => {
    const s = read(
      ['date', 'description', 'debit', 'credit', 'amount'],
      [['02/11/2026', 'A', '4.250', '', '4.250']],
    );
    expect(amounts(s)).toEqual([-4250]);
  });
  it('trims cells, joins inner spaces and reads the reference and the currency', () => {
    const s = read(
      ['date', 'description', 'amount', 'reference', 'currency'],
      [
        [' 02/11/2026 ', '  Coffee \t  shop ', ' -1.500 ', ' REF1 ', ' KWD '],
        ['03/11/2026', 'Tea', '-1.000', '', ''],
        ['04/11/2026', 'Short row', '-2.000'],
      ],
    );
    expect(s.rows[0]).toEqual({
      line: 2,
      date: '2026-11-02',
      description: 'Coffee shop',
      amount: -1500,
      reference: 'REF1',
      currency: 'KWD',
    });
    expect(s.rows[1]!.reference).toBeUndefined();
    expect(s.rows[1]!.currency).toBeUndefined();
    expect(s.rows[2]!.reference).toBeUndefined();
    expect(s.rows[2]!.currency).toBeUndefined();
  });
  it('leaves the description empty when no column holds one', () => {
    const s = read(['date', 'amount'], [['02/11/2026', '-1.500']]);
    expect(s.rows[0]!.description).toBe('');
    expect(s.rows[0]!.currency).toBeUndefined();
  });
});

describe('the decimal mark of a statement', () => {
  it('is the comma beside a unit that ends in a dot', () => {
    const s = read(
      DAB,
      [
        ['01/11/2026', 'Husleje', '-1.000,00 kr.', '2.000,00 kr.'],
        ['02/11/2026', 'Kaffe', '-49,90 kr.', '1.950,10 kr.'],
      ],
      { exp: 2 },
    );
    expect(amounts(s)).toEqual([-100_000, -4_990]);
    expect(s.reconciliation).toMatchObject({ mismatched: [], closing: 195_010 });
  });
  it('takes a lone dot before three digits as grouping unless the currency has three decimals', () => {
    const rows = [
      ['02/11/2026', 'A', '1.234'],
      ['03/11/2026', 'B', '2.500'],
    ];
    const cols: Role[] = ['date', 'description', 'credit'];
    expect(amounts(read(cols, rows, { exp: 2 }))).toEqual([123_400, 250_000]);
    expect(amounts(read(cols, rows, { exp: 3 }))).toEqual([1234, 2500]);
    expect(
      amounts(read(['credit', 'date', 'description'], [['1.234', '02/11/2026', 'A']], { exp: 2 })),
    ).toEqual([123_400]);
  });
  it('keeps to a comma once the mapping says comma', () => {
    const s = read(['date', 'description', 'credit'], [['02/11/2026', 'A', '12,500']], {
      decimal: ',',
    });
    expect(amounts(s)).toEqual([12_500]);
  });
  it('does not go by anything above the heading row', () => {
    const s = parseStatement(
      [
        ['Statement', 'No.', '12.50'],
        ['Date', 'Description', 'Credit'],
        ['02/11/2026', 'A', '2.500'],
      ],
      { header: 1, columns: ['date', 'description', 'credit'], dateOrder: 'dmy', decimal: '.' },
      { exp: 2 },
    );
    expect(s.rows.map((r) => r.amount)).toEqual([250_000]);
  });
});

describe('words that name a balance', () => {
  it('count wherever they stand in the description, in any case and with the accents left out', () => {
    for (const text of [
      'Opening balance',
      'Your CLOSING BALANCE today',
      'Ancien solde',
      'Solde precedent',
      'B/F',
      'Balance b/fwd',
      'Page 2 C/F',
    ]) {
      expect(namesBalance(text), text).toBe(true);
    }
  });
  it('do not count as a part of a longer word', () => {
    for (const text of ['Reopening balance', 'Opening balances', 'Club/for members', 'BF Goods']) {
      expect(namesBalance(text), text).toBe(false);
    }
  });
  it('count only as the whole text when they are everyday words', () => {
    expect(namesBalance(' Report ')).toBe(true);
    expect(namesBalance('Übertrag')).toBe(true);
    expect(namesBalance('Report card shop')).toBe(false);
    expect(namesBalance('Credit report')).toBe(false);
  });
});

describe('lines that are not transactions', () => {
  it('takes a balance carried over from an earlier sheet for no transaction and no gap', () => {
    const s = read(DDCB, [
      ['02/11/2026', 'Übertrag', '', '', '99.000'],
      ['03/11/2026', 'B', '2.000', '', '97.000'],
    ]);
    expect(amounts(s)).toEqual([-2000]);
    expect(s.skipped).toEqual([]);
    expect(s.reconciliation).toMatchObject({ opening: 99_000, checked: 1, matched: 1 });
  });
  it('reads the everyday word as plain text when the line states no balance', () => {
    const s = read(DDCB, [
      ['02/11/2026', 'Credit agency', '1.000', '', '99.000'],
      ['', 'Report', '', '', ''],
      ['03/11/2026', 'Report', '', '', ''],
    ]);
    expect(s.rows.map((r) => r.description)).toEqual(['Credit agency Report']);
    expect(s.skipped).toEqual([{ line: 4, reason: 'No amount' }]);
  });
  it('keeps an undated line of zero out of the transaction above', () => {
    const s = read(DDCB, [
      ['02/11/2026', 'Coffee', '1.000', '', '99.000'],
      ['', 'Waived fee', '0.000', '', ''],
    ]);
    expect(s.rows.map((r) => r.description)).toEqual(['Coffee']);
    expect(s.skipped).toEqual([{ line: 3, reason: 'No date' }]);
    expect(s.reconciliation.unread).toEqual([]);
  });
  it('passes over blank lines without a word', () => {
    const s = read(DAB, [
      ['02/11/2026', 'A', '-1.000', ''],
      ['', '', '', ''],
      ['  ', ' ', '\t', ''],
      ['03/11/2026', 'B', '-2.000', ''],
    ]);
    expect(s.skipped).toEqual([]);
    expect(s.rows).toHaveLength(2);
  });
  it('finds the opening and closing words anywhere in the description', () => {
    const s = read(DAB, [
      ['01/11/2026', 'Your opening balance', '', '100.000'],
      ['02/11/2026', 'A', '-1.000', '99.000'],
      ['30/11/2026', 'Your closing balance', '', '99.000'],
    ]);
    expect(s.rows).toHaveLength(1);
    expect(s.reconciliation).toMatchObject({ opening: 100_000, closing: 99_000, checked: 1 });
  });
  it('finds them in another column when the line has no date', () => {
    const s = read(DAB, [
      ['Opening balance', '', '', '100.000'],
      ['02/11/2026', 'A', '-1.000', '99.000'],
      ['Closing balance', '', '', '99.000'],
    ]);
    expect(s.rows).toHaveLength(1);
    expect(s.skipped).toEqual([]);
    expect(s.reconciliation).toMatchObject({ opening: 100_000, closing: 99_000, matched: 1 });
  });
  it('takes them as whole words only', () => {
    const s = read(DAB, [
      ['02/11/2026', 'Preopening balance check', '-1.000', ''],
      ['03/11/2026', 'Enclosing balance sheet', '-2.000', ''],
    ]);
    expect(amounts(s)).toEqual([-1000, -2000]);
  });
  it('keeps a dated transaction that has the words outside its description', () => {
    const s = read(
      ['date', 'description', 'amount', 'reference'],
      [
        ['02/11/2026', 'A', '-1.000', 'B/F 2291'],
        ['03/11/2026', 'B', '-2.000', 'C/F 2292'],
      ],
    );
    expect(amounts(s)).toEqual([-1000, -2000]);
  });
  it('does not make a transaction of an opening line that repeats its figure', () => {
    const s = read(DDCB, [
      ['01/11/2026', 'Opening balance', '', '100.000', '100.000'],
      ['02/11/2026', 'A', '1.000', '', '99.000'],
    ]);
    expect(amounts(s)).toEqual([-1000]);
    expect(s.reconciliation.opening).toBe(100_000);
  });
  it('reads the opening figure from the amount or the credit column, and the closing one from the amount', () => {
    const a = read(
      ['date', 'description', 'amount'],
      [
        ['01/11/2026', 'Opening balance', '100.000'],
        ['30/11/2026', 'Closing balance', '90.000'],
      ],
    );
    expect(a.reconciliation).toMatchObject({ opening: 100_000, closing: 90_000 });
    const c = read(
      ['date', 'description', 'debit', 'credit'],
      [['01/11/2026', 'Opening balance', '', '100.000']],
    );
    expect(c.reconciliation.opening).toBe(100_000);
  });
  it('changes nothing for an opening or closing line with no figure', () => {
    const s = read(DDCB, [
      ['01/11/2026', 'Opening balance', '', '', ''],
      ['02/11/2026', 'A', '1.000', '', '99.000'],
      ['30/11/2026', 'Closing balance', '', '', ''],
    ]);
    expect(s.reconciliation).toMatchObject({ opening: 100_000, closing: 99_000 });
    const none = read(
      ['date', 'description', 'debit', 'credit'],
      [
        ['01/11/2026', 'Opening balance', '', ''],
        ['30/11/2026', 'Closing balance', '', ''],
      ],
    );
    expect(none.reconciliation.opening).toBeUndefined();
    expect(none.reconciliation.closing).toBeUndefined();
  });
  it('keeps a transaction whose text holds one of the phrases', () => {
    const s = read(DDCB, [
      ['01/11/2026', 'Opening balance', '', '', '100.000'],
      ['02/11/2026', 'EXPERIAN CREDIT REPORT', '10.000', '', '90.000'],
      ['03/11/2026', 'ANNUAL REPORT FEE', '5.000', '', '85.000'],
      ['04/11/2026', 'Übertrag auf Sparkonto', '20.000', '', '65.000'],
      ['05/11/2026', 'Fee for balance brought forward', '1.000', '', '64.000'],
      ['06/11/2026', 'Opening balance adjustment', '', '4.000', '68.000'],
      ['07/11/2026', 'Refund of closing balance', '', '2.000', '70.000'],
      ['30/11/2026', 'Closing balance', '', '', '70.000'],
    ]);
    expect(amounts(s)).toEqual([-10_000, -5_000, -20_000, -1_000, 4_000, 2_000]);
    expect(s.skipped).toEqual([]);
    expect(s.reconciliation).toMatchObject({
      checked: 6,
      matched: 6,
      opening: 100_000,
      closing: 70_000,
    });
  });
  it('keeps it without a balance column too', () => {
    const s = read(
      ['date', 'description', 'amount'],
      [
        ['02/11/2026', 'EXPERIAN CREDIT REPORT', '-10.000'],
        ['03/11/2026', 'Refund of closing balance', '2.000'],
      ],
    );
    expect(amounts(s)).toEqual([-10_000, 2_000]);
    expect(s.reconciliation.opening).toBeUndefined();
    expect(s.reconciliation.closing).toBeUndefined();
  });
  it('reads a carried balance named by one everyday word only when that is the whole line', () => {
    const s = read(DDCB, [
      ['01/11/2026', 'Report', '', '', '100.000'],
      ['02/11/2026', 'CARTE ACHAT', '1.000', '', '99.000'],
      ['', 'RATING REPORT', '', '', ''],
    ]);
    expect(s.rows.map((r) => r.description)).toEqual(['CARTE ACHAT RATING REPORT']);
    expect(s.reconciliation).toMatchObject({ opening: 100_000, checked: 1, matched: 1 });
    const de = read(DDCB, [['01/11/2026', 'Übertrag', '', '', '100.000']]);
    expect(de.reconciliation.opening).toBe(100_000);
    expect(amounts(read(DDCB, [['01/11/2026', 'Report', '5.000', '', '95.000']]))).toEqual([-5000]);
  });
  it('takes a line of totals only when it starts with the word', () => {
    const s = read(DAB, [
      ['02/11/2026', 'A', '-1.000', ''],
      ['', 'Total', '-1.000', ''],
      ['', 'Payment total due', '', ''],
    ]);
    expect(s.skipped).toEqual([]);
    expect(s.rows[0]!.description).toBe('A Payment total due');
  });
  it('adds a line of text to the transaction above, and skips one that carries money', () => {
    const s = read(DAB, [
      ['02/11/2026', '', '-1.000', ''],
      ['', 'More about it', '', ''],
      ['', 'A stray figure', '5.000', ''],
      ['', 'Another', '', '7.000'],
    ]);
    expect(s.rows[0]!.description).toBe('More about it');
    expect(s.skipped).toEqual([
      { line: 4, reason: 'No date' },
      { line: 5, reason: 'No date' },
    ]);
  });
  it('skips a dated line with no amount and no balance, and says why', () => {
    const s = read(
      ['date', 'description', 'debit', 'credit'],
      [
        ['02/11/2026', 'A', '', ''],
        ['03/11/2026', 'B', '1.000', ''],
      ],
    );
    expect(s.skipped).toEqual([{ line: 2, reason: 'No amount' }]);
    expect(amounts(s)).toEqual([-1000]);
  });
  it('reads an empty statement', () => {
    const s = read(DAB, []);
    expect(s).toMatchObject({ rows: [], skipped: [], descending: false });
    expect(s.from).toBeUndefined();
    expect(s.to).toBeUndefined();
  });
});

describe('a debit or credit column beside the amount', () => {
  const cols: Role[] = ['date', 'description', 'amount', 'type', 'balance'];

  it('decides the direction, with a dot after the mark or without', () => {
    const s = read(cols, [
      ['02/11/2026', 'A', '1.000', 'Dr.', ''],
      ['03/11/2026', 'B', '-2.000', 'CR', ''],
      ['04/11/2026', 'C', '3.000', 'Dr..', ''],
      ['05/11/2026', 'D', '4.000', 'Card', ''],
      ['06/11/2026', 'E', '5.000', 'D R', ''],
    ]);
    expect(amounts(s)).toEqual([-1000, 2000, -3000, 4000, 5000]);
  });
  it('counts as a sign, so the first line is not guessed', () => {
    const s = read(cols, [
      ['02/11/2026', 'Coffee', '1.500', 'CR', '101.500'],
      ['03/11/2026', 'Tea', '1.000', 'DR', '100.500'],
    ]);
    expect(amounts(s)).toEqual([1500, -1000]);
    expect(s.reconciliation).toMatchObject({ unverified: [], opening: 100_000, matched: 1 });
  });
});

describe('the running balance, at the edges', () => {
  it('takes a balance carried over between pages for neither the opening nor the closing one', () => {
    const top = ['01/11/2026', 'Opening balance', '', '100.000'];
    const coffee = ['02/11/2026', 'Coffee', '10.000', '90.000'];
    const rent = ['03/11/2026', 'Rent', '20.000', '70.000'];
    for (const carried of ['Balance brought forward', 'Carried forward', 'Übertrag']) {
      const s = read(DAB, [top, coffee, ['', carried, '', '90.000'], rent]);
      expect(amounts(s), carried).toEqual([-10_000, -20_000]);
      expect(s.reconciliation, carried).toMatchObject({
        opening: 100_000,
        closing: 70_000,
        mismatched: [],
        unread: [],
      });
      expect(isSound(s.reconciliation), carried).toBe(true);
    }
  });
  it('finds the stated balances of a statement printed newest first', () => {
    const s = read(DAB, [
      ['30/11/2026', 'Closing balance', '', '70.000'],
      ['03/11/2026', 'Rent', '20.000', '70.000'],
      ['', 'Balance brought forward', '', '90.000'],
      ['02/11/2026', 'Coffee', '10.000', '90.000'],
      ['01/11/2026', 'Opening balance', '', '100.000'],
    ]);
    expect(amounts(s)).toEqual([-10_000, -20_000]);
    expect(s.reconciliation).toMatchObject({ opening: 100_000, closing: 70_000, mismatched: [] });
  });
  it('finds both balances in a summary above or below the transactions', () => {
    const sums = [
      ['', 'Opening balance', '', '100.000'],
      ['', 'Closing balance', '', '70.000'],
    ];
    const rows = [
      ['02/11/2026', 'Coffee', '10.000', '90.000'],
      ['03/11/2026', 'Rent', '20.000', '70.000'],
    ];
    for (const table of [
      [...sums, ...rows],
      [...rows, ...sums],
    ]) {
      const s = read(DAB, table);
      expect(amounts(s)).toEqual([-10_000, -20_000]);
      expect(s.reconciliation).toMatchObject({ opening: 100_000, closing: 70_000 });
    }
  });
  it('does not open on a balance carried over at the foot of the last page', () => {
    const s = read(DAB, [
      ['02/11/2026', 'Coffee', '-10.000', '90.000'],
      ['', 'Übertrag', '', '90.000'],
    ]);
    expect(s.reconciliation).toMatchObject({ opening: 100_000, closing: 90_000, mismatched: [] });
  });
  it('works an amount out of the balance when the line has none', () => {
    const s = read(DDCB, [
      ['01/11/2026', 'Opening balance', '', '', '100.000'],
      ['02/11/2026', 'A', '1.000', '', '99.000'],
      ['03/11/2026', 'Fee', '', '', '98.500'],
      ['04/11/2026', 'Unreadable', 'n/a', '', '98.000'],
    ]);
    expect(amounts(s)).toEqual([-1000, -500, -500]);
    expect(s.reconciliation).toMatchObject({ checked: 3, matched: 3, mismatched: [], inferred: 2 });
    const one = read(DAB, [
      ['01/11/2026', 'Opening balance', '', '100.000'],
      ['02/11/2026', 'Unreadable', 'n/a', '98.000'],
    ]);
    expect(amounts(one)).toEqual([-2000]);
  });
  it('trusts the debit and credit columns over the balance', () => {
    const s = read(DDCB, [
      ['01/11/2026', 'Opening balance', '', '', '100.000'],
      ['02/11/2026', 'A', '4.250', '', '104.250'],
    ]);
    expect(amounts(s)).toEqual([-4250]);
    expect(s.reconciliation).toMatchObject({ mismatched: [3], matched: 0, inferred: 0 });
  });
  it('trusts a signed amount over the balance', () => {
    const s = read(DAB, [
      ['01/11/2026', 'Opening balance', '', '100.000'],
      ['02/11/2026', 'A', '-4.250', '104.250'],
    ]);
    expect(amounts(s)).toEqual([-4250]);
    expect(s.reconciliation).toMatchObject({ mismatched: [3], matched: 0, inferred: 0 });
  });
  it('flags an unsigned amount the balance does not agree with, and leaves it as written', () => {
    const s = read(DAB, [
      ['01/11/2026', 'Opening balance', '', '100.000'],
      ['02/11/2026', 'A', '1.500', '98.000'],
    ]);
    expect(amounts(s)).toEqual([1500]);
    expect(s.reconciliation).toMatchObject({ mismatched: [3], matched: 0, inferred: 0 });
  });
  it('counts only the signs it changed', () => {
    const s = read(DAB, [
      ['01/11/2026', 'Opening balance', '', '100.000'],
      ['02/11/2026', 'A', '1.000', '99.000'],
      ['03/11/2026', 'B', '2.000', '97.000'],
      ['04/11/2026', 'C', '3.000', '100.000'],
    ]);
    expect(amounts(s)).toEqual([-1000, -2000, 3000]);
    expect(s.reconciliation).toMatchObject({ inferred: 2, matched: 3 });
  });
  it('still works out an unsigned amount when other lines carry a sign', () => {
    const s = read(DAB, [
      ['01/11/2026', 'Opening balance', '', '100.000'],
      ['02/11/2026', 'A', '-1.000', '99.000'],
      ['03/11/2026', 'B', '2.000', '97.000'],
      ['04/11/2026', 'C', '3.000', '100.000'],
      ['05/11/2026', 'D', '4.000', '99.000'],
      ['06/11/2026', 'E', '5.000', '94.000'],
    ]);
    expect(amounts(s)).toEqual([-1000, -2000, 3000, 4000, -5000]);
    expect(s.reconciliation).toMatchObject({ inferred: 2, matched: 4, mismatched: [6] });
  });
  it('reads unmarked amounts as the opposite of the marked ones', () => {
    const DA: Role[] = ['date', 'description', 'amount'];
    const card = read(DA, [
      ['02/11/2026', 'A', '12.500'],
      ['03/11/2026', 'Payment', '40.000 CR'],
      ['04/11/2026', 'B', '3.000'],
    ]);
    expect(amounts(card)).toEqual([-12_500, 40_000, -3_000]);
    const debits = read(DA, [
      ['02/11/2026', 'A', '12.500 DR'],
      ['03/11/2026', 'Salary', '40.000'],
    ]);
    expect(amounts(debits)).toEqual([-12_500, 40_000]);
    const german = read(DA, [
      ['02/11/2026', 'A', '12.500'],
      ['03/11/2026', 'Gehalt', '40.000 H'],
    ]);
    expect(amounts(german)).toEqual([-12_500, 40_000]);
    // Both marks are in use, so an unmarked amount is not explained by either.
    const both = read(DA, [
      ['02/11/2026', 'A', '12.500 DR'],
      ['03/11/2026', 'B', '40.000 CR'],
      ['04/11/2026', 'C', '5.000'],
      ['05/11/2026', 'D', '-6.000'],
    ]);
    expect(amounts(both)).toEqual([-12_500, 40_000, 5_000, -6_000]);
    // The mark on a balance is not one on a transaction.
    const balance = read(DA, [
      ['01/11/2026', 'Opening balance', '100.000 CR'],
      ['02/11/2026', 'A', '12.500'],
    ]);
    expect(amounts(balance)).toEqual([12_500]);
    const beside = read(DA, [
      ['01/11/2026', 'Opening balance', '100.000 DR'],
      ['02/11/2026', 'A', '12.500'],
      ['03/11/2026', 'Payment', '40.000 CR'],
      ['30/11/2026', 'Closing balance', '72.500 DR'],
    ]);
    expect(amounts(beside)).toEqual([-12_500, 40_000]);
    // Nor is one that stands above the heading row.
    const above = parseStatement(
      [
        ['', 'Credit limit', '500.000 CR'],
        ['Date', 'Description', 'Amount'],
        ['02/11/2026', 'A', '12.500'],
      ],
      { header: 1, columns: DA, dateOrder: 'dmy', decimal: '.' },
      { exp: 3 },
    );
    expect(amounts(above)).toEqual([12_500]);
    // A sign of its own still decides, whatever the other rows carry.
    const signed = read(DA, [
      ['02/11/2026', 'A', '-12.500'],
      ['03/11/2026', 'B', '+5.000'],
      ['04/11/2026', 'C', '40.000 CR'],
    ]);
    expect(amounts(signed)).toEqual([-12_500, 5_000, 40_000]);
  });
  it('lets the running balance overrule an unmarked amount', () => {
    const s = read(DAB, [
      ['02/11/2026', 'A', '12.500', '87.500'],
      ['03/11/2026', 'Payment', '40.000 CR', '127.500'],
      ['04/11/2026', 'B', '3.000', '124.500'],
      ['05/11/2026', 'Interest', '1.000', '125.500'],
    ]);
    expect(amounts(s)).toEqual([-12_500, 40_000, -3_000, 1_000]);
    expect(s.reconciliation).toMatchObject({ opening: 100_000, checked: 3, matched: 3 });
  });
  it('carries the balance across a line that states none', () => {
    const s = read(DAB, [
      ['01/11/2026', 'Opening balance', '', '100.000'],
      ['02/11/2026', 'A', '-1.500', ''],
      ['03/11/2026', 'B', '-2.000', '96.500'],
    ]);
    expect(s.reconciliation).toMatchObject({ checked: 1, matched: 1, mismatched: [] });
    expect(s.reconciliation.closing).toBe(96_500);
  });
  it('starts from the first line that states a balance', () => {
    const s = read(DAB, [
      ['02/11/2026', 'A', '-1.500', ''],
      ['03/11/2026', 'B', '-2.000', '96.500'],
      ['04/11/2026', 'C', '-0.500', '96.000'],
    ]);
    expect(s.reconciliation).toMatchObject({
      checked: 1,
      matched: 1,
      mismatched: [],
      opening: 98_500,
      closing: 96_000,
    });
  });
  it('adds what follows the last stated balance to the closing figure', () => {
    const s = read(DAB, [
      ['02/11/2026', 'A', '-1.500', '98.500'],
      ['03/11/2026', 'B', '-2.000', ''],
    ]);
    expect(s.reconciliation.closing).toBe(96_500);
  });
  it('guesses the first line only when nothing in the statement carries a sign', () => {
    const unsigned = read(DAB, [
      ['02/11/2026', 'Coffee', '1.500', '98.500'],
      ['03/11/2026', 'Fee', '', '98.000'],
    ]);
    expect(amounts(unsigned)).toEqual([-1500, -500]);
    expect(unsigned.reconciliation).toMatchObject({ unverified: [2], opening: 100_000 });

    const mixed = read(DAB, [
      ['02/11/2026', 'Coffee', '1.500', '101.500'],
      ['03/11/2026', 'Tea', '-2.000', '99.500'],
    ]);
    expect(amounts(mixed)).toEqual([1500, -2000]);
    expect(mixed.reconciliation).toMatchObject({ unverified: [], opening: 100_000 });

    const signed = read(DAB, [['02/11/2026', 'Refund reversed', '-1.500', '98.500']]);
    expect(amounts(signed)).toEqual([-1500]);
    expect(signed.reconciliation).toMatchObject({ unverified: [], opening: 100_000 });
  });
  it('takes a first line with a balance and no amount as the opening balance', () => {
    const s = read(DAB, [
      ['01/11/2026', 'Balance', '', '100.000'],
      ['02/11/2026', 'A', '-1.000', '99.000'],
    ]);
    expect(s.rows.map((r) => r.description)).toEqual(['A']);
    expect(s.skipped).toEqual([{ line: 2, reason: 'No amount' }]);
    expect(s.reconciliation).toMatchObject({ opening: 100_000, checked: 1, matched: 1 });
  });
  it('lists every line it leaves out, in order', () => {
    const s = read(DAB, [
      ['01/11/2026', 'Balance', '', '100.000'],
      ['02/11/2026', 'Waived fee', '0.000', '100.000'],
      ['03/11/2026', 'A', '-1.000', '99.000'],
      ['04/11/2026', 'Notice', '', '99.000'],
      ['05/11/2026', 'Notice', '', ''],
    ]);
    expect(s.skipped).toEqual([
      { line: 2, reason: 'No amount' },
      { line: 3, reason: 'Zero amount' },
      { line: 5, reason: 'No amount' },
      { line: 6, reason: 'No amount' },
    ]);
  });
  it('keeps the stated opening and closing balances when the lines disagree with them', () => {
    const s = read(DDCB, [
      ['01/11/2026', 'Opening balance', '', '', '100.000'],
      ['02/11/2026', 'A', '4.250', '', '90.000'],
      ['30/11/2026', 'Closing balance', '', '', '95.750'],
    ]);
    expect(s.reconciliation).toMatchObject({ opening: 100_000, closing: 95_750, mismatched: [3] });
  });
});

describe('whether everything was read', () => {
  const OPEN = ['01/11/2026', 'Opening balance', '', '', '100.000'];
  const sound = (...rows: string[][]) => {
    const { reconciliation: r } = read(DDCB, [OPEN, ...rows]);
    return { unread: r.unread, ends: r.ends, closing: r.closing, sound: isSound(r) };
  };
  const COFFEE = ['02/11/2026', 'Coffee', '3.500', '', '96.500'];

  it('is so when every line follows and the stated closing balance agrees', () => {
    expect(sound(COFFEE)).toEqual({ unread: [], ends: 96_500, closing: 96_500, sound: true });
    expect(sound(COFFEE, ['30/11/2026', 'Closing balance', '', '', '96.500']).sound).toBe(true);
  });
  it('is not while a line with an amount or a balance was left out', () => {
    const cases: string[][] = [
      ['', 'Rent', '50.000', '', '46.500'],
      ['31/02/2026', 'Rent', '50.000', '', ''],
      ['soon', 'Rent', '', '', '46.500'],
      ['03/11/2026', 'Rent', '50.0.00', '', ''],
      ['', 'Rent', '50.0.00', '', ''],
      ['', '', '', '', '46.500'],
    ];
    for (const row of cases) {
      expect(sound(COFFEE, row)).toMatchObject({ unread: [4], sound: false });
    }
  });
  it('is not when the line left out holds a short whole number beside its text', () => {
    expect(sound(COFFEE, ['', 'Rent', '50', '', ''])).toMatchObject({ unread: [4], sound: false });
  });
  it('is not when one letter has slipped into the figure of a line left out', () => {
    expect(sound(COFFEE, ['', 'Rent', '5O.000', '', ''])).toMatchObject({
      unread: [4],
      sound: false,
    });
  });
  it('is not when an undated balance stands before the first transaction', () => {
    expect(sound(['', 'Kontostand', '', '', '100.000'], COFFEE)).toMatchObject({
      unread: [3],
      sound: false,
    });
  });
  it('is not when a balance that cannot be read follows a line without one', () => {
    expect(
      sound(COFFEE, ['03/11/2026', 'Tea', '2.000', '', ''], ['', '', '', '', '94.5.00']),
    ).toMatchObject({ unread: [5], sound: false });
  });
  it('does not mind a page number, however it is written', () => {
    for (const page of ['1/3', '1of3', '1 (of 3)', 'Page 2 of 12', '12']) {
      expect(sound(COFFEE, ['', ' ', '', '', page]), page).toMatchObject({
        unread: [],
        sound: true,
      });
    }
  });
  it('does not mind lines that hold neither', () => {
    const quiet = sound(
      ['Date', 'Description', 'Debit', 'Credit', 'Balance'],
      COFFEE,
      ['Page 1 of 3', '', '', '', 'Page 1 of 3'],
      ['', '', '', '', '1 / 3'],
      ['', '', '', '', '3'],
      ['', 'Total', '3.500', '0.000', '96.500'],
      ['03/11/2026', 'Waived fee', '0.000', '', '96.500'],
      ['04/11/2026', 'Notice', '', '', '96.500'],
      ['05/11/2026', 'Notice', '', '', ''],
    );
    expect(quiet).toMatchObject({ unread: [], sound: true });
  });
  it('does not mind a last line that only says the balance again', () => {
    expect(sound(COFFEE, ['', 'Saldo', '', '', '96.500'])).toMatchObject({
      unread: [],
      sound: true,
    });
    expect(sound(COFFEE, ['', 'Saldo', '', '', '96.400'])).toMatchObject({ unread: [4] });
    expect(sound(COFFEE, ['', 'Rent', '50.0.00', '', '96.500'])).toMatchObject({ unread: [4] });
  });
  it('is not when the stated closing balance is another one', () => {
    expect(sound(COFFEE, ['30/11/2026', 'Closing balance', '', '', '46.500'])).toEqual({
      unread: [],
      ends: 96_500,
      closing: 46_500,
      sound: false,
    });
  });
  it('is not when a line does not follow, a direction was guessed or nothing could be checked', () => {
    expect(sound(['02/11/2026', 'Coffee', '3.500', '', '90.000']).sound).toBe(false);
    const guessed = read(DAB, [
      ['02/11/2026', 'Coffee', '3.500', '96.500'],
      ['03/11/2026', 'Tea', '2.000', '94.500'],
    ]).reconciliation;
    expect(guessed).toMatchObject({ checked: 1, unverified: [2] });
    expect(isSound(guessed)).toBe(false);
    const bare = read(['date', 'description', 'amount'], [['02/11/2026', 'Coffee', '-3.500']]);
    expect(isSound(bare.reconciliation)).toBe(false);
  });
});

describe('the order of a statement', () => {
  const order = (...days: string[]) =>
    read(
      ['date', 'description', 'amount'],
      days.map((d, i) => [`${d}/11/2026`, `row ${i}`, '-1.000']),
    );

  it('is newest-first when more lines step back than forward', () => {
    expect(order('03', '02', '01').descending).toBe(true);
    expect(order('03', '03', '03', '02').descending).toBe(true);
    expect(order('03', '02', '01').rows.map((r) => r.description)).toEqual([
      'row 2',
      'row 1',
      'row 0',
    ]);
  });
  it('runs from the earliest day to the latest, whatever the order of the lines', () => {
    const s = order('02', '01', '03', '05', '04');
    expect([s.from, s.to]).toEqual(['2026-11-01', '2026-11-05']);
    expect([order().from, order().to]).toEqual([undefined, undefined]);
  });
  it('is oldest-first otherwise', () => {
    expect(order('01', '02', '03', '02').descending).toBe(false);
    expect(order('01', '01', '01', '02').descending).toBe(false);
    expect(order('05', '05', '05').descending).toBe(false);
  });
});

describe('word lists', () => {
  it('are split into phrases with single spaces and no empty entries', () => {
    expect(phrases('Opening   Balance||b/f\n\n  Solde  précédent ')).toEqual([
      'opening balance',
      'b/f',
      'solde precedent',
    ]);
  });
});
