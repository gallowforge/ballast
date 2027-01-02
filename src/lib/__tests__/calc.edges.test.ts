import { describe, expect, it } from 'vitest';
import { budgetState, carryInto, suggestBudget } from '../calc/budgets';
import { monthlyEquivalent, nextDue, nth, occurrences, upcoming } from '../calc/recurring';
import { byCategory, income, percentChange, spending as spent, topPayees } from '../calc/stats';
import { cycleOf } from '../dates';
import type { Budget } from '../model';
import { data, rec, spending, txn } from './fixtures';

const coffee: Budget = {
  categoryId: 'coffee',
  amount: 10_000,
  rollover: false,
  since: '2026-11-01',
};
const cup = (date: string, amount: number) => txn({ date, amount, categoryId: 'coffee' });

describe('budgets, at the edges', () => {
  const state = (today: string, b: Budget, ...amounts: number[]) =>
    budgetState(
      data({ accounts: [spending], budgets: [b], txns: amounts.map((a) => cup('2026-11-01', a)) }),
      b,
      today,
    );

  it('carries at most two years of unspent money', () => {
    const old = { ...coffee, rollover: true, since: '2023-01-01' };
    const d = data({ accounts: [spending], budgets: [old] });
    expect(carryInto(d, old, cycleOf('2026-11-10', 1))).toBe(24 * 10_000);
  });
  it('is over only once more is spent than there was', () => {
    expect(state('2026-11-10', coffee, 10_000)).toMatchObject({
      status: 'ahead',
      used: 1,
      left: 0,
    });
    expect(state('2026-11-10', coffee, 10_001)).toMatchObject({ status: 'over', left: -1 });
  });
  it('is ahead of pace past a tenth more than an even month, not at it', () => {
    // Half the month gone: an even pace is 50.00, and a tenth more is 55.00.
    expect(state('2026-11-15', coffee, 5_000).status).toBe('ok');
    expect(state('2026-11-15', coffee, 5_500).status).toBe('ok');
    expect(state('2026-11-15', coffee, 5_501).status).toBe('ahead');
  });
  it('is not ahead of pace until more than a tenth is spent', () => {
    expect(state('2026-11-01', coffee, 500).status).toBe('ok');
    expect(state('2026-11-01', coffee, 1_000).status).toBe('ok');
    expect(state('2026-11-01', coffee, 1_001).status).toBe('ahead');
  });
  it('measures a budget of nothing without dividing by it', () => {
    const none = { ...coffee, amount: 0 };
    expect(state('2026-11-10', none)).toMatchObject({ status: 'idle', used: 0 });
    expect(state('2026-11-10', none, 500)).toMatchObject({ status: 'over', used: Infinity });
  });
  it('measures a budget already overspent by last month the same way', () => {
    const rolled = { ...coffee, rollover: true, since: '2026-10-01' };
    const d = data({ accounts: [spending], budgets: [rolled], txns: [cup('2026-10-05', 30_000)] });
    const s = budgetState(d, rolled, '2026-11-10');
    expect(s).toMatchObject({ carry: -20_000, available: -10_000, status: 'idle', perDayLeft: 0 });
    expect(s.used).toBe(0);
  });

  describe('a suggested budget', () => {
    const suggest = (...cups: [date: string, amount: number][]) =>
      suggestBudget(
        data({
          accounts: [spending],
          txns: [
            txn({ date: '2026-05-05', amount: 700 }),
            ...cups.map(([date, amount]) => cup(date, amount)),
          ],
        }),
        'coffee',
        '2026-11-10',
      );

    it('averages over the months that hold any entry, and no others', () => {
      expect(suggest(['2026-10-10', 9_000])).toBe(9_000);
      expect(suggest(['2026-10-10', 9_000], ['2026-09-10', 3_000])).toBe(6_000);
      expect(suggest(['2026-10-10', 9_000], ['2026-08-10', 3_000])).toBe(6_000);
    });
    it('counts a month whose only entry is on its first or last day', () => {
      expect(suggest(['2026-10-01', 9_000], ['2026-09-10', 3_000])).toBe(6_000);
      expect(suggest(['2026-10-31', 9_000], ['2026-09-10', 3_000])).toBe(6_000);
    });
  });
});

describe('recurring items, at the edges', () => {
  it('steps whole years for an item due every few years', () => {
    expect(nth('2026-01-15', 2, 'year', 1)).toBe('2028-01-15');
    expect(monthlyEquivalent({ amount: 24_000, every: 2, unit: 'year' })).toBe(1_000);
  });
  it('includes the start date when that is the only day asked about', () => {
    const r = rec({ amount: 1, startOn: '2026-11-20' });
    expect(occurrences(r, '2026-11-20', '2026-11-20')).toEqual(['2026-11-20']);
    expect(occurrences(r, '2026-11-01', '2026-11-19')).toEqual([]);
  });
  it('finds the dates of an item that started long ago', () => {
    const fortnight = rec({ amount: 1, startOn: '2026-01-05', unit: 'week', every: 2 });
    expect(occurrences(fortnight, '2026-11-01', '2026-11-30')).toEqual([
      '2026-11-09',
      '2026-11-23',
    ]);
    const quarter = rec({ amount: 1, startOn: '2020-01-10', every: 3 });
    expect(occurrences(quarter, '2026-10-01', '2026-12-31')).toEqual(['2026-10-10']);
    const yearly = rec({ amount: 1, startOn: '2020-03-15', unit: 'year' });
    expect(occurrences(yearly, '2026-01-01', '2026-12-31')).toEqual(['2026-03-15']);
    const biennial = rec({ amount: 1, startOn: '2010-06-01', unit: 'year', every: 2 });
    expect(occurrences(biennial, '2026-01-01', '2026-12-31')).toEqual(['2026-06-01']);
  });
  it('stops at the number of dates asked for', () => {
    const r = rec({ amount: 1, startOn: '2026-01-05' });
    expect(occurrences(r, '2026-01-01', '2030-01-01', 3)).toEqual([
      '2026-01-05',
      '2026-02-05',
      '2026-03-05',
    ]);
  });
  it('looks one full interval ahead for the next due date', () => {
    const yearly = rec({ amount: 1, startOn: '2026-01-15', unit: 'year' });
    expect(nextDue(yearly, '2026-01-16')).toBe('2027-01-15');
    const biennial = rec({ amount: 1, startOn: '2026-01-15', unit: 'year', every: 2 });
    expect(nextDue(biennial, '2026-01-16')).toBe('2028-01-15');
  });
  it('lists what is due by date, and the smaller amount first on one date', () => {
    const big = rec({ name: 'Big', amount: 9_000, startOn: '2026-11-20' });
    const small = rec({ name: 'Small', amount: 1_000, startOn: '2026-11-20' });
    const early = rec({ name: 'Early', amount: 5_000, startOn: '2026-11-15' });
    const names = (...list: (typeof big)[]) =>
      upcoming(data({ recurring: list }), '2026-11-01', '2026-11-30').map((u) => u.recurring.name);
    expect(names(big, small)).toEqual(['Small', 'Big']);
    expect(names(big, early)).toEqual(['Early', 'Big']);
    expect(names(early, small)).toEqual(['Early', 'Small']);
    expect(names(early, big, small)).toEqual(['Early', 'Small', 'Big']);
  });
});

describe('totals, at the edges', () => {
  const d = data({
    accounts: [spending],
    txns: [
      txn({ date: '2026-10-31', amount: 111, payee: 'Before' }),
      txn({ date: '2026-11-01', amount: 100, payee: 'Cafe', categoryId: 'coffee' }),
      txn({ date: '2026-11-30', amount: 20, payee: ' cafe ', categoryId: 'coffee' }),
      txn({ date: '2026-11-30', amount: 3, payee: '   ' }),
      txn({ date: '2026-12-01', amount: 222, payee: 'After' }),
      txn({ date: '2026-11-30', amount: 4_000, kind: 'income', categoryId: 'salary' }),
      txn({ date: '2026-11-10', amount: 50, kind: 'income', categoryId: 'refunds' }),
    ],
  });

  it('count the first and the last day of a range, and nothing outside it', () => {
    expect(spent(d, '2026-11-01', '2026-11-30')).toBe(123);
    expect(income(d, '2026-11-01', '2026-11-30')).toBe(4_050);
    expect(byCategory(d, '2026-11-01', '2026-11-30')).toEqual([
      { categoryId: 'coffee', total: 120, count: 2 },
      { categoryId: '', total: 3, count: 1 },
    ]);
  });
  it('can be narrowed to some of the money in', () => {
    expect(income(d, '2026-11-01', '2026-11-30', (t) => t.categoryId === 'refunds')).toBe(50);
  });
  it('group payees whatever the spacing, and leave out entries without one', () => {
    expect(topPayees(d, '2026-11-01', '2026-11-30')).toEqual([
      { payee: 'Cafe', total: 120, count: 2, categoryId: 'coffee' },
    ]);
  });
  it('list no more payees than asked for', () => {
    const many = data({
      accounts: [spending],
      txns: ['A', 'B', 'C', 'D', 'E', 'F'].map((payee, i) =>
        txn({ date: '2026-11-05', amount: 100 + i, payee }),
      ),
    });
    expect(topPayees(many, '2026-11-01', '2026-11-30').map((p) => p.payee)).toEqual([
      'F',
      'E',
      'D',
      'C',
      'B',
    ]);
    expect(topPayees(many, '2026-11-01', '2026-11-30', 2)).toHaveLength(2);
  });
});

describe('the change from the period before', () => {
  it.each([
    [150, 100, 50],
    [50, 100, -50],
    [100, 100, 0],
    [0, 100, -100],
    [1_005, 1_000, 1],
    [995, 1_000, -1],
    [1_004, 1_000, 0],
    [100, 0, null],
  ])('from %2$i to %1$i is %3$s', (now, before, percent) => {
    expect(percentChange(now, before)).toBe(percent);
  });
});
