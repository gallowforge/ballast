import { currency } from './currency';
import { normalizeNumber, numberStyle, type Minor } from './money';

/**
 * Exchange rates are kept as decimal strings ("0.9215" = 1 USD is 0.9215 EUR) and applied with
 * BigInt, so a conversion is exact up to its one final rounding (half away from zero). A rate is
 * never inverted or multiplied on its own: converting against a rate divides by it exactly.
 */
export interface Fraction {
  num: bigint;
  den: bigint;
}

/**
 * Reads a written rate: "0.9215", "0,9215", "1,234.5", Arabic-Indic digits. Null for zero, a sign,
 * more than twelve decimals, or anything else. `commaDecimal` is for what a person typed in a
 * language that writes decimals with a comma; a stored rate never depends on the reader.
 */
export function parseRate(input: string, commaDecimal = false): Fraction | null {
  const m = /^(\d*)(?:\.(\d*))?$/.exec(normalizeNumber(input, commaDecimal));
  if (!m || (!m[1] && !m[2])) return null;
  const whole = m[1] || '0';
  const frac = m[2] ?? '';
  if (frac.length > 12 || whole.length > 15) return null;
  const num = BigInt(whole + frac);
  if (num === 0n) return null;
  return { num, den: 10n ** BigInt(frac.length) };
}

/**
 * The rate as it is stored and shown back: plain digits and a decimal point ("0,92" becomes
 * "0.92", "1,234.50" becomes "1234.5"), so what was saved can be read only one way. Null when the
 * text is not a rate.
 */
export function normalizeRate(input: string, commaDecimal = false): string | null {
  const r = parseRate(input, commaDecimal);
  if (!r) return null;
  const places = r.den.toString().length - 1;
  const digits = r.num.toString().padStart(places + 1, '0');
  const whole = places ? digits.slice(0, -places) : digits;
  const frac = places ? digits.slice(-places).replace(/0+$/, '') : '';
  return frac ? `${whole}.${frac}` : whole;
}

/** A rate a person typed, by the same rules as a typed amount, in the form it is stored. */
export function typedRate(input: string): string | null {
  return normalizeRate(input, numberStyle().decimal === ',');
}

function divRound(n: bigint, d: bigint): bigint {
  const neg = n < 0n !== d < 0n;
  const an = n < 0n ? -n : n;
  const ad = d < 0n ? -d : d;
  const q = (an * 2n + ad) / (ad * 2n);
  return neg ? -q : q;
}

/** A BigInt result as minor units, or null when it does not fit a safe integer. */
function toMinor(n: bigint): Minor | null {
  const out = Number(n);
  return Number.isSafeInteger(out) ? out : null;
}

/**
 * Converts `minor` units of `from` into minor units of `to` at `rate` (to per one from). Null for
 * a bad rate, or for a result too large to hold exactly.
 */
export function convert(minor: Minor, from: string, to: string, rate: string): Minor | null {
  if (from === to) return minor;
  return cross(minor, from, to, rate, '1');
}

/**
 * Converts between two currencies whose rates are both quoted against a third (the main
 * currency): `fromRate` is main per one `from`, `toRate` is main per one `to`. The amount is
 * multiplied by one rate and divided by the other as whole numbers and rounded once, so a transfer
 * between two foreign accounts is not rounded on its way through the main currency.
 */
export function cross(
  minor: Minor,
  from: string,
  to: string,
  fromRate: string,
  toRate: string,
): Minor | null {
  if (from === to) return minor;
  const a = parseRate(fromRate);
  const b = parseRate(toRate);
  if (!a || !b || !Number.isSafeInteger(minor)) return null;
  const fe = currency(from).exp;
  const te = currency(to).exp;
  const n = BigInt(minor) * a.num * b.den * 10n ** BigInt(te);
  const d = a.den * b.num * 10n ** BigInt(fe);
  return toMinor(divRound(n, d));
}

/**
 * The rate implied by two amounts (a statement that shows 12.99 USD charged as 11.97 EUR), as a
 * decimal string with up to 6 decimals and no trailing zeros.
 */
export function impliedRate(fromMinor: Minor, from: string, toMinor: Minor, to: string): string {
  if (fromMinor === 0) return '0';
  const fe = currency(from).exp;
  const te = currency(to).exp;
  const scale = 10n ** 6n;
  const n = BigInt(Math.abs(toMinor)) * 10n ** BigInt(fe) * scale;
  const d = BigInt(Math.abs(fromMinor)) * 10n ** BigInt(te);
  const q = divRound(n, d);
  const s = q.toString().padStart(7, '0');
  const out = `${s.slice(0, -6)}.${s.slice(-6)}`.replace(/\.?0+$/, '');
  return out || '0';
}

/** True when the string is a usable positive rate. */
export function isRate(input: string): boolean {
  return parseRate(input) !== null;
}
