import { CURRENCIES, isCurrency } from '../money/currency';
import {
  detectDateOrder,
  detectDecimal,
  looksLikeAmount,
  looksLikeDate,
  type DateOrder,
} from './values';
import { HEADINGS, fold, key } from './words';

export type Role =
  | 'date'
  | 'valueDate'
  | 'description'
  | 'debit'
  | 'credit'
  | 'amount'
  | 'balance'
  | 'currency'
  | 'reference'
  | 'type'
  | 'ignore';

export const ROLE_LABELS: Record<Role, string> = {
  date: 'Date',
  valueDate: 'Value date',
  description: 'Description',
  debit: 'Money out',
  credit: 'Money in',
  amount: 'Amount (signed)',
  balance: 'Balance',
  currency: 'Currency',
  reference: 'Reference',
  type: 'Debit or credit',
  ignore: 'Ignore',
};

// The role each heading word names, keyed as `key` writes it.
const ROLE_OF = new Map<string, Role>();
for (const [role, list] of HEADINGS)
  for (const word of list.split(/[|\n]/)) {
    const k = key(word);
    if (k && !ROLE_OF.has(k)) ROLE_OF.set(k, role);
  }

const CODES = new Set(CURRENCIES.map((c) => c.code.toLowerCase()));

/** A heading in folded words: no brackets, no punctuation, no symbols. */
function words(cell: string): string[] {
  return fold(cell)
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^\p{L}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/** The role a header cell names, or null. */
export function roleFor(cell: string): Role | null {
  const w = words(cell);
  if (!w.length) return null;
  const whole = ROLE_OF.get(w.join(''));
  if (whole) return whole;
  // A currency written into a heading ("Amount USD", "Balance in EUR", "Debit Rs", "Betrag EUR")
  // says nothing about the column's role: an ISO code, or the short local abbreviation some
  // banks print instead.
  const last = w[w.length - 1]!;
  if (w.length < 2 || !(CODES.has(last) || last.length <= 3)) return null;
  const rest = w.slice(0, -1);
  // "Money in USD": the heading itself ends in a joining word, so it is tried whole first.
  const named = ROLE_OF.get(rest.join(''));
  if (named) return named;
  if (rest.length > 1 && /^(in|en|em|na|w)$/.test(rest[rest.length - 1]!)) rest.pop();
  return ROLE_OF.get(rest.join('')) ?? null;
}

/** The index of the header row within the first 40 rows, or -1 when there is none. */
export function findHeader(rows: readonly string[][]): number {
  let best = -1;
  let bestHits = 1;
  rows.slice(0, 40).forEach((row, i) => {
    const roles = row.map(roleFor).filter(Boolean) as Role[];
    const distinct = new Set(roles).size;
    const hasDate = roles.includes('date') || roles.includes('valueDate');
    if (distinct > bestHits && hasDate) {
      best = i;
      bestHits = distinct;
    }
  });
  return best;
}

export interface Mapping {
  /** Header row index, or -1 when the data starts at the top. */
  header: number;
  columns: Role[];
  dateOrder: DateOrder;
  decimal: '.' | ',';
}

function column(rows: readonly string[][], i: number): string[] {
  return rows.map((r) => r[i] ?? '').filter((v) => v.trim() !== '');
}

/** The average length of a column's text. */
function textLength(rows: readonly string[][], i: number): number {
  const vals = column(rows, i);
  return vals.reduce((sum, v) => sum + v.length, 0) / Math.max(1, vals.length);
}

function share(values: string[], test: (v: string) => boolean): number {
  return values.length ? values.filter(test).length / values.length : 0;
}

/**
 * Works out what each column holds: from the header words when there are any, then from the
 * values themselves for anything still unknown (dates, numbers, the longest text).
 */
export function detectMapping(rows: readonly string[][]): Mapping {
  const header = findHeader(rows);
  const width = rows.reduce((most, r) => Math.max(most, r.length), 0);
  const body = rows.slice(header + 1).filter((r) => r.some((c) => c.trim()));
  const columns: Role[] = Array<Role>(width).fill('ignore');
  const used = new Set<Role>();

  if (header >= 0) {
    const named = rows[header]!.map(roleFor);
    const longest = (cols: number[]) =>
      cols.reduce((best, c) => (textLength(body, c) > textLength(body, best) ? c : best));
    for (const role of new Set(named.filter((r): r is Role => r !== null))) {
      const cols = named.flatMap((r, i) => (r === role ? [i] : []));
      // Two headings for one role ("Details" and "Description"): the description is the one
      // with the most to say; for anything else the first column keeps the role.
      columns[role === 'description' ? longest(cols) : cols[0]!] = role;
      used.add(role);
    }
    // A heading that reads as a date over a column that holds none ("Valuta" is the value date
    // in German and the currency in Dutch): the values decide.
    for (const role of ['date', 'valueDate'] as const) {
      const i = columns.indexOf(role);
      const vals = i >= 0 ? column(body, i) : [];
      if (!vals.length || share(vals, looksLikeDate) >= 0.5) continue;
      const codes = !used.has('currency') && vals.every((v) => isCurrency(v.trim().toUpperCase()));
      columns[i] = codes ? 'currency' : 'ignore';
      used.delete(role);
      if (codes) used.add('currency');
    }
    // A lone "value date" with no posting date stands in as the date.
    if (!used.has('date') && used.has('valueDate')) {
      columns[columns.indexOf('valueDate')] = 'date';
      used.delete('valueDate');
      used.add('date');
    }
  }

  const free = () => columns.map((r, i) => (r === 'ignore' ? i : -1)).filter((i) => i >= 0);
  if (!used.has('date')) {
    const i = free().find((c) => share(column(body, c), looksLikeDate) > 0.6);
    if (i !== undefined) {
      columns[i] = 'date';
      used.add('date');
    }
  }
  const hasMoney = ['debit', 'credit', 'amount'].some((r) => used.has(r as Role));
  if (!hasMoney) {
    const numeric = free().filter((c) => {
      const vals = column(body, c);
      return (
        share(vals, looksLikeAmount) > 0.6 &&
        share(vals, (v) => /[.,\u066B]\p{Nd}{1,3}(?!\p{Nd})/u.test(v)) > 0.3
      );
    });
    if (numeric.length >= 3) {
      const [d, c, b] = numeric.slice(-3) as [number, number, number];
      columns[d] = 'debit';
      columns[c] = 'credit';
      if (!used.has('balance')) columns[b] = 'balance';
    } else if (numeric.length === 2) {
      columns[numeric[0]!] = 'amount';
      if (!used.has('balance')) columns[numeric[1]!] = 'balance';
    } else if (numeric.length === 1) columns[numeric[0]!] = 'amount';
  }
  if (!columns.includes('description')) {
    let best = -1;
    let bestLen = 0;
    for (const c of free()) {
      const vals = column(body, c);
      if (share(vals, looksLikeAmount) > 0.5 || share(vals, looksLikeDate) > 0.5) continue;
      const len = vals.reduce((s, v) => s + v.length, 0) / Math.max(1, vals.length);
      if (len > bestLen) {
        best = c;
        bestLen = len;
      }
    }
    if (best >= 0) columns[best] = 'description';
  }

  const dateCol = columns.indexOf('date');
  const moneyCols = columns.flatMap((r, i) =>
    ['debit', 'credit', 'amount', 'balance'].includes(r) ? [i] : [],
  );
  return {
    header,
    columns,
    dateOrder: detectDateOrder(dateCol >= 0 ? column(body, dateCol) : []),
    decimal: detectDecimal(moneyCols.flatMap((c) => column(body, c))),
  };
}

/** What still blocks an import with this mapping, in plain words (empty when it is usable). */
export function mappingProblems(m: Mapping): string[] {
  const out: string[] = [];
  if (!m.columns.includes('date')) out.push('Choose the column that holds the date.');
  const money =
    m.columns.includes('amount') || m.columns.includes('debit') || m.columns.includes('credit');
  if (!money) out.push('Choose the amount column, or the money-in and money-out columns.');
  if (!m.columns.includes('description'))
    out.push('Choose the column that describes each transaction.');
  return out;
}
