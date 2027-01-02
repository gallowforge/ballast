import { describe, expect, it } from 'vitest';
import { balance, balances, netWorth, sortedTxns } from '../ledger';
import {
  addAccount,
  addCategory,
  addRecurring,
  addTxn,
  addTxns,
  catchUp,
  categorizeTxns,
  completeTxn,
  deleteAccount,
  deleteCategory,
  deleteTxns,
  dismiss,
  learnRule,
  payRecurring,
  removeBudget,
  removeRate,
  removeRecurring,
  removeRule,
  setBudget,
  setRate,
  setSalary,
  setSettings,
  setTarget,
  updateAccount,
  updateCategory,
  updateRecurring,
  updateTxn,
} from '../store/ops';
import { sanitize } from '../backup';
import { MAX_AMOUNT } from '../money/money';
import type { LedgerData } from '../model';
import { data, rec, savings, spending, txn, wallet } from './fixtures';

const base = () =>
  data({
    accounts: [savings, spending, wallet],
    rates: { EUR: { rate: '1.1', on: '2026-11-01' } },
  });

describe('transactions', () => {
  it('fills in the base value from the account currency', () => {
    const d = addTxn({
      date: '2026-11-02',
      kind: 'income',
      accountId: 'eur',
      amount: 10_000,
      payee: 'Client',
      source: 'manual',
    })(base());
    expect(d.txns[0]).toMatchObject({ amount: 10_000, base: 11_000 });
  });
  it('converts what a transfer receives in another currency', () => {
    const t = completeTxn(base(), {
      date: '2026-11-02',
      kind: 'transfer',
      accountId: 'eur',
      toAccountId: 'sav',
      amount: 10_000,
      payee: 'Move',
      source: 'manual',
      categoryId: 'x',
    });
    expect(t.toAmount).toBe(11_000);
    expect(t.categoryId).toBeUndefined();
  });
  it('updates, recomputing the base when the amount changes', () => {
    let d = addTxn({
      id: 'x',
      date: '2026-11-02',
      kind: 'expense',
      accountId: 'eur',
      amount: 1_000,
      payee: 'A',
      source: 'manual',
    })(base());
    d = updateTxn('x', { amount: 2_000, payee: 'B' })(d);
    expect(d.txns[0]).toMatchObject({ id: 'x', amount: 2_000, base: 2_200, payee: 'B' });
    d = updateTxn('x', { note: 'n' })(d);
    expect(d.txns[0]!.base).toBe(2_200);
  });
  it('keeps the recorded value when only the words are edited, whatever the rate is now', () => {
    const before = addTxn({
      id: 'x',
      date: '2026-11-02',
      kind: 'expense',
      accountId: 'eur',
      amount: 10_000,
      payee: 'Museum',
      source: 'manual',
    })(base());
    const now = setRate('EUR', '1.25', '2026-11-20')(before);
    // The sheet sends every field of the form, changed or not.
    const form = { amount: 10_000, accountId: 'eur', kind: 'expense' as const };
    expect(updateTxn('x', { ...form, payee: 'City museum' })(now).txns[0]).toMatchObject({
      base: 11_000,
      payee: 'City museum',
    });
    expect(updateTxn('x', { ...form, amount: 20_000 })(now).txns[0]!.base).toBe(25_000);
    expect(updateTxn('x', { ...form, accountId: 'cur' })(now).txns[0]!.base).toBe(10_000);
    expect(updateTxn('x', { ...form, base: 9_000 })(now).txns[0]!.base).toBe(9_000);
  });
  it('keeps what a transfer brought in until the money or the accounts change', () => {
    const before = addTxn({
      id: 'x',
      date: '2026-11-02',
      kind: 'transfer',
      accountId: 'cur',
      toAccountId: 'eur',
      amount: 11_000,
      payee: 'Trip',
      source: 'manual',
    })(base());
    expect(before.txns[0]!.toAmount).toBe(10_000);
    const now = setRate('EUR', '1.25', '2026-11-20')(before);
    const form = {
      amount: 11_000,
      accountId: 'cur',
      toAccountId: 'eur',
      kind: 'transfer' as const,
    };
    expect(updateTxn('x', { ...form, payee: 'Holiday' })(now).txns[0]!.toAmount).toBe(10_000);
    expect(updateTxn('x', { ...form, amount: 12_500 })(now).txns[0]!.toAmount).toBe(10_000);
    expect(updateTxn('x', { ...form, toAccountId: 'sav' })(now).txns[0]!.toAmount).toBe(11_000);
    expect(
      updateTxn('x', { ...form, kind: 'expense', toAccountId: undefined })(now).txns[0]!.toAmount,
    ).toBeUndefined();
  });
  it('changes one transaction and leaves the others, or none when there is no such one', () => {
    const d = data({
      accounts: [savings, spending],
      txns: [
        txn({ id: 'a', date: '2026-11-02', amount: 100 }),
        txn({ id: 'b', date: '2026-11-02', amount: 200 }),
      ],
    });
    const values = (x: typeof d) => x.txns.map((t) => [t.id, t.amount, t.base]);
    expect(values(updateTxn('a', { amount: 150 })(d))).toEqual([
      ['a', 150, 150],
      ['b', 200, 200],
    ]);
    expect(updateTxn('missing', { amount: 1 })(d).txns).toEqual(d.txns);
  });
  it('deletes and recategorises in bulk', () => {
    let d = addTxns([
      {
        id: 'a',
        date: '2026-11-02',
        kind: 'expense',
        accountId: 'cur',
        amount: 1,
        payee: 'A',
        source: 'manual',
      },
      {
        id: 'b',
        date: '2026-11-02',
        kind: 'expense',
        accountId: 'cur',
        amount: 1,
        payee: 'B',
        source: 'manual',
      },
      {
        id: 'c',
        date: '2026-11-02',
        kind: 'transfer',
        accountId: 'cur',
        toAccountId: 'sav',
        amount: 1,
        payee: 'C',
        source: 'manual',
      },
    ])(base());
    d = categorizeTxns(['a', 'c'], 'coffee')(d);
    expect(d.txns.map((t) => t.categoryId)).toEqual(['coffee', undefined, undefined]);
    expect(deleteTxns(['a', 'b'])(d).txns.map((t) => t.id)).toEqual(['c']);
  });
});

describe('a currency without a rate yet', () => {
  const unrated = () => data({ accounts: [savings, spending, wallet] });
  const spend = { date: '2026-11-02', accountId: 'eur', payee: 'A', source: 'manual' as const };
  const all = (d: ReturnType<typeof data>) => d.txns.map((t) => [t.amount, t.toAmount, t.base]);

  it('counts for nothing in the main currency, and is filled in by the first rate', () => {
    let d = addTxns([
      { ...spend, kind: 'expense', amount: 10_000 },
      { ...spend, kind: 'transfer', toAccountId: 'sav', amount: 2_000 },
      { ...spend, kind: 'transfer', accountId: 'sav', toAccountId: 'eur', amount: 1_100 },
      { ...spend, kind: 'expense', accountId: 'cur', amount: 500 },
    ])(unrated());
    expect(all(d)).toEqual([
      [10_000, undefined, 0],
      [2_000, 0, 0],
      [1_100, 0, 1_100],
      [500, undefined, 500],
    ]);
    d = setRate('GBP', '1.3', '2026-11-03')(d);
    expect(d.txns[0]!.base).toBe(0);
    d = setRate('EUR', '1.1', '2026-11-03')(d);
    const filled = [
      [10_000, undefined, 11_000],
      [2_000, 2_200, 2_200],
      [1_100, 1_000, 1_100],
      [500, undefined, 500],
    ];
    expect(all(d)).toEqual(filled);
    // A later rate changes nothing that has a value.
    expect(all(setRate('EUR', '1.5', '2026-12-03')(d))).toEqual(filled);
  });
  it('repairs the bare figures an earlier version stored', () => {
    const d = {
      ...unrated(),
      txns: [
        txn({ date: '2026-11-02', accountId: 'eur', amount: 10_000, base: 10_000 }),
        txn({
          date: '2026-11-02',
          kind: 'transfer',
          accountId: 'cur',
          toAccountId: 'eur',
          amount: 1_100,
          toAmount: 1_100,
        }),
      ],
    };
    expect(all(setRate('EUR', '1.1', '2026-11-03')(d))).toEqual([
      [10_000, undefined, 11_000],
      [1_100, 1_000, 1_100],
    ]);
  });
  it('waits with a salary until both sides can be worked out', () => {
    const d = {
      ...unrated(),
      salary: {
        active: true,
        amount: 11_000,
        fromAccountId: 'sav',
        toAccountId: 'eur',
        autoPost: true,
        startedOn: '2026-11-01',
      },
    };
    const waiting = catchUp(d, '2026-11-08');
    expect(waiting).toMatchObject({ posted: 0, data: { salary: d.salary } });
    const paid = catchUp(setRate('EUR', '1.1', '2026-11-08')(waiting.data), '2026-11-08');
    expect(paid.data.txns[0]).toMatchObject({ amount: 11_000, toAmount: 10_000 });
  });
});

describe('balances', () => {
  it('adds opening, income, spending and transfers per account', () => {
    const d = {
      ...base(),
      txns: [
        txn({
          date: '2026-11-01',
          amount: 200_000,
          kind: 'transfer',
          accountId: 'sav',
          toAccountId: 'cur',
        }),
        txn({ date: '2026-11-02', amount: 5_000 }),
        txn({ date: '2026-11-03', amount: 10_000, kind: 'income', accountId: 'eur', base: 11_000 }),
      ],
    };
    expect(Object.fromEntries(balances(d))).toEqual({ sav: 2_800_000, cur: 195_000, eur: 10_000 });
    expect(balance(d, 'cur', '2026-11-01')).toBe(200_000);
    expect(netWorth(d)).toEqual({ total: 2_800_000 + 195_000 + 11_000, missing: [] });
  });
});

describe('an amount that passes the limit once it is converted', () => {
  const d = data({
    accounts: [
      spending,
      { ...wallet, id: 'idr', currency: 'IDR' },
      { ...savings, currency: 'IDR' },
    ],
    rates: { IDR: { rate: '0.00005', on: '2026-11-01' } },
  });
  const limit = MAX_AMOUNT / 20_000; // in cents: what makes a hundred billion rupiah

  it('is kept up to the limit, and counts for nothing above it', () => {
    const move = { date: '2026-11-02', kind: 'transfer', accountId: 'cur', payee: 'A' } as const;
    const after = (amount: number) =>
      addTxn({ ...move, toAccountId: 'idr', amount, source: 'manual' })(d).txns[0];
    expect(after(limit)).toMatchObject({ amount: limit, toAmount: MAX_AMOUNT });
    expect(after(limit + 1)).toMatchObject({ amount: limit + 1, toAmount: 0 });
  });

  it('is never written in a form the next start would drop', () => {
    const big = limit + 1;
    const rich: LedgerData = {
      ...d,
      salary: {
        active: true,
        amount: big,
        fromAccountId: 'sav',
        toAccountId: 'cur',
        autoPost: true,
        startedOn: '2026-11-01',
      },
    };
    const paid = catchUp(rich, '2026-11-08');
    expect(paid.posted).toBe(1);
    const s = sanitize(JSON.parse(JSON.stringify(paid.data)));
    expect(s.dropped).toBe(0);
    expect(s.data.txns).toEqual(JSON.parse(JSON.stringify(paid.data.txns)));
  });
});

describe('the order of a list', () => {
  it('is newest day first, and newest entry first within a day, whatever order they are in', () => {
    const list = [
      txn({ id: 'a', date: '2026-11-02', amount: 1, createdAt: 1 }),
      txn({ id: 'b', date: '2026-11-03', amount: 1, createdAt: 2 }),
      txn({ id: 'c', date: '2026-11-02', amount: 1, createdAt: 3 }),
      txn({ id: 'd', date: '2026-10-31', amount: 1, createdAt: 9 }),
    ];
    for (const given of [list, [...list].reverse()])
      expect(sortedTxns(given).map((t) => t.id)).toEqual(['b', 'c', 'a', 'd']);
    expect(list.map((t) => t.id)).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('accounts, categories and plans', () => {
  it('adds, updates and deletes an account with everything in it', () => {
    let d = addAccount({
      id: 'new',
      name: 'Cash',
      role: 'other',
      currency: 'USD',
      opening: 0,
      openedOn: '2026-11-01',
    })(base());
    d = updateAccount('new', { name: 'Wallet cash' })(d);
    d = addTxn({
      date: '2026-11-02',
      kind: 'expense',
      accountId: 'new',
      amount: 1,
      payee: 'x',
      source: 'manual',
    })(d);
    d = setSalary({
      active: true,
      amount: 1,
      fromAccountId: 'new',
      toAccountId: 'cur',
      autoPost: true,
      startedOn: '2026-11-01',
    })(d);
    expect(d.accounts.find((a) => a.id === 'new')!.name).toBe('Wallet cash');
    const gone = deleteAccount('new')(d);
    expect(gone.accounts.some((a) => a.id === 'new')).toBe(false);
    expect(gone.txns).toHaveLength(0);
    expect(gone.salary).toBeNull();
  });
  it('deletes with an account what belongs to it, and nothing else', () => {
    const d = data({
      accounts: [savings, spending, wallet],
      txns: [
        txn({ id: 'a', date: '2026-11-02', amount: 100 }),
        txn({ id: 'b', date: '2026-11-02', amount: 200, accountId: 'sav' }),
        txn({ id: 'c', date: '2026-11-02', amount: 300, accountId: 'eur' }),
        txn({
          id: 'd',
          date: '2026-11-02',
          kind: 'transfer',
          amount: 400,
          accountId: 'cur',
          toAccountId: 'eur',
        }),
      ],
      recurring: [rec({ amount: 5, startOn: '2026-11-01', accountId: 'eur' })],
      imports: [
        {
          id: 'i',
          at: 1,
          kind: 'csv',
          profile: 'generic',
          fileName: 'eur.csv',
          accountId: 'eur',
          count: 1,
          skipped: 0,
          from: '2026-11-01',
          to: '2026-11-30',
        },
      ],
      salary: {
        active: true,
        amount: 1,
        fromAccountId: 'eur',
        toAccountId: 'cur',
        autoPost: true,
        startedOn: '2026-11-01',
      },
    });
    const left = deleteAccount('eur')(d);
    expect(left.accounts.map((a) => a.id)).toEqual(['sav', 'cur']);
    expect(left.txns.map((t) => t.id)).toEqual(['a', 'b']);
    expect([left.recurring, left.imports, left.salary]).toEqual([[], [], null]);
    const other = deleteAccount('sav')(d);
    expect(other.recurring).toHaveLength(1);
    expect(other.imports).toHaveLength(1);
    expect(other.salary).toEqual(d.salary);
  });
  it('deletes the rules of a category and leaves what used it without one', () => {
    const d = data({
      accounts: [savings, spending],
      txns: [txn({ id: 'a', date: '2026-11-02', amount: 100, categoryId: 'coffee' })],
      recurring: [rec({ amount: 5, startOn: '2026-11-01', categoryId: 'coffee' })],
      rules: [
        { id: 'r1', match: 'HARBOUR', categoryId: 'coffee', createdAt: 0 },
        { id: 'r2', match: 'KESTREL', categoryId: 'shopping', createdAt: 0 },
      ],
    });
    const left = deleteCategory('coffee')(d);
    expect(left.rules.map((r) => r.id)).toEqual(['r2']);
    expect(left.recurring[0]!.categoryId).toBeUndefined();
    expect(left.txns[0]!.categoryId).toBeUndefined();
  });
  it('deletes a category, moving its transactions', () => {
    let d = addCategory({ id: 'snacks', name: 'Snacks', kind: 'expense', hue: 40, icon: 'cookie' })(
      base(),
    );
    d = updateCategory('snacks', { name: 'Snacks & treats' })(d);
    d = addTxn({
      date: '2026-11-02',
      kind: 'expense',
      accountId: 'cur',
      amount: 1,
      payee: 'x',
      categoryId: 'snacks',
      source: 'manual',
    })(d);
    d = setBudget('snacks', 5_000, false, '2026-11-08')(d);
    d = deleteCategory('snacks', 'other')(d);
    expect(d.txns[0]!.categoryId).toBe('other');
    expect(d.budgets).toHaveLength(0);
  });
  it('sets budgets, keeping when they started', () => {
    let d = setBudget('coffee', 10_000, false, '2026-11-08')(base());
    expect(d.budgets[0]).toEqual({
      categoryId: 'coffee',
      amount: 10_000,
      rollover: false,
      since: '2026-11-01',
    });
    d = setBudget('coffee', 12_000, true, '2026-12-08')(d);
    expect(d.budgets[0]).toEqual({
      categoryId: 'coffee',
      amount: 12_000,
      rollover: true,
      since: '2026-11-01',
    });
    expect(removeBudget('coffee')(d).budgets).toHaveLength(0);
  });
  it('manages recurring items, rates, settings, targets and dismissals', () => {
    let d = addRecurring({
      id: 'r',
      name: 'Gym',
      kind: 'expense',
      amount: 1,
      accountId: 'cur',
      every: 1,
      unit: 'month',
      startOn: '2026-11-01',
      autoPost: false,
    })(base());
    d = updateRecurring('r', { amount: 2 })(d);
    expect(d.recurring[0]!.amount).toBe(2);
    expect(removeRecurring('r')(d).recurring).toHaveLength(0);
    d = setRate('EUR', '0.33', '2026-11-08')(d);
    expect(d.rates.EUR).toEqual({ rate: '0.33', on: '2026-11-08' });
    expect(removeRate('EUR')(d).rates.EUR).toBeUndefined();
    expect(setSettings({ cycleDay: 25 })(d).settings.cycleDay).toBe(25);
    expect(setTarget({ date: '2028-06-01', floor: 0, label: 'Goal' })(d).target!.label).toBe(
      'Goal',
    );
    expect(dismiss('x')(dismiss('x')(d)).dismissed).toEqual(['x']);
  });
  it('pays a manual recurring item', () => {
    let d = {
      ...base(),
      recurring: [rec({ id: 'r', amount: 7_000, startOn: '2026-11-05', categoryId: 'bills' })],
    };
    d = payRecurring(d, 'r', '2026-11-05')(d);
    expect(d.txns[0]).toMatchObject({ amount: 7_000, recurringId: 'r', categoryId: 'bills' });
    expect(d.recurring[0]!.lastPostedOn).toBe('2026-11-05');
    expect(payRecurring(d, 'missing', '2026-11-05')(d)).toBe(d);
  });
});

describe('learning from a correction', () => {
  it('remembers the merchant and sorts the others like it', () => {
    let d = {
      ...base(),
      txns: [
        txn({ id: 'a', date: '2026-11-01', amount: 1, payee: 'Blue Door Bakery' }),
        txn({ id: 'b', date: '2026-11-03', amount: 2, payee: 'BLUE DOOR BAKERY NL' }),
        txn({ id: 'c', date: '2026-11-03', amount: 2, payee: 'Other' }),
      ],
    };
    const { op, others } = learnRule(d, 'POS BLUE DOOR BAKERY', 'eating-out', 'Blue Door');
    expect(others).toBe(2);
    d = op(d);
    expect(d.rules[0]).toMatchObject({
      match: 'BLUE DOOR',
      categoryId: 'eating-out',
      payee: 'Blue Door',
    });
    expect(d.txns.map((t) => t.categoryId)).toEqual(['eating-out', 'eating-out', undefined]);
    expect(removeRule(d.rules[0]!.id)(d).rules).toHaveLength(0);
    expect(learnRule(d, '1234', 'other').others).toBe(0);
  });
  it('sorts only the same merchant, not every name that holds its letters', () => {
    const d = {
      ...base(),
      txns: [
        txn({ id: 'a', date: '2026-11-01', amount: 1, payee: 'EE' }),
        txn({ id: 'b', date: '2026-11-03', amount: 2, payee: 'Harbour Coffee' }),
        txn({ id: 'c', date: '2026-11-03', amount: 2, payee: 'O2' }),
      ],
    };
    const { op, others } = learnRule(d, 'EE', 'bills');
    expect(others).toBe(1);
    expect(op(d).txns.map((t) => t.categoryId)).toEqual(['bills', undefined, undefined]);
    expect(learnRule(d, 'O2', 'bills')).toMatchObject({ others: 0, fresh: false });
  });
  it('counts what is left to sort, and knows what it has learned', () => {
    let d = {
      ...base(),
      txns: [
        txn({ id: 'a', date: '2026-11-01', amount: 1, payee: 'Blue Door Bakery' }),
        txn({ id: 'b', date: '2026-11-03', amount: 2, payee: 'Blue Door Bakery' }),
      ],
    };
    d = updateTxn('a', { categoryId: 'eating-out' })(d);
    expect(learnRule(d, 'BLUE DOOR BAKERY', 'eating-out')).toMatchObject({
      others: 1,
      fresh: true,
    });
    d = updateTxn('b', { categoryId: 'eating-out' })(d);
    const last = learnRule(d, 'BLUE DOOR BAKERY', 'eating-out');
    expect(last).toMatchObject({ others: 0, fresh: true });
    d = last.op(d);
    expect(learnRule(d, 'BLUE DOOR BAKERY', 'eating-out').fresh).toBe(false);
    expect(learnRule(d, 'BLUE DOOR BAKERY', 'groceries').fresh).toBe(true);
    expect(learnRule(d, '1234', 'other').fresh).toBe(false);
  });
});

describe('catching up', () => {
  it('posts the salary and automatic bills that fell due, once', () => {
    const d = {
      ...base(),
      salary: {
        active: true,
        amount: 200_000,
        fromAccountId: 'sav',
        toAccountId: 'cur',
        autoPost: true,
        startedOn: '2026-10-01',
      },
      recurring: [
        rec({
          id: 'gym',
          amount: 18_000,
          startOn: '2026-10-03',
          autoPost: true,
          categoryId: 'health',
        }),
        rec({ id: 'manual', amount: 1, startOn: '2026-10-03' }),
      ],
    };
    const first = catchUp(d, '2026-11-08');
    expect(first.posted).toBe(4);
    expect(first.data.salary!.lastPostedOn).toBe('2026-11-01');
    expect(first.data.recurring[0]!.lastPostedOn).toBe('2026-11-03');
    expect(first.data.txns.filter((t) => t.source === 'salary')).toHaveLength(2);
    expect(balance(first.data, 'cur')).toBe(400_000 - 36_000);
    const second = catchUp(first.data, '2026-11-08');
    expect(second.posted).toBe(0);
    expect(second.data).toBe(first.data);
  });
  it('pays a salary into a euro account at the current rate', () => {
    const d = {
      ...base(),
      salary: {
        active: true,
        amount: 11_000,
        fromAccountId: 'sav',
        toAccountId: 'eur',
        autoPost: true,
        startedOn: '2026-11-01',
      },
    };
    const t = catchUp(d, '2026-11-08').data.txns[0]!;
    expect(t).toMatchObject({ kind: 'transfer', amount: 11_000, toAmount: 10_000 });
  });
  it.each([
    ['1.1', 11_000, 10_000],
    ['1.07', 100_000, 93_458],
  ])('pays a salary from euro savings at %s: %i dollars take %i euros', (rate, amount, taken) => {
    const d = data({
      accounts: [{ ...savings, currency: 'EUR', opening: 5_000_000 }, spending],
      rates: { EUR: { rate, on: '2026-11-01' } },
      salary: {
        active: true,
        amount,
        fromAccountId: 'sav',
        toAccountId: 'cur',
        autoPost: true,
        startedOn: '2026-11-01',
      },
    });
    const after = catchUp(d, '2026-11-08').data;
    expect(after.txns).toHaveLength(1);
    expect(after.txns[0]).toMatchObject({ amount: taken, toAmount: amount, base: amount });
    expect(balance(after, 'sav')).toBe(5_000_000 - taken);
    expect(balance(after, 'cur')).toBe(amount);
  });
});
