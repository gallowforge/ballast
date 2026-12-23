/**
 * Builds the synthetic sample statements used by the tests and by "Try a sample statement": a
 * month at a made-up "Example Bank" in US dollars, as a two-page PDF in the common posting-date /
 * value-date / debit / credit / balance layout, the same PDF locked with a password, and a CSV
 * export of the same month. Every name and number is made up. Requires qpdf for the locked copy.
 *
 *   node scripts/make-fixtures.mjs
 */
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'tests/fixtures';
const PUB = 'public/samples';
mkdirSync(OUT, { recursive: true });
mkdirSync(PUB, { recursive: true });

// A fixed sample month in US dollars. [day, description lines, debit cents, credit cents]
const MONTH = { y: 2026, m: 10, name: 'October 2026' };
const CURRENCY = 'USD';
const ROWS = [
  [1, ['TRANSFER FROM SAVINGS', 'OWN ACCOUNT 0021'], 0, 310_000],
  [1, ['POS PURCHASE 4111XXXXXXXX2290', 'HARBOUR COFFEE CANAL STREET'], 545, 0],
  [1, ['STANDING ORDER MAPLE COURT RENT'], 135_000, 0],
  [2, ['POS PURCHASE 4111XXXXXXXX2290', 'HOT PLATE *FOOD DELIVERY'], 2_480, 0],
  [3, ['DIRECT DEBIT PULSE FITNESS'], 4_500, 0],
  [3, ['POS PURCHASE GREENWAY SUPERMARKET', 'RIVERSIDE'], 8_642, 0],
  [4, ['POS PURCHASE QUAY FUEL HARBOUR ROAD'], 4_730, 0],
  [5, ['POS PURCHASE CORNER CAFE'], 620, 0],
  [6, ['NORTHLINE MOBILE POSTPAID BILL'], 3_000, 0],
  [7, ['POS PURCHASE 4111XXXXXXXX2290', 'HOT PLATE *FOOD DELIVERY'], 3_115, 0],
  [8, ['ECOM PURCHASE THREAD WORKS EUR 39.95', 'ONLINE ORDER 20418'], 4_639, 0],
  [9, ['TUNEWELL MUSIC STREAMING P2D4F9'], 1_199, 0],
  [10, ['POS PURCHASE MARLOW GROCERS', 'RIVERSIDE'], 11_268, 0],
  [11, ['ATM WITHDRAWAL 000117 HIGH STREET'], 10_000, 0],
  [12, ['POS PURCHASE EMBER GRILL HARBOUR ROAD'], 2_874, 0],
  [13, ['POS PURCHASE 4111XXXXXXXX2290', 'HARBOUR COFFEE CANAL STREET'], 595, 0],
  [14, ['REFUND OAK AND LINEN ORDER 55821'], 0, 6_499],
  [15, ['REELHOUSE FILM STREAMING'], 1_549, 0],
  [15, ['POS PURCHASE RINGROAD PETROL'], 4_410, 0],
  [17, ['POS PURCHASE GREENWAY SUPERMARKET', 'RIVERSIDE'], 7_935, 0],
  [18, ['POS PURCHASE 4111XXXXXXXX2290', 'HOT PLATE *FOOD DELIVERY'], 1_960, 0],
  [18, ['DIRECT DEBIT CITY POWER ELECTRICITY'], 6_400, 0],
  [19, ['POS PURCHASE PALACE CINEMA SCREEN 4'], 2_600, 0],
  [20, ['INWARD PAYMENT KESTREL STUDIO', 'EUR 400.00'], 0, 46_448],
  [21, ['CLOUDSHELF STORAGE SUBSCRIPTION'], 299, 0],
  [22, ['POS PURCHASE TIN ROOF COFFEE ROASTERS'], 650, 0],
  [23, ['POS PURCHASE QUAY FUEL HARBOUR ROAD'], 5_185, 0],
  [24, ['POS PURCHASE GREENWAY SUPERMARKET', 'RIVERSIDE'], 9_417, 0],
  [25, ['CITY CABS TAXI TRIP 4471'], 1_840, 0],
  [26, ['POS PURCHASE CORNER PHARMACY'], 1_460, 0],
  [27, ['POS PURCHASE 4111XXXXXXXX2290', 'HOT PLATE *FOOD DELIVERY'], 2_735, 0],
  [28, ['POS PURCHASE 4111XXXXXXXX2290', 'HARBOUR COFFEE CANAL STREET'], 495, 0],
  [29, ['SERVICE CHARGE ACCOUNT MAINTENANCE'], 500, 0],
  [30, ['POS PURCHASE MARLOW GROCERS', 'RIVERSIDE'], 9_821, 0],
  [31, ['POS PURCHASE RINGROAD PETROL'], 4_275, 0],
];
const OPENING = 128_463;

const fmt = (cents) => {
  const s = String(cents).padStart(3, '0');
  return `${s.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${s.slice(-2)}`;
};
const d2 = (n) => String(n).padStart(2, '0');
const date = (day) => `${d2(day)}/${d2(MONTH.m)}/${MONTH.y}`;

let bal = OPENING;
const lines = ROWS.map(([day, desc, debit, credit]) => {
  bal = bal - debit + credit;
  return { day, desc, debit, credit, bal };
});
const closing = bal;

// CSV export of the same month (one line per row, money out, money in, balance). Amounts carry
// thousands separators, so they are quoted.
const money = (cents) => (cents ? `"${fmt(cents)}"` : '');
const csv = [
  'Posting Date,Value Date,Description,Debit,Credit,Balance',
  `01/${d2(MONTH.m)}/${MONTH.y},01/${d2(MONTH.m)}/${MONTH.y},Opening Balance,,,${money(OPENING)}`,
  ...lines.map((l) =>
    [
      date(l.day),
      date(l.day),
      `"${l.desc.join(' ')}"`,
      money(l.debit),
      money(l.credit),
      money(l.bal) || '"0.00"',
    ].join(','),
  ),
].join('\r\n');
writeFileSync(`${OUT}/sample-statement.csv`, csv + '\r\n');
copyFileSync(`${OUT}/sample-statement.csv`, `${PUB}/sample-statement.csv`);

const row = (l) => `<tr>
  <td>${date(l.day)}</td><td>${date(l.day)}</td>
  <td>${l.desc.map((s, i) => (i ? `<div class="wrap">${s}</div>` : s)).join('')}</td>
  <td class="n">${l.debit ? fmt(l.debit) : ''}</td><td class="n">${l.credit ? fmt(l.credit) : ''}</td><td class="n">${fmt(l.bal)}</td>
</tr>`;
const head = `<tr><th>Posting Date</th><th>Value Date</th><th>Description</th><th class="n">Debit</th><th class="n">Credit</th><th class="n">Balance</th></tr>`;
const page = (rows, n, total, first) => `<section>
  <header><div class="bank">EXAMPLE BANK</div><div class="sub">Sample statement · synthetic data for testing</div></header>
  ${first ? `<div class="meta"><div><b>Statement of Account</b></div><div>Account holder: Alex Example</div><div>Account: 0000 1111 2222 (Current)</div><div>Currency: ${CURRENCY}</div><div>Period: 01/${d2(MONTH.m)}/${MONTH.y} to 31/${d2(MONTH.m)}/${MONTH.y}</div></div>` : ''}
  <table>${head}
  ${first ? `<tr><td>01/${d2(MONTH.m)}/${MONTH.y}</td><td></td><td>Opening Balance</td><td></td><td></td><td class="n">${fmt(OPENING)}</td></tr>` : ''}
  ${rows.map(row).join('')}
  ${n === total ? `<tr><td></td><td></td><td>Closing Balance</td><td></td><td></td><td class="n">${fmt(closing)}</td></tr>` : ''}
  </table>
  <footer>Page ${n} of ${total}</footer>
</section>`;
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  @page { size: A4; margin: 14mm 12mm; }
  body { font: 9.5pt Helvetica, Arial, sans-serif; color: #111; }
  section { page-break-after: always; position: relative; min-height: 262mm; }
  section:last-child { page-break-after: auto; }
  header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1.5pt solid #333; padding-bottom: 4pt; margin-bottom: 10pt; }
  .bank { font-weight: 700; font-size: 15pt; letter-spacing: 1pt; }
  .sub { font-size: 8pt; color: #555; }
  .meta { margin-bottom: 12pt; line-height: 1.5; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; border-bottom: 1pt solid #333; padding: 4pt 4pt; font-size: 8.5pt; }
  td { padding: 3.5pt 4pt; vertical-align: top; border-bottom: 0.5pt solid #ddd; }
  td:nth-child(1), td:nth-child(2) { width: 62pt; white-space: nowrap; }
  .n { text-align: right; white-space: nowrap; width: 62pt; }
  .wrap { color: #333; }
  footer { position: absolute; bottom: 0; width: 100%; text-align: center; font-size: 8pt; color: #555; }
</style></head><body>
${page(lines.slice(0, 17), 1, 2, true)}
${page(lines.slice(17), 2, 2, false)}
</body></html>`;

const browser = await chromium.launch(
  process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
);
const p = await browser.newPage();
await p.setContent(html);
await p.pdf({
  path: `${OUT}/sample-statement.pdf`,
  format: 'A4',
  printBackground: true,
  preferCSSPageSize: true,
});
await browser.close();
copyFileSync(`${OUT}/sample-statement.pdf`, `${PUB}/sample-statement.pdf`);
execFileSync('qpdf', [
  '--encrypt',
  'ballast-demo',
  'ballast-demo',
  '256',
  '--',
  `${OUT}/sample-statement.pdf`,
  `${OUT}/sample-statement-locked.pdf`,
]);
writeFileSync(
  `${OUT}/sample-statement.json`,
  JSON.stringify(
    {
      opening: OPENING,
      closing,
      rows: lines.length,
      debit: lines.reduce((s, l) => s + l.debit, 0),
      credit: lines.reduce((s, l) => s + l.credit, 0),
    },
    null,
    2,
  ) + '\n',
);
console.log(
  `sample statement: ${lines.length} rows, opening ${fmt(OPENING)}, closing ${fmt(closing)}`,
);
