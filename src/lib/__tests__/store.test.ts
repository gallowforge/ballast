import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  backupJSON,
  backupFileName,
  mergeData,
  parseBackup,
  sanitize,
  transactionsCSV,
} from '../backup';
import { cycleSummary } from '../calc/cycle';
import { emptyData } from '../defaults';
import { parseCSV } from '../import/csv';
import { addTxn, deleteTxns, setSettings } from '../store/ops';
import { memoryPersistence } from '../store/persist';
import * as store from '../store/store';
import type { Recurring } from '../model';
import { MAX_AMOUNT } from '../money/money';
import { data, rec, savings, spending, txn, wallet } from './fixtures';

// A test may end with writes still queued. They are let through before the store is reset, so
// none of them lands in the next test's storage.
beforeEach(async () => {
  await store.flush();
  store.__reset();
});
afterEach(() => vi.unstubAllGlobals());

describe('the store', () => {
  it('starts empty, then loads what was saved', async () => {
    const saved = data({
      accounts: [spending],
      settings: { ...emptyData().settings, name: 'Sam' },
    });
    await store.start(memoryPersistence(saved), () => '2026-11-08');
    expect(store.isReady()).toBe(true);
    expect(store.getState().settings.name).toBe('Sam');
  });

  it('posts what fell due while it was closed, and saves that', async () => {
    const p = memoryPersistence(
      data({
        accounts: [savings, spending],
        salary: {
          active: true,
          amount: 100_000,
          fromAccountId: 'sav',
          toAccountId: 'cur',
          autoPost: true,
          startedOn: '2026-11-01',
        },
      }),
    );
    await store.start(p, () => '2026-11-08');
    expect(store.getState().txns).toHaveLength(1);
    expect(((await p.load()) as { txns: unknown[] }).txns).toHaveLength(1);
  });

  it('applies changes, notifies, saves, and undoes', async () => {
    const p = memoryPersistence();
    await store.start(p, () => '2026-11-08');
    let calls = 0;
    const off = store.subscribe(() => calls++);
    store.apply(setSettings({ name: 'Alex' }), 'Rename');
    await store.flush();
    expect(calls).toBe(1);
    expect(((await p.load()) as { settings: { name: string } }).settings.name).toBe('Alex');
    expect(store.canUndo()).toBe('Rename');
    expect(store.undo()).toBe(true);
    expect(store.getState().settings.name).toBe('');
    expect(store.undo()).toBe(false);
    off();
  });

  it('starts a first visit in the currency the browser languages suggest', async () => {
    vi.stubGlobal('navigator', { languages: ['de-AT', 'en'], language: 'de-AT' });
    await store.start(memoryPersistence(), () => '2026-11-08');
    expect(store.getState().settings.base).toBe('EUR');
    await store.wipe();
    expect(store.getState().settings.base).toBe('EUR');
  });

  it('keeps the saved currency over the browser languages', async () => {
    vi.stubGlobal('navigator', { languages: ['ja-JP'], language: 'ja-JP' });
    const saved = data({ accounts: [spending], settings: { ...emptyData('GBP').settings } });
    await store.start(memoryPersistence(saved), () => '2026-11-08');
    expect(store.getState().settings.base).toBe('GBP');
  });

  it('ignores changes that change nothing', async () => {
    await store.start(memoryPersistence(), () => '2026-11-08');
    const before = store.getState();
    expect(store.apply((d) => d, 'Nothing')).toBe(before);
    expect(store.canUndo()).toBeNull();
  });

  it('keeps at most twenty undo steps', async () => {
    await store.start(memoryPersistence(), () => '2026-11-08');
    for (let i = 0; i < 25; i++) store.apply(setSettings({ name: `n${i}` }), `step ${i}`);
    let n = 0;
    while (store.undo()) n++;
    expect(n).toBe(20);
  });

  it('undoes the change a message names only while nothing newer has come after it', async () => {
    const two = data({
      accounts: [spending],
      txns: [
        txn({ id: 'A', date: '2026-11-01', amount: 1 }),
        txn({ id: 'B', date: '2026-11-01', amount: 2 }),
      ],
    });
    const ids = () => store.getState().txns.map((t) => t.id);
    await store.start(memoryPersistence(two), () => '2026-11-08');
    store.apply(deleteTxns(['A']), 'Delete A');
    const a = store.lastChange()!;
    store.apply(deleteTxns(['B']), 'Delete B');
    const b = store.lastChange()!;
    expect(store.undo(a)).toBe(false);
    expect(ids()).toEqual([]);
    expect(store.undo(b)).toBe(true);
    expect(ids()).toEqual(['B']);
    // B is back as it was, so the deletion of A is the newest change again.
    expect(store.undo(a)).toBe(true);
    expect(ids()).toEqual(['A', 'B']);
    expect(store.undo(a)).toBe(false);
  });

  it('never throws away a change that was made without a label', async () => {
    await store.start(memoryPersistence(data({ accounts: [spending] })), () => '2026-11-08');
    store.apply(setSettings({ cycleDay: 5 }), 'Payday');
    const payday = store.lastChange()!;
    store.apply(setSettings({ name: 'New' }));
    expect(store.lastChange()).toBeNull();
    expect(store.undo(payday)).toBe(false);
    expect(store.canUndo()).toBeNull();
    expect(store.getState().settings).toMatchObject({ name: 'New', cycleDay: 5 });
  });

  it('gives a change that changed nothing no step to undo', async () => {
    await store.start(memoryPersistence(), () => '2026-11-08');
    store.apply(setSettings({ name: 'A' }), 'Name');
    store.apply((d) => d, 'Nothing');
    expect(store.lastChange()).toBeNull();
    expect(store.canUndo()).toBe('Name');
  });

  it('wipes everything', async () => {
    const p = memoryPersistence(data({ accounts: [spending] }));
    await store.start(p, () => '2026-11-08');
    await store.wipe();
    expect(store.getState().accounts).toHaveLength(0);
    expect(await p.load()).toBeUndefined();
  });

  it('starts only once', async () => {
    const p = memoryPersistence();
    const a = store.start(p, () => '2026-11-08');
    const b = store.start(p, () => '2026-11-08');
    expect(a).toBe(b);
    await a;
  });
});

describe('a database that does not answer', () => {
  const refuse = async () => {
    throw new Error('UnknownError');
  };
  beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => undefined));
  afterEach(() => vi.restoreAllMocks());

  it('is not taken for a first visit, and nothing is changed or saved', async () => {
    const save = vi.fn(async () => undefined);
    const p = { ...memoryPersistence(), load: refuse, save };
    await store.start(p, () => '2026-11-08');
    expect(store.unreadable()).toBe(true);
    expect(store.isReady()).toBe(false);
    const before = store.getState();
    expect(store.apply(setSettings({ name: 'Typed' }), 'Name')).toBe(before);
    await store.flush();
    store.flushSync();
    expect(save).not.toHaveBeenCalled();
    expect(store.canUndo()).toBeNull();
  });

  it('keeps everything on screen when a deletion fails', async () => {
    const p = memoryPersistence(data({ accounts: [spending] }));
    const { clear } = p;
    await store.start(p, () => '2026-11-08');
    store.apply(setSettings({ name: 'Sam' }), 'Name');
    p.clear = refuse;
    await expect(store.wipe()).rejects.toThrow('UnknownError');
    expect(store.getState().settings.name).toBe('Sam');
    expect(store.canUndo()).toBe('Name');
    p.clear = clear;
    await store.wipe();
    expect(store.getState().accounts).toHaveLength(0);
    expect(store.canUndo()).toBeNull();
  });
});

describe('another tab', () => {
  let tab: { onmessage: () => Promise<void> };
  beforeEach(() =>
    vi.stubGlobal(
      'BroadcastChannel',
      class {
        constructor() {
          tab = this as unknown as typeof tab;
        }
        postMessage() {}
        close() {}
      },
    ),
  );
  const named = (name: string) =>
    data({ accounts: [spending], settings: { ...emptyData().settings, name } });

  it('that saved is followed, and the steps back are forgotten', async () => {
    const p = memoryPersistence(named('Here'));
    await store.start(p, () => '2026-11-08');
    store.apply(setSettings({ cycleDay: 5 }), 'Payday');
    await store.flush();
    await p.save(named('There'), 1);
    await tab.onmessage();
    expect(store.getState().settings).toMatchObject({ name: 'There', cycleDay: 1 });
    expect(store.canUndo()).toBeNull();
    // Deleted there: nothing is left here either.
    await p.clear();
    await tab.onmessage();
    expect(store.getState().accounts).toHaveLength(0);
  });

  it('never replaces a change that is being saved, or that could not be', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const p = memoryPersistence(named('Here'));
    await store.start(p, () => '2026-11-08');
    let finish: (e?: Error) => void = () => undefined;
    p.save = () => new Promise((ok, no) => (finish = (e) => (e ? no(e) : ok())));
    store.apply(setSettings({ name: 'Typed' }), 'Name');
    await tab.onmessage();
    expect(store.getState().settings.name).toBe('Typed');
    await new Promise((r) => setTimeout(r, 0)); // let the queued write start
    finish(new Error('QuotaExceededError'));
    await store.flush();
    expect(store.failedSaves()).toBe(1);
    await tab.onmessage();
    expect(store.getState().settings.name).toBe('Typed');
    expect(store.canUndo()).toBe('Name');
    log.mockRestore();
  });

  it('whose change cannot be read leaves what is here', async () => {
    const p = memoryPersistence(named('Here'));
    await store.start(p, () => '2026-11-08');
    p.load = async () => {
      throw new Error('UnknownError');
    };
    await tab.onmessage();
    expect(store.getState().settings.name).toBe('Here');
  });
});

describe('a save that fails', () => {
  it('is counted and told to the screens until one succeeds', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const p = memoryPersistence();
    const { save } = p;
    const refuse = async () => {
      throw new Error('QuotaExceededError');
    };
    const synced: unknown[] = [];
    p.saveSync = (d) => void synced.push(d);
    await store.start(p, () => '2026-11-08');
    const seen: number[] = [];
    store.subscribe(() => seen.push(store.failedSaves()));

    p.save = refuse;
    store.apply(setSettings({ name: 'A' }));
    await store.flush();
    store.apply(setSettings({ name: 'B' }));
    await store.flush();
    expect(store.failedSaves()).toBe(2);
    expect(seen).toEqual([0, 1, 1, 2]);
    // The page closes with the change still unsaved: one more try.
    store.flushSync();
    expect(synced).toHaveLength(1);

    p.save = save;
    store.apply(setSettings({ name: 'C' }));
    await store.flush();
    expect(store.failedSaves()).toBe(0);
    expect(seen).toEqual([0, 1, 1, 2, 2, 0]);

    p.save = refuse;
    store.apply(setSettings({ name: 'D' }));
    await store.flush();
    await store.wipe();
    expect(store.failedSaves()).toBe(0);
    expect(log).toHaveBeenCalledTimes(3);
    log.mockRestore();
  });
});

describe('backups', () => {
  const full = () =>
    addTxn({
      date: '2026-11-02',
      kind: 'expense',
      accountId: 'cur',
      amount: 4_250,
      payee: 'Uber Eats',
      categoryId: 'delivery',
      source: 'manual',
      note: 'lunch, "big"',
    })(
      data({
        accounts: [savings, spending, wallet],
        rates: { EUR: { rate: '1.1', on: '2026-11-01' } },
        target: { date: '2028-06-01', floor: 500_000, label: 'Back to work' },
      }),
    );

  it('round-trips through a backup file', () => {
    const d = full();
    const back = parseBackup(backupJSON(d));
    expect(back.ok).toBe(true);
    if (back.ok) {
      expect(back.data).toEqual(d);
      expect(back.dropped).toBe(0);
      expect(back.exportedAt).toMatch(/^\d{4}-/);
    }
  });

  it('reads a backup written before the rename from Ledger', () => {
    const d = full();
    const old = JSON.parse(backupJSON(d));
    old.app = 'ledger';
    const back = parseBackup(JSON.stringify(old));
    expect(back.ok).toBe(true);
    if (back.ok) expect(back.data).toEqual(d);
  });

  it('names the file with the date', () =>
    expect(backupFileName('2026-11-08')).toBe('ballast-backup-2026-11-08.json'));

  it.each([
    ['not json', 'not valid JSON'],
    ['{"hello":1}', 'not a Ballast backup'],
    ['{"app":"ballast","format":99,"data":{}}', 'newer version'],
    ['{"app":"ballast","format":"99","data":{}}', 'not a Ballast backup'],
  ])('refuses %j', (text, msg) => {
    const r = parseBackup(text);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain(msg);
  });

  it('drops damaged records and counts them instead of failing', () => {
    const d = full();
    const raw = JSON.parse(JSON.stringify(d));
    raw.txns.push({ id: 'bad', date: '2026-02-31', amount: 5, kind: 'expense', accountId: 'cur' });
    raw.txns.push({
      id: 'float',
      date: '2026-11-01',
      amount: 1.5,
      kind: 'expense',
      accountId: 'cur',
    });
    raw.txns.push({
      id: 'orphan',
      date: '2026-11-01',
      amount: 1,
      kind: 'expense',
      accountId: 'nope',
    });
    raw.accounts.push('junk');
    raw.rates.XYZ = { rate: '1', on: '2026-11-01' };
    raw.salary = { amount: 1 };
    const s = sanitize(raw);
    expect(s.data.txns).toHaveLength(1);
    expect(s.dropped).toBe(6);
  });

  const over = MAX_AMOUNT + 1;
  const move = {
    ...txn({ id: 'move', date: '2026-11-01', amount: 100 }),
    kind: 'transfer',
    accountId: 'sav',
    toAccountId: 'cur',
    toAmount: 100,
  };
  const spend = txn({ id: 'spend', date: '2026-11-01', amount: 100 });
  const bill = { ...rec({ amount: 100, startOn: '2026-11-01' }), id: 'bill' };
  const limit = { categoryId: 'delivery', amount: 100, rollover: false, since: '2026-11-01' };
  const rule = { id: 'rule', match: 'SHOP', categoryId: 'delivery', createdAt: 1 };
  const batch = {
    id: 'imp',
    at: 1,
    kind: 'csv',
    profile: 'generic',
    fileName: 'a.csv',
    accountId: 'cur',
    count: 1,
    skipped: 0,
    from: '2026-11-01',
    to: '2026-11-30',
  };
  const pay = {
    active: true,
    amount: 100,
    fromAccountId: 'sav',
    toAccountId: 'cur',
    autoPost: true,
    startedOn: '2026-11-01',
  };
  /** What was stored, and what of it is kept: the same, something else, or nothing. */
  const keeps = (list: string, stored: unknown, kept: unknown = stored) => [list, stored, kept];
  const loses = (list: string, stored: unknown) => [list, stored, null];

  it.each([
    keeps('txns', move),
    keeps('txns', { ...move, toAmount: 0 }),
    loses('txns', { ...move, toAmount: -5 }),
    loses('txns', { ...move, toAmount: over }),
    loses('txns', { ...move, toAccountId: 'nope' }),
    keeps('txns', { ...move, toAmount: undefined }, move),
    keeps('txns', { ...spend, base: -7 }, spend),
    keeps('txns', { ...spend, base: over }, { ...spend, base: 0 }),
    keeps('txns', { ...spend, amount: MAX_AMOUNT, base: MAX_AMOUNT }),
    loses('txns', { ...spend, amount: over }),
    loses('txns', { ...spend, amount: -1 }),
    loses('txns', { ...spend, kind: 'gift' }),
    keeps('recurring', bill),
    loses('recurring', { ...bill, amount: 0 }),
    loses('recurring', { ...bill, amount: over }),
    loses('recurring', { ...bill, unit: 'day' }),
    loses('recurring', { ...bill, accountId: 'nope' }),
    keeps('budgets', limit),
    loses('budgets', { ...limit, amount: -1 }),
    loses('budgets', { ...limit, amount: over }),
    loses('budgets', { ...limit, categoryId: 'nope' }),
    keeps('rules', rule),
    loses('rules', { ...rule, match: 5 }),
    loses('rules', { ...rule, categoryId: 'nope' }),
    keeps('imports', batch),
    keeps('imports', { ...batch, closing: over }, batch),
    loses('imports', { ...batch, accountId: 'nope' }),
    loses('imports', { ...batch, from: '2026-02-31' }),
    keeps('salary', pay),
    loses('salary', { ...pay, amount: -5 }),
    loses('salary', { ...pay, amount: over }),
    loses('salary', { ...pay, fromAccountId: 'nope' }),
  ])('reads %s %j as %j', (list, stored, kept) => {
    const one = list === 'salary';
    const d = data({ accounts: [savings, spending] });
    const s = sanitize({ ...d, [list as string]: one ? stored : [stored] });
    const found = s.data[list as 'txns'];
    expect(s.dropped).toBe(kept ? 0 : 1);
    if (one) expect(found).toEqual(kept);
    else expect(found).toEqual(kept ? [kept] : []);
  });

  it('keeps the first of two transactions with one id', () => {
    const d = data({ accounts: [spending], txns: [spend, { ...spend, amount: 200 }] });
    const s = sanitize(d);
    expect(s.data.txns).toEqual([spend]);
    expect(s.dropped).toBe(1);
  });

  it('counts a starting balance too large to hold, and keeps the account', () => {
    const s = sanitize({ accounts: [{ ...spending, opening: over }] });
    expect(s.data.accounts).toEqual([spending]);
    expect(s.dropped).toBe(1);
  });

  it('keeps every screen working when a backup holds amounts no one has', () => {
    const d = data({
      accounts: [savings, spending],
      txns: [1, 2, 3].map(() => txn({ date: '2026-11-02', amount: Number.MAX_SAFE_INTEGER })),
    });
    const r = parseBackup(backupJSON(d));
    if (!r.ok) throw new Error(r.error);
    expect(r.dropped).toBe(3);
    expect(cycleSummary(r.data, '2026-11-08').spent).toBe(0);
  });

  it('repairs missing pieces with sensible defaults', () => {
    const s = sanitize({ settings: { base: 'NOPE', cycleDay: 40 }, txns: 'x' });
    expect(s.data.settings).toMatchObject({ base: 'USD', cycleDay: 1, onboarded: false });
    expect(s.data.categories.length).toBeGreaterThan(10);
    expect(sanitize(null).data).toEqual(emptyData());
  });

  it('takes a missing main currency from the accounts', () => {
    const s = sanitize({
      settings: {},
      accounts: [{ id: 'a', name: 'Savings', role: 'savings', currency: 'CHF', opening: 1 }],
    });
    expect(s.data.settings.base).toBe('CHF');
    expect(s.data.accounts[0]!.currency).toBe('CHF');
  });

  it('merges a backup into existing data without duplicating', () => {
    const d = full();
    const other = addTxn({
      date: '2026-11-05',
      kind: 'expense',
      accountId: 'cur',
      amount: 1,
      payee: 'New',
      source: 'manual',
    })(d);
    const merged = mergeData(d, other)!;
    expect(merged.txns).toHaveLength(2);
    expect(mergeData(merged, other)!.txns).toHaveLength(2);
    expect(mergeData(emptyData(), d)!.target).toEqual(d.target);
  });

  it('merging keeps what is here wherever both sides hold the same thing', () => {
    const side = (who: string, amount: number, rate: string, target: string) =>
      data({
        accounts: [savings, { ...spending, name: who }],
        categories: emptyData().categories.map((c) =>
          c.id === 'delivery' ? { ...c, name: who } : c,
        ),
        recurring: [{ ...bill, name: who } as Recurring],
        budgets: [{ ...limit, amount }],
        rules: [{ ...rule, payee: who }],
        imports: [{ ...batch, kind: 'csv', fileName: who }],
        rates: { EUR: { rate, on: '2026-11-01' } },
        salary: { ...pay, amount },
        target: { date: target, floor: 0, label: who },
        settings: { ...emptyData().settings, name: who, cycleDay: amount },
      });
    const here = side('here', 5, '1.1', '2028-01-01');
    const there = side('there', 9, '1.2', '2029-01-01');
    expect(mergeData(here, there)).toEqual(here);

    // What only the backup has is added after it.
    const added = {
      recurring: { ...bill, id: 'bill2' } as Recurring,
      budget: { ...limit, categoryId: 'health' },
      rule: { ...rule, id: 'rule2', match: 'OTHER' },
      batch: { ...batch, id: 'imp2', kind: 'csv' as const },
    };
    there.accounts.push(wallet);
    there.recurring.push(added.recurring);
    there.budgets.push(added.budget);
    there.rules.push(added.rule);
    there.imports.push(added.batch);
    there.rates.GBP = { rate: '1.3', on: '2026-11-01' };
    expect(mergeData(here, there)).toEqual({
      ...here,
      accounts: [...here.accounts, wallet],
      recurring: [...here.recurring, added.recurring],
      budgets: [...here.budgets, added.budget],
      rules: [...here.rules, added.rule],
      imports: [...here.imports, added.batch],
      rates: { ...here.rates, GBP: there.rates.GBP },
    });
    const bare = { ...here, salary: null, target: null };
    expect(mergeData(bare, there)).toMatchObject({ salary: there.salary, target: there.target });
  });

  it('skips imported lines already present under another id', () => {
    const d = {
      ...full(),
      txns: [txn({ id: 'a', date: '2026-11-01', amount: 1, fingerprint: 'fp#1' })],
    };
    const incoming = {
      ...full(),
      txns: [txn({ id: 'b', date: '2026-11-01', amount: 1, fingerprint: 'fp#1' })],
    };
    expect(mergeData(d, incoming)!.txns.map((t) => t.id)).toEqual(['a']);
  });

  it('does not merge a backup kept in another main currency', () => {
    // Its values and rates are in euros and would be added up as dollars.
    expect(mergeData(full(), emptyData('EUR'))).toBeNull();
  });
  it('exports text that looks like a formula as text, and amounts as amounts', () => {
    const d = data({
      accounts: [{ ...spending, name: '+Current' }],
      txns: [
        txn({ id: 'a', date: '2026-11-02', payee: '=1+1', note: '@home', amount: 4_250 }),
        txn({ id: 'b', date: '2026-11-03', payee: ' -5 off', note: 'a = b', amount: 100 }),
      ],
    });
    const rows = parseCSV(transactionsCSV(d));
    expect(rows[1]).toMatchObject({ 2: "'+Current", 4: "'=1+1", 6: '-42.50', 9: "'@home" });
    expect(rows[2]).toMatchObject({ 4: "' -5 off", 9: 'a = b' });
  });
  it('exports every kind in date order, in its own currency and the main one', () => {
    const d = data({
      accounts: [savings, spending, wallet],
      txns: [
        txn({ date: '2026-11-03', kind: 'income', accountId: 'eur', amount: 1_000, base: 1_100 }),
        txn({ date: '2026-11-02', accountId: 'eur', amount: 200, base: 220 }),
        txn({
          date: '2026-11-01',
          kind: 'transfer',
          accountId: 'sav',
          toAccountId: 'eur',
          amount: 500,
          toAmount: 455,
        }),
      ],
    });
    const rows = parseCSV(transactionsCSV(d)).slice(1);
    expect(rows.map((r) => [...r.slice(0, 4), ...r.slice(6, 9)])).toEqual([
      ['2026-11-01', 'transfer', 'Savings', 'Wallet', '5.00', 'USD', '5.00'],
      ['2026-11-02', 'expense', 'Wallet', '', '-2.00', 'EUR', '-2.20'],
      ['2026-11-03', 'income', 'Wallet', '', '10.00', 'EUR', '11.00'],
    ]);
  });
  it('exports transactions as a spreadsheet-friendly CSV', () => {
    const rows = parseCSV(transactionsCSV(full()));
    expect(rows[0]).toEqual([
      'Date',
      'Type',
      'Account',
      'To account',
      'Payee',
      'Category',
      'Amount',
      'Currency',
      'Amount (USD)',
      'Note',
    ]);
    expect(rows[1]).toEqual([
      '2026-11-02',
      'expense',
      'Current',
      '',
      'Uber Eats',
      'Food delivery',
      '-42.50',
      'USD',
      '-42.50',
      'lunch, "big"',
    ]);
  });
});

describe('closing mid-write', () => {
  it('keeps a synchronous copy only while a write is in flight', async () => {
    let release: () => void = () => undefined;
    const synced: unknown[] = [];
    const slow = {
      load: async () => undefined,
      save: () => new Promise<void>((r) => (release = r)),
      clear: async () => undefined,
      saveSync: (d: unknown) => synced.push(d),
    };
    await store.start(slow, () => '2026-11-08');
    store.flushSync();
    expect(synced).toHaveLength(0);
    store.apply(setSettings({ name: 'Mid' }));
    store.flushSync();
    expect(synced).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 0)); // let the queued write start
    release();
    await store.flush();
    store.flushSync();
    expect(synced).toHaveLength(1);
  });
});
