import { describe, expect, it } from 'vitest';
import { cycleSummary, paydays, salaryAccounts, salaryDue, salaryPaid } from '../calc/cycle';
import type { Account, Salary, Txn } from '../model';
import { data, rec, savings, spending, txn, wallet } from './fixtures';

const salary: Salary = {
  active: true,
  amount: 200_000,
  fromAccountId: 'sav',
  toAccountId: 'cur',
  autoPost: true,
  startedOn: '2026-09-01',
};

describe('paydays, at the edges', () => {
  it('includes a payday that falls on the last date asked for', () => {
    expect(paydays(salary, 1, '2026-10-01', '2026-11-01')).toEqual(['2026-10-01', '2026-11-01']);
  });
  it('walks fifty years of paydays at most', () => {
    const old = { ...salary, startedOn: '1900-01-01' };
    const days = paydays(old, 1, '2000-01-01', '2100-01-01');
    expect(days).toHaveLength(600);
    expect(days[599]).toBe('2049-12-01');
  });
  it('posts the last twenty-four salaries when more than that fell due', () => {
    const d = data({
      accounts: [savings, spending],
      salary: { ...salary, startedOn: '2020-01-01' },
    });
    const due = salaryDue(d, '2026-11-08');
    expect(due).toHaveLength(24);
    expect(due[0]).toBe('2024-12-01');
    expect(due[23]).toBe('2026-11-01');
  });
  it('posts nothing without a salary, or for one that is switched off', () => {
    expect(salaryDue(data({ accounts: [savings, spending] }), '2026-11-08')).toEqual([]);
    const off = data({ accounts: [savings, spending], salary: { ...salary, active: false } });
    expect(salaryDue(off, '2026-11-08')).toEqual([]);
  });
  it('counts only spending accounts once one is marked', () => {
    const d = data({ accounts: [savings, spending, wallet] });
    expect(salaryAccounts(d).map((a) => a.id)).toEqual(['cur']);
  });
});

describe('whether this month is paid', () => {
  const d = data({ accounts: [savings, spending, wallet], salary });
  const move = (p: Partial<Txn> = {}) =>
    txn({
      date: '2026-11-02',
      amount: 200_000,
      kind: 'transfer',
      accountId: 'sav',
      toAccountId: 'cur',
      ...p,
    });
  const paid = (...txns: Txn[]) => salaryPaid({ ...d, txns }, '2026-11-08');

  it('is not, without a salary', () => {
    expect(salaryPaid(data({ accounts: [savings, spending] }), '2026-11-08')).toBe(false);
  });
  it('is not, when the last salary posted was an earlier month', () => {
    const earlier = { ...d, salary: { ...salary, lastPostedOn: '2026-10-01' } };
    expect(salaryPaid(earlier, '2026-11-08')).toBe(false);
  });
  it('is, for a transfer from savings to spending anywhere in the money month', () => {
    expect(paid(move())).toBe(true);
    expect(paid(move({ date: '2026-11-01' }))).toBe(true);
    expect(paid(move({ date: '2026-11-30' }))).toBe(true);
  });
  it('is not, for a transfer outside the money month', () => {
    expect(paid(move({ date: '2026-10-31' }))).toBe(false);
    expect(paid(move({ date: '2026-12-01' }))).toBe(false);
  });
  it('is not, for money that is not a transfer between the two salary accounts', () => {
    expect(paid(move({ kind: 'expense' }))).toBe(false);
    expect(paid(move({ accountId: 'eur' }))).toBe(false);
    expect(paid(move({ toAccountId: 'eur' }))).toBe(false);
  });
  it('is, from half the salary up', () => {
    expect(paid(move({ amount: 100_000 }))).toBe(true);
    expect(paid(move({ amount: 99_999 }))).toBe(false);
  });
});

describe('this month, at the edges', () => {
  const base = data({
    accounts: [savings, spending],
    salary: { ...salary, lastPostedOn: '2026-11-01' },
    txns: [
      txn({ date: '2026-11-02', amount: 30_000 }),
      txn({ date: '2026-11-05', amount: 20_000 }),
      txn({ date: '2026-11-06', amount: 5_000, kind: 'income', categoryId: 'refunds' }),
    ],
  });
  const withTxns = (...more: Txn[]) => ({ ...base, txns: [...base.txns, ...more] });

  it('counts money dated today, and nothing dated later', () => {
    const s = cycleSummary(
      withTxns(
        txn({ date: '2026-11-10', amount: 1_000 }),
        txn({ date: '2026-11-20', amount: 70_000 }),
        txn({ date: '2026-11-10', amount: 2_000, kind: 'income' }),
        txn({ date: '2026-11-25', amount: 4_000, kind: 'income' }),
      ),
      '2026-11-10',
    );
    expect(s.spent).toBe(51_000);
    expect(s.extra).toBe(7_000);
    expect(s.left).toBe(156_000);
  });
  it('counts the last day of the money month', () => {
    const s = cycleSummary(withTxns(txn({ date: '2026-11-30', amount: 3_000 })), '2026-11-30');
    expect(s.spent).toBe(53_000);
    expect(s.daysLeft).toBe(1);
  });
  it('leaves transfers out of spending and of money in', () => {
    const s = cycleSummary(
      withTxns(
        txn({ date: '2026-11-07', amount: 8_000, kind: 'transfer', toAccountId: 'sav' }),
        txn({
          date: '2026-11-07',
          amount: 9_000,
          kind: 'transfer',
          accountId: 'sav',
          toAccountId: 'cur',
        }),
      ),
      '2026-11-10',
    );
    expect(s).toMatchObject({ spent: 50_000, extra: 5_000, left: 155_000 });
  });
  it('counts every entry when no account exists yet', () => {
    const d = data({
      budgets: [{ categoryId: 'coffee', amount: 15_000, rollover: false, since: '2026-11-01' }],
      txns: [txn({ date: '2026-11-02', amount: 1_000 })],
      recurring: [rec({ amount: 2_000, startOn: '2026-01-20' })],
    });
    expect(cycleSummary(d, '2026-11-10')).toMatchObject({ spent: 1_000, billsAhead: 2_000 });
  });
  it('draws money in as a step up, also on a day that had spending', () => {
    const s = cycleSummary(
      withTxns(
        txn({ date: '2026-11-03', amount: 1_000 }),
        txn({ date: '2026-11-03', amount: 400, kind: 'income' }),
      ),
      '2026-11-06',
    );
    expect(s.actual.map((p) => p.value)).toEqual([
      200_000, 170_000, 169_400, 169_400, 149_400, 154_400,
    ]);
  });

  describe('bills still to come', () => {
    it('are recurring costs from the spending accounts only', () => {
      const d = {
        ...base,
        recurring: [
          rec({ amount: 10_500, startOn: '2026-01-20' }),
          rec({ amount: 99_000, startOn: '2026-01-20', kind: 'income' }),
          rec({ amount: 77_000, startOn: '2026-01-20', accountId: 'sav' }),
        ],
      };
      expect(cycleSummary(d, '2026-11-10').billsAhead).toBe(10_500);
    });
    it('are counted in the main currency', () => {
      const euros: Account = { ...wallet, role: 'spending' };
      const d = {
        ...base,
        accounts: [savings, spending, euros],
        rates: { EUR: { rate: '1.1', on: '2026-11-01' } },
        recurring: [rec({ amount: 10_000, startOn: '2026-01-20', accountId: 'eur' })],
      };
      expect(cycleSummary(d, '2026-11-10').billsAhead).toBe(11_000);
      // Without a rate it cannot be counted, and 100.00 EUR is not 100.00 USD.
      expect(cycleSummary({ ...d, rates: {} }, '2026-11-10').billsAhead).toBe(0);
    });
    it('come off the even pace and off the projection', () => {
      const d = { ...base, recurring: [rec({ amount: 10_500, startOn: '2026-01-20' })] };
      const s = cycleSummary(d, '2026-11-10');
      // 2,050.00 less the 105.00 bill is 1,945.00 of everyday money; a third of the month gone
      // is 648.33 of it. Spending 50.00 a day for 20 more days costs 1,000.00.
      expect(s.pace).toBe(50_000 - 64_833);
      expect(s.projectedEnd).toBe(155_000 - 10_500 - 100_000);
    });
  });

  describe('a bill brought in by a statement', () => {
    const gym = rec({ id: 'gym', amount: 31_000, startOn: '2026-01-03' });
    const on = (date: string, p: Partial<Txn> = {}) => txn({ date, amount: 31_000, ...p });
    const see = (today: string, ...more: Txn[]) => {
      const { pace, billsAhead, spent } = cycleSummary(
        { ...withTxns(...more), recurring: [gym] },
        today,
      );
      return { pace, billsAhead, spent };
    };

    it('is as fixed as one Ballast posted itself', () => {
      const posted = see('2026-11-10', on('2026-11-03', { recurringId: 'gym' }));
      expect(posted).toEqual({ pace: 50_000 - 58_000, billsAhead: 0, spent: 81_000 });
      expect(see('2026-11-10', on('2026-11-03'))).toEqual(posted);
      expect(see('2026-11-10', on('2026-11-06'))).toEqual(posted);
    });
    it('is no longer to come when it was taken early', () => {
      expect(see('2026-11-02', on('2026-11-01')).billsAhead).toBe(0);
      expect(see('2026-11-02').billsAhead).toBe(31_000);
    });
    it('has the amount of the bill, its account and a day within three of it', () => {
      const everyday = { pace: 81_000 - 68_333, billsAhead: 0, spent: 81_000 };
      expect(see('2026-11-10', on('2026-11-07'))).toEqual(everyday);
      expect(see('2026-11-10', on('2026-11-03', { amount: 30_999 })).pace).toBe(80_999 - 68_333);
      const elsewhere = { ...gym, accountId: 'other' };
      const d = { ...withTxns(on('2026-11-03')), recurring: [elsewhere] };
      expect(cycleSummary(d, '2026-11-10').pace).toBe(everyday.pace);
    });
    it('is met once, and not again when Ballast posted it', () => {
      const twice = see('2026-11-10', on('2026-11-03'), on('2026-11-04'));
      expect(twice.pace).toBe(81_000 - 58_000);
      const both = see('2026-11-10', on('2026-11-03', { recurringId: 'gym' }), on('2026-11-04'));
      expect(both.pace).toBe(81_000 - 58_000);
    });
    it('goes to the nearest due date of several', () => {
      const weekly = rec({ id: 'w', amount: 31_000, unit: 'week', startOn: '2026-11-03' });
      const d = { ...withTxns(on('2026-11-09')), recurring: [weekly] };
      // Due on the 3rd, 10th, 17th and 24th: the one on the 10th is paid, and two are to come.
      expect(cycleSummary(d, '2026-11-09').billsAhead).toBe(62_000);
    });
    it('goes to the nearer of two bills of one amount, and leaves the other to come', () => {
      const phone = rec({ id: 'phone', amount: 31_000, startOn: '2026-01-11' });
      const water = rec({ id: 'water', amount: 31_000, startOn: '2026-01-08' });
      for (const recurring of [
        [phone, water],
        [water, phone],
      ]) {
        const d = { ...withTxns(on('2026-11-08')), recurring };
        expect(cycleSummary(d, '2026-11-09').billsAhead).toBe(31_000);
      }
    });
    it('is not met by spending that equals money due to come in', () => {
      const d = { ...withTxns(on('2026-11-03')), recurring: [{ ...gym, kind: 'income' as const }] };
      // 2,050.00 to spend over the month; a third of it is 683.33.
      expect(cycleSummary(d, '2026-11-10').pace).toBe(81_000 - 68_333);
    });
  });

  describe('the everyday pace', () => {
    const pace = (...more: Txn[]) => cycleSummary(withTxns(...more), '2026-11-10').pace;

    it('ignores a recurring payment that is money in', () => {
      // 2,120.00 to spend over the month; a third of it is 706.67.
      expect(
        pace(txn({ date: '2026-11-03', amount: 7_000, kind: 'income', recurringId: 'pay' })),
      ).toBe(50_000 - 70_667);
    });
    it('ignores a bill posted before the money month, or dated after today', () => {
      expect(pace(txn({ date: '2026-10-15', amount: 30_000, recurringId: 'gym' }))).toBe(
        50_000 - 68_333,
      );
      expect(pace(txn({ date: '2026-11-20', amount: 30_000, recurringId: 'gym' }))).toBe(
        50_000 - 68_333,
      );
    });
    it('sets aside a bill posted on the first day of the money month, or today', () => {
      // 2,050.00 less the 300.00 bill is 1,750.00; a third of it is 583.33.
      expect(pace(txn({ date: '2026-11-01', amount: 30_000, recurringId: 'gym' }))).toBe(
        50_000 - 58_333,
      );
      expect(pace(txn({ date: '2026-11-10', amount: 30_000, recurringId: 'gym' }))).toBe(
        50_000 - 58_333,
      );
    });
  });

  describe('the day the money runs out', () => {
    it('counts bills still to come', () => {
      const d = {
        ...base,
        txns: [
          txn({ date: '2026-11-01', amount: 100_000 }),
          txn({ date: '2026-11-02', amount: 60_000 }),
        ],
        recurring: [rec({ amount: 10_000, startOn: '2026-01-20' })],
      };
      // 400.00 left, 100.00 of it spoken for, at 200.00 a day: enough for one day more.
      expect(cycleSummary(d, '2026-11-08').runsOutOn).toBe('2026-11-09');
    });
    it('is not named when the pace ends the month on exactly nothing', () => {
      const d = { ...base, salary: { ...salary, amount: 150_000 }, txns: base.txns.slice(0, 2) };
      const s = cycleSummary(d, '2026-11-10');
      expect(s.projectedEnd).toBe(0);
      expect(s.runsOutOn).toBeNull();
    });
    it('is not named without an allowance to run out of', () => {
      const d = data({ accounts: [spending], txns: [txn({ date: '2026-11-05', amount: 50_000 })] });
      expect(cycleSummary(d, '2026-11-10')).toMatchObject({ allowance: 0, runsOutOn: null });
    });
    it('is not named when only fixed bills were paid', () => {
      const d = {
        ...base,
        salary: { ...salary, amount: 100_000 },
        txns: [txn({ date: '2026-11-02', amount: 150_000, recurringId: 'rent' })],
      };
      expect(cycleSummary(d, '2026-11-10')).toMatchObject({
        projectedEnd: -50_000,
        runsOutOn: null,
      });
    });
  });
});
