import { describe, expect, it } from 'vitest';
import { averageBurn, runway } from '../calc/runway';
import type { LedgerData, Salary } from '../model';
import { data, rec, savings, spending, txn } from './fixtures';

const salary: Salary = {
  active: true,
  amount: 200_000,
  fromAccountId: 'sav',
  toAccountId: 'cur',
  autoPost: true,
  startedOn: '2026-11-01',
  lastPostedOn: '2026-11-01',
};

function plan(p: Partial<LedgerData> = {}) {
  return data({ accounts: [{ ...savings, opening: 1_000_000 }, spending], salary, ...p });
}

describe('runway with a salary, at the edges', () => {
  it('starts today, draws on each payday and ends flat on the horizon', () => {
    const r = runway(plan(), '2026-11-10');
    expect(r.points[0]).toEqual({ date: '2026-11-10', balance: 1_000_000 });
    expect(r.events[0]).toEqual({
      date: '2026-12-01',
      delta: -200_000,
      kind: 'salary',
      label: 'Salary',
    });
    // A year ahead: the run-out month is nearer than that.
    expect(r.horizon).toBe('2027-11-10');
    expect(r.events).toHaveLength(12);
    expect(r.events[11]!.date).toBe('2027-11-01');
    expect(r.points[r.points.length - 1]).toEqual({ date: '2027-11-10', balance: 0 });
  });

  it('keeps a payday that falls on the horizon, once', () => {
    const r = runway(
      plan({
        recurring: [
          rec({ kind: 'income', amount: 250_000, accountId: 'sav', startOn: '2026-11-20' }),
        ],
      }),
      '2026-11-01',
    );
    expect(r.lasts).toBe(true);
    expect(r.horizon).toBe('2028-11-01');
    expect(r.events).toHaveLength(48);
    expect(r.events[47]).toMatchObject({ date: '2028-11-01', kind: 'salary', delta: -200_000 });
    expect(r.points).toHaveLength(49);
    expect(r.points[48]).toEqual({
      date: '2028-11-01',
      balance: 1_000_000 + 24 * 250_000 - 24 * 200_000,
    });
  });

  it('takes money in before the salary on a day that has both', () => {
    const r = runway(
      plan({
        accounts: [{ ...savings, opening: 150_000 }, spending],
        recurring: [
          rec({
            name: 'A',
            kind: 'income',
            amount: 100_000,
            accountId: 'sav',
            startOn: '2026-12-01',
          }),
          rec({ name: 'B', kind: 'income', amount: 1, accountId: 'sav', startOn: '2026-12-01' }),
        ],
      }),
      '2026-11-10',
    );
    expect(r.periods).toBe(1);
    expect(r.lastFull).toBe('2026-12-01');
    expect(r.runOut).toBe('2027-01-01');
    const days = new Set(r.events.map((e) => e.date));
    expect(days.size).toBeGreaterThan(10);
    for (const day of days)
      expect(r.events.filter((e) => e.date === day).map((e) => e.label)).toEqual([
        'A',
        'B',
        'Salary',
      ]);
  });

  it('counts recurring money in savings of another currency in the main one', () => {
    const euros = { ...savings, id: 'eursav', currency: 'EUR', opening: 0 };
    const pounds = { ...savings, id: 'gbpsav', currency: 'GBP', opening: 0 };
    const r = runway(
      plan({
        accounts: [{ ...savings, opening: 1_000_000 }, spending, euros, pounds],
        rates: { EUR: { rate: '1.1', on: '2026-11-01' } },
        recurring: [
          rec({ name: 'Insurance', amount: 10_000, accountId: 'eursav', startOn: '2026-12-15' }),
          rec({
            name: 'Job',
            kind: 'income',
            amount: 150_000,
            accountId: 'sav',
            startOn: '2026-12-20',
          }),
          rec({ name: 'No rate', amount: 5_000, accountId: 'gbpsav', startOn: '2026-12-15' }),
        ],
      }),
      '2026-11-10',
    );
    expect(r.events.find((e) => e.kind === 'cost')).toEqual({
      date: '2026-12-15',
      delta: -11_000,
      kind: 'cost',
      label: 'Insurance',
    });
    expect(r.events.find((e) => e.kind === 'income')).toEqual({
      date: '2026-12-20',
      delta: 150_000,
      kind: 'income',
      label: 'Job',
    });
    expect(r.events.some((e) => e.label === 'No rate')).toBe(false);
    expect(r.missing.map((a) => a.id)).toEqual(['gbpsav']);
  });

  it('lists a payday at what is there to pay, so the events add up to the balance', () => {
    const r = runway(plan({ salary: { ...salary, amount: 300_000 } }), '2026-11-10');
    const paid = r.events.map((e) => e.delta);
    expect(paid.slice(0, 4)).toEqual([-300_000, -300_000, -300_000, -100_000]);
    expect(paid.reduce((sum, delta) => sum + delta, r.start)).toBe(0);
  });

  describe('from below the floor', () => {
    const low = (p: Partial<LedgerData>) =>
      plan({
        accounts: [{ ...savings, opening: 100_000 }, spending],
        target: { date: '2026-12-15', floor: 300_000, label: 'T' },
        ...p,
      });
    const once = (startOn: string, amount: number) =>
      rec({ kind: 'income', amount, accountId: 'sav', unit: 'year', startOn });

    it('runs out on the next payday, not on a day money comes in', () => {
      const r = runway(low({ recurring: [once('2026-11-20', 50_000)] }), '2026-11-10');
      expect(r).toMatchObject({ runOut: '2026-12-01', periods: 0, lastFull: null });
    });
    it('does not run out on a cost worth less than a cent', () => {
      const won = { ...savings, id: 'won', currency: 'KRW', opening: 0 };
      const r = runway(
        low({
          accounts: [{ ...savings, opening: 100_000 }, spending, won],
          rates: { KRW: { rate: '0.0007', on: '2026-11-01' } },
          recurring: [rec({ amount: 1, accountId: 'won', startOn: '2026-11-20' })],
        }),
        '2026-11-10',
      );
      expect(r.runOut).toBe('2026-12-01');
    });
    it('reaches the target when enough comes in before the first payday', () => {
      const r = runway(
        low({
          salary: { ...salary, amount: 50_000 },
          recurring: [once('2026-11-15', 100_000), once('2026-11-25', 200_000)],
        }),
        '2026-11-10',
      );
      expect(r.target).toMatchObject({
        status: 'reaches',
        balanceAt: 350_000,
        surplus: 50_000,
        sustainable: 100_000,
      });
    });
    it('is short by what is missing when nothing moves before the date', () => {
      const target = { date: '2026-11-20', floor: 300_000, label: 'T' };
      expect(runway(low({ target }), '2026-11-10').target).toMatchObject({
        status: 'short',
        balanceAt: 100_000,
        surplus: -200_000,
        periods: 0,
      });
    });
  });

  describe('against a target date', () => {
    it('has no largest salary to name before the next payday', () => {
      const r = runway(
        plan({ target: { date: '2026-11-20', floor: 0, label: 'Soon' } }),
        '2026-11-10',
      );
      expect(r.target).toEqual({
        date: '2026-11-20',
        label: 'Soon',
        floor: 0,
        balanceAt: 1_000_000,
        periods: 0,
        status: 'reaches',
        surplus: 1_000_000,
        sustainable: null,
        periodsShort: 0,
      });
    });
    it('adds the money coming in before the date to what can be paid out', () => {
      const r = runway(
        plan({
          target: { date: '2027-03-01', floor: 100_000, label: 'Job' },
          recurring: [
            rec({ kind: 'income', amount: 150_000, accountId: 'sav', startOn: '2026-12-15' }),
          ],
        }),
        '2026-11-10',
      );
      // Four paydays and three payments in: 10,000.00 + 4,500.00 − 8,000.00.
      expect(r.target).toMatchObject({
        periods: 4,
        balanceAt: 650_000,
        status: 'reaches',
        surplus: 550_000,
        sustainable: 337_500,
        periodsShort: 0,
      });
    });
    it('is short when a bill on the way cannot be paid, whatever comes in later', () => {
      const inheritance = rec({
        kind: 'income',
        amount: 5_000_000,
        accountId: 'sav',
        unit: 'year',
        startOn: '2027-10-20',
      });
      const target = { date: '2027-11-01', floor: 0, label: 'T' };
      const r = runway(plan({ target, recurring: [inheritance] }), '2026-11-10');
      // Twelve paydays need 24,000.00 by then, but the sixth one finds nothing left.
      expect(r.runOut).toBe('2027-05-01');
      expect(r.target).toMatchObject({
        status: 'short',
        balanceAt: 1_000_000 + 5_000_000 - 12 * 200_000,
        surplus: 1_000_000 - 11 * 200_000,
        sustainable: Math.floor(1_000_000 / 11),
        periodsShort: 7,
      });
    });
    it('counts a cost that cannot be met as the end of the road', () => {
      const bill = rec({ amount: 900_000, accountId: 'sav', unit: 'year', startOn: '2026-12-20' });
      const target = { date: '2027-02-15', floor: 50_000, label: 'T' };
      const r = runway(plan({ target, recurring: [bill] }), '2026-11-10');
      expect(r).toMatchObject({ runOut: '2026-12-20', periods: 1, lastFull: '2026-12-01' });
      // What is there is used up, and never more than that. The cost stays listed in full.
      expect(Math.min(...r.points.map((p) => p.balance))).toBe(0);
      expect(r.events.find((e) => e.kind === 'cost')!.delta).toBe(-900_000);
      expect(r.target).toMatchObject({ status: 'short', periods: 3, sustainable: 16_666 });
      // Before the first payday no salary, however small, makes room for it.
      const now = { ...bill, amount: 960_000, startOn: '2026-11-20' };
      const none = runway(plan({ target, recurring: [now] }), '2026-11-10');
      expect(none.target).toMatchObject({ status: 'short', sustainable: 0 });
    });
    it('shares what a cost before the first payday leaves among the paydays', () => {
      const target = { date: '2027-02-15', floor: 100_000, label: 'T' };
      const yearly = { accountId: 'sav', unit: 'year' } as const;
      const after = (cost: number, income: number) =>
        runway(
          plan({
            target,
            recurring: [
              rec({ ...yearly, amount: cost, startOn: '2026-11-20' }),
              rec({ ...yearly, amount: income, startOn: '2026-11-25', kind: 'income' }),
            ],
          }),
          '2026-11-10',
        ).target;
      expect(after(600_000, 300_000)).toMatchObject({ status: 'reaches', sustainable: 200_000 });
      // A cost that leaves exactly the floor is met.
      expect(after(900_000, 600_000)).toMatchObject({ status: 'reaches', sustainable: 200_000 });
      // One cent more is not, and money that comes in afterwards does not pay it.
      expect(after(900_001, 600_001)).toMatchObject({ status: 'short', sustainable: 0 });
    });
    it('names a salary that never runs out before the date, and nothing larger does', () => {
      // A small generator, so the plans differ and every run sees the same ones.
      let seed = 7;
      const next = (n: number) => (seed = (seed * 48_271) % 2_147_483_647) % n;
      let named = 0;
      for (let i = 0; i < 300; i++) {
        const flows = Array.from({ length: 1 + next(4) }, () =>
          rec({
            kind: next(2) ? 'income' : 'expense',
            amount: 1 + next(900_000),
            accountId: 'sav',
            every: 1 + next(3),
            unit: next(3) ? 'month' : 'year',
            startOn: `2027-${String(1 + next(9)).padStart(2, '0')}-${String(1 + next(28)).padStart(2, '0')}`,
          }),
        );
        const date = `2027-${String(6 + next(6)).padStart(2, '0')}-15`;
        const target = { date, floor: next(2) * 100_000, label: 'T' };
        const at = (amount: number) =>
          runway(plan({ target, recurring: flows }), '2026-11-10', { salary: amount });
        const most = at(1).target!.sustainable!;
        if (!most) continue;
        named++;
        const good = at(most);
        expect(good.target!.status).toBe('reaches');
        expect(good.runOut === null || good.runOut > date).toBe(true);
        const over = at(most + 1);
        expect(over.target!.status).toBe('short');
        expect(over.runOut! <= date).toBe(true);
      }
      expect(named).toBeGreaterThan(200);
    });
    it('counts the payday on the target date itself as one short', () => {
      const r = runway(
        plan({ target: { date: '2027-05-01', floor: 0, label: 'T' } }),
        '2026-11-10',
      );
      expect(r.runOut).toBe('2027-05-01');
      expect(r.target).toMatchObject({
        periods: 6,
        balanceAt: -200_000,
        status: 'short',
        surplus: -200_000,
        sustainable: 166_666,
        periodsShort: 1,
      });
    });
  });
});

describe('runway without a salary, at the edges', () => {
  /** An account holding `start` today, after one full month in which `burn` more went out. */
  const pace = (start: number, burn: number, p: Partial<LedgerData> = {}) =>
    data({
      accounts: [{ ...spending, opening: start + burn }],
      txns: [txn({ date: '2026-10-05', amount: burn })],
      ...p,
    });
  const month = (date: string, delta: number) => ({
    date,
    delta,
    kind: 'burn',
    label: 'Average month',
  });

  it('has nothing at all to say without accounts', () => {
    expect(runway(data(), '2026-11-10')).toEqual({
      mode: 'none',
      start: 0,
      missing: [],
      monthly: 0,
      floor: 0,
      events: [],
      points: [],
      lastFull: null,
      runOut: null,
      periods: 0,
      lasts: false,
      needs: null,
      target: null,
      horizon: '2026-11-10',
    });
  });

  it('claims nothing, in full, when there is no money and nothing going out', () => {
    const d = data({
      accounts: [{ ...savings, opening: 0 }, spending],
      target: { date: '2028-07-01', floor: 0, label: 'Back to work' },
    });
    expect(runway(d, '2026-11-10')).toEqual({
      mode: 'average',
      start: 0,
      missing: [],
      monthly: 0,
      floor: 0,
      events: [],
      points: [],
      lastFull: null,
      runOut: null,
      periods: 0,
      lasts: false,
      needs: 'savings',
      target: null,
      horizon: '2028-11-10',
    });
  });

  it('finds the first entry wherever it sits in the list', () => {
    const d = data({
      accounts: [spending],
      txns: [
        txn({ date: '2026-10-10', amount: 300_000 }),
        txn({ date: '2026-08-05', amount: 300_000 }),
        txn({ date: '2026-09-10', amount: 300_000 }),
        txn({ date: '2026-10-15', amount: 60_000, kind: 'income' }),
      ],
    });
    expect(averageBurn(d, '2026-11-10')).toEqual({ burn: 280_000, months: 3 });
  });
  it('counts a first month that began in its first week, and not one that began later', () => {
    const from = (first: string) =>
      data({
        accounts: [spending],
        txns: [
          txn({ date: first, amount: 60_000 }),
          txn({ date: '2026-09-10', amount: 300_000 }),
          txn({ date: '2026-10-31', amount: 300_000 }),
        ],
      });
    expect(averageBurn(from('2026-08-07'), '2026-11-10')).toEqual({ burn: 220_000, months: 3 });
    expect(averageBurn(from('2026-08-08'), '2026-11-10')).toEqual({ burn: 300_000, months: 2 });
  });

  it('walks the average month down to nothing, month by month', () => {
    const r = runway(pace(1_000_000, 280_000), '2026-11-10');
    expect(r).toMatchObject({
      mode: 'average',
      start: 1_000_000,
      monthly: 280_000,
      periods: 3,
      lastFull: '2027-02-01',
      runOut: '2027-03-01',
      lasts: false,
      horizon: '2027-11-10',
    });
    expect(r.events).toEqual([
      month('2026-12-01', -280_000),
      month('2027-01-01', -280_000),
      month('2027-02-01', -280_000),
      month('2027-03-01', -160_000),
    ]);
    expect(r.points).toEqual([
      { date: '2026-11-10', balance: 1_000_000 },
      { date: '2026-12-01', balance: 720_000 },
      { date: '2027-01-01', balance: 440_000 },
      { date: '2027-02-01', balance: 160_000 },
      { date: '2027-03-01', balance: 0 },
      { date: '2027-11-10', balance: 0 },
    ]);
  });

  it('runs out in the month after one that ends on exactly nothing', () => {
    const r = runway(pace(600_000, 300_000), '2026-11-10');
    expect(r).toMatchObject({
      periods: 2,
      lastFull: '2027-01-01',
      runOut: '2027-02-01',
      lasts: false,
    });
    expect(r.events).toEqual([month('2026-12-01', -300_000), month('2027-01-01', -300_000)]);
    expect(r.points).toEqual([
      { date: '2026-11-10', balance: 600_000 },
      { date: '2026-12-01', balance: 300_000 },
      { date: '2027-01-01', balance: 0 },
      { date: '2027-11-10', balance: 0 },
    ]);
  });
  it('looks ten years ahead and no further', () => {
    // 120 months of 10.00: the money ends with the tenth year, and no month inside it goes unpaid.
    expect(runway(pace(120_000, 1_000), '2026-11-10')).toMatchObject({
      periods: 120,
      runOut: null,
      lasts: true,
    });
    // One month less, from the first of the month: the month that cannot be paid is the last one
    // looked at.
    expect(runway(pace(119_000, 1_000), '2026-11-01')).toMatchObject({
      periods: 119,
      lastFull: '2036-10-01',
      runOut: '2036-11-01',
      lasts: false,
    });
  });
  it('draws two years of a pace that lasts, ending on the horizon', () => {
    const r = runway(pace(10_000_000, 1_000), '2026-11-01');
    expect(r).toMatchObject({ periods: 120, runOut: null, lasts: true, horizon: '2028-11-01' });
    expect(r.events).toHaveLength(24);
    expect(r.events[23]).toEqual(month('2028-11-01', -1_000));
    expect(r.points).toHaveLength(25);
    expect(r.points[24]).toEqual({ date: '2028-11-01', balance: 10_000_000 - 24_000 });
  });

  it('stops at the floor, and keeps the month it was first crossed', () => {
    const d = pace(1_000_000, 280_000, {
      target: { date: '2027-06-01', floor: 300_000, label: 'T' },
    });
    const r = runway(d, '2026-11-10');
    expect(r).toMatchObject({ periods: 2, lastFull: '2027-01-01', runOut: '2027-02-01' });
    expect(r.target).toEqual({
      date: '2027-06-01',
      label: 'T',
      floor: 300_000,
      balanceAt: 1_000_000 - 7 * 280_000,
      periods: 7,
      status: 'short',
      surplus: -1_260_000,
      sustainable: 100_000,
      periodsShort: 5,
    });
  });
  it('reaches a target it meets to the cent', () => {
    const d = pace(1_000_000, 280_000, {
      target: { date: '2027-01-15', floor: 440_000, label: 'T' },
    });
    expect(runway(d, '2026-11-10').target).toMatchObject({
      periods: 2,
      balanceAt: 440_000,
      status: 'reaches',
      surplus: 0,
      sustainable: 280_000,
      periodsShort: 0,
    });
  });
  it('has no largest monthly amount to name before the next month starts', () => {
    const d = pace(1_000_000, 280_000, { target: { date: '2026-11-20', floor: 0, label: 'T' } });
    expect(runway(d, '2026-11-10').target).toMatchObject({
      periods: 0,
      balanceAt: 1_000_000,
      status: 'reaches',
      sustainable: null,
    });
  });
  it('counts the months short of a target, the one on the date included', () => {
    const far = pace(160_000, 280_000, { target: { date: '2027-05-01', floor: 0, label: 'T' } });
    expect(runway(far, '2026-11-10').target).toMatchObject({ periods: 6, periodsShort: 6 });
    const near = pace(160_000, 280_000, { target: { date: '2026-12-01', floor: 0, label: 'T' } });
    expect(runway(near, '2026-11-10')).toMatchObject({
      runOut: '2026-12-01',
      target: { periods: 1, periodsShort: 1 },
    });
  });

  it('projects nothing when as much comes in as goes out, or more', () => {
    const accounts = [
      { ...savings, opening: 0 },
      { ...spending, opening: 100_000 },
    ];
    const more = data({
      accounts,
      txns: [txn({ date: '2026-10-05', amount: 50_000, kind: 'income' })],
      target: { date: '2027-03-01', floor: 0, label: 'T' },
    });
    const r = runway(more, '2026-11-10');
    expect(r).toMatchObject({ monthly: 0, periods: 0, lastFull: null, runOut: null, lasts: true });
    expect(r.events).toEqual([]);
    expect(r.target).toMatchObject({ periods: 4, balanceAt: 150_000, periodsShort: 0 });

    const even = data({
      accounts,
      txns: [
        txn({ date: '2026-10-05', amount: 50_000, kind: 'income' }),
        txn({ date: '2026-10-12', amount: 50_000 }),
      ],
    });
    expect(runway(even, '2026-11-10')).toMatchObject({ monthly: 0, periods: 0, lasts: true });
  });
  it('runs out next month when the money is already gone', () => {
    const r = runway(pace(-100_000, 100_000), '2026-11-10');
    expect(r).toMatchObject({ needs: null, periods: 0, runOut: '2026-12-01', lasts: false });
  });
});
