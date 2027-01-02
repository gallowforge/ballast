import { describe, expect, it } from 'vitest';
import {
  amountMark,
  detectDateOrder,
  detectDecimal,
  looksLikeAmount,
  parseAmount,
  parseDate,
} from '../import/values';

describe('month names', () => {
  // The names are gathered once, the first time a date needs them. These checks come before any
  // other date in this file, so they are the ones that see how the gathering was done.
  it('are gathered for all twelve months, on their own and beside a day, first language first', () => {
    expect(parseDate('8 listopad 2026')).toBe('2026-11-08');
    expect(parseDate('8 listopada 2026')).toBe('2026-11-08');
    expect(parseDate('8 ноябрь 2026')).toBe('2026-11-08');
    expect(parseDate('8 ноября 2026')).toBe('2026-11-08');
    expect(parseDate('8 December 2026')).toBe('2026-12-08');
    expect(parseDate('Dec 8, 2026')).toBe('2026-12-08');
    // French writes its short names with a dot, and no other language has this one.
    expect(parseDate('8 janv. 2026')).toBe('2026-01-08');
    expect(parseDate('8 janv 2026')).toBe('2026-01-08');
  });
});

describe('month names, language by language', () => {
  // One name that only this language gives, so a language dropped from the list is noticed.
  it.each([
    ['English', '8 March 2026', '2026-03-08'],
    ['Dutch', '8 maart 2026', '2026-03-08'],
    ['Swedish', '8 augusti 2026', '2026-08-08'],
    ['Finnish', '8. tammikuuta 2026', '2026-01-08'],
    ['Czech', '8. února 2026', '2026-02-08'],
    ['Slovak', '8. januára 2026', '2026-01-08'],
    ['Hungarian', '8 március 2026', '2026-03-08'],
    ['Romanian', '8 martie 2026', '2026-03-08'],
    ['Ukrainian', '8 грудня 2026', '2026-12-08'],
    ['Bulgarian', '8 септември 2026 г.', '2026-09-08'],
    ['Croatian', '8. siječnja 2026', '2026-01-08'],
    ['Slovenian', '8. junij 2026', '2026-06-08'],
    ['Serbian', '8. novembar 2026', '2026-11-08'],
    ['Lithuanian', '2026 sausio 8', '2026-01-08'],
    ['Latvian', '8 maijs 2026', '2026-05-08'],
    ['Estonian', '8. veebruar 2026', '2026-02-08'],
    ['Malay', '8 Ogos 2026', '2026-08-08'],
    ['Thai', '8 มกราคม 2026', '2026-01-08'],
    ['Bengali', '8 মার্চ 2026', '2026-03-08'],
    ['Persian', '8 ژانویه 2026', '2026-01-08'],
    ['Urdu', '8 جنوری 2026', '2026-01-08'],
  ])('%s', (_language, text, iso) => {
    expect(parseDate(text)).toBe(iso);
  });

  it('takes a letter off the front only when it is the Hebrew one', () => {
    expect(parseDate('8 Xnov 2026')).toBeNull();
    expect(parseDate('8 anov 2026')).toBeNull();
  });
  it('reads a month before the day with a joining word before the year', () => {
    expect(parseDate('noviembre 8 de 2026')).toBe('2026-11-08');
  });
});

describe('statement dates, at the edges', () => {
  it('takes years from 1990 to 2100', () => {
    expect(parseDate('01/01/1990')).toBe('1990-01-01');
    expect(parseDate('31/12/1989')).toBeNull();
    expect(parseDate('31/12/2100')).toBe('2100-12-31');
    expect(parseDate('01/01/2101')).toBeNull();
  });
  it('drops a time of day in any common form', () => {
    expect(parseDate('2026-11-08T14:32:05.123Z')).toBe('2026-11-08');
    expect(parseDate('08/11/2026 2:32PM')).toBe('2026-11-08');
    expect(parseDate('2026-11-08 14:32:05 +03:00')).toBe('2026-11-08');
    expect(parseDate('2026-11-08T14:32:05+0300')).toBe('2026-11-08');
    expect(parseDate('08/11/2026, 14:32')).toBe('2026-11-08');
    expect(parseDate(' 08/11/2026 14:32 ')).toBe('2026-11-08');
  });
  it('drops a time only from the end', () => {
    expect(parseDate('08 14:32 Nov 2026')).toBeNull();
  });
  it('reads a comma with no space after it', () => {
    expect(parseDate('Nov 8,2026')).toBe('2026-11-08');
  });
  it('reads the Russian year mark however it is spaced', () => {
    expect(parseDate('8 ноября 2026 г.')).toBe('2026-11-08');
    expect(parseDate('8 ноября 2026  г.')).toBe('2026-11-08');
    expect(parseDate('8 ноября 2026г.')).toBe('2026-11-08');
    expect(parseDate('8 ноября 2026 г')).toBe('2026-11-08');
  });
  it('reads East Asian dates with spaces, two-digit days and no closing mark', () => {
    expect(parseDate('2026 年 11 月 8 日')).toBe('2026-11-08');
    expect(parseDate('2026年11月18日')).toBe('2026-11-18');
    expect(parseDate('2026年11月8')).toBe('2026-11-08');
    expect(parseDate('2026년 11월 18일')).toBe('2026-11-18');
  });
  it('refuses a date with anything stuck to either end', () => {
    for (const text of [
      'A2026年11月8日',
      '2026年11月8日A',
      '12026-11-08',
      '2026-11-081',
      '108/11/2026',
      '120261108',
      '202611081',
    ]) {
      expect(parseDate(text), text).toBeNull();
    }
  });
});

describe('the order of a date column, at the edges', () => {
  it('reads year-first from dates without separators, with or without a time', () => {
    expect(detectDateOrder(['20261108'])).toBe('ymd');
    expect(detectDateOrder(['20261108 14:32'])).toBe('ymd');
  });
  it('goes by the larger number of proofs', () => {
    expect(detectDateOrder(['13/11/2026', '25/12/2026', '11/13/2026'])).toBe('dmy');
    expect(detectDateOrder(['11/13/2026', '12/25/2026', '13/11/2026'])).toBe('mdy');
  });
  it('takes twelve as no proof of anything', () => {
    expect(detectDateOrder(['12/13/2026'])).toBe('mdy');
    expect(detectDateOrder(['13/12/2026', '12/12/2026', '12/12/2026'])).toBe('dmy');
  });
  it('reads values with spaces around them', () => {
    expect(detectDateOrder([' 11/13/2026 '])).toBe('mdy');
  });
  it('is year-first when any value starts with a year', () => {
    expect(detectDateOrder(['', '2026-11-08', 'n/a'])).toBe('ymd');
  });
  it('is year-first for eight digits run together', () => {
    expect(detectDateOrder(['20261108', '20261109'])).toBe('ymd');
  });
  it('is not year-first for a date that ends in a dot', () => {
    expect(detectDateOrder(['13.11.2026.'])).toBe('dmy');
  });
});

describe('the decimal mark of a column, at the edges', () => {
  it('takes no dot of an abbreviation for a separator', () => {
    expect(detectDecimal(['49,90 kr.'], 2)).toBe(',');
    expect(detectDecimal(['1.234,56 kr.', '49,90 kr.'], 2)).toBe(',');
    expect(detectDecimal(['12,50 Dr.'], 2)).toBe(',');
    expect(detectDecimal(['Rs. 1,234.50'], 2)).toBe('.');
    // Thousands in rupees, which have two decimals; one and a bit in a dinar, which has three.
    expect(detectDecimal(['Rs. 1.234'], 2)).toBe(',');
    expect(detectDecimal(['د.ك. 1.234'], 3)).toBe('.');
  });
  it('reads the Arabic decimal and thousands marks', () => {
    expect(detectDecimal(['١٢٫٥٠'])).toBe(',');
    expect(detectDecimal(['١٬٢٣٤٬٥٦٧'])).toBe(',');
  });
  it('takes a dot before three digits and a comma after as grouping', () => {
    expect(detectDecimal(['1.234,567'])).toBe(',');
  });
  it('takes a dot before four or more digits as a decimal point', () => {
    expect(detectDecimal(['0.1255'], 2)).toBe('.');
    expect(detectDecimal(['0.1255', '1.234'], 2)).toBe('.');
  });
});

describe('statement amounts, at the edges', () => {
  it('reads no number with letters in the middle of it', () => {
    for (const v of ['5O.00', '1O0.00', '12x50', '1 2O 50'])
      expect(parseAmount(v, 2), v).toBeNull();
  });
  it('still reads a unit or a mark on either side', () => {
    const minor = (v: string) => parseAmount(v, 2)?.minor;
    expect(minor('Rs. 500.50')).toBe(50_050);
    expect(minor('49.90 kr.')).toBe(4_990);
    expect(minor('USD 12.50 CR')).toBe(1_250);
    expect(minor('12.50 USD DR')).toBe(-1_250);
  });
  const read = (text: string, decimal?: '.' | ',') => parseAmount(text, 2, decimal);

  it('does not take the first letter of a currency code for a debit or credit mark', () => {
    for (const code of ['CAD', 'SEK', 'DKK', 'HKD', 'CHF', 'SAR', 'DZD']) {
      expect(read(`12.50 ${code}`), code).toEqual({ minor: 1250, signed: false });
    }
  });
  it('reads a mark or a sign with spaces around the cell', () => {
    expect(read(' 12.50 DR ')).toEqual({ minor: -1250, signed: true });
    expect(read('USD -12.50')).toEqual({ minor: -1250, signed: true });
    expect(read('USD (12.50)')).toEqual({ minor: -1250, signed: true });
  });
  it('reads a single digit', () => {
    expect(read('5')).toEqual({ minor: 500, signed: false });
  });
  it('counts a plus after the amount as a sign', () => {
    expect(read('12.50+')).toEqual({ minor: 1250, signed: true });
  });
  it('reads the Arabic decimal mark when no decimal is given', () => {
    expect(read('١٢٫٥٠')).toEqual({ minor: 1250, signed: false });
  });
  it('reads repeated grouping marks with two or three leading digits', () => {
    expect(read('12,345,678', ',')).toEqual({ minor: 1_234_567_800, signed: false });
    expect(read('12.345.678')).toEqual({ minor: 1_234_567_800, signed: false });
  });
  it('refuses grouping that is not grouping', () => {
    expect(read('1,234,567.89', ',')).toBeNull();
    expect(read('1234.567.890')).toBeNull();
    expect(read('1.234.5678')).toBeNull();
  });
});

describe('the debit or credit mark of an amount', () => {
  it('is told apart in English and in German, with spaces around the cell or without', () => {
    for (const text of ['12.50 DR', ' 12.50 DR ', '12.50Dr.', '12.50 D', '12,50 S']) {
      expect(amountMark(text), text).toBe('D');
    }
    for (const text of ['12.50 CR', ' 12.50 CR ', '12.50Cr.', '12.50 C', '12,50 H']) {
      expect(amountMark(text), text).toBe('C');
    }
  });
  it('is absent from a plain amount and from one with a currency', () => {
    for (const text of ['12.50', '-12.50', '12.50 USD', 'CAD 12.50', '']) {
      expect(amountMark(text), text).toBeUndefined();
    }
  });
});

describe('what looks like an amount', () => {
  it('is a number in either convention', () => {
    expect(looksLikeAmount('1250')).toBe(true);
    expect(looksLikeAmount('12,34,567.00')).toBe(true);
    expect(looksLikeAmount('1.234.567,89')).toBe(true);
  });
  it('is not a date, a time or a range', () => {
    expect(looksLikeAmount('08.11.2026')).toBe(false);
    expect(looksLikeAmount('20261108')).toBe(false);
    expect(looksLikeAmount('12:30')).toBe(false);
    expect(looksLikeAmount('1/2')).toBe(false);
  });
  it('is at most twenty-four characters, not counting the spaces around it', () => {
    const longest = '1,234,567,890,123,456.00';
    expect(longest).toHaveLength(24);
    expect(looksLikeAmount(longest)).toBe(true);
    expect(looksLikeAmount(`${' '.repeat(10)}${longest}${' '.repeat(10)}`)).toBe(true);
    expect(looksLikeAmount('1,234,567,890,123,456,789.00')).toBe(false);
  });
});
