import { currency } from './currency';

/** An integer number of minor units (cents, or thousandths for three-decimal currencies). */
export type Minor = number;

/**
 * The largest single amount that is read from a field, a statement or a backup, in minor units: a
 * hundred billion dollars. Far under what a number can hold, so hundreds of them still add up
 * exactly.
 */
export const MAX_AMOUNT = 10 ** 13;

const GROUP = /\B(?=(\d{3})+(?!\d))/g;
// The zero of every decimal digit script a statement or a keyboard is likely to produce:
// Arabic-Indic, Persian and Urdu, Devanagari, Bengali, Gurmukhi, Gujarati, Oriya, Tamil, Telugu,
// Kannada, Malayalam, Thai, Lao, Tibetan, Myanmar, Khmer and full-width. All as numbers so the
// source stays plain ASCII.
const DIGIT_ZEROS = [
  0x660, 0x6f0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0xe50, 0xed0, 0xf20,
  0x1040, 0x17e0, 0xff10,
];
const OTHER_DIGIT = new RegExp(
  `[${DIGIT_ZEROS.map((z) => `\\u{${z.toString(16)}}-\\u{${(z + 9).toString(16)}}`).join('')}]`,
  'gu',
);
// Marks that only steer the direction of text, which a right-to-left statement or keyboard adds
// around numbers.
const DIRECTION_MARKS = new RegExp('[\\u200E\\u200F\\u061C\\u202A-\\u202E\\u2066-\\u2069]', 'g');
// The Arabic decimal separator (U+066B) and thousands separator (U+066C), and the typographic
// minus (U+2212) that formatMinor writes.
const ARABIC_DECIMAL = new RegExp('\\u066B', 'g');
const ARABIC_GROUP = new RegExp('\\u066C', 'g');
const MINUS = new RegExp('^\\u2212');
// An apostrophe between digits groups thousands in Switzerland: 1'234.50.
const APOSTROPHE = new RegExp("(?<=\\d)['\\u2019](?=\\d)", 'g');
// Thousands in threes ("1,234,567") or the Indian layout, twos above the first three ("12,34,567").
const COMMA_GROUPS = /^[+-]?[1-9]\d{0,2}(,\d{3})+$|^[+-]?[1-9]\d?(,\d{2})+,\d{3}$/;

/** How numbers are written for the reader: the marks between thousands and before decimals. */
export interface NumberStyle {
  group: string;
  decimal: string;
  /** Thousands, then twos: 12,34,567. */
  indian: boolean;
}

const PLAIN_STYLE: NumberStyle = { group: ',', decimal: '.', indian: false };
let style: NumberStyle = PLAIN_STYLE;

/** Sets how amounts are written from here on; with no argument, back to 1,234.50. */
export function setNumberStyle(next: NumberStyle = PLAIN_STYLE): void {
  style = next;
}

export function numberStyle(): NumberStyle {
  return style;
}

/**
 * How these languages write numbers: 1,234.50 (en), 1.234,50 (de), 1 234,50 (fr), 1'234.50
 * (de-CH), 12,34,567.50 (en-IN). Always with the digits 0 to 9, whatever the language's own.
 */
export function numberStyleFor(locales: readonly string[]): NumberStyle {
  try {
    const parts = new Intl.NumberFormat([...locales], {
      numberingSystem: 'latn',
      minimumFractionDigits: 1,
    }).formatToParts(1234567.5);
    const whole = parts.filter((p) => p.type === 'integer').map((p) => p.value);
    const group = parts.find((p) => p.type === 'group')?.value ?? PLAIN_STYLE.group;
    const decimal = parts.find((p) => p.type === 'decimal')?.value ?? PLAIN_STYLE.decimal;
    if (group === decimal || /\d/.test(group + decimal)) return PLAIN_STYLE;
    return { group, decimal, indian: whole.length === 3 && whole[1]!.length === 2 };
  } catch {
    return PLAIN_STYLE;
  }
}

/** "1234567" with the reader's thousands marks. */
function grouped(whole: string): string {
  if (!style.indian || whole.length <= 3) return whole.replace(GROUP, style.group);
  const head = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, style.group);
  return `${head}${style.group}${whole.slice(-3)}`;
}

/**
 * Digits of any script as 0 to 9, without the invisible marks that steer text direction: Arabic,
 * Persian, Devanagari, Thai and full-width digits all become plain ones. Everything else is left
 * as it is.
 */
export function asciiDigits(text: string): string {
  return text.replace(DIRECTION_MARKS, '').replace(OTHER_DIGIT, (d) => {
    const cp = d.codePointAt(0)!;
    return String(cp - DIGIT_ZEROS.findLast((z) => z <= cp)!);
  });
}

// Dots that group thousands: 1.234 and 1.234.567.
const DOT_GROUPS = /^[+-]?[1-9]\d{0,2}(\.\d{3})+$/;

/**
 * Turns a written number into a plain "1234.5": digits of any script become ASCII, and a comma is
 * read as a thousands mark only where it really is one ("1,234,567", "12,34,567"). "1,5" and
 * "12,50" are decimal commas, and "1.234,5" is the European layout.
 *
 * With `commaDecimal`, for a reader whose own language writes decimals with a comma, the two
 * marks swap roles where a number could be read either way: "1,500" is one and a half, and
 * "1.500" is fifteen hundred.
 */
export function normalizeNumber(input: string, commaDecimal = false): string {
  let s = asciiDigits(input)
    .trim()
    .replace(ARABIC_DECIMAL, '.')
    .replace(ARABIC_GROUP, ',')
    .replace(MINUS, '-')
    .replace(/\s/g, '')
    .replace(APOSTROPHE, '');
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  const commas = (s.match(/,/g) ?? []).length;
  if (lastComma >= 0 && lastDot >= 0) {
    s = lastComma > lastDot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (lastComma >= 0) {
    // "1,500" groups thousands; "0,500" cannot, so its comma is a decimal point.
    if (commas === 1 && (commaDecimal || !COMMA_GROUPS.test(s))) s = s.replace(',', '.');
    else if (COMMA_GROUPS.test(s)) s = s.replace(/,/g, '');
  } else if (commaDecimal && DOT_GROUPS.test(s)) s = s.replace(/\./g, '');
  return s;
}

/**
 * Whole and fractional digit strings to minor units, as integer work on the digits themselves.
 * Decimals beyond the currency's own are refused, or with `round` rounded half away from zero
 * (the caller applies the sign afterwards). Null when the result is not a safe integer.
 */
export function digitsToMinor(
  whole: string,
  frac: string,
  exp: number,
  round = false,
): Minor | null {
  if (frac.length > exp && !round) return null;
  const carry = frac.length > exp && frac.charCodeAt(exp) >= 53 ? 1 : 0; // '5' is 53
  const n = Number((whole || '0') + frac.slice(0, exp).padEnd(exp, '0')) + carry;
  return Number.isSafeInteger(n) ? n : null;
}

/**
 * Parses a decimal string into minor units without ever touching floating point.
 * Accepts "1234.5", "1,234.500", "-0.250", ".5", "1,5". Returns null for anything else, or when the
 * string has more decimals than the currency allows ("1.234" for USD), unless `round` is set: then
 * the extra decimals round half away from zero ("1.005" is 1.01).
 */
export function parseMinor(input: string, exp: number, round = false): Minor | null {
  return fromPlain(normalizeNumber(input), exp, round);
}

/**
 * Parses an amount a person typed, read the way their own language writes numbers: where commas
 * are the decimal mark, "1,500" is one and a half and "1.500" is fifteen hundred. Anything a file
 * or a stored value holds goes through parseMinor instead, which never depends on the reader.
 * Null above MAX_AMOUNT.
 */
export function parseTyped(input: string, exp: number, round = false): Minor | null {
  const n = fromPlain(normalizeNumber(input, style.decimal === ','), exp, round);
  return n !== null && Math.abs(n) > MAX_AMOUNT ? null : n;
}

/**
 * An amount as it stands in an input field: no sign, no thousands marks, and the reader's own
 * decimal mark, so parseTyped reads back exactly what was written.
 */
export function formatTyped(minor: Minor, exp: number): string {
  const plain = formatMinor(minor, exp, { group: false, sign: 'never' });
  return style.decimal === ',' ? plain.replace('.', ',') : plain;
}

function fromPlain(s: string, exp: number, round: boolean): Minor | null {
  const m = /^([+-])?(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m) return null;
  const [, sign, whole = '', frac = ''] = m;
  if (whole === '' && frac === '') return null;
  const n = digitsToMinor(whole, frac, exp, round);
  if (n === null) return null;
  // "-0" is zero, not the float's negative zero.
  return sign === '-' && n !== 0 ? -n : n;
}

/** Parses what a person typed in an amount field. Never negative, never zero. */
export function parseAmountInput(input: string, code: string): Minor | null {
  const n = parseTyped(input, currency(code).exp);
  if (n === null || n <= 0) return null;
  return n;
}

export interface FormatOptions {
  /** 'auto' shows a minus for negatives; 'always' adds + for positives; 'never' drops signs. */
  sign?: 'auto' | 'always' | 'never';
  /** Thousands separators (default true). */
  group?: boolean;
}

/**
 * "1,234.50" for 123450 at two decimals, with the reader's own marks ("1.234,50", "1 234,50").
 * Exact: built from the integer, not from a float. Without grouping it is the plain form a file
 * wants, always with a dot: "1234.50". An input field wants formatTyped.
 */
export function formatMinor(minor: Minor, exp: number, opts: FormatOptions = {}): string {
  const { sign = 'auto', group = true } = opts;
  const neg = minor < 0;
  const abs = Math.abs(minor);
  const digits = String(abs).padStart(exp + 1, '0');
  let whole = exp ? digits.slice(0, -exp) : digits;
  const frac = exp ? digits.slice(-exp) : '';
  if (group) whole = grouped(whole);
  const body = frac ? `${whole}${group ? style.decimal : '.'}${frac}` : whole;
  if (sign === 'never') return body;
  if (neg) return `−${body}`;
  if (sign === 'always' && abs > 0) return `+${body}`;
  return body;
}

/** "1,234.50 USD". */
export function formatMoney(minor: Minor, code: string, opts: FormatOptions = {}): string {
  const c = currency(code);
  return `${formatMinor(minor, c.exp, opts)} ${c.label}`;
}

export interface MoneyParts {
  sign: '' | '−' | '+';
  whole: string;
  /** The mark between whole and fraction, empty when there is no fraction. */
  decimal: string;
  fraction: string;
  unit: string;
}

/** Splits an amount for typography: the decimals are drawn lighter than the whole units. */
export function moneyParts(minor: Minor, code: string, opts: FormatOptions = {}): MoneyParts {
  const c = currency(code);
  const text = formatMinor(minor, c.exp, opts);
  const sign = text.startsWith('−') ? '−' : text.startsWith('+') ? '+' : '';
  const body = sign ? text.slice(1) : text;
  const whole = c.exp ? body.slice(0, -c.exp - style.decimal.length) : body;
  const fraction = c.exp ? body.slice(-c.exp) : '';
  return { sign, whole, decimal: fraction ? style.decimal : '', fraction, unit: c.label };
}

/** The minor units in one major unit: 1, 100 or 1000. */
function unitOf(code: string): number {
  return 10 ** currency(code).exp;
}

/** A count of tenths as "1.2", or "14" when the tenth is zero. */
function tenths(n: number): string {
  const rest = n % 10;
  return rest ? `${(n - rest) / 10}${style.decimal}${rest}` : String(n / 10);
}

/** A short label for chart axes: 950, 1.2k, 14k, 1.5M (in major units). */
export function formatCompact(minor: Minor, code: string): string {
  const unit = unitOf(code);
  // An axis tick is a position on a scale and may fall between two minor units.
  const abs = Math.abs(Math.round(minor));
  // Each tier is tried on the rounded figure, so 999,950 reads "1M" and never "1000k".
  const major = divide(abs, unit);
  const sign = minor < 0 && major > 0 ? '−' : '';
  if (major < 1000) return `${sign}${major}`;
  const kTenths = divide(abs, unit * 100);
  if (kTenths < 1000) return `${sign}${tenths(kTenths)}k`;
  const k = divide(abs, unit * 1000);
  if (k < 1000) return `${sign}${k}k`;
  const mTenths = divide(abs, unit * 100_000);
  if (mTenths < 1000) return `${sign}${tenths(mTenths)}M`;
  return `${sign}${divide(abs, unit * 1_000_000)}M`;
}

/** Whole major units, rounded: 123450 cents → "1,235 USD", for headlines that need no decimals. */
export function formatRounded(minor: Minor, code: string): string {
  const c = currency(code);
  const major = divide(Math.abs(minor), unitOf(code));
  const body = grouped(String(major));
  return `${minor < 0 && major > 0 ? '−' : ''}${body} ${c.label}`;
}

export function sum(values: readonly Minor[]): Minor {
  let total = 0;
  for (const v of values) total += v;
  return total;
}

/**
 * How a division that does not come out even is settled: 'half' to the nearest unit with ties
 * away from zero, 'floor' down, 'ceil' up.
 */
export type Rounding = 'half' | 'floor' | 'ceil';

/**
 * n ÷ d as an integer, rounded once. The quotient is built from the remainder, never from a
 * floating-point division, so it is exact for every safe integer: Math.round(n / d) is not once
 * the amounts grow past 2^51, where a float can no longer hold a half.
 */
export function divide(n: Minor, d: number, rounding: Rounding = 'half'): Minor {
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d) || d === 0)
    throw new RangeError(`divide(${n}, ${d}): whole numbers only, and no division by zero`);
  const r = n % d;
  let q = (n - r) / d;
  if (r !== 0) {
    const up = r < 0 === d < 0; // the true quotient lies above q
    if (rounding === 'half') {
      if (Math.abs(r) * 2 >= Math.abs(d)) q += up ? 1 : -1;
    } else if (rounding === 'ceil') {
      if (up) q += 1;
    } else if (!up) q -= 1;
  }
  return q + 0; // never the float's negative zero
}

/**
 * n × mul ÷ div, rounded once at the end. The product is taken exactly (in BigInt when it would
 * leave the safe range), so nothing is lost before the division.
 */
export function scale(n: Minor, mul: number, div: number, rounding: Rounding = 'half'): Minor {
  const product = n * mul;
  if (Number.isSafeInteger(product)) return divide(product, div, rounding);
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(mul) || !Number.isSafeInteger(div) || !div)
    throw new RangeError(`scale(${n}, ${mul}, ${div}): whole numbers only`);
  const p = BigInt(n) * BigInt(mul);
  const d = BigInt(div);
  const r = p % d;
  let q = p / d;
  if (r !== 0n) {
    const up = r < 0n === d < 0n;
    const twice = (r < 0n ? -r : r) * 2n;
    if (rounding === 'half') {
      if (twice >= (d < 0n ? -d : d)) q += up ? 1n : -1n;
    } else if (rounding === 'ceil') {
      if (up) q += 1n;
    } else if (!up) q -= 1n;
  }
  const out = Number(q);
  if (!Number.isSafeInteger(out)) throw new RangeError(`scale(${n}, ${mul}, ${div}): too large`);
  return out;
}

/** Splits an amount into `parts` integer shares, flooring (never overspends). */
export function share(minor: Minor, parts: number): Minor {
  if (parts <= 0) return 0;
  return divide(minor, parts, 'floor');
}

/** Rounds to a multiple of `step` minor units (e.g. 500 cents), toward zero. */
export function floorTo(minor: Minor, step: number): Minor {
  if (step <= 1) return Math.trunc(minor);
  return minor - (minor % step);
}

// In the browser, amounts are written the way the reader's own language writes numbers. A build
// and the tests have no window, and keep 1,234.50.
if (typeof window !== 'undefined' && typeof navigator !== 'undefined')
  setNumberStyle(numberStyleFor(navigator.languages?.length ? navigator.languages : []));
