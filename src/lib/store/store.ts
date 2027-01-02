import { today as todayISO } from '../dates';
import { emptyData } from '../defaults';
import { localCurrency } from '../money/locale';
import type { LedgerData } from '../model';
import { sanitize } from '../backup';
import { catchUp, type Op } from './ops';
import type { Persistence } from './persist';

type Listener = () => void;

let state: LedgerData = emptyData();
let ready = false;
let unread = false;
let persistence: Persistence | null = null;
let starting: Promise<void> | null = null;
let channel: BroadcastChannel | null = null;
let saving: Promise<void> = Promise.resolve();
let inFlight = 0;
let failures = 0;
let lastStamp = 0;

/** An increasing stamp for each change, so the newest saved copy always wins. */
function stamp(): number {
  lastStamp = Math.max(Date.now(), lastStamp + 1);
  return lastStamp;
}
const listeners = new Set<Listener>();
const history: { id: number; data: LedgerData; label: string }[] = [];
let lastId = 0;
let latest: number | null = null;

function notify() {
  for (const l of listeners) l();
}

export function getState(): LedgerData {
  return state;
}

export function isReady(): boolean {
  return ready;
}

/** True when what is stored could not be read, so nothing is shown and nothing may change. */
export function unreadable(): boolean {
  return unread;
}

export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function persist() {
  const snapshot = state;
  const at = stamp();
  inFlight++;
  saving = saving
    .then(() => persistence?.save(snapshot, at))
    .then(() => {
      count(0);
      channel?.postMessage({ type: 'saved' });
    })
    .catch((err) => {
      console.error('Ballast could not save', err);
      count(failures + 1);
    })
    .finally(() => inFlight--);
  return saving;
}

function count(n: number) {
  if (n === failures) return;
  failures = n;
  notify();
}

/** How many saves in a row have failed: 0 while everything is kept on this device. */
export function failedSaves(): number {
  return failures;
}

/** Called as the page hides or closes: if a write has not finished, keep a synchronous copy. */
export function flushSync(): void {
  if (inFlight > 0 || failures > 0) persistence?.saveSync?.(state, stamp());
}

/** Loads saved data once, posts anything that fell due, and starts listening to other tabs. */
export function start(p: Persistence, now: () => string = () => todayISO()): Promise<void> {
  if (starting) return starting;
  persistence = p;
  starting = (async () => {
    let raw: unknown;
    try {
      raw = await p.load();
    } catch (err) {
      console.error('Ballast could not read what is stored', err);
      unread = true;
      return notify();
    }
    // A first visit starts in the currency this browser's language settings suggest.
    state = raw ? sanitize(raw).data : emptyData(localCurrency());
    const caught = catchUp(state, now());
    if (caught.posted) {
      state = caught.data;
      await persist();
    }
    ready = true;
    notify();
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('ballast');
      channel.onmessage = async () => {
        // Another tab saved. A change of ours that is still being written, or could not be, wins;
        // otherwise take theirs, and forget undo steps that no longer describe what is on screen.
        const ours = () => inFlight > 0 || failures > 0;
        if (ours()) return;
        let fresh: unknown;
        try {
          fresh = await p.load();
        } catch {
          return;
        }
        if (ours()) return;
        state = fresh ? sanitize(fresh).data : emptyData(localCurrency());
        history.length = 0;
        notify();
      };
    }
  })();
  return starting;
}

/**
 * Applies a change, saves it, and (with a label) remembers the old version for undo. A step back
 * restores a whole earlier version, so a change without a label ends the steps before it: one of
 * them would throw it away.
 */
export function apply(op: Op, label?: string): LedgerData {
  const before = state;
  latest = null;
  if (!ready) return state;
  state = op(state);
  if (state === before) return state;
  if (label) {
    latest = ++lastId;
    history.push({ id: latest, data: before, label });
    if (history.length > 20) history.shift();
  } else history.length = 0;
  notify();
  void persist();
  return state;
}

/** The step that takes back the change just applied; null when it has none. */
export function lastChange(): number | null {
  return latest;
}

/** The label of the newest change that can be taken back. */
export function canUndo(): string | null {
  return history[history.length - 1]?.label ?? null;
}

/** Takes back the newest change. With an id, only while that change is still the newest. */
export function undo(id?: number): boolean {
  const last = history[history.length - 1];
  if (!last || (id !== undefined && last.id !== id)) return false;
  history.pop();
  state = last.data;
  notify();
  void persist();
  return true;
}

/** Waits for pending writes (used before navigating away and in tests). */
export function flush(): Promise<void> {
  return saving;
}

/** Deletes everything on this device. Rejects, with everything still in place, when it cannot. */
export async function wipe(): Promise<void> {
  await saving;
  await persistence?.clear();
  history.length = 0;
  state = emptyData(localCurrency());
  failures = 0;
  channel?.postMessage({ type: 'saved' });
  notify();
}

/** Resets module state between tests. */
export function __reset(): void {
  state = emptyData();
  ready = false;
  unread = false;
  latest = null;
  persistence = null;
  starting = null;
  channel?.close();
  channel = null;
  history.length = 0;
  listeners.clear();
  saving = Promise.resolve();
  inFlight = 0;
  failures = 0;
  lastStamp = 0;
}
