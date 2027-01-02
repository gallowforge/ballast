/**
 * Every change to the data is a pure function: old data in, new data out. The store applies them,
 * saves the result and keeps the previous version for undo.
 */
import { cycleOf, type ISODate } from '../dates';
import { cross, normalizeRate } from '../money/fx';
import { MAX_AMOUNT, type Minor } from '../money/money';
import { uid } from '../ids';
import { rateFor, toBase } from '../ledger';
import type {
  Account,
  Budget,
  Category,
  LedgerData,
  Recurring,
  Rule,
  Salary,
  Settings,
  Target,
  Txn,
} from '../model';
import { salaryDue } from '../calc/cycle';
import { duePosts } from '../calc/recurring';
import { ruleKey, ruleMatches } from '../import/categorize';
import { merchantKey } from '../import/clean';
import type { ReviewRow } from '../import/importer';

export type Op = (data: LedgerData) => LedgerData;

export type TxnInput = Omit<Txn, 'id' | 'createdAt' | 'base'> & {
  base?: Minor;
  id?: string;
  createdAt?: number;
};

function accountCurrency(data: LedgerData, id: string): string {
  return data.accounts.find((a) => a.id === id)?.currency ?? data.settings.base;
}

/** A converted amount; 0 when there is none, or when it is above what a stored amount may be. */
const held = (v: Minor | null): Minor => (v !== null && v <= MAX_AMOUNT ? v : 0);

/**
 * Fills in the base-currency value (and a transfer's received amount) from the latest rates. What
 * cannot be worked out without a rate is 0, which counts for nothing, until setRate fills it in.
 */
export function completeTxn(data: LedgerData, input: TxnInput): Txn {
  const cur = accountCurrency(data, input.accountId);
  const base = input.base ?? held(toBase(data, input.amount, cur));
  const txn: Txn = {
    ...input,
    id: input.id ?? uid('t'),
    createdAt: input.createdAt ?? Date.now(),
    base,
  };
  if (txn.kind === 'transfer' && txn.toAccountId && txn.toAmount === undefined)
    txn.toAmount = between(data, txn.amount, txn.accountId, txn.toAccountId);
  if (txn.kind === 'transfer') delete txn.categoryId;
  return txn;
}

export const addTxn =
  (input: TxnInput): Op =>
  (d) => ({ ...d, txns: [...d.txns, completeTxn(d, input)] });

export const addTxns =
  (inputs: TxnInput[]): Op =>
  (d) => ({ ...d, txns: [...d.txns, ...inputs.map((i) => completeTxn(d, i))] });

/**
 * Changes one transaction. Its value in the main currency, and what a transfer brought in, stay as
 * they were recorded unless the money or an account really changes: an edited name must not revalue
 * an old transaction at today's rate.
 */
export const updateTxn =
  (id: string, patch: Partial<TxnInput>): Op =>
  (d) => ({
    ...d,
    txns: d.txns.map((t) => {
      if (t.id !== id) return t;
      const next = { ...t, ...patch } as TxnInput;
      const moved = next.amount !== t.amount || next.accountId !== t.accountId;
      const rerouted = next.toAccountId !== t.toAccountId || next.kind !== t.kind;
      if (moved && patch.base === undefined) delete next.base;
      if ((moved || rerouted) && patch.toAmount === undefined) delete next.toAmount;
      return completeTxn(d, { ...next, id: t.id, createdAt: t.createdAt });
    }),
  });

export const deleteTxns =
  (ids: readonly string[]): Op =>
  (d) => {
    const drop = new Set(ids);
    return { ...d, txns: d.txns.filter((t) => !drop.has(t.id)) };
  };

/** Sets the category on many transactions at once. */
export const categorizeTxns =
  (ids: readonly string[], categoryId: string): Op =>
  (d) => {
    const set = new Set(ids);
    return {
      ...d,
      txns: d.txns.map((t) => (set.has(t.id) && t.kind !== 'transfer' ? { ...t, categoryId } : t)),
    };
  };

/* ---------- Accounts ---------- */

export const addAccount =
  (a: Omit<Account, 'id'> & { id?: string }): Op =>
  (d) => ({ ...d, accounts: [...d.accounts, { ...a, id: a.id ?? uid('a') }] });

export const updateAccount =
  (id: string, patch: Partial<Account>): Op =>
  (d) => ({ ...d, accounts: d.accounts.map((a) => (a.id === id ? { ...a, ...patch, id } : a)) });

/** Removes an account and everything in it, and anything that pointed at it. */
export const deleteAccount =
  (id: string): Op =>
  (d) => ({
    ...d,
    accounts: d.accounts.filter((a) => a.id !== id),
    txns: d.txns.filter((t) => t.accountId !== id && t.toAccountId !== id),
    recurring: d.recurring.filter((r) => r.accountId !== id),
    imports: d.imports.filter((b) => b.accountId !== id),
    salary:
      d.salary && (d.salary.fromAccountId === id || d.salary.toAccountId === id) ? null : d.salary,
  });

/* ---------- Categories ---------- */

export const addCategory =
  (c: Omit<Category, 'id'> & { id?: string }): Op =>
  (d) => ({ ...d, categories: [...d.categories, { ...c, id: c.id ?? uid('c') }] });

export const updateCategory =
  (id: string, patch: Partial<Category>): Op =>
  (d) => ({
    ...d,
    categories: d.categories.map((c) => (c.id === id ? { ...c, ...patch, id } : c)),
  });

/** Deletes a category; its transactions move to `moveTo` (or become uncategorised). */
export const deleteCategory =
  (id: string, moveTo?: string): Op =>
  (d) => ({
    ...d,
    categories: d.categories.filter((c) => c.id !== id),
    txns: d.txns.map((t) => (t.categoryId === id ? { ...t, categoryId: moveTo } : t)),
    budgets: d.budgets.filter((b) => b.categoryId !== id),
    rules: d.rules.filter((r) => r.categoryId !== id),
    recurring: d.recurring.map((r) => (r.categoryId === id ? { ...r, categoryId: moveTo } : r)),
  });

/* ---------- Budgets ---------- */

export const setBudget =
  (categoryId: string, amount: Minor, rollover: boolean, today: ISODate): Op =>
  (d) => {
    const existing = d.budgets.find((b) => b.categoryId === categoryId);
    const since = existing?.since ?? cycleOf(today, d.settings.cycleDay).start;
    const next: Budget = { categoryId, amount, rollover, since };
    return {
      ...d,
      budgets: existing
        ? d.budgets.map((b) => (b.categoryId === categoryId ? next : b))
        : [...d.budgets, next],
    };
  };

export const removeBudget =
  (categoryId: string): Op =>
  (d) => ({ ...d, budgets: d.budgets.filter((b) => b.categoryId !== categoryId) });

/* ---------- Recurring ---------- */

export const addRecurring =
  (r: Omit<Recurring, 'id'> & { id?: string }): Op =>
  (d) => ({ ...d, recurring: [...d.recurring, { ...r, id: r.id ?? uid('r') }] });

export const updateRecurring =
  (id: string, patch: Partial<Recurring>): Op =>
  (d) => ({ ...d, recurring: d.recurring.map((r) => (r.id === id ? { ...r, ...patch, id } : r)) });

export const removeRecurring =
  (id: string): Op =>
  (d) => ({ ...d, recurring: d.recurring.filter((r) => r.id !== id) });

/* ---------- Salary, target, settings, rates ---------- */

export const setSalary =
  (salary: Salary | null): Op =>
  (d) => ({ ...d, salary });

export const setTarget =
  (target: Target | null): Op =>
  (d) => ({ ...d, target });

export const setSettings =
  (patch: Partial<Settings>): Op =>
  (d) => ({ ...d, settings: { ...d.settings, ...patch } });

export const setRate =
  (code: string, rate: string, on: ISODate): Op =>
  (d) => {
    // Stored in one plain form ("0,92" as "0.92"), so a saved rate can be read only one way.
    const clean = normalizeRate(rate);
    if (!clean) return d;
    const next = { ...d, rates: { ...d.rates, [code]: { rate: clean, on } } };
    return d.rates[code] ? next : { ...next, txns: valued(next, code) };
  };

/**
 * The transactions of a currency that has just been given its first rate, with what could not be
 * worked out before: 0 now, and the bare figure of the other currency in earlier versions.
 */
function valued(d: LedgerData, code: string): Txn[] {
  const lacks = (v: Minor | undefined, raw: Minor | undefined) => !v || v === raw;
  return d.txns.map((t) => {
    const from = accountCurrency(d, t.accountId);
    const to = t.toAccountId ? accountCurrency(d, t.toAccountId) : from;
    if (from !== code && to !== code) return t;
    const next = { ...t };
    if (t.toAccountId && from !== to) {
      // Money in from a statement: what arrived is known, and what left is not.
      const arrived = d.imports.some((b) => b.id === t.importId && b.accountId === t.toAccountId);
      if (arrived && lacks(t.amount, t.toAmount))
        next.amount = between(d, t.toAmount ?? 0, t.toAccountId, t.accountId);
      else if (!arrived && lacks(t.toAmount, t.amount))
        next.toAmount = between(d, t.amount, t.accountId, t.toAccountId);
    }
    if (next.amount !== t.amount || (from === code && lacks(t.base, t.amount)))
      next.base = held(toBase(d, next.amount, from));
    return next;
  });
}

export const removeRate =
  (code: string): Op =>
  (d) => {
    const rates = { ...d.rates };
    delete rates[code];
    return { ...d, rates };
  };

export const dismiss =
  (id: string): Op =>
  (d) => ({ ...d, dismissed: [...new Set([...d.dismissed, id])].slice(-200) });

/* ---------- Rules ---------- */

/**
 * Remembers a merchant's category (and clean name) and applies it to every other uncategorised
 * transaction from the same merchant. Returns the op, how many it will touch, and whether the
 * rule would be a new one.
 */
export function learnRule(
  data: LedgerData,
  raw: string,
  categoryId: string,
  payee?: string,
): { op: Op; others: number; fresh: boolean } {
  const match = ruleKey(raw);
  if (!match) return { op: (d) => d, others: 0, fresh: false };
  const fresh = !data.rules.some((r) => r.match === match && r.categoryId === categoryId);
  const hits = (t: Txn) =>
    t.kind !== 'transfer' && !t.categoryId && ruleMatches(merchantKey(t.payee), match);
  const others = data.txns.filter(hits).length;
  const op: Op = (d) => {
    const rule: Rule = { id: uid('rule'), match, categoryId, payee, createdAt: Date.now() };
    return {
      ...d,
      rules: [...d.rules.filter((r) => r.match !== match), rule],
      txns: d.txns.map((t) => (hits(t) ? { ...t, categoryId } : t)),
    };
  };
  return { op, others, fresh };
}

export const removeRule =
  (id: string): Op =>
  (d) => ({ ...d, rules: d.rules.filter((r) => r.id !== id) });

/* ---------- Import ---------- */

export interface ImportMeta {
  kind: 'pdf' | 'csv';
  profile: string;
  fileName: string;
  accountId: string;
  from: ISODate;
  to: ISODate;
  closing?: Minor;
  /** Set the account's opening balance so it matches the statement exactly. */
  opening?: { amount: Minor; on: ISODate };
}

export function applyImport(rows: readonly ReviewRow[], meta: ImportMeta): { op: Op; id: string } {
  const id = uid('imp');
  const op: Op = (d) => {
    const kept = rows.filter((r) => r.include);
    const now = Date.now();
    const txns = kept.map((r, i) => {
      const out = r.amount < 0;
      const transfer = r.kind === 'transfer' && r.toAccountId;
      const abs = Math.abs(r.amount);
      // Money in from another account: the statement amount is what this account received; the
      // sending side is converted into its own currency.
      const incoming = transfer && !out;
      const input: TxnInput = {
        date: r.date,
        kind: transfer ? 'transfer' : out ? 'expense' : 'income',
        accountId: incoming ? r.toAccountId! : meta.accountId,
        toAccountId: transfer ? (out ? r.toAccountId : meta.accountId) : undefined,
        amount: incoming ? between(d, abs, meta.accountId, r.toAccountId!) : abs,
        toAmount: incoming ? abs : undefined,
        categoryId: transfer ? undefined : r.categoryId,
        payee: r.payee,
        note: r.raw !== r.payee ? r.raw : undefined,
        source: 'import',
        importId: id,
        fingerprint: r.fingerprint,
        createdAt: now + i,
      };
      return completeTxn(d, input);
    });
    const before = d.accounts.find((a) => a.id === meta.accountId);
    const accounts = meta.opening
      ? d.accounts.map((a) =>
          a.id === meta.accountId
            ? { ...a, opening: meta.opening!.amount, openedOn: meta.opening!.on }
            : a,
        )
      : d.accounts;
    return {
      ...d,
      accounts,
      txns: [...d.txns, ...txns],
      imports: [
        ...d.imports,
        {
          id,
          at: now,
          kind: meta.kind,
          profile: meta.profile,
          fileName: meta.fileName,
          accountId: meta.accountId,
          count: kept.length,
          skipped: rows.length - kept.length,
          from: meta.from,
          to: meta.to,
          closing: meta.closing,
          ...(meta.opening && before
            ? {
                opening: meta.opening,
                prevOpening: { amount: before.opening, on: before.openedOn },
              }
            : {}),
        },
      ],
    };
  };
  return { op, id };
}

export const undoImport =
  (importId: string): Op =>
  (d) => {
    const batch = d.imports.find((b) => b.id === importId);
    if (!batch) return d;
    const prev = batch.prevOpening;
    // The starting balance goes back only while it is still the one this import gave. An import
    // from before that was kept is known by its first day.
    const given = (amount: Minor, on: ISODate) =>
      batch.opening
        ? amount === batch.opening.amount && on === batch.opening.on
        : on === batch.from;
    return {
      ...d,
      accounts: prev
        ? d.accounts.map((a) =>
            a.id === batch.accountId && given(a.opening, a.openedOn)
              ? { ...a, opening: prev.amount, openedOn: prev.on }
              : a,
          )
        : d.accounts,
      txns: d.txns.filter((t) => t.importId !== importId),
      // A later import that took over from this one now goes back to what was there before both.
      imports: d.imports
        .filter((b) => b.id !== importId)
        .map((b) =>
          prev &&
          b.prevOpening &&
          b.accountId === batch.accountId &&
          b.at >= batch.at &&
          given(b.prevOpening.amount, b.prevOpening.on)
            ? { ...b, prevOpening: prev }
            : b,
        ),
    };
  };

/* ---------- Automatic posts ---------- */

/**
 * Posts what has fallen due since the app was last opened: the monthly salary (a transfer from
 * savings to spending) and recurring items set to post themselves.
 */
export function catchUp(data: LedgerData, today: ISODate): { data: LedgerData; posted: number } {
  let next = data;
  let posted = 0;
  const s = data.salary;
  // A salary into or out of a currency without a rate waits until there is one.
  const rated = (id: string) => rateFor(data, accountCurrency(data, id)) !== null;
  if (s?.active && rated(s.fromAccountId) && rated(s.toAccountId)) {
    const due = salaryDue(data, today);
    if (due.length) {
      const txns = due.map((date) =>
        completeTxn(next, {
          date,
          kind: 'transfer',
          accountId: s.fromAccountId,
          toAccountId: s.toAccountId,
          amount: convertFromBase(next, s.amount, s.fromAccountId),
          payee: 'Salary',
          note: 'Paid to yourself from savings',
          source: 'salary',
        }),
      );
      next = {
        ...next,
        txns: [...next.txns, ...txns],
        salary: { ...s, lastPostedOn: due[due.length - 1] },
      };
      posted += txns.length;
    }
  }
  const recurring = next.recurring.map((r) => {
    const dates = duePosts(r, today);
    if (!dates.length) return r;
    const txns = dates.map((date) =>
      completeTxn(next, {
        date,
        kind: r.kind,
        accountId: r.accountId,
        amount: r.amount,
        categoryId: r.categoryId,
        payee: r.name,
        source: 'recurring',
        recurringId: r.id,
      }),
    );
    next = { ...next, txns: [...next.txns, ...txns] };
    posted += txns.length;
    return { ...r, lastPostedOn: dates[dates.length - 1] };
  });
  if (recurring.some((r, i) => r !== next.recurring[i])) next = { ...next, recurring };
  return { data: next, posted };
}

/**
 * An amount in one account's currency expressed in another's, at the two accounts' rates: one
 * exact step, rounded once. 0 when a rate is missing.
 */
function between(data: LedgerData, minor: Minor, fromAccount: string, toAccount: string): Minor {
  const from = accountCurrency(data, fromAccount);
  const to = accountCurrency(data, toAccount);
  if (from === to) return minor;
  const rFrom = rateFor(data, from);
  const rTo = rateFor(data, to);
  return held(rFrom && rTo ? cross(minor, from, to, rFrom, rTo) : null);
}

/** An amount in the main currency expressed in an account's own: divided by its rate, exactly. */
function convertFromBase(data: LedgerData, baseAmount: Minor, accountId: string): Minor {
  const cur = accountCurrency(data, accountId);
  const rate = rateFor(data, cur);
  if (cur === data.settings.base || !rate) return baseAmount;
  return held(cross(baseAmount, data.settings.base, cur, '1', rate));
}

/** Marks a manual recurring item as paid today (or on its due date). */
export function payRecurring(data: LedgerData, id: string, date: ISODate): Op {
  const r = data.recurring.find((x) => x.id === id);
  if (!r) return (d) => d;
  return (d) => ({
    ...addTxn({
      date,
      kind: r.kind,
      accountId: r.accountId,
      amount: r.amount,
      categoryId: r.categoryId,
      payee: r.name,
      source: 'recurring',
      recurringId: r.id,
    })(d),
    recurring: d.recurring.map((x) => (x.id === id ? { ...x, lastPostedOn: date } : x)),
  });
}

export const replaceAll =
  (data: LedgerData): Op =>
  () =>
    data;
