import { currency } from './currency';

/** An integer number of minor units (cents, or thousandths for three-decimal currencies). */
export type Minor = number;

const GROUP = /\B(?=(\d{3})+(?!\d))/g;
// Arabic-Indic digits (U+0660) and the Persian and Urdu ones (U+06F0), the Arabic decimal
// separator (U+066B) and thousands separator (U+066C), and the typographic minus (U+2212) that
// formatMinor writes. All as escapes so the source stays plain ASCII.
const ARABIC_DIGIT = new RegExp('[\\u0660-\\u0669]', 'g');
const PERSIAN_DIGIT = new RegExp('[\\u06F0-\\u06F9]', 'g');
const ARABIC_DECIMAL = new RegExp('\\u066B', 'g');
const ARABIC_GROUP = new RegExp('\\u066C', 'g');
const MINUS = new RegExp('^\\u2212');
// An apostrophe between digits groups thousands in Switzerland: 1'234.50.
const APOSTROPHE = new RegExp("(?<=\\d)['\\u2019](?=\\d)", 'g');
// Thousands in threes ("1,234,567") or the Indian layout, twos above the first three ("12,34,567").
const COMMA_GROUPS = /^[+-]?[1-9]\d{0,2}(,\d{3})+$|^[+-]?[1-9]\d?(,\d{2})+,\d{3}$/;

/**
 * Turns what a person typed into a plain "1234.5": Arabic-Indic and Persian digits become ASCII,
 * and a comma is read as a thousands mark only where it really is one ("1,234,567", "12,34,567").
 * "1,5" and "12,50" are decimal commas, and "1.234,5" is the European layout.
 */
export function normalizeNumber(input: string): string {
  let s = input
    .trim()
    .replace(ARABIC_DIGIT, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(PERSIAN_DIGIT, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(ARABIC_DECIMAL, '.')
    .replace(ARABIC_GROUP, ',')
    .replace(MINUS, '-')
    .replace(/\s/g, '')
    .replace(APOSTROPHE, '');
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma >= 0 && lastDot >= 0) {
    s = lastComma > lastDot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (lastComma >= 0) {
    // "1,500" groups thousands; "0,500" cannot, so its comma is a decimal point.
    if (COMMA_GROUPS.test(s)) s = s.replace(/,/g, '');
    else if ((s.match(/,/g) ?? []).length === 1) s = s.replace(',', '.');
  }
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
  const s = normalizeNumber(input);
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
  const n = parseMinor(input, currency(code).exp);
  if (n === null || n <= 0) return null;
  return n;
}

export interface FormatOptions {
  /** 'auto' shows a minus for negatives; 'always' adds + for positives; 'never' drops signs. */
  sign?: 'auto' | 'always' | 'never';
  /** Thousands separators (default true). */
  group?: boolean;
}

/** "1,234.50" for 123450 at two decimals. Exact: built from the integer, not from a float. */
export function formatMinor(minor: Minor, exp: number, opts: FormatOptions = {}): string {
  const { sign = 'auto', group = true } = opts;
  const neg = minor < 0;
  const abs = Math.abs(minor);
  const digits = String(abs).padStart(exp + 1, '0');
  let whole = exp ? digits.slice(0, -exp) : digits;
  const frac = exp ? digits.slice(-exp) : '';
  if (group) whole = whole.replace(GROUP, ',');
  const body = frac ? `${whole}.${frac}` : whole;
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
  fraction: string;
  unit: string;
}

/** Splits an amount for typography: the decimals are drawn lighter than the whole units. */
export function moneyParts(minor: Minor, code: string, opts: FormatOptions = {}): MoneyParts {
  const c = currency(code);
  const text = formatMinor(minor, c.exp, opts);
  const sign = text.startsWith('−') ? '−' : text.startsWith('+') ? '+' : '';
  const body = sign ? text.slice(1) : text;
  const [whole = '0', fraction = ''] = body.split('.');
  return { sign, whole, fraction, unit: c.label };
}

/** The minor units in one major unit: 1, 100 or 1000. */
function unitOf(code: string): number {
  return 10 ** currency(code).exp;
}

/** A count of tenths as "1.2", or "14" when the tenth is zero. */
function tenths(n: number): string {
  const rest = n % 10;
  return rest ? `${(n - rest) / 10}.${rest}` : String(n / 10);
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
  const body = String(major).replace(GROUP, ',');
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
