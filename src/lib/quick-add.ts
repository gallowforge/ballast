import { addDays, weekday, type ISODate } from './dates';
import { currency, isCurrency } from './money/currency';
import { asciiDigits, numberStyle, parseTyped, type Minor } from './money/money';
import type { LedgerData } from './model';
import { categorize } from './import/categorize';
import { titleCase } from './import/clean';

export interface QuickAdd {
  amount: Minor;
  /** Set when the text named another currency ("12.99 usd"). */
  currency?: string;
  kind: 'expense' | 'income';
  payee: string;
  categoryId?: string;
  date: ISODate;
}

// Each day by its name and its usual short forms, and nothing longer: "fries" is no Friday.
const DAYS = [
  /^sun(day)?$/,
  /^mon(day)?$/,
  /^tue(s|sday)?$/,
  /^wed(s|nesday)?$/,
  /^thu(r|rs|rsday)?$/,
  /^fri(day)?$/,
  /^sat(urday)?$/,
];

const SYMBOLS = '[$€£¥₹₩₺₱₫₦฿]';
const SYMBOL = new RegExp(`^${SYMBOLS}$`);
// An amount as one word: a sign, a symbol before or after, digits with whatever marks the
// reader's language puts between them ("1,234.50", "1.234,50", "1'234.50"), or a code stuck on.
const NUMBER = new RegExp(
  `^([+-])?(${SYMBOLS})?(\\d[\\d.,'\u2019\u066B\u066C]*|[.,]\\d+)(${SYMBOLS}|[a-z]{2,3})?$`,
);

/** Codes whose money is written with a plain "$". */
const DOLLARS = new Set(['USD', 'CAD', 'AUD', 'NZD', 'SGD', 'HKD', 'TWD', 'MXN', 'COP']);

/** Codes that are also everyday words: "15 try the new place" is not in Turkish lira. */
const WORDS = new Set(['try', 'cop']);

/** The currency a symbol or everyday word means, for someone whose main currency is `base`. */
function currencyWord(word: string, base: string): string | undefined {
  switch (word) {
    case '$':
    case 'dollar':
    case 'dollars':
      return DOLLARS.has(base) ? base : 'USD';
    case '€':
    case 'euro':
    case 'euros':
      return 'EUR';
    case '£':
      return base === 'EGP' ? 'EGP' : 'GBP';
    case '¥':
    case 'yen':
      return base === 'CNY' ? 'CNY' : 'JPY';
    case '₹':
      return 'INR';
    case '₩':
      return 'KRW';
    case '₺':
      return 'TRY';
    case '₱':
      return 'PHP';
    case '₫':
      return 'VND';
    case '₦':
      return 'NGN';
    case '฿':
      return 'THB';
  }
  const code = word.toUpperCase();
  return /^[A-Z]{3}$/.test(code) && isCurrency(code) ? code : undefined;
}

/**
 * Reads a one-line entry: "4.50 coffee", "lunch 12.5 yesterday", "+250 freelance",
 * "€12.99 amazon fri", "30 eur museum", "income 250 kestrel". A + before the amount means money
 * in, and so does "income" at either end. A day counts at either end, a currency right after the
 * amount. The other words become the payee and pick the category through your rules and known
 * merchants.
 */
export function parseQuickAdd(text: string, data: LedgerData, today: ISODate): QuickAdd | null {
  // Digits of any script, and where the reader's language groups thousands with a space
  // ("1 234,50"), the number as one word.
  let line = asciiDigits(text);
  if (/\s/.test(numberStyle().group)) line = line.replace(/(?<=\d)\s(?=\d{3}(?!\d))/g, '');
  const tokens = line.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return null;
  let amountText: string | null = null;
  let income = false;
  let code: string | undefined;
  let date = today;
  const words: string[] = [];
  const base = data.settings.base;
  let afterAmount = -1;
  for (const [i, raw] of tokens.entries()) {
    const t = raw.toLowerCase();
    const next = tokens[i + 1]?.toLowerCase() ?? '';
    const last = i === tokens.length - 1;
    const beforeAmount = amountText === null && (NUMBER.test(next) || SYMBOL.test(next));
    // A currency symbol on its own before the amount ("$ 12 lunch", "€ 3.50 snacks").
    if (amountText === null && !code && SYMBOL.test(t)) {
      code = currencyWord(t, base);
      continue;
    }
    // An amount, with a currency symbol before or after it, or a code stuck to it ("12.99usd").
    const num = NUMBER.exec(t);
    if (num && amountText === null) {
      const named = num[2] ?? num[4];
      const namedCode = named ? currencyWord(named, base) : undefined;
      if (!named || namedCode) {
        if (num[1] === '+') income = true;
        amountText = num[3]!;
        afterAmount = i + 1;
        code = namedCode ?? code;
        continue;
      }
    }
    // A currency named after the amount ("12.99 usd", "30 euros").
    if (i === afterAmount && !code) {
      const named = currencyWord(t, base);
      const meant = raw === named || named === base || (named && data.rates[named]);
      if (named && (meant || !WORDS.has(t))) {
        code = named;
        continue;
      }
    }
    if (t === 'today') continue;
    if (t === 'yesterday') {
      date = addDays(today, -1);
      continue;
    }
    const day = DAYS.findIndex((d) => d.test(t));
    if (day >= 0 && (i === 0 || last || beforeAmount)) {
      date = addDays(today, -((weekday(today) - day + 7) % 7));
      continue;
    }
    if (t === 'income' && (last || (i === 0 && beforeAmount))) {
      income = true;
      continue;
    }
    words.push(raw);
  }
  if (amountText === null) return null;
  const exp = currency(code ?? base).exp;
  // More decimals than the currency has ("4.505" in dollars) round half up, as a statement's do.
  const amount = parseTyped(amountText, exp, true);
  if (!amount || amount <= 0) return null;
  const phrase = words.join(' ');
  const kind = income ? 'income' : 'expense';
  let categoryId: string | undefined;
  let payee = phrase ? titleCase(phrase) : '';
  if (phrase) {
    const byName = data.categories.find(
      (c) => c.kind === kind && c.name.toLowerCase() === phrase.toLowerCase(),
    );
    if (byName) categoryId = byName.id;
    else {
      const guess = categorize(phrase, income ? 'in' : 'out', data.rules);
      if (data.categories.some((c) => c.id === guess.categoryId)) categoryId = guess.categoryId;
      payee = guess.payee;
    }
  }
  return {
    amount,
    currency: code && code !== base ? code : undefined,
    kind,
    payee,
    categoryId,
    date,
  };
}
