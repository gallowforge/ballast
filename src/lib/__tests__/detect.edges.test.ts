import { describe, expect, it } from 'vitest';
import {
  ROLE_LABELS,
  detectMapping,
  findHeader,
  mappingProblems,
  roleFor,
  type Mapping,
  type Role,
} from '../import/detect';

const columns = (rows: string[][]) => detectMapping(rows).columns;
/** Rows of a statement whose first two columns are a date and a description. */
const dated = (...rest: string[][]) =>
  rest.map((r, i) => [`${String(i + 1).padStart(2, '0')}/11/2026`, `Row ${i}`, ...r]);

describe('column roles', () => {
  it('each have a label of their own', () => {
    const labels = Object.values(ROLE_LABELS);
    expect(Object.keys(ROLE_LABELS)).toHaveLength(11);
    expect(labels.every((l) => l.length > 0)).toBe(true);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe('header words, at the edges', () => {
  it.each([
    ['Amount (signed)', 'amount'],
    ['Balance (after each line)', 'balance'],
    ['Amount/USD', 'amount'],
    ['Balance_EUR', 'balance'],
    ['Transaction date UTC', 'date'],
    ['Money in USD', 'credit'],
    ['Paid in GBP', 'credit'],
    ['In USD', 'credit'],
    ['Money out USD', 'debit'],
    ['Balance in EUR', 'balance'],
    ['Value date in EUR', 'valueDate'],
    ['Saldo em BRL', 'balance'],
    ['So tien VND', 'amount'],
    ['Data waluty PLN', 'valueDate'],
    ['Amount remaining', null],
    ['Balance within EUR', null],
    ['Balance week EUR', null],
    ['Something in USD', null],
  ])('%j → %s', (cell, role) => expect(roleFor(cell)).toBe(role));
});

describe('the header row, at the edges', () => {
  const head = ['Date', 'Description', 'Amount'];
  const filler = (n: number) => Array.from({ length: n }, (_, i) => [`note ${i}`]);

  it('is looked for in the first forty rows', () => {
    expect(findHeader([...filler(39), head])).toBe(39);
    expect(findHeader([...filler(40), head])).toBe(-1);
  });
  it('needs a date and one more heading', () => {
    expect(findHeader([['Description', 'Amount', 'Balance']])).toBe(-1);
    expect(findHeader([['Date', 'x', 'y']])).toBe(-1);
  });
  it('is the first of two rows that name as much', () => {
    expect(findHeader([head, head])).toBe(0);
    expect(findHeader([['Date', 'Amount'], head])).toBe(1);
  });
});

describe('columns named by the header', () => {
  it('leaves a heading it does not know to be worked out from the values', () => {
    const m = detectMapping([
      ['Date', 'Whatever', 'Amount'],
      ['01/11/2026', 'Coffee shop', '-1.50'],
    ]);
    expect(m.columns).toEqual(['date', 'description', 'amount']);
  });
  it('gives the description to the heading with the longer text on average', () => {
    const head = ['Date', 'Details', 'Description', 'Amount'];
    const row = (a: string, b: string, i: number) => [`0${i + 1}/11/2026`, a, b, '-1.50'];
    const many = Array<string>(6).fill('aaaaa');
    expect(columns([head, ...many.map((a, i) => row(a, i < 2 ? 'bbbbbbbbbbbb' : '', i))])).toEqual([
      'date',
      'ignore',
      'description',
      'amount',
    ]);
    expect(columns([head, ...many.map((b, i) => row(i < 2 ? 'aaaaaaaaaaaa' : '', b, i))])).toEqual([
      'date',
      'description',
      'ignore',
      'amount',
    ]);
    expect(columns([head, ...many.map((a, i) => row(a, 'bbbbb', i))])).toEqual([
      'date',
      'description',
      'ignore',
      'amount',
    ]);
  });
  it('gives any other role to the first heading that names it', () => {
    expect(
      columns([
        ['Date', 'Posting date', 'Description', 'Amount'],
        ['1/11/2026', '01/11/2026 10:00', 'Coffee', '-1.50'],
      ]),
    ).toEqual(['date', 'ignore', 'description', 'amount']);
  });
});

describe('a date heading over a column that holds no dates', () => {
  it('is the currency when every value is a currency code', () => {
    expect(
      columns([
        ['Valuta', 'Date', 'Description', 'Amount'],
        ['EUR', '01/11/2026', 'Coffee', '-1.50'],
        [' usd ', '02/11/2026', 'Tea', '-2.50'],
      ]),
    ).toEqual(['currency', 'date', 'description', 'amount']);
  });
  it('is ignored when some value is not a code', () => {
    expect(
      columns([
        ['Date', 'Valuta', 'Description', 'Amount'],
        ['01/11/2026', 'EUR', 'Coffee', '-1.50'],
        ['02/11/2026', 'hello', 'Tea', '-2.50'],
      ]),
    ).toEqual(['date', 'ignore', 'description', 'amount']);
  });
  it('is ignored when another column is already the currency', () => {
    expect(
      columns([
        ['Date', 'Valuta', 'Currency', 'Description', 'Amount'],
        ['01/11/2026', 'EUR', 'EUR', 'Coffee', '-1.50'],
      ]),
    ).toEqual(['date', 'ignore', 'currency', 'description', 'amount']);
    expect(
      columns([
        ['Date', 'Valuta', 'Description', 'Amount'],
        ['EUR', 'USD', 'Coffee', '-1.50'],
      ]),
    ).toEqual(['currency', 'ignore', 'description', 'amount']);
  });
  it('frees the date to be found among the other columns', () => {
    expect(
      columns([
        ['Date', 'Description', 'Amount', ''],
        ['n/a', 'Coffee', '-1.50', '01/11/2026'],
        ['n/a', 'Tea', '-2.50', '02/11/2026'],
      ]),
    ).toEqual(['ignore', 'description', 'amount', 'date']);
    expect(
      columns([
        ['Date', 'Valuta', 'Description', 'Amount', ''],
        ['n/a', 'EUR', 'Coffee', '-1.50', '01/11/2026'],
        ['n/a', 'USD', 'Tea', '-2.50', '02/11/2026'],
      ]),
    ).toEqual(['ignore', 'currency', 'description', 'amount', 'date']);
  });
});

describe('columns worked out from their values', () => {
  it('takes a lone value date as the date, and looks for no other', () => {
    expect(
      columns([
        ['Value date', 'Description', 'Amount', ''],
        ['01/11/2026', 'Coffee', '-1.50', '03/11/2026'],
      ]),
    ).toEqual(['date', 'description', 'amount', 'ignore']);
  });
  it('looks for no second date when the header names one', () => {
    expect(
      columns([
        ['Date', 'Description', 'Amount', ''],
        ['01/11/2026', 'Coffee', '-1.50', '03/11/2026'],
      ]),
    ).toEqual(['date', 'description', 'amount', 'ignore']);
  });
  it('leaves named columns alone', () => {
    expect(
      columns([
        ['Date', 'Balance', 'Description', ''],
        ['01/11/2026', '98.50', 'Coffee', '-1.50'],
        ['02/11/2026', '96.00', 'Tea', '-2.50'],
      ]),
    ).toEqual(['date', 'balance', 'description', 'amount']);
  });
  it('reads a table with no header, whatever the order and however ragged', () => {
    const m = detectMapping([
      ['Coffee shop', '01/11/2026', '1.50'],
      ['Tea house', '02/11/2026', '2.50'],
    ]);
    expect(m).toEqual({
      header: -1,
      columns: ['description', 'date', 'amount'],
      dateOrder: 'dmy',
      decimal: '.',
    });
    expect(
      columns([
        ['01/11/2026', 'Coffee', '1.50'],
        ['02/11/2026', 'Tea', '2.50'],
        ['03/11/2026', 'Note'],
        ['04/11/2026', 'Memo'],
      ]),
    ).toEqual(['date', 'description', 'amount']);
    expect(
      columns([
        ['01/11/2026', 'Coffee', '1.50'],
        ['02/11/2026', 'Tea', '2.50'],
        ['03/11/2026', 'Note', '  '],
        ['04/11/2026', 'Memo', ' '],
      ]),
    ).toEqual(['date', 'description', 'amount']);
  });
  it('reads a table with nothing but dates and amounts', () => {
    expect(
      columns([
        ['01/11/2026', '1.50'],
        ['02/11/2026', '2.50'],
      ]),
    ).toEqual(['date', 'amount']);
  });
  it('needs more than six dates in ten to call a column the date', () => {
    expect(
      columns([
        ['01/11/2026', 'Coffee', '1.50'],
        ['02/11/2026', 'Tea', '2.50'],
        ['03/11/2026', 'Milk', '3.50'],
        ['see above', 'Bread', '4.50'],
        ['see above', 'Rice', '5.50'],
      ]),
    ).toEqual(['ignore', 'description', 'amount']);
  });
  it('looks for no amount when the header names money in any form', () => {
    for (const money of ['Debit', 'Credit', 'Amount']) {
      expect(
        columns([['Date', 'Description', money, ''], ...dated(['1.50', '7.25'], ['2.50', '8.25'])]),
        money,
      ).toEqual(['date', 'description', money.toLowerCase(), 'ignore']);
    }
  });

  describe('a column of numbers', () => {
    const third = (...values: string[]) =>
      columns([['Date', 'Description', ''], ...dated(...values.map((v) => [v]))])[2];

    it('is money when most values are amounts and enough carry decimals', () => {
      expect(third('1.50', '2.50', '3.50', '4.50', 'n/a')).toBe('amount');
      expect(third('1.50', '2.50', '3.50', '4.50', '5', '6', '7', '8', '9', '10')).toBe('amount');
      expect(third('12.5 CR', '3.5 DR', '7.5 DR')).toBe('amount');
    });
    it('is not money when six values in ten or fewer are amounts', () => {
      expect(third('1.50', '2.50', '3.50', 'abc', 'def')).toBe('ignore');
      expect(third('1.50', '2.50', 'abc', 'def', 'ghi')).toBe('ignore');
    });
    it('is not money when three values in ten or fewer carry decimals', () => {
      expect(third('1001', '1002', '1003')).toBe('ignore');
      expect(third('1.50', '2.50', '3.50', '4', '5', '6', '7', '8', '9', '10')).toBe('ignore');
    });
  });

  it('shares three, two or one columns of numbers out, keeping a balance the header names', () => {
    const three = dated(['1.50', '', '98.50', '7.25'], ['', '2.50', '101.00', '8.25']);
    expect(
      columns([['Date', 'Description', '', '', ''], ...three.map((r) => r.slice(0, 5))]),
    ).toEqual(['date', 'description', 'debit', 'credit', 'balance']);
    const all = dated(['98.50', '1.50', '7.25', '9.75'], ['101.00', '2.50', '8.25', '9.25']);
    expect(columns([['Date', 'Description', 'Balance', '', '', ''], ...all])).toEqual([
      'date',
      'description',
      'balance',
      'debit',
      'credit',
      'ignore',
    ]);
    expect(
      columns([['Date', 'Description', 'Balance', '', ''], ...all.map((r) => r.slice(0, 5))]),
    ).toEqual(['date', 'description', 'balance', 'amount', 'ignore']);
    expect(columns([['Date', 'Description', '', ''], ...all.map((r) => r.slice(0, 4))])).toEqual([
      'date',
      'description',
      'amount',
      'balance',
    ]);
  });
});

describe('the description, when no heading names it', () => {
  const head = ['Date', '', 'Amount', ''];
  const rows = (pairs: [string, string][]) =>
    pairs.map(([a, b], i) => [`0${i + 1}/11/2026`, a, '-1.50', b]);

  it('is never a column of amounts or of dates', () => {
    expect(
      columns([
        head,
        ...rows([
          ['ab', '1,234,567.89'],
          ['cd', '2,345,678.90'],
        ]),
      ]),
    ).toEqual(['date', 'description', 'amount', 'ignore']);
    expect(
      columns([
        head,
        ...rows([
          ['ab', '2026-11-02 10:00:00'],
          ['cd', '2026-11-03 11:00:00'],
        ]),
      ]),
    ).toEqual(['date', 'description', 'amount', 'ignore']);
  });
  it('may be a column where half the values look like amounts or dates', () => {
    const half = (a: string, b: string) =>
      columns([
        ['Date', '', 'Amount'],
        ...dated([a], [b], ['abc'], ['def']).map((r) => [r[0]!, r[2]!, '-1.50']),
      ]);
    expect(half('1.50', '2.50')).toEqual(['date', 'description', 'amount']);
    expect(half('01/11/2026', '02/11/2026')).toEqual(['date', 'description', 'amount']);
  });
  it('is the column with the longer text on average, and the first of two that tie', () => {
    const six = [0, 1, 2, 3, 4, 5];
    expect(
      columns([head, ...rows(six.map((i) => ['aaaaa', i < 2 ? 'bbbbbbbbbbbb' : '']))]),
    ).toEqual(['date', 'ignore', 'amount', 'description']);
    expect(
      columns([head, ...rows(six.map((i) => [i < 2 ? 'aaaaaaaaaaaa' : '', 'bbbbb']))]),
    ).toEqual(['date', 'description', 'amount', 'ignore']);
    expect(columns([head, ...rows(six.map(() => ['aaaaa', 'bbbbb']))])).toEqual([
      'date',
      'description',
      'amount',
      'ignore',
    ]);
  });
});

describe('the decimal mark of a mapping', () => {
  const head = ['Date', 'Description', 'Debit', 'Credit', 'Balance'];
  it.each([
    ['debit', ['12,50', '', '']],
    ['credit', ['', '12,50', '']],
    ['balance', ['', '', '12,50']],
  ])('is read from the %s column', (_name, money) => {
    expect(detectMapping([head, ['01/11/2026', 'A', ...money]]).decimal).toBe(',');
  });
});

describe('a very long file', () => {
  it('is measured without running out of stack', () => {
    const rows = Array.from({ length: 200_000 }, () => ['2026-11-08', 'Coffee', '-1.00']);
    expect(detectMapping(rows).columns).toEqual(['date', 'description', 'amount']);
  }, 60_000); // instrumented for a mutation run, 200,000 rows take longer than the usual five seconds
});

describe('what blocks an import', () => {
  const problems = (...columns: Role[]) =>
    mappingProblems({ header: 0, columns, dateOrder: 'dmy', decimal: '.' } satisfies Mapping);

  it('is nothing once there is a date, money in any form and a description', () => {
    expect(problems('date', 'description', 'amount')).toEqual([]);
    expect(problems('date', 'description', 'debit')).toEqual([]);
    expect(problems('date', 'description', 'credit')).toEqual([]);
  });
  it('is said in plain words, one line for each thing missing', () => {
    expect(problems('description', 'amount')).toEqual(['Choose the column that holds the date.']);
    expect(problems('date', 'description', 'balance')).toEqual([
      'Choose the amount column, or the money-in and money-out columns.',
    ]);
    expect(problems('date', 'amount')).toEqual([
      'Choose the column that describes each transaction.',
    ]);
    expect(problems()).toHaveLength(3);
  });
});
