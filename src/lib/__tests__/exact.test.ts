import { describe, expect, it } from 'vitest';
import { budgetStates, suggestBudget } from '../calc/budgets';
import { cycleSummary } from '../calc/cycle';
import { monthlyEquivalent, yearlyEquivalent } from '../calc/recurring';
import { averageBurn, runway } from '../calc/runway';
import { byWeekday, median } from '../calc/stats';
import { addDays } from '../dates';
import { buildDemo } from '../demo';
import { parseAmount } from '../import/values';
import { CURRENCIES } from '../money/currency';
import { convert, cross, normalizeRate, parseRate } from '../money/fx';
import {
  divide,
  floorTo,
  formatCompact,
  formatMinor,
  formatRounded,
  parseMinor,
  scale,
  share,
  type Rounding,
} from '../money/money';
import { parseQuickAdd } from '../quick-add';
import { addAccount, addTxn, setRate } from '../store/ops';
import { emptyData } from '../defaults';
import { data } from './fixtures';

/**
 * Properties, not examples: each helper is run on a few thousand seeded random cases and compared
 * with a reference worked in BigInt, where nothing is ever rounded by the machine. The seed is
 * fixed, so a failure repeats.
 */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MAX = BigInt(Number.MAX_SAFE_INTEGER);

/** Integers spread over every magnitude up to the largest safe one, negative half the time. */
function integers(seed: number) {
  const rnd = seeded(seed);
  const digits = (n: number) => {
    let s = '';
    for (let i = 0; i < n; i++) s += Math.floor(rnd() * 10);
    return s;
  };
  return {
    rnd,
    /** A whole number of 1 to 16 digits, kept inside the safe range. */
    int(signed = true): number {
      const n = BigInt(digits(1 + Math.floor(rnd() * 16))) % (MAX + 1n);
      return Number(signed && rnd() < 0.5 ? -n : n);
    },
    /** A divisor: mostly small (days, months, parts), sometimes as large as an amount. */
    divisor(): number {
      const d = rnd() < 0.7 ? 1 + Math.floor(rnd() * 400) : Math.abs(this.int()) || 1;
      return rnd() < 0.15 ? -d : d;
    },
    digits,
  };
}

function reference(n: bigint, d: bigint, rounding: Rounding): bigint {
  const q = n / d; // BigInt division truncates toward zero
  const r = n % d;
  if (r === 0n) return q;
  const up = r < 0n === d < 0n;
  const abs = (x: bigint) => (x < 0n ? -x : x);
  if (rounding === 'floor') return up ? q : q - 1n;
  if (rounding === 'ceil') return up ? q + 1n : q;
  return abs(r) * 2n >= abs(d) ? q + (up ? 1n : -1n) : q;
}

const ROUNDINGS: Rounding[] = ['half', 'floor', 'ceil'];
const RUNS = 4000;

describe('divide: an exact quotient, rounded once', () => {
  it('agrees with BigInt across the whole safe range, in all three roundings', () => {
    const g = integers(1);
    for (let i = 0; i < RUNS; i++) {
      const n = g.int();
      const d = g.divisor();
      for (const rounding of ROUNDINGS)
        expect(divide(n, d, rounding), `${n} ÷ ${d} (${rounding})`).toBe(
          Number(reference(BigInt(n), BigInt(d), rounding)),
        );
    }
  });
  it('is right where a float quotient is wrong', () => {
    // 9,007,199,254,740,991 ÷ 3 is …330.33. A float cannot hold that third, stores …330.5, and
    // Math.round takes it up to …331.
    const n = Number.MAX_SAFE_INTEGER;
    expect(Math.round(n / 3)).toBe(3002399751580331);
    expect(divide(n, 3)).toBe(3002399751580330);
  });
  it('rounds ties away from zero, on both sides of zero', () => {
    expect(divide(5, 2)).toBe(3);
    expect(divide(-5, 2)).toBe(-3);
    expect(divide(5, -2)).toBe(-3);
    expect(divide(-5, -2)).toBe(3);
    expect(divide(-5, 2, 'floor')).toBe(-3);
    expect(divide(-5, 2, 'ceil')).toBe(-2);
  });
  it('gives back what it was given when the parts are put together again', () => {
    const g = integers(2);
    for (let i = 0; i < RUNS; i++) {
      const n = Math.abs(g.int());
      const parts = 1 + Math.floor(g.rnd() * 366);
      const each = share(n, parts);
      const rest = n - each * parts;
      // Flooring never hands out more than there is, and less than one unit per part is held back.
      expect(rest).toBeGreaterThanOrEqual(0);
      expect(rest).toBeLessThan(parts);
    }
  });
  it('never answers with negative zero', () => {
    for (const rounding of ROUNDINGS) {
      expect(Object.is(divide(0, -3, rounding), 0)).toBe(true);
      expect(Object.is(divide(-1, 3, 'half'), 0)).toBe(true);
    }
    expect(Object.is(divide(-1, 3, 'ceil'), 0)).toBe(true);
  });
  it('refuses fractions, and division by zero, out loud', () => {
    expect(() => divide(1.5, 2)).toThrow(RangeError);
    expect(() => divide(10, 0)).toThrow(RangeError);
    expect(() => divide(Number.MAX_SAFE_INTEGER + 1, 2)).toThrow(RangeError);
  });
  it('floors to a step without a float quotient', () => {
    const g = integers(3);
    for (let i = 0; i < RUNS; i++) {
      const n = g.int();
      const step = 1 + Math.floor(g.rnd() * 100_000);
      const out = floorTo(n, step);
      expect(out % step === 0).toBe(true);
      expect(Math.abs(out)).toBeLessThanOrEqual(Math.abs(n));
      expect(Math.abs(n - out)).toBeLessThan(step);
    }
  });
});

describe('scale: multiply first, divide once', () => {
  it('agrees with BigInt, also when the product leaves the safe range', () => {
    const g = integers(4);
    let beyond = 0;
    for (let i = 0; i < RUNS; i++) {
      const n = g.int();
      const mul = 1 + Math.floor(g.rnd() * 366);
      const div = 1 + Math.floor(g.rnd() * 366);
      const want = reference(BigInt(n) * BigInt(mul), BigInt(div), 'half');
      if (want > MAX || want < -MAX) {
        expect(() => scale(n, mul, div)).toThrow(RangeError);
        continue;
      }
      if (!Number.isSafeInteger(n * mul)) beyond++;
      expect(scale(n, mul, div), `${n} × ${mul} ÷ ${div}`).toBe(Number(want));
    }
    // The run must really have visited products a float cannot hold.
    expect(beyond).toBeGreaterThan(100);
  });
  it('turns a weekly or yearly cost into a monthly one with a single division', () => {
    // 1.01 a week is 1.01 × 52 ÷ 12 = 4.3766… a month.
    expect(monthlyEquivalent({ amount: 101, every: 1, unit: 'week' })).toBe(438);
    expect(yearlyEquivalent({ amount: 101, every: 2, unit: 'week' })).toBe(2626);
    expect(monthlyEquivalent({ amount: 1000, every: 1, unit: 'year' })).toBe(83);
    expect(yearlyEquivalent({ amount: 1000, every: 3, unit: 'month' })).toBe(4000);
  });
});

describe('typed amounts: digits in, whole minor units out', () => {
  it('reads back exactly what formatMinor wrote, for every exponent and sign', () => {
    const g = integers(5);
    for (let i = 0; i < RUNS; i++) {
      const n = g.int();
      for (const exp of [0, 2, 3]) {
        expect(parseMinor(formatMinor(n, exp), exp)).toBe(n);
        expect(parseMinor(formatMinor(n, exp, { group: false }), exp)).toBe(n);
      }
    }
  });
  it('adds up like decimal arithmetic on paper, with no drift', () => {
    const g = integers(6);
    for (const { exp } of CURRENCIES.filter(
      (c, i, all) => all.findIndex((x) => x.exp === c.exp) === i,
    )) {
      let total = 0;
      let paper = 0n;
      for (let i = 0; i < 2000; i++) {
        const whole = g.digits(1 + Math.floor(g.rnd() * 6));
        const frac = g.digits(exp);
        total += parseMinor(exp ? `${whole}.${frac}` : whole, exp)!;
        paper += BigInt(whole + frac);
      }
      expect(BigInt(total)).toBe(paper);
    }
  });
  it.each([
    // Persian and Urdu keyboards type their own digits.
    ['۱۲۳۴٫۵۰', 2, 123450],
    ['١٬٢٣٤٫٥٠٠', 3, 1234500],
    // India groups in twos above the first thousand.
    ['12,34,567', 2, 123456700],
    ['1,23,456.78', 2, 12345678],
    // Switzerland groups with an apostrophe.
    ["1'234.50", 2, 123450],
    ['1’234’567', 0, 1234567],
    // A space, or a narrow no-break space, groups thousands in much of Europe.
    ['1 234,56', 2, 123456],
    ['1\u202f234,56', 2, 123456],
    // The minus sign Ballast itself prints.
    ['−12.50', 2, -1250],
    ['0,5', 2, 50],
    ['5.', 2, 500],
  ])('%s at %i decimals is %i', (input, exp, out) => expect(parseMinor(input, exp)).toBe(out));
  it.each(['1,23,45', '1,2345,678', '12,34', "'123", '1.234.567', '1,234,56'])(
    'refuses %j rather than guess',
    (input) => expect(parseMinor(input, 0)).toBeNull(),
  );
  it('reads "-0" as zero, never the float’s negative zero', () => {
    expect(Object.is(parseMinor('-0', 2), 0)).toBe(true);
    expect(Object.is(parseMinor('-0.00', 2), 0)).toBe(true);
    expect(Object.is(parseAmount('(0.00)', 2)!.minor, 0)).toBe(true);
    expect(Object.is(parseAmount('-0.004', 2)!.minor, 0)).toBe(true);
  });
  it('returns null, not a rounded figure, past the largest safe integer', () => {
    expect(parseMinor('90071992547409.91', 2)).toBe(Number.MAX_SAFE_INTEGER);
    expect(parseMinor('90071992547409.92', 2)).toBeNull();
    expect(parseMinor('9007199254740.993', 3)).toBeNull();
    expect(parseMinor('1'.repeat(40), 0)).toBeNull();
    expect(parseAmount('90,071,992,547,409.92', 2)).toBeNull();
    // Rounding up across the limit is caught too.
    expect(parseMinor('90071992547409.915', 2, true)).toBeNull();
  });
  it('rounds extra decimals half away from zero on the digits, not through a float', () => {
    // As floats, 1.005 is 1.00499… and 4.505 is 4.50499…: toFixed(2) gives 1.00 and 4.50.
    expect(Number('1.005').toFixed(2)).toBe('1.00');
    expect(parseMinor('1.005', 2, true)).toBe(101);
    expect(parseMinor('4.505', 2, true)).toBe(451);
    expect(parseMinor('-1.005', 2, true)).toBe(-101);
    expect(parseMinor('1.0049', 2, true)).toBe(100);
    expect(parseMinor('2.5', 0, true)).toBe(3);
    expect(parseMinor('0.0005', 3, true)).toBe(1);
    expect(parseMinor('9.999', 2, true)).toBe(1000);
    // Without the flag, an amount field still refuses them.
    expect(parseMinor('1.005', 2)).toBeNull();
  });
  it('gives quick add the same rounding as a statement', () => {
    const d = data();
    expect(parseQuickAdd('coffee 1.005', d, '2026-11-08')).toMatchObject({ amount: 101 });
    expect(parseQuickAdd('4.505 lunch', d, '2026-11-08')).toMatchObject({ amount: 451 });
    expect(parseAmount('1.005', 2)).toEqual({ minor: 101, signed: false });
  });
});

describe('labels are built from whole numbers', () => {
  it.each([
    // A tenth rounds half up: 1,150 is 1.2k, 1,250 is 1.3k.
    [115_000, 'USD', '1.2k'],
    [125_000, 'USD', '1.3k'],
    // A figure that rounds up into the next tier takes that tier's letter: these two used to
    // read "1000" and "1000k".
    [99_960, 'USD', '1k'],
    [99_995_000, 'USD', '1M'],
    [9_995_000, 'USD', '100k'],
    [-99_995_000, 'USD', '−1M'],
    [999, 'JPY', '999'],
    [1_150_000, 'BHD', '1.2k'],
    [0, 'USD', '0'],
    // Less than half a unit below zero is zero, with no minus sign left behind.
    [-40, 'USD', '0'],
  ])('%i in %s reads %s', (minor, code, out) => expect(formatCompact(minor, code)).toBe(out));
  it('takes an axis tick that falls between two minor units', () =>
    expect(formatCompact(125_000.5, 'USD')).toBe('1.3k'));
  it('rounds a headline to whole units, ties away from zero, with no "−0"', () => {
    expect(formatRounded(150, 'USD')).toBe('2 USD');
    expect(formatRounded(-150, 'USD')).toBe('−2 USD');
    expect(formatRounded(-49, 'USD')).toBe('0 USD');
    expect(formatRounded(1499, 'KWD')).toBe('1 KWD');
    expect(formatRounded(1500, 'KWD')).toBe('2 KWD');
    expect(formatRounded(Number.MAX_SAFE_INTEGER, 'JPY')).toBe('9,007,199,254,740,991 JPY');
  });
});

describe('exchange rates: whole-number fractions, one rounding', () => {
  const frac = (s: string) => parseRate(s)!;
  it('reads a decimal comma as a decimal comma', () => {
    // "0,92" used to lose its comma and become 92: every euro worth ninety-two dollars.
    expect(parseRate('0,92')).toEqual({ num: 92n, den: 100n });
    expect(parseRate('1,0855')).toEqual({ num: 10855n, den: 10000n });
    expect(parseRate('1.234,5')).toEqual({ num: 12345n, den: 10n });
    expect(parseRate('25,641.5')).toEqual({ num: 256415n, den: 10n });
    expect(parseRate('٠٫٩٢')).toEqual({ num: 92n, den: 100n });
    expect(convert(10_000, 'EUR', 'USD', '0,92')).toBe(9200);
  });
  it('stores a rate in one plain form', () => {
    expect(normalizeRate(' 0,92 ')).toBe('0.92');
    expect(normalizeRate('1,234.50')).toBe('1234.5');
    expect(normalizeRate('.5')).toBe('0.5');
    expect(normalizeRate('3.000')).toBe('3');
    expect(normalizeRate('0.000039')).toBe('0.000039');
    for (const bad of ['', '0', '0,00', '-1', '+1', '1e3', 'abc', '1,2,3', '0.1234567890123'])
      expect(normalizeRate(bad), bad).toBeNull();
    const d = setRate('EUR', '0,92', '2026-11-08')(data());
    expect(d.rates.EUR).toEqual({ rate: '0.92', on: '2026-11-08' });
    expect(setRate('EUR', 'abc', '2026-11-08')(d).rates.EUR!.rate).toBe('0.92');
  });
  it('agrees with BigInt for every pair of exponents', () => {
    const g = integers(7);
    const codes = ['USD', 'KWD', 'JPY'];
    for (let i = 0; i < RUNS; i++) {
      const minor = divide(g.int(), 1000, 'floor');
      const from = codes[Math.floor(g.rnd() * 3)]!;
      const to = codes[Math.floor(g.rnd() * 3)]!;
      if (from === to) continue;
      const a = `${Math.floor(g.rnd() * 500)}.${g.digits(1 + Math.floor(g.rnd() * 6))}`;
      const b = `${Math.floor(g.rnd() * 500)}.${g.digits(1 + Math.floor(g.rnd() * 6))}`;
      if (!parseRate(a) || !parseRate(b)) continue;
      const exp = (c: string) => BigInt(CURRENCIES.find((x) => x.code === c)!.exp);
      const n = BigInt(minor) * frac(a).num * frac(b).den * 10n ** exp(to);
      const d = frac(a).den * frac(b).num * 10n ** exp(from);
      const want = reference(n, d, 'half');
      const got = cross(minor, from, to, a, b);
      if (want > MAX || want < -MAX) expect(got).toBeNull();
      else expect(got, `${minor} ${from} to ${to} at ${a} over ${b}`).toBe(Number(want));
    }
  });
  it('is symmetric about zero, and the identity at one', () => {
    const g = integers(8);
    for (let i = 0; i < 500; i++) {
      const n = divide(g.int(), 100_000, 'floor');
      expect(convert(-n, 'EUR', 'USD', '1.0855')).toBe(-convert(n, 'EUR', 'USD', '1.0855')! + 0);
      expect(convert(n, 'EUR', 'USD', '1')).toBe(n);
    }
  });
  it('answers null when the result would not fit, or the amount is not whole', () => {
    expect(convert(Number.MAX_SAFE_INTEGER, 'KWD', 'VND', '80000')).toBeNull();
    expect(convert(1.5, 'EUR', 'USD', '1.1')).toBeNull();
    expect(cross(100, 'EUR', 'USD', '1.1', '0')).toBeNull();
  });
  it('divides by a rate exactly, where an inverted float lost digits', () => {
    // Main currency yen, a dollar account, 1 USD = 155.32 JPY. Ten million yen is 64,383.2088…
    // dollars. Inverting the rate first, as 0.00643832, gave 64,383.20.
    let d = data({ settings: { ...emptyData('JPY').settings, onboarded: true } });
    d = addAccount({
      id: 'jp',
      name: 'Ginko',
      role: 'savings',
      currency: 'JPY',
      opening: 0,
      openedOn: '2026-11-01',
    })(d);
    d = addAccount({
      id: 'us',
      name: 'Dollars',
      role: 'other',
      currency: 'USD',
      opening: 0,
      openedOn: '2026-11-01',
    })(d);
    d = setRate('USD', '155.32', '2026-11-08')(d);
    d = addTxn({
      date: '2026-11-08',
      kind: 'transfer',
      accountId: 'jp',
      toAccountId: 'us',
      amount: 10_000_000,
      payee: '',
      source: 'manual',
    })(d);
    expect(d.txns[0]!.toAmount).toBe(6_438_321);
  });
  it('crosses two foreign currencies in one step, not two rounded ones', () => {
    // Main currency dinars, a dollar account and a euro account. Five cents is 0.0153525 KWD and
    // 0.04604… EUR, so 0.05 EUR. Stopping in dinars on the way rounds to 0.015 KWD first, and
    // that is 0.04499… EUR: 0.04.
    let d = data({ settings: { ...emptyData('KWD').settings, onboarded: true } });
    d = addAccount({
      id: 'us',
      name: 'Dollars',
      role: 'other',
      currency: 'USD',
      opening: 0,
      openedOn: '2026-11-01',
    })(d);
    d = addAccount({
      id: 'eu',
      name: 'Euros',
      role: 'other',
      currency: 'EUR',
      opening: 0,
      openedOn: '2026-11-01',
    })(d);
    d = setRate('USD', '0.30705', '2026-11-08')(d);
    d = setRate('EUR', '0.33341', '2026-11-08')(d);
    d = addTxn({
      date: '2026-11-08',
      kind: 'transfer',
      accountId: 'us',
      toAccountId: 'eu',
      amount: 5,
      payee: '',
      source: 'manual',
    })(d);
    expect(d.txns[0]!.toAmount).toBe(5);
    // The value in the main currency is still the dinar figure, rounded once from the dollars.
    expect(d.txns[0]!.base).toBe(15);
  });
});

describe('every figure the calculators return is a whole number of minor units', () => {
  const whole = (value: unknown, path: string): void => {
    if (typeof value === 'number') {
      // Shares of a month or a budget are ratios for drawing a bar, not money.
      if (/\.(elapsed|used)$/.test(path)) return;
      expect(Number.isSafeInteger(value), `${path} = ${value}`).toBe(true);
      expect(Object.is(value, -0), `${path} is negative zero`).toBe(false);
    } else if (Array.isArray(value)) value.forEach((v, i) => whole(v, `${path}[${i}]`));
    else if (value && typeof value === 'object')
      for (const [k, v] of Object.entries(value)) whole(v, `${path}.${k}`);
  };
  it('through a year of the demo books, one day at a time', () => {
    const start = '2026-01-15';
    for (let i = 0; i < 365; i += 3) {
      const today = addDays(start, i);
      const d = buildDemo(today);
      whole(cycleSummary(d, today), 'cycle');
      whole(budgetStates(d, today), 'budgets');
      whole(runway(d, today), 'runway');
      whole(runway(d, today, { salary: 123_457 }), 'runway(trial)');
      whole(averageBurn(d, today), 'burn');
      whole(byWeekday(d, addDays(today, -56), today), 'weekday');
      for (const c of d.categories) whole(suggestBudget(d, c.id, today), `suggest.${c.id}`);
    }
  });
  it('for amounts that do not divide evenly', () => {
    expect(median([1, 2])).toBe(2);
    expect(median([1, 4])).toBe(3);
    expect(median([])).toBe(0);
    expect(share(100, 3)).toBe(33);
    expect(share(-100, 3)).toBe(-34);
  });
});
