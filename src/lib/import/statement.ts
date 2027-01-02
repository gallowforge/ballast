import type { ISODate } from '../dates';
import type { Mapping } from './detect';
import { amountMark, detectDecimal, parseAmount, parseDate } from './values';
import {
  CARRIED_WORDS,
  CLOSING_WORDS,
  IN_WORDS,
  OPENING_WORDS,
  OUT_WORDS,
  TOTAL_WORDS,
  fold,
  phrases,
} from './words';

export interface StatementRow {
  /** Row number in the source table (1-based), for messages. */
  line: number;
  date: ISODate;
  description: string;
  /** Signed minor units: negative is money out. */
  amount: number;
  balance?: number;
  currency?: string;
  reference?: string;
}

export interface Reconciliation {
  /** Rows whose running balance could be checked. */
  checked: number;
  matched: number;
  /** Lines whose balance does not follow from the previous row. */
  mismatched: number[];
  /** Balance before the first row (from an opening-balance line, or worked out). */
  opening?: number;
  /** Balance after the last row: the one stated on a closing line, or else worked out. */
  closing?: number;
  /** Where the rows end, worked out from the last stated balance. */
  ends?: number;
  /** Lines that were left out although they hold an amount or a balance. */
  unread: number[];
  /** Signs that were worked out from the running balance. */
  inferred: number;
  /** Lines whose direction could not be checked (the first row with no opening balance). */
  unverified: number[];
}

/** True when every line was read and nothing in the statement contradicts another part of it. */
export function isSound(r: Reconciliation): boolean {
  return (
    r.checked > 0 &&
    !r.mismatched.length &&
    !r.unverified.length &&
    !r.unread.length &&
    r.closing === r.ends
  );
}

export interface ParsedStatement {
  rows: StatementRow[];
  skipped: { line: number; reason: string }[];
  reconciliation: Reconciliation;
  from?: ISODate;
  to?: ISODate;
  /** The statement lists newest first. */
  descending: boolean;
}

/** Where a phrase has to stand in the text to count. */
type Where = 'anywhere' | 'start' | 'alone';

/** A test for any of the phrases, as whole words where the script has word breaks. */
function saying(list: string, where: Where = 'anywhere'): (text: string) => boolean {
  const body = phrases(list)
    .map((p) => p.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'))
    .join('|');
  const re = new RegExp(
    `${where === 'anywhere' ? '(?<![\\p{L}\\p{N}])' : '^\\s*'}(?:${body})(?![\\p{L}\\p{N}])${where === 'alone' ? '\\s*$' : ''}`,
    'u',
  );
  return (text) => re.test(fold(text));
}

const OPENING = `${OPENING_WORDS}|b/f`;
const CLOSING = `${CLOSING_WORDS}|c/f`;
const isOpening = { said: saying(OPENING), first: saying(OPENING, 'start') };
const isClosing = { said: saying(CLOSING), first: saying(CLOSING, 'start') };
const isCarried = saying(CARRIED_WORDS, 'alone');
const isTotal = saying(TOTAL_WORDS, 'start');
/** Whether a line's description names a balance: opening, closing or carried to the next page. */
export const namesBalance = (desc: string) =>
  isOpening.said(desc) || isClosing.said(desc) || isCarried(desc);
const OUT = new Set(phrases(OUT_WORDS));
const IN = new Set(phrases(IN_WORDS));
const CREDIT_WORDS =
  /\b(salary|payroll|deposit|refund|reversal|credit|transfer from|received|cash in|interest)\b/i;

export interface ParseOptions {
  /** Minor-unit digits of the statement currency (2 for USD, 3 for the dinars, 0 for JPY). */
  exp: number;
  /** Flip every sign (for exports that show spending as positive). */
  invert?: boolean;
}

/** Turns a mapped table into dated, signed rows and checks them against the running balance. */
export function parseStatement(
  table: readonly string[][],
  mapping: Mapping,
  opts: ParseOptions,
): ParsedStatement {
  const col = (role: string) => mapping.columns.indexOf(role as Mapping['columns'][number]);
  const c = {
    date: col('date'),
    desc: col('description'),
    debit: col('debit'),
    credit: col('credit'),
    amount: col('amount'),
    balance: col('balance'),
    currency: col('currency'),
    reference: col('reference'),
    type: col('type'),
  };
  const cell = (r: readonly string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');
  // "1.234" is one and a bit in a currency with three decimals and over a thousand in any
  // other: the column's own values and the currency settle which.
  const money = [c.debit, c.credit, c.amount, c.balance].filter((i) => i >= 0);
  const decimal =
    mapping.decimal === ','
      ? ','
      : detectDecimal(
          table.slice(mapping.header + 1).flatMap((r) => money.map((i) => r[i] ?? '')),
          opts.exp,
        );
  const amt = (s: string) => (s ? parseAmount(s, opts.exp, decimal) : null);

  // A statement that marks only one direction ("40.00 CR" among plain figures) leaves the other
  // unmarked: a plain amount is then the opposite of the marked ones. The mark on a line that
  // states a balance says nothing about the others.
  const marks = new Set(
    table.slice(mapping.header + 1).flatMap((r) => {
      const desc = cell(r, c.desc);
      if (isOpening.said(desc) || isClosing.said(desc)) return [];
      return amountMark(cell(r, c.amount)) ?? [];
    }),
  );
  const unmarked = marks.size === 1 && marks.has('C') ? -1 : 1;

  // Whether a line holds money, readable or not. Page numbers ("Page 1 of 3", "1 / 3", a "3" with
  // nothing beside it) are not money.
  const holdsMoney = (r: readonly string[]) => {
    const alone = r.filter((v) => v.trim()).length === 1;
    return money.some((i) => {
      const s = cell(r, i);
      if (!/\p{Nd}/u.test(s) || /\p{Nd}\s*(?:\/|\P{Nd}*\p{L}{2})\P{Nd}*\p{Nd}/u.test(s))
        return false;
      return amt(s)?.minor !== 0 && !(alone && /^\p{Nd}{1,4}$/u.test(s));
    });
  };

  const rows: (StatementRow & { signed: boolean; hasAmount: boolean })[] = [];
  const skipped: ParsedStatement['skipped'] = [];
  const unread: number[] = [];
  // The lines that state a balance, each with the number of transactions read before it.
  const openings: { after: number; minor: number; carried: boolean }[] = [];
  const closings: { after: number; minor: number }[] = [];
  let moves = 0;
  let anySigned = false;

  table.forEach((r, idx) => {
    if (idx <= mapping.header) return;
    const line = idx + 1;
    if (!r.some((v) => v.trim())) return;
    const text = r.join(' ');
    const desc = cell(r, c.desc);
    const bal = amt(cell(r, c.balance))?.minor;
    const date = parseDate(cell(r, c.date), mapping.dateOrder);

    // A line that states a balance moves no money. One that does is a transaction whose text
    // holds the phrase ("Refund of closing balance"), unless it opens with the phrase and only
    // repeats the balance as its amount.
    const own = [c.debit, c.credit, c.amount].map((i) => amt(cell(r, i))?.minor).find(Boolean);
    const states = (is: typeof isOpening) =>
      date
        ? is.said(desc) &&
          (!own || (is.first(desc) && (bal === undefined || Math.abs(own) === Math.abs(bal))))
        : is.said(text);

    if (states(isOpening) || (!own && bal !== undefined && isCarried(desc))) {
      const minor = bal ?? amt(cell(r, c.amount))?.minor ?? amt(cell(r, c.credit))?.minor;
      if (minor !== undefined) openings.push({ after: moves, minor, carried: !states(isOpening) });
      return;
    }
    if (states(isClosing)) {
      const minor = bal ?? amt(cell(r, c.amount))?.minor;
      if (minor !== undefined) closings.push({ after: moves, minor });
      return;
    }
    if (!date) {
      if (isTotal(text)) return;
      const prev = rows[rows.length - 1];
      const onlyText =
        desc && [c.debit, c.credit, c.amount, c.balance].every((i) => !amt(cell(r, i)));
      // A last line that only says the balance again ("Saldo 96.50") leaves nothing out.
      const again =
        bal !== undefined &&
        bal === prev?.balance &&
        [c.debit, c.credit, c.amount].every((i) => !cell(r, i));
      const holds = !again && holdsMoney(r);
      if (prev && onlyText && !holds) prev.description = `${prev.description} ${desc}`.trim();
      else {
        skipped.push({ line, reason: 'No date' });
        if (holds) unread.push(line);
      }
      return;
    }

    let amount: number | null = null;
    let signed = false;
    if (c.debit >= 0 || c.credit >= 0) {
      const d = amt(cell(r, c.debit));
      const cr = amt(cell(r, c.credit));
      if (d || cr) {
        amount = Math.abs(cr?.minor ?? 0) - Math.abs(d?.minor ?? 0);
        signed = true;
      }
    }
    if (amount === null && c.amount >= 0) {
      const a = amt(cell(r, c.amount));
      if (a) {
        amount = a.signed ? a.minor : a.minor * unmarked;
        signed = a.signed;
        // A "debit or credit" column decides the direction when it says one of the two. A
        // column that names the kind of transaction instead ("Card", "Transfer") decides nothing.
        const type = fold(cell(r, c.type)).replace(/[.\s]+$/, '');
        if (OUT.has(type) || IN.has(type)) {
          signed = true;
          amount = OUT.has(type) ? -Math.abs(a.minor) : Math.abs(a.minor);
        }
      }
    }
    if (amount === null && bal === undefined) {
      skipped.push({ line, reason: 'No amount' });
      if (holdsMoney(r)) unread.push(line);
      return;
    }
    if (amount === 0) {
      skipped.push({ line, reason: 'Zero amount' });
      return;
    }
    if (signed) anySigned = true;
    if (amount !== null) moves++;
    rows.push({
      line,
      date,
      description: desc.replace(/\s+/g, ' '),
      amount: amount ?? 0,
      balance: bal,
      currency: cell(r, c.currency) || undefined,
      reference: cell(r, c.reference) || undefined,
      signed,
      hasAmount: amount !== null,
    });
  });

  // Newest-first statements are walked oldest-first (stable for rows on the same day).
  const descending = isDescending(rows.map((r) => r.date));
  const ordered = descending ? [...rows].reverse() : rows;

  // A balance stated between two transactions is only carried over from one page to the next. The
  // statement's own stand before the first transaction or after the last one.
  const above = <T extends { after: number }>(list: readonly T[]) =>
    list.find((b) => b.after === 0);
  const below = <T extends { after: number }>(list: readonly T[]) =>
    list.findLast((b) => b.after === moves);
  let opening = descending
    ? (below(openings) ?? above(openings))?.minor
    : (above(openings) ?? below(openings.filter((b) => !b.carried)))?.minor;
  let closing = (
    descending ? (above(closings) ?? below(closings)) : (below(closings) ?? above(closings))
  )?.minor;

  let checked = 0;
  let matched = 0;
  let inferred = 0;
  const mismatched: number[] = [];
  const unverified: number[] = [];
  let prev: number | undefined = opening;
  for (const r of ordered) {
    if (r.balance !== undefined && prev !== undefined) {
      const delta = r.balance - prev;
      if (!r.hasAmount || (!r.signed && !anySigned && Math.abs(delta) === Math.abs(r.amount))) {
        // Unsigned amounts (or none at all): the running balance says which way the money went.
        if (r.amount !== delta) inferred++;
        r.amount = delta;
      } else if (!r.signed && Math.abs(delta) === Math.abs(r.amount)) {
        if (r.amount !== delta) inferred++;
        r.amount = delta;
      }
      checked++;
      if (r.amount === delta) matched++;
      else mismatched.push(r.line);
    } else if (r.balance !== undefined && prev === undefined && r.hasAmount) {
      if (!r.signed && !anySigned) {
        // No opening balance to check against, so the first row's direction is a best guess
        // (money out, unless the words say otherwise). It is reported as unverified.
        r.amount = CREDIT_WORDS.test(r.description) ? Math.abs(r.amount) : -Math.abs(r.amount);
        unverified.push(r.line);
      }
      opening = r.balance - r.amount;
    }
    if (r.balance !== undefined) prev = r.balance;
    else if (prev !== undefined) prev += r.amount;
  }
  if (opening === undefined) {
    const first = ordered.find((r) => r.balance !== undefined);
    if (first) opening = first.balance! - first.amount;
  }
  const lastIdx = ordered.findLastIndex((r) => r.balance !== undefined);
  let ends: number | undefined;
  if (lastIdx >= 0)
    ends =
      ordered[lastIdx]!.balance! + ordered.slice(lastIdx + 1).reduce((s, r) => s + r.amount, 0);
  closing ??= ends;

  // What moved no money in the end (a balance stated without an amount) is left out like any
  // other line that could not become a transaction, and listed with them.
  for (const r of ordered) if (r.amount === 0) skipped.push({ line: r.line, reason: 'No amount' });
  skipped.sort((a, b) => a.line - b.line);

  if (opts.invert) for (const r of ordered) r.amount = -r.amount;
  const clean: StatementRow[] = ordered
    .filter((r) => r.amount !== 0)
    .map(({ signed: _s, hasAmount: _h, ...r }) => r);
  // A statement that is not strictly in order still covers its earliest to its latest day.
  const days = clean.map((r) => r.date).sort();
  return {
    rows: clean,
    skipped,
    reconciliation: {
      checked,
      matched,
      mismatched,
      opening,
      closing,
      ends,
      unread,
      inferred,
      unverified,
    },
    from: days[0],
    to: days[days.length - 1],
    descending,
  };
}

function isDescending(dates: string[]): boolean {
  let up = 0;
  let down = 0;
  for (let i = 1; i < dates.length; i++) {
    if (dates[i]! > dates[i - 1]!) up++;
    else if (dates[i]! < dates[i - 1]!) down++;
  }
  return down > up;
}
