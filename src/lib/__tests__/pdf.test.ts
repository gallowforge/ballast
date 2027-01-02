import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { detectMapping } from '../import/detect';
import { groupLines, linesToTable, pageText, type TextItem } from '../import/pdf-layout';
import { extractItems, PdfNoTextError, PdfPasswordError } from '../import/pdf-text';
import { isSound, parseStatement } from '../import/statement';
import { sourceFromPdf } from '../import/importer';
import { fixture } from './fixtures';

const file = (name: string) => new Uint8Array(readFileSync(fixture(name)));
const expected = JSON.parse(readFileSync(fixture('sample-statement.json'), 'utf8'));
const lib = pdfjs as unknown as Parameters<typeof extractItems>[0];

const item = (str: string, x: number, y: number, page = 1): TextItem => ({
  str,
  x,
  y,
  w: str.length * 5,
  h: 9,
  page,
});

/**
 * One page with a heading in a font that is not embedded and names one of Adobe's character maps,
 * as many Chinese, Japanese and Korean statements do, and a date in Helvetica.
 */
function mapped(encoding: string, ordering: string, hex: string): Uint8Array {
  const page = `BT /F1 12 Tf 50 700 Td <${hex}> Tj ET BT /F2 12 Tf 50 650 Td (2026-11-08) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 8 0 R >> >> >>',
    `<< /Length ${page.length} >>\nstream\n${page}\nendstream`,
    `<< /Type /Font /Subtype /Type0 /BaseFont /Gothic /Encoding /${encoding} /DescendantFonts [6 0 R] >>`,
    `<< /Type /Font /Subtype /CIDFontType0 /BaseFont /Gothic /CIDSystemInfo << /Registry (Adobe) /Ordering (${ordering}) /Supplement 2 >> /DW 1000 /FontDescriptor 7 0 R >>`,
    '<< /Type /FontDescriptor /FontName /Gothic /Flags 4 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 700 /StemV 80 >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.5\n';
  const at = objects.map((o, i) => {
    const offset = body.length;
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return `${String(offset).padStart(10, '0')} 00000 n \n`;
  });
  const size = objects.length + 1;
  const xref = `xref\n0 ${size}\n0000000000 65535 f \n${at.join('')}`;
  return new TextEncoder().encode(
    `${body}${xref}trailer << /Size ${size} /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF`,
  );
}

describe('a PDF that names a character map', () => {
  it.each([
    ['90ms-RKSJ-H', 'Japan1', '93FA9574', '日付'],
    ['UniJIS-UTF16-H', 'Japan1', '65E54ED8', '日付'],
    ['GBK-EUC-H', 'GB1', 'C8D5C6DA', '日期'],
    ['KSCms-UHC-H', 'Korea1', 'B3AFC2A5', '날짜'],
  ])('is read through %s', async (encoding, ordering, hex, text) => {
    const pdf = mapped(encoding, ordering, hex);
    const maps = fileURLToPath(new URL('../../../node_modules/pdfjs-dist/cmaps/', import.meta.url));
    const { items } = await extractItems(lib, pdf, undefined, maps);
    expect(items.map((i) => i.str).filter((s) => s.trim())).toEqual([text, '2026-11-08']);
  });
});

describe('PDF layout', () => {
  it('groups runs on one baseline into a line, and close runs into one cell', () => {
    const lines = groupLines([
      item('POS', 100, 50),
      item('PURCHASE', 118, 50.6),
      item('4.250', 300, 50),
      item('Next', 100, 64),
    ]);
    expect(lines).toHaveLength(2);
    expect(lines[0]!.cells.map((c) => c.text)).toEqual(['POS PURCHASE', '4.250']);
  });

  it('places numbers by right edge under their heading and joins wrapped text', () => {
    const items = [
      item('Date', 40, 20),
      item('Description', 120, 20),
      item('Debit', 300, 20),
      item('Credit', 360, 20),
      item('Balance', 430, 20),
      item('02/11/2026', 40, 40),
      item('POS PURCHASE', 120, 40),
      item('4.250', 305, 40),
      item('995.750', 430, 40),
      item('UBER *EATS', 120, 50),
      item('03/11/2026', 40, 64),
      item('REFUND', 120, 64),
      item('1.000', 365, 64),
      item('996.750', 430, 64),
      item('Page 1 of 1', 250, 800),
    ];
    const table = linesToTable(groupLines(items))!;
    expect(table).toEqual([
      ['Date', 'Description', 'Debit', 'Credit', 'Balance'],
      ['02/11/2026', 'POS PURCHASE UBER *EATS', '4.250', '', '995.750'],
      ['03/11/2026', 'REFUND', '', '1.000', '996.750'],
    ]);
  });

  it('falls back to clustering numbers when there is no header row', () => {
    const items = [
      item('02/11/2026', 40, 40),
      item('COFFEE', 120, 40),
      item('1.500', 300, 40),
      item('98.500', 420, 40),
      item('03/11/2026', 40, 54),
      item('GIFT', 120, 54),
      item('20.000', 295, 54),
      item('118.500', 415, 54),
      item('04/11/2026', 40, 68),
      item('FUEL', 120, 68),
      item('5.000', 300, 68),
      item('113.500', 415, 68),
    ];
    const table = linesToTable(groupLines(items))!;
    expect(table[0]).toEqual(['Date', 'Description', 'Amount', 'Balance']);
    expect(table[2]).toEqual(['03/11/2026', 'GIFT', '20.000', '118.500']);
  });

  it('returns nothing for a page with no transactions', () => {
    expect(linesToTable(groupLines([item('Hello', 10, 10)]))).toBeNull();
  });
});

describe('a PDF with a line that has no date', () => {
  it('is not said to match in full, and the line is listed', () => {
    const row = (y: number, ...cells: [string, number][]) => cells.map(([s, x]) => item(s, x, y));
    const source = sourceFromPdf(
      [
        ...row(20, ['Date', 40], ['Description', 120], ['Debit', 300], ['Balance', 430]),
        ...row(40, ['02/11/2026', 40], ['Opening balance', 120], ['100.00', 435]),
        ...row(54, ['03/11/2026', 40], ['COFFEE', 120], ['3.50', 305], ['96.50', 440]),
        ...row(68, ['RENT', 120], ['50.00', 300], ['46.50', 440]),
      ],
      'x.pdf',
    )!;
    const s = parseStatement(source.table, detectMapping(source.table), { exp: 2 });
    expect(s.rows.map((r) => r.description)).toEqual(['COFFEE']);
    expect(s.skipped).toEqual([{ line: 4, reason: 'No date' }]);
    expect(s.reconciliation).toMatchObject({ checked: 1, matched: 1, unread: [4] });
    expect(isSound(s.reconciliation)).toBe(false);
  });
});

describe('the sample statement PDF, end to end', () => {
  it('reads every row and reconciles every running balance', async () => {
    const { items, pages } = await extractItems(lib, file('sample-statement.pdf'));
    expect(pages).toBe(2);
    expect(pageText(items)).toContain('EXAMPLE BANK');
    const source = sourceFromPdf(items, 'sample-statement.pdf')!;
    expect(source.currency).toBe('USD');
    const mapping = detectMapping(source.table);
    expect(mapping.columns).toEqual([
      'date',
      'valueDate',
      'description',
      'debit',
      'credit',
      'balance',
    ]);
    const s = parseStatement(source.table, mapping, { exp: 2 });
    expect(s.rows).toHaveLength(expected.rows);
    expect(s.reconciliation.mismatched).toEqual([]);
    expect(s.reconciliation.matched).toBe(expected.rows);
    expect(isSound(s.reconciliation)).toBe(true);
    expect(s.reconciliation.opening).toBe(expected.opening);
    expect(s.reconciliation.closing).toBe(expected.closing);
    expect(-s.rows.filter((r) => r.amount < 0).reduce((a, r) => a + r.amount, 0)).toBe(
      expected.debit,
    );
    expect(s.rows[1]!.description).toBe(
      'POS PURCHASE 4111XXXXXXXX2290 HARBOUR COFFEE CANAL STREET',
    );
    // A description that wrapped onto a second line in the PDF reads as one.
    expect(s.rows[2]!.description).toBe('STANDING ORDER MAPLE COURT RENT');
    expect(s.from).toBe('2026-10-01');
    expect(s.to).toBe('2026-10-31');
  });

  it('asks for the password of a locked statement, then opens it', async () => {
    await expect(extractItems(lib, file('sample-statement-locked.pdf'))).rejects.toMatchObject({
      name: 'PdfPasswordError',
      reason: 'need',
    });
    await expect(
      extractItems(lib, file('sample-statement-locked.pdf'), 'wrong'),
    ).rejects.toBeInstanceOf(PdfPasswordError);
    const { items } = await extractItems(lib, file('sample-statement-locked.pdf'), 'ballast-demo');
    expect(sourceFromPdf(items, 'x.pdf')!.table.length).toBeGreaterThan(expected.rows);
  });

  it('explains a PDF with no text layer', async () => {
    const fake = {
      getDocument: () => ({
        promise: Promise.resolve({
          numPages: 1,
          getPage: async () => ({
            getViewport: () => ({ height: 800 }),
            getTextContent: async () => ({ items: [] }),
          }),
          destroy: async () => undefined,
        }),
        destroy: async () => undefined,
      }),
    };
    await expect(extractItems(fake, new Uint8Array())).rejects.toBeInstanceOf(PdfNoTextError);
  });
});
