import { describe, expect, it } from 'vitest';
import { groupLines, linesToTable, pageText, type TextItem } from '../import/pdf-layout';

/** A run of text five units wide for each character and nine high, unless said otherwise. */
const item = (str: string, x: number, y: number, more: Partial<TextItem> = {}): TextItem => ({
  str,
  x,
  y,
  w: str.length * 5,
  h: 9,
  page: 1,
  ...more,
});
/** A run that ends at `x1`, as right-aligned numbers do. */
const right = (str: string, x1: number, y: number, more: Partial<TextItem> = {}) =>
  item(str, x1 - str.length * 5, y, more);
const table = (...items: TextItem[]) => linesToTable(groupLines(items));
const texts = (...items: TextItem[]) => groupLines(items).map((l) => l.cells.map((c) => c.text));

/** Date, Description, Debit, Credit, Balance: the money columns end at 325, 390 and 465. */
const head = (y = 20, more: Partial<TextItem> = {}) => [
  item('Date', 40, y, more),
  item('Description', 120, y, more),
  item('Debit', 300, y, more),
  item('Credit', 360, y, more),
  item('Balance', 430, y, more),
];
const HEAD = ['Date', 'Description', 'Debit', 'Credit', 'Balance'];
const dated = (y: number, text: string, more: Partial<TextItem> = {}) => [
  item('02/11/2026', 40, y, more),
  ...(text ? [item(text, 120, y, more)] : []),
  right('1.00', 325, y, more),
];
const ROW = (text: string) => ['02/11/2026', text, '1.00', '', ''];

describe('lines, at the edges', () => {
  it('come page by page, whatever order the text arrives in', () => {
    const lines = groupLines([
      item('two', 40, 10, { page: 2 }),
      item('three', 40, 10, { page: 3 }),
      item('one', 40, 10, { page: 1 }),
    ]);
    expect(lines.map((l) => [l.page, l.cells[0]!.text])).toEqual([
      [1, 'one'],
      [2, 'two'],
      [3, 'three'],
    ]);
    expect(
      groupLines([item('two', 40, 10, { page: 2 }), item('one', 40, 10)]).map((l) => l.page),
    ).toEqual([1, 2]);
  });
  it('take in text up to nearly half a line height off the baseline, and no more', () => {
    expect(texts(item('a', 40, 50), item('b', 100, 53))).toEqual([['a', 'b']]);
    expect(texts(item('a', 40, 50), item('b', 100, 54.1))).toEqual([['a'], ['b']]);
    expect(texts(item('a', 40, 50, { h: 10 }), item('b', 100, 54.5, { h: 10 }))).toEqual([
      ['a', 'b'],
    ]);
    expect(texts(item('a', 40, 50, { h: 3 }), item('b', 100, 52, { h: 3 }))).toEqual([['a', 'b']]);
  });
  it('go by the smaller of two heights', () => {
    expect(texts(item('a', 40, 50), item('BIG', 100, 58, { h: 30 }))).toEqual([['a'], ['BIG']]);
  });
  it('keep the height of their first run, or eight when it has none', () => {
    expect(groupLines([item('a', 40, 50)])[0]!.h).toBe(9);
    expect(groupLines([item('a', 40, 50, { h: 0 })])[0]!.h).toBe(8);
  });
});

describe('cells, at the edges', () => {
  it('join runs closer than about one and a third characters', () => {
    expect(texts(item('POS', 100, 50), item('PURCHASE', 121, 50))).toEqual([['POS PURCHASE']]);
    expect(texts(item('POS', 100, 50), item('PURCHASE', 121.5, 50))).toEqual([['POS', 'PURCHASE']]);
    expect(texts(item('POS', 100, 50), item('X', 120, 50, { w: 0 }))).toEqual([['POS X']]);
  });
  it('put a space between joined runs only when there is a gap to speak of', () => {
    expect(texts(item('POS', 100, 50), item('TAL', 115.5, 50))).toEqual([['POSTAL']]);
    expect(texts(item('POS', 100, 50), item('TAL', 116, 50))).toEqual([['POSTAL']]);
    expect(texts(item('POS', 100, 50), item('TAL', 116.5, 50))).toEqual([['POS TAL']]);
  });
  it('span the runs they are made of', () => {
    const [line] = groupLines([item('POS', 100, 50), item('PURCHASE', 118, 50)]);
    expect(line!.cells).toEqual([{ text: 'POS PURCHASE', x0: 100, x1: 158 }]);
  });
  it('are trimmed, with single spaces inside', () => {
    expect(texts(item(' POS   PURCHASE ', 100, 50))).toEqual([['POS PURCHASE']]);
  });
});

describe('the header of a PDF table', () => {
  const body = [
    item('02/11/2026', 40, 40),
    item('Coffee', 120, 40),
    right('-1.50', 330, 40),
    item('03/11/2026', 40, 54),
    item('Tea', 120, 54),
    right('-2.50', 330, 54),
  ];

  it('is a line that names three columns, a date and money among them', () => {
    const t = table(
      item('Value date', 40, 20),
      item('Description', 120, 20),
      item('Amount', 300, 20),
      ...body,
    );
    expect(t![0]).toEqual(['Value date', 'Description', 'Amount']);
  });
  it.each([
    ['two headings', ['Value date', 'Amount']],
    ['no date', ['Description', 'Amount', 'Balance']],
    ['money alone', ['Amount', 'Balance']],
    ['a heading it does not know', ['Value date', 'Amount', 'Foo']],
  ])('is not a line with %s', (_what, names) => {
    const t = table(...names.map((n, i) => item(n, 40 + i * 130, 20)), ...body);
    expect(t![0]).toEqual(['Date', 'Description', 'Amount']);
  });
  it('gives text a column after the last date when it names none for it', () => {
    const t = table(
      item('Date', 40, 20),
      item('Value date', 100, 20),
      item('Amount', 300, 20),
      item('Balance', 430, 20),
      item('02/11/2026', 40, 40),
      item('03/11/2026', 100, 40),
      item('Coffee', 200, 40),
      right('-1.50', 330, 40),
      right('98.50', 465, 40),
    );
    expect(t).toEqual([
      ['Date', 'Value date', 'Description', 'Amount', 'Balance'],
      ['02/11/2026', '03/11/2026', 'Coffee', '-1.50', '98.50'],
    ]);
  });
  it('puts that column straight after a single date', () => {
    const t = table(
      item('Date', 40, 20),
      item('Debit', 300, 20),
      item('Credit', 360, 20),
      item('Balance', 430, 20),
      item('02/11/2026', 40, 40),
      item('Coffee', 120, 40),
      right('1.00', 325, 40),
    );
    expect(t).toEqual([HEAD, ROW('Coffee')]);
  });
  it('is nothing on its own', () => {
    expect(table(...head())).toBeNull();
  });
  it('is left out when it comes again, in full or in part', () => {
    const t = table(
      ...head(),
      ...dated(40, 'A'),
      ...head(20, { page: 2 }),
      ...dated(40, 'B', { page: 2 }),
      item('Date', 40, 20, { page: 3 }),
      item('Description', 120, 20, { page: 3 }),
      item('Balance', 430, 20, { page: 3 }),
      ...dated(40, 'C', { page: 3 }),
    );
    expect(t).toEqual([HEAD, ROW('A'), ROW('B'), ROW('C')]);
  });
  it('is left out when it comes again and names only three columns', () => {
    const three = (page: number) => [
      item('Date', 40, 20, { page }),
      item('Description', 120, 20, { page }),
      item('Balance', 430, 20, { page }),
      item('02/11/2026', 40, 40, { page }),
      item(`Row ${page}`, 120, 40, { page }),
      right('9.00', 465, 40, { page }),
    ];
    expect(table(...three(1), ...three(2))).toEqual([
      ['Date', 'Description', 'Balance'],
      ['02/11/2026', 'Row 1', '9.00'],
      ['02/11/2026', 'Row 2', '9.00'],
    ]);
  });
  it('starts the table: nothing above it is read', () => {
    const t = table(
      item('30/11/2026', 40, 5),
      item('Balance summary', 120, 5),
      right('100.00', 465, 5),
      ...head(),
      ...dated(40, 'A'),
    );
    expect(t).toEqual([HEAD, ROW('A')]);
  });
});

describe('lines under the header', () => {
  it.each([
    'Page 1',
    'Page 12',
    'page 2',
    'Page1 of 2',
    'Page 1 of 3',
    'Page 1 of 12',
    'Page 3/4',
    '2/5',
    '2 of 5',
    '2 of 15',
    '12 of 34',
  ])('pass over the page number %j', (footer) => {
    expect(table(...head(), ...dated(40, 'A'), item(footer, 120, 50))).toEqual([HEAD, ROW('A')]);
  });
  it('keep text that only mentions a page', () => {
    expect(table(...head(), ...dated(40, 'A'), item('See page 2', 120, 50))).toEqual([
      HEAD,
      ROW('A See page 2'),
    ]);
  });
  it('carry on the row above when they hold text and no date, close below it on the same page', () => {
    expect(table(...head(), ...dated(40, ''), item('More', 120, 50))).toEqual([HEAD, ROW('More')]);
    expect(table(...head(), ...dated(40, 'A'), item('Far below', 120, 100))).toEqual([
      HEAD,
      ROW('A'),
    ]);
    expect(table(...head(), ...dated(40, 'A'), item('Next page', 120, 20, { page: 2 }))).toEqual([
      HEAD,
      ROW('A'),
    ]);
  });
  it('count "close" as under two and six tenths of a line height', () => {
    const tall = { h: 10 };
    expect(
      table(...head(20, tall), ...dated(40, 'A', tall), item('More', 120, 65.9, tall)),
    ).toEqual([HEAD, ROW('A More')]);
    expect(table(...head(20, tall), ...dated(40, 'A', tall), item('More', 120, 66, tall))).toEqual([
      HEAD,
      ROW('A'),
    ]);
  });
  it('end the row above when they hold a figure and no date', () => {
    const t = table(
      ...head(),
      ...dated(40, 'A'),
      right('5.00', 325, 50),
      item('Thank you', 120, 60),
    );
    expect(t).toEqual([HEAD, ROW('A')]);
  });
  it('stand apart when they hold text and a figure right under a transaction', () => {
    const line = (y: number, text: string, more: Partial<TextItem> = {}) => [
      item(text, 120, y, more),
      right('5.00', 325, y, more),
    ];
    const APART = (text: string) => ['', text, '5.00', '', ''];
    expect(table(...head(), ...dated(40, 'A'), ...line(50, 'B'), ...line(60, 'C'))).toEqual([
      HEAD,
      ROW('A'),
      APART('B'),
      APART('C'),
    ]);
    // A date that is none is text, and text between two of them does not part them.
    expect(
      table(
        ...head(),
        ...dated(40, 'A'),
        item('31/02/2026', 40, 50),
        ...line(50, 'B'),
        item('more of B', 120, 60),
        ...line(70, 'C'),
      ),
    ).toEqual([HEAD, ROW('A'), APART('31/02/2026 B'), APART('C')]);
    // Figures further down, on another page or above the first transaction are not transactions.
    for (const other of [line(100, 'Limit'), line(50, 'Limit', { page: 2 }), line(30, 'Limit')])
      expect(table(...head(), ...dated(40, 'A'), ...other)).toEqual([HEAD, ROW('A')]);
    // Nor is the balance carried to the next page, in any language.
    for (const text of ['Übertrag', 'Alter Kontostand', 'Nouveau solde'])
      expect(table(...head(), ...dated(40, 'A'), ...line(50, text))).toEqual([HEAD, ROW('A')]);
  });
  it('keep their place when they state a balance', () => {
    const t = table(
      ...head(),
      item('Opening balance', 120, 40),
      right('100.00', 465, 40),
      ...dated(54, 'A'),
      item('Balance carried forward', 120, 100),
      right('99.00', 465, 100),
    );
    expect(t).toEqual([
      HEAD,
      ['', 'Opening balance', '', '', '100.00'],
      ROW('A'),
      ['', 'Balance carried forward', '', '', '99.00'],
    ]);
  });
});

describe('cells under the header', () => {
  const line = (...items: TextItem[]) => table(...head(), ...items)![1];

  it('are a date only left of the money columns, and only as many as the header has', () => {
    expect(
      line(item('02/11/2026', 40, 40), item('Coffee', 120, 40), item('03/11/2026', 200, 40)),
    ).toEqual(['02/11/2026', 'Coffee 03/11/2026', '', '', '']);
    expect(
      table(...head(), ...dated(40, 'A'), item('Coffee', 120, 50), item('05/11/2026', 480, 50)),
    ).toEqual([HEAD, ROW('A Coffee 05/11/2026')]);
    expect(table(...head(), ...dated(40, 'A'), item('05/11/2026', 250, 50))).toEqual([
      HEAD,
      ROW('A 05/11/2026'),
    ]);
  });
  it('are money only with a decimal mark, and only near the money columns', () => {
    expect(
      line(
        item('02/11/2026', 40, 40),
        item('Coffee', 120, 40),
        item('5.00', 160, 40),
        right('1.5', 325, 40),
      ),
    ).toEqual(['02/11/2026', 'Coffee 5.00', '1.5', '', '']);
    expect(
      line(
        item('02/11/2026', 40, 40),
        item('Tea', 120, 40),
        item('REFUND', 270, 40),
        right('2.00', 390, 40),
      ),
    ).toEqual(['02/11/2026', 'Tea REFUND', '', '2.00', '']);
    expect(
      line(
        item('02/11/2026', 40, 40),
        item('Milk', 120, 40),
        item('1500', 305, 40),
        right('9.00', 465, 40),
      ),
    ).toEqual(['02/11/2026', 'Milk 1500', '', '', '9.00']);
    expect(line(item('02/11/2026', 40, 40), item('Bread', 120, 40), item('4.25', 260, 40))).toEqual(
      ['02/11/2026', 'Bread', '4.25', '', ''],
    );
  });
  it('go under the heading whose right edge or middle is nearest', () => {
    const t = table(
      item('Date', 40, 20),
      item('Description', 120, 20),
      item('Withdrawals', 300, 20),
      item('In', 362, 20),
      item('02/11/2026', 40, 40),
      item('Coffee', 120, 40),
      right('1.5', 355, 40),
    );
    expect(t![1]).toEqual(['02/11/2026', 'Coffee', '1.5', '']);
  });
  it('go under the left one of two headings just as near', () => {
    const t = table(
      item('Date', 40, 20),
      item('Description', 120, 20),
      item('Debit', 300, 20),
      item('Saldo', 340, 20),
      item('02/11/2026', 40, 40),
      item('Coffee', 120, 40),
      right('1.000', 345, 40),
    );
    expect(t).toEqual([
      ['Date', 'Description', 'Debit', 'Saldo'],
      ['02/11/2026', 'Coffee', '1.000', ''],
    ]);
  });
  it('stay text when they look like a currency and the header names none', () => {
    expect(line(item('02/11/2026', 40, 40), item('Coffee', 120, 40), item('EUR', 200, 40))).toEqual(
      ['02/11/2026', 'Coffee EUR', '', '', ''],
    );
  });
});

describe('money left of the date', () => {
  it('is read under its heading, beside a balance on the right', () => {
    const t = table(
      item('Amount', 40, 20),
      item('Date', 120, 20),
      item('Description', 200, 20),
      item('Balance', 400, 20),
      right('1.50', 70, 40),
      item('02/11/2026', 110, 40),
      item('Coffee', 200, 40),
      item('7.25', 240, 40),
      right('98.50', 435, 40),
      right('2.50', 70, 60),
      item('03/11/2026', 120, 60),
      item('Tea', 200, 60),
      right('96.00', 435, 60),
    );
    expect(t).toEqual([
      ['Amount', 'Date', 'Description', 'Balance'],
      ['1.50', '02/11/2026', 'Coffee 7.25', '98.50'],
      ['2.50', '03/11/2026', 'Tea', '96.00'],
    ]);
  });
  it('is read when every heading stands left of the date, as in a right-to-left statement', () => {
    const t = table(
      item('Balance', 40, 20),
      item('Credit', 110, 20),
      item('Debit', 180, 20),
      item('Description', 280, 20),
      item('Date', 420, 20),
      right('98.50', 75, 40),
      right('1.50', 205, 40),
      item('Coffee', 280, 40),
      item('7.25', 330, 40),
      item('02/11/2026', 405, 40),
      right('108.50', 75, 60),
      right('10.00', 140, 60),
      item('Refund', 280, 60),
      item('03/11/2026', 405, 60),
    );
    expect(t).toEqual([
      ['Balance', 'Credit', 'Debit', 'Description', 'Date'],
      ['98.50', '', '1.50', 'Coffee 7.25', '02/11/2026'],
      ['108.50', '10.00', '', 'Refund', '03/11/2026'],
    ]);
  });
  /** Amount ends at 70; the date heading starts at `dateX`, a balance ends at 535. */
  const row = (dateX: number, ...cells: TextItem[]) =>
    table(
      item('Amount', 40, 20),
      item('Date', dateX, 20),
      item('Description', 300, 20),
      item('Balance', 500, 20),
      ...cells,
    );
  it('reaches forty units past the last heading left of the date', () => {
    const t = (x1: number) => row(200, right('1.50', x1, 40), item('02/11/2026', 200, 40))![1];
    expect(t(110)).toEqual(['1.50', '02/11/2026', '', '']);
    expect(t(111)).toEqual(['', '02/11/2026', '1.50', '']);
  });
  it('is read close to the date too', () => {
    expect(row(100, right('1.50', 100, 40), item('02/11/2026', 107, 40))![1]).toEqual([
      '1.50',
      '02/11/2026',
      '',
      '',
    ]);
    expect(row(80, right('1.50', 60, 40), item('2/11/26', 75, 40))![1]).toEqual([
      '1.50',
      '2/11/26',
      '',
      '',
    ]);
  });
  it('is only what is written like money', () => {
    expect(
      row(200, item('POS', 40, 40), right('1.50', 90, 40), item('02/11/2026', 200, 40))![1],
    ).toEqual(['1.50', '02/11/2026', 'POS', '']);
    expect(row(200, item('POS', 40, 40), item('02/11/2026', 200, 40))![1]).toEqual([
      '',
      '02/11/2026',
      'POS',
      '',
    ]);
  });
});

describe('two figures for one column', () => {
  it('leave the nearer one in it, whichever is written first, and the other in the text', () => {
    const line = (...items: TextItem[]) =>
      table(...head(), item('02/11/2026', 40, 40), ...items)![1];
    expect(line(item('Fee', 120, 40), right('7.25', 290, 40), right('1.50', 325, 40))).toEqual([
      '02/11/2026',
      'Fee 7.25',
      '1.50',
      '',
      '',
    ]);
    expect(line(item('Fee', 120, 40), right('1.50', 325, 40), right('7.25', 353, 40))).toEqual([
      '02/11/2026',
      'Fee 7.25',
      '1.50',
      '',
      '',
    ]);
  });
  it('leave the first one in it when both are as near', () => {
    expect(
      table(
        item('Date', 40, 20),
        item('Description', 120, 20),
        item('Debit', 300, 20),
        item('02/11/2026', 40, 40),
        right('1.5', 320 - 12, 40),
        right('2.5', 325 + 12, 40),
      )![1],
    ).toEqual(['02/11/2026', '2.5', '1.5']);
  });
});

describe('a number under a wide heading', () => {
  it('goes by the middle of the heading when its right edge is nearer the column before', () => {
    // Debit spans 250 to 275. Credit is a hundred units wide, 300 to 400, and the number sits at
    // its left: 305 to 325, fifty from where Debit ends and seventy-five from where Credit does.
    const t = table(
      item('Date', 40, 20),
      item('Description', 120, 20),
      item('Debit', 250, 20),
      item('Credit', 300, 20, { w: 100 }),
      item('Balance', 430, 20),
      item('02/11/2026', 40, 40),
      item('Coffee', 120, 40),
      item('1.00', 305, 40),
    );
    expect(t).toEqual([HEAD, ['02/11/2026', 'Coffee', '', '1.00', '']]);
  });
});

describe('a line that holds only a reference', () => {
  it('does not end the row above: the text after it still joins that row', () => {
    const t = table(
      item('Date', 40, 20),
      item('Description', 120, 20),
      item('Reference', 220, 20),
      item('Amount', 300, 20),
      item('02/11/2026', 40, 40),
      item('Coffee', 120, 40),
      item('AB12345', 222, 40),
      right('1.00', 330, 40),
      item('CD678', 222, 50),
      item('Shop', 120, 60),
    );
    expect(t).toEqual([
      ['Date', 'Description', 'Reference', 'Amount'],
      ['02/11/2026', 'Coffee Shop', 'AB12345', '1.00'],
    ]);
  });
});

describe('reference and currency columns', () => {
  // Reference spans 110 to 155, Currency 290 to 330 (its middle is 310), Amount starts at 380.
  const HEADINGS = ['Date', 'Reference', 'Description', 'Currency', 'Amount'];
  const heading = [
    item('Date', 40, 20),
    item('Reference', 110, 20),
    item('Description', 190, 20),
    item('Currency', 290, 20),
    item('Amount', 380, 20),
  ];
  const line = (...items: TextItem[]) =>
    table(...heading, item('02/11/2026', 40, 40), ...items, right('-1.50', 410, 40))![1];

  it('take what sits under them', () => {
    expect(line(item('REF123', 110, 40), item('Coffee', 190, 40), item('EUR', 300, 40))).toEqual([
      '02/11/2026',
      'REF123',
      'Coffee',
      'EUR',
      '-1.50',
    ]);
    expect(table(...heading, item('02/11/2026', 40, 40), right('-1.50', 410, 40))![0]).toEqual(
      HEADINGS,
    );
  });
  it('take a reference from four units before the heading to thirty after it', () => {
    const at = (x: number) => line(item('AB', x, 40))!.slice(1, 3);
    expect(at(100.5)).toEqual(['', 'AB']);
    expect(at(101)).toEqual(['AB', '']);
    expect(at(180)).toEqual(['AB', '']);
    expect(at(180.5)).toEqual(['', 'AB']);
  });
  it('take a currency only as three capitals within thirty units of the middle of the heading', () => {
    const at = (text: string, x: number) => line(item(text, x, 40))!.slice(2, 4);
    expect(at('EUR', 273)).toEqual(['', 'EUR']);
    expect(at('EUR', 272.5)).toEqual(['EUR', '']);
    expect(at('EUR', 332)).toEqual(['', 'EUR']);
    expect(at('EUR', 332.5)).toEqual(['EUR', '']);
    expect(at('eur', 300)).toEqual(['eur', '']);
    expect(at('EURO', 300)).toEqual(['EURO', '']);
    expect(at('xEUR', 300)).toEqual(['xEUR', '']);
  });
  it('work as the first column too', () => {
    const first = (name: string, value: string) =>
      table(
        item(name, 40, 20),
        item('Date', 110, 20),
        item('Description', 190, 20),
        item('Amount', 380, 20),
        item(value, 42, 40),
        item('02/11/2026', 110, 40),
        item('Coffee', 190, 40),
        right('-1.50', 410, 40),
      )![1];
    expect(first('Reference', 'REF1')).toEqual(['REF1', '02/11/2026', 'Coffee', '-1.50']);
    expect(first('Currency', 'EUR')).toEqual(['EUR', '02/11/2026', 'Coffee', '-1.50']);
  });
});

describe('a PDF table with no header', () => {
  /** A dated line: text at 120, then numbers that end at the given right edges. */
  const row = (y: number, text: string, ...numbers: [string, number][]) => [
    item(`0${(y / 10) % 9 || 9}/11/2026`, 40, y),
    ...(text ? [item(text, 120, y)] : []),
    ...numbers.map(([n, x1]) => right(n, x1, y)),
  ];

  it('is built from the lines that start with a date, two at the least', () => {
    const t = table(
      item('Example Bank', 40, 5),
      ...row(10, 'Coffee', ['1.50', 330]),
      item('A note', 120, 15),
      ...row(20, 'Tea', ['2.50', 330]),
    );
    expect(t).toEqual([
      ['Date', 'Description', 'Amount'],
      ['01/11/2026', 'Coffee', '1.50'],
      ['02/11/2026', 'Tea', '2.50'],
    ]);
    expect(table(...row(10, 'Coffee', ['1.50', 330]))).toBeNull();
    expect(table(...row(10, 'Coffee'), ...row(20, 'Tea'))).toBeNull();
  });
  it('names one, two, three or four columns of numbers', () => {
    const names = (...edges: number[]) =>
      table(
        ...row(10, 'Coffee', ...edges.map((x): [string, number] => ['1.5', x])),
        ...row(20, 'Tea', ...edges.map((x): [string, number] => ['2.5', x])),
      )![0]!.slice(2);
    expect(names(330)).toEqual(['Amount']);
    expect(names(330, 400)).toEqual(['Amount', 'Balance']);
    expect(names(330, 400, 470)).toEqual(['Debit', 'Credit', 'Balance']);
    expect(names(260, 330, 400, 470)).toEqual(['Amount', 'Debit', 'Credit', 'Balance']);
  });
  it('keeps whole numbers and second dates out of the columns', () => {
    const t = table(
      ...row(10, 'Coffee', ['100234', 250], ['1.50', 380], ['98.50', 450]),
      ...row(20, '', ['100235', 250], ['2.50', 380], ['96.00', 450]),
      item('03/11/2026', 100, 20),
      item('Tea', 160, 20),
      item('Shop', 185, 20),
      item('04/11/2026', 262, 20),
    );
    expect(t).toEqual([
      ['Date', 'Description', 'Amount', 'Balance'],
      ['01/11/2026', 'Coffee 100234', '1.50', '98.50'],
      ['02/11/2026', 'Tea Shop 100235 04/11/2026', '2.50', '96.00'],
    ]);
  });
  it('tells two columns apart from eighteen units between their right edges', () => {
    const t = (gap: number) =>
      table(
        ...row(10, 'Coffee', ['1.5', 330], ['.5', 330 + gap]),
        ...row(20, 'Tea', ['2.5', 330], ['.7', 330 + gap]),
      )![0];
    expect(t(18)).toEqual(['Date', 'Description', 'Amount', 'Balance']);
    expect(t(17.5)).toEqual(['Date', 'Description', 'Amount']);
  });
  it('makes no column of a figure that turns up once, or in too few of many lines', () => {
    const few = table(
      ...row(10, 'Coffee', ['1.50', 330], ['98.50', 400], ['7.25', 470]),
      ...row(20, 'Tea', ['2.50', 330], ['96.00', 400]),
    );
    expect(few![0]).toEqual(['Date', 'Description', 'Amount', 'Balance']);
    const many = table(
      ...Array.from({ length: 20 }, (_, i) =>
        row(
          10 * (i + 1),
          'Line',
          ['1.50', 330],
          ...(i < 2 ? [['9.00', 400] as [string, number]] : []),
        ),
      ).flat(),
    );
    expect(many![0]).toEqual(['Date', 'Description', 'Amount']);
  });
  it('leaves a column empty where a line has nothing for it, and goes left when torn', () => {
    const t = table(
      ...row(10, 'Coffee', ['1.50', 300], ['98.50', 340]),
      ...row(20, 'Tea', ['96.00', 340]),
      ...row(30, 'Milk', ['2.50', 300], ['93.50', 340]),
      ...row(40, 'Bread', ['3.50', 320]),
    );
    expect(t!.slice(1).map((r) => r.slice(2))).toEqual([
      ['1.50', '98.50'],
      ['', '96.00'],
      ['2.50', '93.50'],
      ['3.50', ''],
    ]);
  });
});

describe('a stray figure in a table with no header', () => {
  const row = (y: number, day: string, ...numbers: [string, number][]) => [
    item(`${day}/11/2026`, 40, y),
    item('Card', 120, y),
    ...numbers.map(([n, x1]) => right(n, x1, y)),
  ];
  it('stays in the text and never takes the place of the amount', () => {
    for (const stray of [250, 360]) {
      const t = table(
        ...row(10, '01', ['1.50', 330], ['98.50', 420]),
        ...row(20, '02', ['0.92', stray], ['2.50', 330], ['96.00', 420]),
        ...row(30, '03', ['3.50', 330], ['92.50', 420]),
      );
      expect(t!.slice(1)).toEqual([
        ['01/11/2026', 'Card', '1.50', '98.50'],
        ['02/11/2026', 'Card 0.92', '2.50', '96.00'],
        ['03/11/2026', 'Card', '3.50', '92.50'],
      ]);
    }
  });
});

describe('the text of a page', () => {
  it('is that page only, a line for each line and a space between cells', () => {
    const items = [
      item('Currency:', 40, 10),
      item('EUR', 200, 10),
      item('Example Bank', 40, 30),
      item('Currency: USD', 40, 10, { page: 2 }),
    ];
    expect(pageText(items)).toBe('Currency: EUR\nExample Bank');
    expect(pageText(items, 2)).toBe('Currency: USD');
  });
});
