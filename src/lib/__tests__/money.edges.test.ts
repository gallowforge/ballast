import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_AMOUNT,
  digitsToMinor,
  divide,
  floorTo,
  formatCompact,
  formatMinor,
  formatTyped,
  moneyParts,
  normalizeNumber,
  numberStyle,
  numberStyleFor,
  parseMinor,
  parseTyped,
  scale,
  setNumberStyle,
} from '../money/money';

afterEach(() => {
  setNumberStyle();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
});

const COMMA = { group: '.', decimal: ',', indian: false };
const PLAIN = { group: ',', decimal: '.', indian: false };

describe('written numbers, at the edges', () => {
  it('reads every Arabic thousands mark in a figure, not only the first', () => {
    expect(parseMinor('١٬٢٣٤٬٥٦٧٫٥', 2)).toBe(123456750);
    expect(normalizeNumber('1\u066B2\u066B3')).toBe('1.2.3');
  });
  it('reads the Arabic thousands mark by the rules of a comma', () => {
    expect(normalizeNumber('1\u066C5')).toBe('1.5');
  });
  it('takes a typographic minus as a sign only in front', () => {
    expect(parseMinor(' \u22125', 0)).toBe(-5);
    expect(normalizeNumber('5\u22123')).toBe('5\u22123');
  });
  it.each([
    ['1,23,456', 123456],
    ['1,23,45,678', 12345678],
    ['+12,34,567', 1234567],
    ['-12,34,567', -1234567],
  ])('reads the Indian grouping of %s', (text, minor) => {
    expect(parseMinor(text, 0)).toBe(minor);
  });
  it.each(['12,34,5678', '012,34,567'])('refuses %s, which no grouping explains', (text) => {
    expect(parseMinor(text, 0)).toBeNull();
  });
  it('reads a number that opens with its decimal mark', () => {
    expect(parseMinor(',5', 2)).toBe(50);
    expect(normalizeNumber(',5.0')).toBe('5.0');
    expect(normalizeNumber('.5,0')).toBe('5.0');
  });
  it('refuses more decimals than the currency has, whatever the sign', () => {
    expect(parseMinor('-1.005', 2)).toBeNull();
    expect(parseMinor('1.005', 2)).toBeNull();
    expect(digitsToMinor('1', '005', 2)).toBeNull();
    expect(digitsToMinor('1', '005', 2, true)).toBe(101);
  });
});

describe('the largest amount that can be typed', () => {
  it('is read, and nothing above it', () => {
    expect(parseTyped('100,000,000,000.00', 2)).toBe(MAX_AMOUNT);
    expect(parseTyped('-100,000,000,000.00', 2)).toBe(-MAX_AMOUNT);
    expect(parseTyped('100,000,000,000.01', 2)).toBeNull();
    expect(parseTyped('-100,000,000,000.01', 2)).toBeNull();
  });
});

describe('numbers typed where the comma is the decimal mark', () => {
  it.each([
    ['1.234.567', 0, 1234567],
    ['12.345', 0, 12345],
    ['-1.234', 0, -1234],
    ['1,234,567', 0, 1234567],
  ])('reads %s as a whole number', (text, exp, minor) => {
    setNumberStyle(COMMA);
    expect(parseTyped(text, exp)).toBe(minor);
  });
  it('leaves dots that cannot be grouping alone', () => {
    setNumberStyle(COMMA);
    expect(parseTyped('0.123.456', 0)).toBeNull();
    expect(parseTyped('1.2345', 2, true)).toBe(123);
    expect(normalizeNumber('1.2345', true)).toBe('1.2345');
  });
});

describe('an amount put back into a field', () => {
  it.each([
    ...['en', 'de', 'fr', 'de-CH', 'en-IN', 'es', 'pt-BR', 'sv', 'pl', 'ru', 'tr', 'ar'],
    ...['fa', 'he', 'hi', 'ja', 'vi', 'id', 'da', 'nl-BE'],
  ])('is read back as the same amount in %s', (lang) => {
    setNumberStyle(numberStyleFor([lang]));
    for (const exp of [0, 2, 3])
      for (const minor of [0, 1, 50, 999, 1500, 5250, 12345, 123456, 1234567, 100000000])
        expect([exp, parseTyped(formatTyped(minor, exp), exp)]).toEqual([exp, minor]);
  });
  it('has the decimal mark of the reader, no thousands marks and no sign', () => {
    expect(formatTyped(5250, 3)).toBe('5.250');
    expect(formatTyped(-123456789, 2)).toBe('1234567.89');
    setNumberStyle(COMMA);
    expect(formatTyped(5250, 3)).toBe('5,250');
    expect(formatTyped(123456789, 2)).toBe('1234567,89');
    expect(formatTyped(0, 2)).toBe('0,00');
    expect(formatTyped(1234567, 0)).toBe('1234567');
    setNumberStyle({ group: ',', decimal: '·', indian: false });
    expect(formatTyped(150, 2)).toBe('1.50');
  });
});

describe('number styles from language data', () => {
  const parts = (...list: [Intl.NumberFormatPartTypes, string][]) =>
    vi
      .spyOn(Intl.NumberFormat.prototype, 'formatToParts')
      .mockReturnValue(list.map(([type, value]) => ({ type, value })));

  it('falls back to the plain marks one at a time', () => {
    parts(['integer', '1234567'], ['decimal', '·'], ['fraction', '5']);
    expect(numberStyleFor(['xx'])).toEqual({ group: ',', decimal: '·', indian: false });
    vi.restoreAllMocks();
    parts(['integer', '1'], ['group', ' '], ['integer', '234'], ['group', ' '], ['integer', '567']);
    expect(numberStyleFor(['xx'])).toEqual({ group: ' ', decimal: '.', indian: false });
  });
  it('keeps 1,234.50 when the two marks could not be told apart', () => {
    parts(
      ['integer', '1'],
      ['group', ','],
      ['integer', '234'],
      ['decimal', ','],
      ['fraction', '5'],
    );
    expect(numberStyleFor(['xx'])).toEqual(PLAIN);
    vi.restoreAllMocks();
    parts(
      ['integer', '1'],
      ['group', '1'],
      ['integer', '234'],
      ['decimal', ';'],
      ['fraction', '5'],
    );
    expect(numberStyleFor(['xx'])).toEqual(PLAIN);
  });
  it('keeps 1,234.50 for a language tag that is not one', () => {
    expect(numberStyleFor(['not a language'])).toEqual(PLAIN);
  });
  it('groups three digits as they are in the Indian layout', () => {
    setNumberStyle({ group: ',', decimal: '.', indian: true });
    expect(formatMinor(12345, 2)).toBe('123.45');
    expect(formatMinor(123456, 2)).toBe('1,234.56');
    expect(formatMinor(1234567890, 2)).toBe('1,23,45,678.90');
  });
});

describe('the number style a page starts with', () => {
  const load = async () => (await import('../money/money')).numberStyle();

  it('follows the browser languages when there is a window', async () => {
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { languages: ['de-DE', 'en'] });
    vi.resetModules();
    expect(await load()).toEqual(COMMA);
  });
  it('stays 1,234.50 without a window, as in a build', async () => {
    vi.stubGlobal('navigator', { languages: ['de-DE'] });
    vi.resetModules();
    expect(await load()).toEqual(PLAIN);
  });
  it('stays 1,234.50 with a window but no navigator', async () => {
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', undefined);
    vi.resetModules();
    expect(await load()).toEqual(PLAIN);
  });
  it('copes with a navigator that lists no languages', async () => {
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', {});
    vi.resetModules();
    await expect(load()).resolves.toBeDefined();
    expect(numberStyle()).toEqual(PLAIN);
  });
});

describe('money in parts, at the edges', () => {
  it('carries a plus sign when asked to', () => {
    expect(moneyParts(1234, 'USD', { sign: 'always' })).toEqual({
      sign: '+',
      whole: '12',
      decimal: '.',
      fraction: '34',
      unit: 'USD',
    });
  });
  it('has no decimal mark in a currency without decimals', () => {
    expect(moneyParts(1234, 'JPY')).toMatchObject({ whole: '1,234', decimal: '', fraction: '' });
  });
  it('labels a thousand million and more in whole millions', () => {
    expect(formatCompact(123_450_000_000, 'USD')).toBe('1235M');
    expect(formatCompact(-250_000_000_000, 'USD')).toBe('−2500M');
  });
});

describe('division, at the edges', () => {
  it('says what was asked when it refuses', () => {
    expect(() => divide(1, 0)).toThrow(
      new RangeError('divide(1, 0): whole numbers only, and no division by zero'),
    );
    expect(() => scale(2 ** 60, 1, 2 ** 20)).toThrow(
      new RangeError(`scale(${2 ** 60}, 1, 1048576): whole numbers only`),
    );
    expect(() => scale(2 ** 52, 2 ** 52, 1)).toThrow(
      new RangeError('scale(4503599627370496, 4503599627370496, 1): too large'),
    );
  });
  it('refuses an amount, a multiplier or a divisor that is not a safe whole number', () => {
    expect(() => scale(2 ** 60, 1, 2 ** 20)).toThrow(RangeError);
    expect(() => scale(3, 2 ** 60, 2 ** 20)).toThrow(RangeError);
    expect(() => scale(2 ** 40, 2 ** 40, 2 ** 60)).toThrow(RangeError);
    expect(() => scale(2 ** 40, 2 ** 40, 0)).toThrow(RangeError);
  });

  // 2^52 × 5 ÷ 3 = 7505999378950826.67 and 2^52 × 4 ÷ 3 = 6004799503160661.33: both products are
  // past the safe range, so these go through the BigInt path.
  const N = 2 ** 52;
  it.each([
    [N, 5, 3, 'half', 7505999378950827],
    [N, 5, 3, 'floor', 7505999378950826],
    [N, 5, 3, 'ceil', 7505999378950827],
    [N, 4, 3, 'half', 6004799503160661],
    [N, 4, 3, 'floor', 6004799503160661],
    [N, 4, 3, 'ceil', 6004799503160662],
    [-N, 5, 3, 'half', -7505999378950827],
    [-N, 5, 3, 'floor', -7505999378950827],
    [-N, 5, 3, 'ceil', -7505999378950826],
    [-N, 4, 3, 'half', -6004799503160661],
    [-N, 4, 3, 'floor', -6004799503160662],
    [-N, 4, 3, 'ceil', -6004799503160661],
    [N, 5, -3, 'half', -7505999378950827],
    [N, 5, -3, 'floor', -7505999378950827],
    [N, 5, -3, 'ceil', -7505999378950826],
    [N, 4, -3, 'half', -6004799503160661],
    [N, 4, -3, 'floor', -6004799503160662],
    [N, 4, -3, 'ceil', -6004799503160661],
    [-N, 4, -3, 'half', 6004799503160661],
    [-N, 4, -3, 'ceil', 6004799503160662],
  ] as const)('scales %i × %i ÷ %i, rounded %s, past the safe range', (n, mul, div, r, out) => {
    expect(scale(n, mul, div, r)).toBe(out);
  });
  it('adds nothing when a large division comes out even', () => {
    expect(scale(2 ** 40, 2 ** 20, 2 ** 10, 'ceil')).toBe(2 ** 50);
    expect(scale(2 ** 40, 2 ** 20, 2 ** 10, 'floor')).toBe(2 ** 50);
    expect(scale(2 ** 40, 2 ** 20, -(2 ** 10), 'floor')).toBe(-(2 ** 50));
    expect(scale(2 ** 40, 2 ** 20, 2 ** 10)).toBe(2 ** 50);
  });
  it('rounds to a step only when the step is more than one unit', () => {
    expect(floorTo(1234, 0)).toBe(1234);
    expect(floorTo(1234, -5)).toBe(1234);
    expect(floorTo(1234, 500)).toBe(1000);
  });
});
