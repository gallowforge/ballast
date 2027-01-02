/**
 * Statements from anywhere, through the one generic reader: each table below is written in the
 * shape, language, number format and date format that exports in that part of the world use. No
 * row comes from a real statement and no bank is named; the shapes are the point.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { categorize, ruleKey } from '../import/categorize';
import { merchantKey } from '../import/clean';
import { parseCSV } from '../import/csv';
import { detectMapping, roleFor } from '../import/detect';
import { decodeText } from '../import/file';
import { parseStatement } from '../import/statement';
import { detectDecimal, parseAmount, parseDate } from '../import/values';
import { setWeekStart, weekStart, weekStartFor } from '../dates';
import {
  asciiDigits,
  formatCompact,
  formatMinor,
  formatMoney,
  formatRounded,
  moneyParts,
  numberStyleFor,
  parseAmountInput,
  parseMinor,
  parseTyped,
  setNumberStyle,
} from '../money/money';
import { emptyData } from '../defaults';
import { parseQuickAdd } from '../quick-add';

/** Reads CSV text the way the importer does, for a currency with `exp` decimals. */
function read(text: string, exp = 2) {
  const table = parseCSV(text);
  const mapping = detectMapping(table);
  return { mapping, ...parseStatement(table, mapping, { exp }) };
}
const amounts = (s: { rows: { amount: number }[] }) => s.rows.map((r) => r.amount);
const dates = (s: { rows: { date: string }[] }) => s.rows.map((r) => r.date);
const hex = (h: string) => Uint8Array.from(h.match(/../g)!.map((b) => parseInt(b, 16)));

/** The same small statements saved in the encodings exports used before UTF-8. */
const BYTES: Record<string, string> = {
  shift_jis:
    '93fa95742c934597762c82a88e7895a58be08a7a2c82a8976182e88be08a7a2c8db788f88e638d820a323032362f31312f30312c914f8c8e8c4a897a2c2c2c223132302c303030220a323032362f31312f30322c834a815b836820835283938372836a2c22312c323830222c2c223131382c373230220a323032362f31312f30352c90558d9e208384837d835f2c2c2235302c303030222c223136382c373230220a',
  gbk: 'bdbbd2d7c8d5c6da2cd5aad2aa2cd6a7b3f62ccad5c8eb2cd3e0b6ee0a32303236313130322cb3accad0b9baceef2c3132382e35302c2c3837312e35300a32303236313130352cb9a4d7ca2c2c353030302e30302c353837312e35300a',
  'euc-kr':
    'b0c5b7a1c0cfc0da2cc0fbbfe42cc3e2b1ddbed72cc0d4b1ddbed72cc0dcbed70a323032362e31312e30322cc6edc0c7c1a12c22332c353030222c2c2239362c353030220a323032362e31312e30352cb1debfa92c2c22322c3530302c303030222c22322c3539362c353030220a',
  'windows-1251':
    'c4e0f2e03bceefe8f1e0ede8e53bd1f3ecece03bcef1f2e0f2eeea0a30322e31312e323032363bd1f3efe5f0ece0f0eae5f23b2d31203233342c35363b38203736352c34340a30352e31312e323032363bc7e0f0efebe0f2e03b3530203030302c30303b3538203736352c34340a',
  'windows-1256':
    'c7e1cac7d1edce2cc7e1c8edc7e42ce3cfede42ccfc7c6e42cc7e1d1d5edcf0a30322f31312f323032362ce3d8dae32c342e3235302c2c3939352e3735300a30352f31312f323032362cd1c7cac82c2c3530302e3030302c313439352e3735300a',
  'windows-1252':
    '42756368756e67737461673b56616c7574613b56657277656e64756e67737a7765636b3b57e46872756e673b4265747261673b53616c646f0a30322e31312e323032363b30322e31312e323032363b42e4636b65726569204dfc6c6c65723b4555523b2d342c35303b312e3232392c30360a30352e31312e323032363b30352e31312e323032363b476568616c743b4555523b322e3530302c30303b332e3732392c30360a',
  'windows-1250':
    '44617461206f70657261636a693b4f706973206f70657261636a693b4b776f74613b53616c646f20706f206f70657261636a690a30322e31312e323032363b5a616b7570792073706fbf7977637a6520aff3b3773b2d34392c3930207ab33b31203935302c3130207ab30a30352e31312e323032363b57796e6167726f647a656e69653b35203030302c3030207ab33b36203935302c3130207ab30a',
};

describe('statements in the shapes of different regions', () => {
  it('German: semicolons, 02.11.2026, 1.234,56, a value date and a currency column', () => {
    const s = read(
      [
        'Buchungstag;Valuta;Verwendungszweck;Währung;Betrag;Saldo',
        '02.11.2026;02.11.2026;Bäckerei Müller;EUR;-4,50;1.229,06',
        '05.11.2026;05.11.2026;Gehalt;EUR;2.500,00;3.729,06',
      ].join('\n'),
    );
    expect(s.mapping.columns).toEqual([
      'date',
      'valueDate',
      'description',
      'currency',
      'amount',
      'balance',
    ]);
    expect(amounts(s)).toEqual([-450, 250_000]);
    expect(dates(s)).toEqual(['2026-11-02', '2026-11-05']);
    expect(s.reconciliation).toMatchObject({ checked: 1, matched: 1, mismatched: [] });
  });

  it('German with S and H after the amount, an old and a new balance line', () => {
    const s = read(
      [
        'Datum;Buchungstext;Umsatz',
        ';Alter Kontostand;1.233,56 H',
        '02.11.2026;Kartenzahlung Bäckerei;4,50 S',
        '05.11.2026;Gehalt;2.500,00 H',
        ';Neuer Kontostand;3.729,06 H',
      ].join('\n'),
    );
    expect(amounts(s)).toEqual([-450, 250_000]);
    expect(s.reconciliation).toMatchObject({ opening: 123_356, closing: 372_906 });
  });

  it('French: 1 234,56 with a narrow space, Débit and Crédit columns, solde lines', () => {
    const s = read(
      [
        'Date;Libellé;Débit;Crédit;Solde',
        '01/11/2026;SOLDE PRÉCÉDENT;;;1\u202f234,56',
        '02/11/2026;PAIEMENT PAR CARTE BOULANGERIE;4,50;;1\u202f230,06',
        '15/11/2026;VIREMENT SALAIRE;;2\u00a0500,00;3\u00a0730,06',
        '30/11/2026;NOUVEAU SOLDE;;;3 730,06',
      ].join('\n'),
    );
    expect(s.mapping.columns).toEqual(['date', 'description', 'debit', 'credit', 'balance']);
    expect(amounts(s)).toEqual([-450, 250_000]);
    expect(s.reconciliation).toMatchObject({
      opening: 123_456,
      closing: 373_006,
      checked: 2,
      matched: 2,
    });
  });

  it('United States: month first, a details column beside the description, a kind column', () => {
    const s = read(
      [
        'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #',
        'DEBIT,11/13/2026,CORNER COFFEE 0421,-4.50,DEBIT_CARD,"1,229.06",',
        'CREDIT,11/15/2026,PAYROLL EXAMPLE CO,"2,500.00",ACH_CREDIT,"3,729.06",',
        'DEBIT,11/16/2026,CARD PAYMENT THANK YOU,-120.00,ACH_DEBIT,"3,609.06",',
      ].join('\n'),
    );
    expect(s.mapping.dateOrder).toBe('mdy');
    // The description is the column with the words, not the one that says DEBIT or CREDIT.
    expect(s.mapping.columns[2]).toBe('description');
    expect(s.rows.map((r) => r.description)).toContain('CORNER COFFEE 0421');
    expect(amounts(s)).toEqual([-450, 250_000, -12_000]);
    expect(dates(s)[0]).toBe('2026-11-13');
    expect(s.reconciliation.mismatched).toEqual([]);
  });

  it('a column that names the kind of transaction never flips a signed amount', () => {
    const s = read(
      [
        'Date,Transaction Type,Description,Amount',
        '02/11/2026,Card,Bakery,-4.50',
        '03/11/2026,Transfer,From savings,100.00',
        '04/11/2026,Direct Debit,Gym,-45.00',
      ].join('\n'),
    );
    expect(amounts(s)).toEqual([-450, 10_000, -4500]);
  });

  it('United Kingdom: 08 Nov 2026, paid out and paid in, pound signs', () => {
    const s = read(
      [
        'Date,Type,Description,Paid out,Paid in,Balance',
        '08 Nov 2026,DEB,CORNER SHOP,£12.40,,£987.60',
        '09 Nov 2026,CR,REFUND,,£5.00,£992.60',
      ].join('\n'),
    );
    expect(amounts(s)).toEqual([-1240, 500]);
    expect(dates(s)).toEqual(['2026-11-08', '2026-11-09']);
  });

  it('Netherlands: 20261108, Af and Bij, two columns of words', () => {
    const s = read(
      [
        'Datum;Naam / Omschrijving;Rekening;Tegenrekening;Code;Af Bij;Bedrag (EUR);Mutatiesoort;Mededelingen',
        '20261108;Bakkerij;NL00EXAM0000000001;;BA;Af;4,50;Betaalautomaat;Pasvolgnr 001 08-11-2026 Transactie 12345',
        '20261109;Werkgever;NL00EXAM0000000001;;OV;Bij;2500,00;Overschrijving;Salaris november',
      ].join('\n'),
    );
    expect(s.mapping.columns[0]).toBe('date');
    expect(s.mapping.columns[5]).toBe('type');
    expect(s.mapping.columns[6]).toBe('amount');
    expect(amounts(s)).toEqual([-450, 250_000]);
    expect(dates(s)).toEqual(['2026-11-08', '2026-11-09']);
  });

  it('Dutch "Valuta" over currency codes is the currency, not a value date', () => {
    const s = read(
      ['Datum;Omschrijving;Valuta;Bedrag', '08-11-2026;Bakkerij;EUR;-4,50'].join('\n'),
    );
    expect(s.mapping.columns).toEqual(['date', 'description', 'currency', 'amount']);
    expect(s.rows[0]).toMatchObject({ amount: -450, currency: 'EUR' });
  });

  it('Spain and Latin America: Fecha, Concepto, Importe, Saldo', () => {
    const s = read(
      [
        'Fecha;Concepto;Importe;Saldo',
        '02/11/2026;COMPRA TARJETA PANADERIA;-4,50;1.229,06',
        '05/11/2026;NÓMINA;2.500,00;3.729,06',
      ].join('\n'),
    );
    expect(s.mapping.columns).toEqual(['date', 'description', 'amount', 'balance']);
    expect(amounts(s)).toEqual([-450, 250_000]);
  });

  it('Brazil: Data, Histórico, Valor with R$, and a saldo anterior line', () => {
    const s = read(
      [
        'Data,Histórico,Valor,Saldo',
        '01/11/2026,SALDO ANTERIOR,,"R$ 1.233,56"',
        '02/11/2026,COMPRA CARTAO PADARIA,"-R$ 4,50","R$ 1.229,06"',
        '05/11/2026,SALARIO,"R$ 2.500,00","R$ 3.729,06"',
      ].join('\n'),
    );
    expect(amounts(s)).toEqual([-450, 250_000]);
    expect(s.reconciliation).toMatchObject({ opening: 123_356, checked: 2, matched: 2 });
  });

  it('Turkey: Tarih, Açıklama, Tutar, Bakiye in capitals with dotted and dotless i', () => {
    const s = read(
      [
        'TARİH;AÇIKLAMA;TUTAR;BAKİYE',
        '02.11.2026;MARKET ALIŞVERİŞİ;-1.234,56;8.765,44',
        '05.11.2026;MAAŞ;50.000,00;58.765,44',
      ].join('\n'),
    );
    expect(s.mapping.columns).toEqual(['date', 'description', 'amount', 'balance']);
    expect(amounts(s)).toEqual([-123_456, 5_000_000]);
  });

  it('India: lakh grouping, withdrawal and deposit columns, Dr and Cr', () => {
    const s = read(
      [
        'Txn Date,Narration,Withdrawal Amt.,Deposit Amt.,Closing Balance',
        '02/11/26,UPI-CORNER STORE,"1,250.00",,"12,33,206.78"',
        '05/11/26,SALARY NOV,,"1,25,000.00","13,58,206.78"',
      ].join('\n'),
    );
    expect(s.mapping.columns).toEqual(['date', 'description', 'debit', 'credit', 'balance']);
    expect(amounts(s)).toEqual([-125_000, 12_500_000]);
    expect(s.reconciliation).toMatchObject({ checked: 1, matched: 1 });
    expect(parseAmount('1,23,456.78 Cr', 2)).toEqual({ minor: 12_345_678, signed: true });
    expect(parseAmount('Rs.1,250.00 Dr.', 2)).toEqual({ minor: -125_000, signed: true });
  });

  it('Japan: yen with no decimals, 2026/11/02, a carried-forward line', () => {
    const s = read(
      [
        '日付,摘要,お支払金額,お預り金額,差引残高',
        '2026/11/01,前月繰越,,,"120,000"',
        '2026/11/02,カード コンビニ,"1,280",,"118,720"',
        '2026年11月5日,振込 ヤマダ,,"50,000","168,720"',
      ].join('\n'),
      0,
    );
    expect(s.mapping.columns).toEqual(['date', 'description', 'debit', 'credit', 'balance']);
    expect(amounts(s)).toEqual([-1280, 50_000]);
    expect(dates(s)).toEqual(['2026-11-02', '2026-11-05']);
    expect(s.reconciliation).toMatchObject({ opening: 120_000, checked: 2, matched: 2 });
  });

  it('China: 20261102 and the words for money out, money in and balance', () => {
    const s = read(
      [
        '交易日期,摘要,支出,收入,余额',
        '20261102,超市购物,128.50,,871.50',
        '20261105,工资,,5000.00,5871.50',
      ].join('\n'),
    );
    expect(s.mapping.columns).toEqual(['date', 'description', 'debit', 'credit', 'balance']);
    expect(amounts(s)).toEqual([-12_850, 500_000]);
  });

  it('Korea: 2026.11.02 and won with no decimals', () => {
    const s = read(
      [
        '거래일자,적요,출금액,입금액,잔액',
        '2026.11.02,편의점,"3,500",,"96,500"',
        '2026. 11. 5.,급여,,"2,500,000","2,596,500"',
      ].join('\n'),
      0,
    );
    expect(amounts(s)).toEqual([-3500, 2_500_000]);
    expect(dates(s)).toEqual(['2026-11-02', '2026-11-05']);
    expect(s.reconciliation).toMatchObject({ checked: 1, matched: 1 });
  });

  it('Vietnam: dots group thousands in a currency with no decimals', () => {
    const s = read(
      [
        'Ngày giao dịch,Diễn giải,Ghi nợ,Ghi có,Số dư',
        '02/11/2026,Siêu thị,1.234.567,,8.765.433',
        '05/11/2026,Lương,,25.000.000,33.765.433',
        '06/11/2026,Cà phê,45.000,,33.720.433',
      ].join('\n'),
      0,
    );
    expect(s.mapping.columns).toEqual(['date', 'description', 'debit', 'credit', 'balance']);
    expect(amounts(s)).toEqual([-1_234_567, 25_000_000, -45_000]);
    expect(s.reconciliation).toMatchObject({ checked: 2, matched: 2, mismatched: [] });
  });

  it('Arabic: right-to-left headings, Arabic digits, three decimals', () => {
    const s = read(
      [
        'التاريخ,البيان,مدين,دائن,الرصيد',
        '٠١/١١/٢٠٢٦,الرصيد الافتتاحي,,,"١٬٠٠٠٫٠٠٠"',
        '٠٢/١١/٢٠٢٦,مطعم,٤٫٢٥٠,,٩٩٥٫٧٥٠',
        '٠٥/١١/٢٠٢٦,راتب,,٥٠٠٫٠٠٠,"١٬٤٩٥٫٧٥٠"',
      ].join('\n'),
      3,
    );
    expect(s.mapping.columns).toEqual(['date', 'description', 'debit', 'credit', 'balance']);
    expect(amounts(s)).toEqual([-4250, 500_000]);
    expect(dates(s)).toEqual(['2026-11-02', '2026-11-05']);
    expect(s.reconciliation).toMatchObject({ opening: 1_000_000, checked: 2, matched: 2 });
  });

  it('Russia: Дата, Описание, Сумма, Остаток, spaces for thousands', () => {
    const s = read(
      [
        'Дата;Описание;Сумма;Остаток',
        '02.11.2026;Супермаркет;-1 234,56;8 765,44',
        '05.11.2026;Зарплата;50 000,00;58 765,44',
      ].join('\n'),
    );
    expect(s.mapping.columns).toEqual(['date', 'description', 'amount', 'balance']);
    expect(amounts(s)).toEqual([-123_456, 5_000_000]);
  });

  it('Switzerland: apostrophes group thousands', () => {
    const s = read(
      [
        'Datum;Buchungstext;Belastung;Gutschrift;Saldo',
        "02.11.2026;Einkauf;1'234.50;;8'765.50",
        "05.11.2026;Lohn;;6'500.00;15'265.50",
      ].join('\n'),
    );
    expect(amounts(s)).toEqual([-123_450, 650_000]);
    expect(s.reconciliation).toMatchObject({ checked: 1, matched: 1 });
  });

  it('Poland: the currency written after each amount', () => {
    const s = read(
      [
        'Data operacji;Opis operacji;Kwota;Saldo po operacji',
        '02.11.2026;Zakupy;-49,90 zł;1 950,10 zł',
        '05.11.2026;Wynagrodzenie;5 000,00 zł;6 950,10 zł',
      ].join('\n'),
    );
    expect(s.mapping.columns).toEqual(['date', 'description', 'amount', 'balance']);
    expect(amounts(s)).toEqual([-4990, 500_000]);
    expect(s.reconciliation).toMatchObject({ checked: 1, matched: 1 });
  });

  it('a table with headings in a language that is not listed is read from its values', () => {
    // Swahili headings: nothing in the word lists. Dates, numbers and the longest text decide.
    const s = read(
      [
        'Tarehe,Maelezo,Kiasi,Salio',
        '02/11/2026,Duka la mkate,-4.50,995.50',
        '05/11/2026,Mshahara,500.00,1495.50',
      ].join('\n'),
    );
    expect(s.mapping.columns).toEqual(['date', 'description', 'amount', 'balance']);
    expect(amounts(s)).toEqual([-450, 50_000]);
  });
});

describe('dates as the world writes them', () => {
  it.each([
    ['08/11/2026', '2026-11-08'],
    ['8.11.26', '2026-11-08'],
    ['2026-11-08', '2026-11-08'],
    ['2026/11/08', '2026-11-08'],
    ['20261108', '2026-11-08'],
    ['2026. 11. 8.', '2026-11-08'],
    ['2026年11月8日', '2026-11-08'],
    ['2026년 11월 8일', '2026-11-08'],
    ['２０２６／１１／０８', '2026-11-08'],
    ['٠٨/١١/٢٠٢٦', '2026-11-08'],
    ['۰۸/۱۱/۲۰۲۶', '2026-11-08'],
    ['2026-11-08T14:32:05Z', '2026-11-08'],
    ['2026-11-08 14:32:05+03:00', '2026-11-08'],
    ['08/11/2026 2:32 PM', '2026-11-08'],
    ['08 Nov 2026', '2026-11-08'],
    ['08-NOV-2026', '2026-11-08'],
    ['08NOV26', '2026-11-08'],
    ['Nov 8, 2026', '2026-11-08'],
    ['November 8th, 2026', '2026-11-08'],
    ['8th November 2026', '2026-11-08'],
    ['2026 Nov 08', '2026-11-08'],
    ['8. November 2026', '2026-11-08'],
    ['8. Nov. 2026', '2026-11-08'],
    ['3 März 2026', '2026-03-03'],
    ['8 novembre 2026', '2026-11-08'],
    ['1er août 2026', '2026-08-01'],
    ['8 févr. 2026', '2026-02-08'],
    ['8 de noviembre de 2026', '2026-11-08'],
    ['8 de novembro de 2026', '2026-11-08'],
    ['08/dez/2026', '2026-12-08'],
    ['8 dicembre 2026', '2026-12-08'],
    ['8 mei 2026', '2026-05-08'],
    ['8 Kasım 2026', '2026-11-08'],
    ['8 KASIM 2026', '2026-11-08'],
    ['8 listopada 2026', '2026-11-08'],
    ['8 ноября 2026 г.', '2026-11-08'],
    ['8 Νοεμβρίου 2026', '2026-11-08'],
    ['8 نوفمبر 2026', '2026-11-08'],
    ['٨ نوفمبر ٢٠٢٦', '2026-11-08'],
    ['8 تشرين الثاني 2026', '2026-11-08'],
    ['8 בנובמבר 2026', '2026-11-08'],
    ['8 नवंबर 2026', '2026-11-08'],
    ['8 Agustus 2026', '2026-08-08'],
  ])('%s', (text, iso) => {
    expect(parseDate(text)).toBe(iso);
  });

  it('reads a month-first numeric date when told to, and refuses what is no date', () => {
    expect(parseDate('11/08/2026', 'mdy')).toBe('2026-11-08');
    expect(parseDate('31/02/2026')).toBeNull();
    expect(parseDate('8 Nothing 2026')).toBeNull();
    expect(parseDate('12345678')).toBeNull();
    expect(parseDate('Coffee')).toBeNull();
  });
});

describe('amounts as the world writes them', () => {
  it.each([
    ['1,234.56', '.', 2, 123_456],
    ['1.234,56', ',', 2, 123_456],
    ['1 234,56', ',', 2, 123_456],
    ['1\u202f234,56', ',', 2, 123_456],
    ["1'234.56", '.', 2, 123_456],
    ['1’234.56', '.', 2, 123_456],
    ['12,34,567.00', '.', 2, 123_456_700],
    ['1.234.567', '.', 0, 1_234_567],
    ['1,234,567', ',', 0, 1_234_567],
    ['١٬٢٣٤٫٥٦', '.', 2, 123_456],
    ['१,२३४.५६', '.', 2, 123_456],
    ['￥1,234', '.', 0, 1234],
    ['1 234,56 kr', ',', 2, 123_456],
    ['1.234,56 Kč', ',', 2, 123_456],
    ['49,90 zł', ',', 2, 4990],
    ['R$ 1.234,56', ',', 2, 123_456],
    ['S/ 1,234.56', '.', 2, 123_456],
    ['₪1,234.56', '.', 2, 123_456],
    ['1.234,56 ₺', ',', 2, 123_456],
    ['1,234.500 د.ك', '.', 3, 1_234_500],
    ['12,50 S', ',', 2, -1250],
    ['12,50 H', ',', 2, 1250],
    ['12.50+', '.', 2, 1250],
    ['12.50-', '.', 2, -1250],
    ['(12.50)', '.', 2, -1250],
    ['−12.50', '.', 2, -1250],
    ['\u200f12.50-\u200f', '.', 2, -1250],
  ] as const)('%s', (text, decimal, exp, minor) => {
    expect(parseAmount(text, exp, decimal)?.minor).toBe(minor);
  });

  it('never reads a word as an amount', () => {
    for (const text of ['TOTAL 12', 'Invoice 4', 'N/A', 'pending', '12 items'])
      expect(parseAmount(text, 2), text).toBeNull();
  });

  it('settles "1.234" by the currency: a decimal only where there are three', () => {
    expect(detectDecimal(['1.234', '12.500', '250'], 3)).toBe('.');
    expect(detectDecimal(['1.234', '12.500', '250'], 0)).toBe(',');
    expect(detectDecimal(['1.234', '12.500', '250'], 2)).toBe(',');
    expect(detectDecimal(['1.234', '12.50'], 2)).toBe('.');
    expect(detectDecimal(['1.234.567', '45.000'])).toBe(',');
    expect(detectDecimal(['1,234.56', '12.50'])).toBe('.');
    expect(detectDecimal(['1.234,56', '12,50'])).toBe(',');
  });

  it('turns digits of other scripts into plain ones and leaves the rest alone', () => {
    expect(asciiDigits('٠١٢٣٤٥٦٧٨٩')).toBe('0123456789');
    expect(asciiDigits('۰۱۲۳۴۵۶۷۸۹')).toBe('0123456789');
    expect(asciiDigits('०१२३४५६७८९')).toBe('0123456789');
    expect(asciiDigits('๐๑๒๓๔๕๖๗๘๙')).toBe('0123456789');
    expect(asciiDigits('０１２３４５６７８９')).toBe('0123456789');
    expect(asciiDigits('Café 24 مطعم')).toBe('Café 24 مطعم');
  });
});

describe('headings in other languages', () => {
  it.each([
    ['Buchungstag', 'date'],
    ['Wertstellung', 'valueDate'],
    ['Verwendungszweck', 'description'],
    ['Betrag (EUR)', 'amount'],
    ['Betrag EUR', 'amount'],
    ['Montant en EUR', 'amount'],
    ['Libellé', 'description'],
    ['Débit', 'debit'],
    ['Crédit', 'credit'],
    ['Solde', 'balance'],
    ['FECHA VALOR', 'valueDate'],
    ['Descrição', 'description'],
    ['Saldo', 'balance'],
    ['Bedrag', 'amount'],
    ['Açıklama', 'description'],
    ['İŞLEM TARİHİ', 'date'],
    ['Kwota', 'amount'],
    ['Сумма', 'amount'],
    ['Остаток', 'balance'],
    ['المبلغ', 'amount'],
    ['الرصيد', 'balance'],
    ['金額', 'amount'],
    ['日 付', 'date'],
    ['残高', 'balance'],
    ['余额', 'balance'],
    ['잔액', 'balance'],
    ['राशि', 'amount'],
    ['Beløb', 'amount'],
    ['Amount KD', 'amount'],
    ['Debit Rs', 'debit'],
    ['Money In', 'credit'],
  ] as const)('%s', (heading, role) => {
    expect(roleFor(heading)).toBe(role);
  });

  it('does not take a sentence or an unknown word for a heading', () => {
    for (const cell of ['Statement for November', 'Maelezo', 'Page 1 of 2', '']) {
      expect(roleFor(cell), cell).toBeNull();
    }
  });
});

describe('files saved before UTF-8', () => {
  it.each(Object.keys(BYTES))('%s is decoded from its own headings', (encoding) => {
    const bytes = hex(BYTES[encoding]!);
    // Headings in plain letters read alike in every Western and Central European encoding, so
    // there the reader's language settles it, as it does in the browser.
    const text = decodeText(bytes, encoding === 'windows-1250' ? ['pl-PL', 'en'] : []);
    expect(text).toBe(new TextDecoder(encoding).decode(bytes));
    const exp =
      encoding === 'shift_jis' || encoding === 'euc-kr' ? 0 : encoding === 'windows-1256' ? 3 : 2;
    const table = parseCSV(text);
    const s = parseStatement(table, detectMapping(table), { exp });
    expect(s.rows).toHaveLength(2);
    expect(s.reconciliation.mismatched).toEqual([]);
    expect(s.reconciliation.checked).toBeGreaterThan(0);
    expect(s.reconciliation.matched).toBe(s.reconciliation.checked);
  });

  it('reads UTF-16 saved without a byte-order mark', () => {
    const text = 'Date\tDescription\tAmount\n02/11/2026\tBakery\t-4.50\n';
    const le = new Uint8Array(text.length * 2);
    [...text].forEach((ch, i) => (le[i * 2] = ch.charCodeAt(0)));
    expect(decodeText(le, [])).toBe(text);
  });

  it("falls back on the reader's language when a file has no headings to go by", () => {
    // "Булочная" in the Cyrillic encoding, with no heading row.
    const bytes = hex('30322e31312e323032363bc1f3ebeef7ede0ff3b2d342c35300a');
    expect(decodeText(bytes, ['ru-RU', 'en'])).toContain('Булочная');
    expect(decodeText(bytes, ['en-GB'])).not.toContain('Булочная');
  });
});

describe('payees and rules in any script', () => {
  it('keeps a key for names that are not in Latin letters', () => {
    expect(merchantKey('مطعم البحر 24')).toBe('مطعم البحر');
    expect(merchantKey('カード コンビニ')).toBe('カード コンビニ');
    expect(merchantKey('Супермаркет №5')).toBe('СУПЕРМАРКЕТ');
    expect(merchantKey('CAFÉ RENÉ 0421')).toBe('CAFE RENE');
    expect(ruleKey('편의점 강남')).toBe('편의점 강남');
  });

  it('applies a rule made for such a name', () => {
    const rules = [{ id: 'r1', match: 'مطعم البحر', categoryId: 'eating-out', createdAt: 0 }];
    expect(categorize('مطعم البحر 24', 'out', rules)).toMatchObject({
      categoryId: 'eating-out',
      ruleId: 'r1',
    });
  });

  it('knows everyday words in more than English', () => {
    const cat = (text: string, dir: 'out' | 'in' = 'out') => categorize(text, dir, []).categoryId;
    expect(cat('KARTENZAHLUNG BÄCKEREI SONNE')).toBe('groceries');
    expect(cat('SUPERMERCADO CENTRAL')).toBe('groceries');
    expect(cat('PHARMACIE DU PARC')).toBe('health');
    expect(cat('FARMACIA SAN MARCO')).toBe('health');
    expect(cat('TANKSTELLE NORD')).toBe('fuel');
    expect(cat('MIETE NOVEMBER')).toBe('home');
    expect(cat('GEHALT 11/2026', 'in')).toBe('salary');
    expect(cat('NÓMINA NOVIEMBRE', 'in')).toBe('salary');
    expect(cat('REMBOURSEMENT COMMANDE', 'in')).toBe('refunds');
  });
});

describe('amounts written the way the reader writes numbers', () => {
  afterEach(() => setNumberStyle());

  it.each([
    ['en-US', '1,234,567.50'],
    ['en-GB', '1,234,567.50'],
    ['de-DE', '1.234.567,50'],
    ['es-ES', '1.234.567,50'],
    ['pt-BR', '1.234.567,50'],
    ['fr-FR', '1\u202f234\u202f567,50'],
    ['ru-RU', '1\u00a0234\u00a0567,50'],
    ['en-IN', '12,34,567.50'],
    ['ja-JP', '1,234,567.50'],
    // Arabic and Persian: the reader's marks, with the digits 0 to 9 like the rest of the page.
    ['ar-EG', '1,234,567.50'],
    ['fa-IR', '1,234,567.50'],
  ])('%s', (locale, text) => {
    setNumberStyle(numberStyleFor([locale]));
    expect(formatMinor(123_456_750, 2)).toBe(text);
  });

  it('groups with an apostrophe in Switzerland', () => {
    setNumberStyle(numberStyleFor(['de-CH']));
    // Browsers print the typewriter apostrophe or the curly one; both are read back.
    expect(formatMinor(123_456_750, 2)).toMatch(/^1['’]234['’]567\.50$/);
    expect(parseTyped(formatMinor(123_456_750, 2), 2)).toBe(123_456_750);
  });

  it('keeps every formatter in step, and the plain form for files and fields', () => {
    setNumberStyle(numberStyleFor(['de-DE']));
    expect(formatMoney(-123_456, 'EUR')).toBe('−1.234,56 EUR');
    expect(formatMoney(1_234_500, 'KWD')).toBe('1.234,500 KWD');
    expect(formatMoney(1_234_567, 'JPY')).toBe('1.234.567 JPY');
    expect(formatRounded(123_450, 'USD')).toBe('1.235 USD');
    expect(formatCompact(115_000, 'USD')).toBe('1,2k');
    expect(moneyParts(-123_456, 'EUR')).toEqual({
      sign: '−',
      whole: '1.234',
      decimal: ',',
      fraction: '56',
      unit: 'EUR',
    });
    expect(moneyParts(1_234_567, 'JPY')).toMatchObject({ whole: '1.234.567', fraction: '' });
    // What goes into a file or an input field never depends on the reader.
    expect(formatMinor(123_456, 2, { group: false })).toBe('1234.56');
  });

  it('writes Indian grouping in twos above the first three', () => {
    setNumberStyle(numberStyleFor(['en-IN']));
    expect(formatMinor(100, 2)).toBe('1.00');
    expect(formatMinor(123_456, 2)).toBe('1,234.56');
    expect(formatMinor(12_345_678, 2)).toBe('1,23,456.78');
    expect(formatMinor(1_234_567_890, 2)).toBe('1,23,45,678.90');
  });

  it('reads a typed amount the way that reader writes it', () => {
    // In English, "1,500" is fifteen hundred and "1.500" is one and a half dinars.
    expect(parseTyped('1,500', 3)).toBe(1_500_000);
    expect(parseTyped('1.500', 3)).toBe(1500);
    setNumberStyle(numberStyleFor(['de-DE']));
    // In German it is the other way round.
    expect(parseTyped('1,500', 3)).toBe(1500);
    expect(parseTyped('1.500', 3)).toBe(1_500_000);
    expect(parseTyped('1.234,56', 2)).toBe(123_456);
    expect(parseTyped('1.234', 2)).toBe(123_400);
    expect(parseTyped('12,5', 2)).toBe(1250);
    expect(parseTyped('12.50', 2)).toBe(1250);
    expect(parseAmountInput('1.234,5', 'EUR')).toBe(123_450);
    expect(parseQuickAdd('1.234,50 Miete', emptyData('EUR'), '2026-11-08')?.amount).toBe(123_450);
    // A stored value or a file is never read that way: it means the same for everyone.
    expect(parseMinor('1.500', 3)).toBe(1500);
    expect(parseMinor('1,500', 3)).toBe(1_500_000);
  });

  it('reads a one-line entry in the same way', () => {
    const data = emptyData('EUR');
    const add = (text: string) => parseQuickAdd(text, data, '2026-11-08');
    expect(add('₺250 market')).toMatchObject({ amount: 25_000, currency: 'TRY' });
    expect(add('٤٫٥ قهوة')).toMatchObject({ amount: 450, payee: 'قهوة' });
    expect(add("1'234.50 Miete")?.amount).toBe(123_450);
    setNumberStyle(numberStyleFor(['fr-FR']));
    expect(add('1 234,50 loyer')).toMatchObject({ amount: 123_450, payee: 'Loyer' });
    expect(add('12,5 café')?.amount).toBe(1250);
  });

  it('shows what was typed again when the amount is edited', () => {
    setNumberStyle(numberStyleFor(['de-DE']));
    const field = formatMinor(1500, 3, { group: false, sign: 'never' });
    expect(field).toBe('1.500');
    // One and a half dinars went into the field as "1.500" and must come back as that.
    expect(parseTyped(field, 3)).toBe(1_500_000);
  });
});

describe('the first day of the week', () => {
  afterEach(() => setWeekStart(1));

  it.each([
    ['en-US', 0],
    ['en-GB', 1],
    ['de-DE', 1],
    ['fr-FR', 1],
    ['ja-JP', 0],
    ['pt-BR', 0],
    ['ar-EG', 6],
    ['ar-SA', 0],
    ['he-IL', 0],
  ])('%s', (locale, day) => {
    expect(weekStartFor([locale])).toBe(day);
  });

  it('comes from a table of its own where the browser does not know', () => {
    const proto = Intl.Locale.prototype;
    const had = ['getWeekInfo', 'weekInfo'].map(
      (k) => [k, Object.getOwnPropertyDescriptor(proto, k)] as const,
    );
    for (const [k] of had)
      Object.defineProperty(proto, k, { value: undefined, configurable: true });
    try {
      expect(
        ['en-US', 'ar-EG', 'de-DE', 'ar-KW', 'pt-BR'].map((tag) => weekStartFor([tag])),
      ).toEqual([0, 6, 1, 6, 0]);
    } finally {
      for (const [k, d] of had)
        if (d) Object.defineProperty(proto, k, d);
        else delete (proto as unknown as Record<string, unknown>)[k];
    }
    // As it was: older engines have only one of the two.
    for (const [k, d] of had) expect(Object.getOwnPropertyDescriptor(proto, k)).toEqual(d);
  });

  it('is Monday when nothing says otherwise, and takes the first language that says', () => {
    expect(weekStart()).toBe(1);
    expect(weekStartFor([])).toBe(1);
    expect(weekStartFor(['not a tag', 'en-US'])).toBe(0);
    setWeekStart(7);
    expect(weekStart()).toBe(0);
  });
});
