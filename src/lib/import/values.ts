import { isISODate, toISO, type ISODate } from '../dates';
import { MAX_AMOUNT, asciiDigits, digitsToMinor } from '../money/money';
import { fold } from './words';

export type DateOrder = 'dmy' | 'mdy' | 'ymd';

/**
 * The languages whose month names are read, in order of precedence where two languages use one
 * word for different months ("listopad" is November in Polish and Czech, October in Croatian).
 */
const MONTH_LOCALES = [
  'en',
  'de',
  'fr',
  'es',
  'pt',
  'it',
  'nl',
  'sv',
  'da',
  'nb',
  'fi',
  'pl',
  'cs',
  'sk',
  'hu',
  'ro',
  'tr',
  'el',
  'ru',
  'uk',
  'bg',
  'hr',
  'sl',
  'sr-Latn',
  'lt',
  'lv',
  'et',
  'id',
  'ms',
  'vi',
  'th',
  'hi',
  'bn',
  'ar',
  'ar-LB',
  'he',
  'fa',
  'ur',
];

// English forms that are common on statements but are not what the browser prints.
const EXTRA_MONTHS: Record<string, number> = { sept: 9 };

let monthNames: Map<string, number> | undefined;

/**
 * Month names and abbreviations in every language above, taken from the browser's own language
 * data, so nothing is typed out by hand and nothing ships in the bundle. Built on first use.
 */
function months(): Map<string, number> {
  if (monthNames) return monthNames;
  const map = new Map<string, number>(Object.entries(EXTRA_MONTHS));
  const put = (name: string | undefined, month: number) => {
    const k = name ? fold(name).replace(/\./g, '').trim() : '';
    if (k && !/\d/.test(k) && !map.has(k)) map.set(k, month);
  };
  for (const locale of MONTH_LOCALES) {
    for (const width of ['long', 'short'] as const) {
      try {
        const base = { calendar: 'gregory', timeZone: 'UTC', month: width } as const;
        // A month named on its own, and as it is written beside a day (the two differ in the
        // Slavic languages and in Greek).
        const alone = new Intl.DateTimeFormat(locale, base);
        const beside = new Intl.DateTimeFormat(locale, { ...base, day: 'numeric' });
        for (let m = 1; m <= 12; m++) {
          const date = new Date(Date.UTC(2026, m - 1, 15));
          put(alone.format(date), m);
          put(beside.formatToParts(date).find((p) => p.type === 'month')?.value, m);
        }
      } catch {
        // A browser without this language's data: its month names are simply not read.
      }
    }
  }
  monthNames = map;
  return map;
}

function monthOf(word: string): number | undefined {
  const k = fold(word).replace(/\./g, '').trim();
  // Hebrew writes "in November" as one word, with the letter bet in front.
  return months().get(k) ?? (k.startsWith('\u05D1') ? months().get(k.slice(1)) : undefined);
}

function year(y: string): number {
  const n = Number(y);
  return y.length <= 2 ? 2000 + n : n;
}

function build(y: number, m: number, d: number): ISODate | null {
  const iso = toISO(y, m, d);
  return isISODate(iso) && y >= 1990 && y <= 2100 ? iso : null;
}

// A time of day after the date: " 14:32", "T14:32:05Z", " 2:32 PM", " 14:32:05+03:00".
const TIME = /[T\s]+\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?(\s*[AP]\.?M\.?)?(\s*(Z|[+-]\d{2}:?\d{2}))?$/i;
// A word of letters in any script, or two ("Nov", "novembre", and the two-word Arabic months).
const WORD = String.raw`(\p{L}[\p{L}\p{M}]*\.?(?: \p{L}[\p{L}\p{M}]*)?)`;
const DAY_MONTH_YEAR = new RegExp(
  String.raw`^(\d{1,2})(?:st|nd|rd|th|er|\.|º)?[\s./-]*${WORD}\.?[\s./-]*(\d{2}|\d{4})$`,
  'iu',
);
const MONTH_DAY_YEAR = new RegExp(
  String.raw`^${WORD}\.?[\s.-]*(\d{1,2})(?:st|nd|rd|th)?[\s.-]+(\d{4})$`,
  'iu',
);
const YEAR_MONTH_DAY = new RegExp(String.raw`^(\d{4})[\s.-]*${WORD}\.?[\s.-]*(\d{1,2})$`, 'iu');

/**
 * Reads a statement date: 08/11/2026, 8-11-26, 08.11.2026, 2026-11-08, 20261108, 2026. 11. 8.,
 * 2026年11月8日, 08 Nov 2026, 08-NOV-2026, 08NOV26, Nov 8, 2026, 8. November 2026,
 * 8 de noviembre de 2026. Digits may be in any script and month names in any of the languages
 * above. A trailing time is ignored. Numeric dates follow `order`.
 */
export function parseDate(raw: string, order: DateOrder = 'dmy'): ISODate | null {
  // Full-width digits and punctuation ("２０２６／１１／０８") become the plain ones first.
  const s = asciiDigits(raw.normalize('NFKC'))
    .trim()
    .replace(TIME, '')
    .replace(/[,\u060C]/g, ' ')
    .replace(/\s+/g, ' ')
    // The Russian "г." (year) after a date.
    .replace(/(?<=\d) ?\u0433\.?$/, '')
    .trim();
  if (!/\d/.test(s)) return null;
  let m = /^(\d{4})\s*[年년]\s*(\d{1,2})\s*[月월]\s*(\d{1,2})\s*[日일]?$/.exec(s);
  if (m) return build(Number(m[1]), Number(m[2]), Number(m[3]));
  // "2026. 11. 8." is written with a space after each dot, and a dot at the end.
  const tight = s.replace(/\.\s+(?=\d)/g, '.').replace(/(?<=\d)\.$/, '');
  m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(tight);
  if (m) return build(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(tight);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = year(m[3]!);
    return order === 'mdy' ? build(y, a, b) : build(y, b, a);
  }
  m = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  if (m) return build(Number(m[1]), Number(m[2]), Number(m[3]));
  if (!/\p{L}/u.test(s)) return null;
  // "8 de noviembre de 2026", "8 of November 2026": the joining words carry nothing.
  const named = s.replace(/ (?:de|del|do|of) /gi, ' ');
  m = DAY_MONTH_YEAR.exec(named);
  if (m) {
    const month = monthOf(m[2]!);
    if (month) return build(year(m[3]!), month, Number(m[1]));
  }
  m = MONTH_DAY_YEAR.exec(named);
  if (m) {
    const month = monthOf(m[1]!);
    if (month) return build(Number(m[3]), month, Number(m[2]));
  }
  m = YEAR_MONTH_DAY.exec(named);
  if (m) {
    const month = monthOf(m[2]!);
    if (month) return build(Number(m[1]), month, Number(m[3]));
  }
  return null;
}

/** True when the text looks like a date in any supported layout. */
export function looksLikeDate(raw: string): boolean {
  return parseDate(raw, 'dmy') !== null || parseDate(raw, 'mdy') !== null;
}

/**
 * Decides day-first or month-first from a column of dates. Any first number above 12 proves
 * day-first; any second number above 12 proves month-first; otherwise day-first (the convention
 * in most of the world).
 */
export function detectDateOrder(values: readonly string[]): DateOrder {
  let dmy = 0;
  let mdy = 0;
  const plain = values.map((v) => asciiDigits(v).trim());
  for (const v of plain) {
    const m = /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/.exec(v);
    if (!m) continue;
    if (Number(m[1]) > 12) dmy++;
    if (Number(m[2]) > 12) mdy++;
  }
  if (plain.some((v) => /^\d{4}(?:[-/.年년]|\d{4}(?:$|\s))/.test(v))) return 'ymd';
  return mdy > dmy ? 'mdy' : 'dmy';
}

export interface ParsedAmount {
  /** Signed minor units. */
  minor: number;
  /** The text carried its own sign (minus, brackets, DR or CR). */
  signed: boolean;
}

/**
 * The digits and separators of an amount cell, with everything else taken out. The dot of an
 * abbreviation ("49,90 kr.", "Rs. 500") is no separator.
 */
function bare(value: string): string {
  return asciiDigits(value.normalize('NFKC'))
    .replace(/(?<=\p{L})[./]+/gu, '')
    .replace(/\u066B/g, ',')
    .replace(/\u066C/g, '.')
    .replace(/[^\d.,]/g, '');
}

/**
 * Comma decimals when values look like 1.234,56 or 12,50; dots otherwise. Dots that can only be
 * grouping thousands ("1.234.567") count for the comma. A lone dot before exactly three digits
 * ("1.234") is a decimal point only in a currency with three decimals: give `exp` to settle it.
 */
export function detectDecimal(values: readonly string[], exp?: number): '.' | ',' {
  let comma = 0;
  let dot = 0;
  let either = 0;
  for (const v of values) {
    const s = bare(v);
    if (/\.\d{3},\d+$/.test(s) || /,\d{1,2}$/.test(s) || /\d{4,},\d+$/.test(s)) comma++;
    else if (/^\d{1,3}(\.\d{3}){2,}$/.test(s)) comma++;
    else if (/,\d{3}\.\d+$/.test(s) || /\.\d{1,2}$/.test(s) || /\d{4,}\.\d+$/.test(s)) dot++;
    else if (/^\d{1,3}\.\d{3}$/.test(s)) either++;
    else if (/\.\d+$/.test(s)) dot++;
  }
  if (comma > dot) return ',';
  if (dot > 0 || !either) return '.';
  // Only "1.234" shapes: thousands, unless this currency really has three decimals.
  return exp === undefined || exp === 3 ? '.' : ',';
}

// Letters beside an amount: a currency code or its local abbreviation ("USD", "kr.", "zł", "Rs."),
// never a word.
const UNIT = /(?<!\p{L})\p{L}{1,4}(?!\p{L})[./]{0,2}/gu;
const SYMBOL = /\p{Sc}/gu;
// Letters with digits on both sides ("5O.00", "12x50") are a misread number, not a unit.
const INSIDE = /\d\s*\p{L}+[./]{0,2}\s*\d/u;
// Debit and credit marks after an amount: DR and CR, D and C, and the German S (Soll) and H
// (Haben).
const MARKER = /(?:\s+(DR|CR|D|C|S|H)|(?<=\d)(DR|CR))\.?$/i;

/** The debit (D) or credit (C) mark after an amount, or nothing when it carries none. */
export function amountMark(raw: string): 'D' | 'C' | undefined {
  const m = MARKER.exec(raw.normalize('NFKC').trim());
  if (!m) return undefined;
  return /^[DS]/i.test((m[1] ?? m[2])!) ? 'D' : 'C';
}

interface Shape {
  neg: boolean;
  signed: boolean;
  whole: string;
  frac: string;
}

/** Takes an amount cell apart: its sign, and the digits before and after the decimal mark. */
function shape(raw: string, decimal: '.' | ','): Shape | null {
  let s = asciiDigits(raw.normalize('NFKC'))
    .replace(/\u066B/g, decimal)
    .replace(/\u066C/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s || /^[-–—]$/.test(s)) return null;
  let neg = false;
  let signed = false;
  const marker = MARKER.exec(s);
  if (marker) {
    neg = /^[DS]/i.test((marker[1] ?? marker[2])!);
    signed = true;
    s = s.slice(0, marker.index);
  }
  if (INSIDE.test(s)) return null;
  s = s.replace(UNIT, '').replace(SYMBOL, '').trim();
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    signed = true;
    s = s.slice(1, -1);
  }
  if (/^[-−–]/.test(s)) {
    neg = true;
    signed = true;
    s = s.slice(1);
  } else if (/^\+/.test(s)) {
    signed = true;
    s = s.slice(1);
  } else if (/[-−–]$/.test(s)) {
    neg = true;
    signed = true;
    s = s.slice(0, -1);
  } else if (/\+$/.test(s)) {
    signed = true;
    s = s.slice(0, -1);
  }
  // Spaces and apostrophes group thousands in much of Europe: 1 234,56 and 1'234.56.
  s = s.replace(/\s/g, '').replace(/(?<=\d)['\u2019\u02BC](?=\d)/g, '');
  if (decimal === ',') {
    // "1,234,567" has no decimals at all: commas that repeat can only be grouping.
    s = /^\d{1,3}(,\d{2,3}){2,}$/.test(s)
      ? s.replace(/,/g, '')
      : s.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3}){2,}$/.test(s)) s = s.replace(/\./g, '');
  else s = s.replace(/,/g, '');
  const m = /^(\d+)(?:\.(\d+))?$/.exec(s) ?? /^()\.(\d+)$/.exec(s);
  if (!m) return null;
  return { neg, signed, whole: m[1] ?? '', frac: m[2] ?? '' };
}

/**
 * Reads a statement amount into signed minor units: 1,234.567 · 1.234,56 · 1 234,56 · 1'234.56 ·
 * 12,34,567.00 · (12.500) · -12.5 · 12.50- · 12.50 DR · 12.50 CR · 12,50 S · USD 12.50 ·
 * 12.500 BHD · -$12.50 · €1.234,56 · 49,90 zł, with digits in any script. Extra decimals round
 * half up. One above MAX_AMOUNT is not read.
 */
export function parseAmount(
  raw: string,
  exp: number,
  decimal: '.' | ',' = '.',
): ParsedAmount | null {
  const p = shape(raw, decimal);
  if (!p) return null;
  const minor = digitsToMinor(p.whole, p.frac, exp, true);
  if (minor === null || minor > MAX_AMOUNT) return null;
  return { minor: p.neg && minor !== 0 ? -minor : minor, signed: p.signed };
}

export function looksLikeAmount(raw: string): boolean {
  const s = raw.trim();
  if (!/\p{Nd}/u.test(s) || s.length > 24) return false;
  if (looksLikeDate(s)) return false;
  return shape(s, '.') !== null || shape(s, ',') !== null;
}
