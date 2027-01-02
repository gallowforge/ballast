import type { LedgerData } from '../model';

/**
 * Where the data lives: IndexedDB in browsers (localStorage where there is none, or for a change it
 * does not take), memory in tests. Every write carries a stamp (`at`, increasing) taken when the change was made, so the
 * newest copy always wins, however the writes interleave and wherever they landed.
 */
export interface Persistence {
  /** What is stored, or undefined when nothing is. Rejects when that cannot be told. */
  load(): Promise<unknown>;
  save(data: LedgerData, at: number): Promise<void>;
  /** Deletes what is stored. Rejects when it is still there. */
  clear(): Promise<void>;
  /** Last resort when the page hides with a write still in flight: synchronous, survives unload. */
  saveSync?(data: LedgerData, at: number): void;
}

interface Stamped {
  at: number;
  data: unknown;
  /**
   * In localStorage only. True for a copy by a visit that could not read the database, so it may
   * lack what is in there.
   */
  blind?: boolean;
}

// The stored names keep the app's first name, Ledger, so data saved before the rename to Ballast
// is found as it was. They are never shown; changing them would only add a migration.
const DB = 'ledger';
const STORE = 'kv';
const KEY = 'data';
const LS_KEY = 'ledger:data:v1';
const PENDING = 'ledger:pending:v1';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = run(t.objectStore(STORE));
    t.oncomplete = () => resolve(req.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

/** Reads a stored record; plain data from before stamps existed counts as the oldest. */
export function unstamp(raw: unknown): Stamped | null {
  if (raw === undefined || raw === null) return null;
  if (
    typeof raw === 'object' &&
    'at' in raw &&
    'data' in raw &&
    typeof (raw as Stamped).at === 'number'
  )
    return raw as Stamped;
  return { at: 0, data: raw };
}

function readLS(key: string): Stamped | null {
  try {
    const s = localStorage.getItem(key);
    return s ? unstamp(JSON.parse(s)) : null;
  } catch {
    return null;
  }
}

/** Removes the copies in localStorage that are no newer than what has been saved. */
function dropUpTo(at: number, ...keys: string[]) {
  for (const key of keys) {
    try {
      const copy = readLS(key);
      if (copy && copy.at <= at) localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  }
}

export function browserPersistence(): Persistence {
  let dbp: Promise<IDBDatabase> | null = null;
  const hasIDB = typeof indexedDB !== 'undefined';
  /** The database could not be read when the page opened, so what it holds is not known. */
  let blind = false;

  /** One request to the database. A connection can be lost while the page is open: try a new one. */
  const db = async <T>(
    mode: IDBTransactionMode,
    run: (s: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> => {
    for (let again = false; ; again = true) {
      try {
        return await tx(await (dbp ??= open()), mode, run);
      } catch (err) {
        dbp = null;
        if (again) throw err;
      }
    }
  };
  const write = async ({ at, data }: Stamped) => {
    let hidden = false;
    if (hasIDB) {
      try {
        // Never over something this visit has not seen.
        hidden = blind && !!(await db('readonly', (s) => s.get(KEY)));
        blind = hidden;
        if (!hidden) {
          await db('readwrite', (s) => s.put({ at, data }, KEY));
          dropUpTo(at, LS_KEY, PENDING);
          return;
        }
      } catch {
        /* fall through to localStorage */
      }
    }
    localStorage.setItem(LS_KEY, JSON.stringify({ at, data, blind }));
    dropUpTo(at, PENDING);
    if (hidden) throw new Error('the database holds data that could not be read at the start');
  };

  return {
    async load() {
      let best: Stamped | null = null;
      let read = hasIDB;
      try {
        if (hasIDB) best = unstamp(await db('readonly', (s) => s.get(KEY)));
      } catch {
        read = false;
      }
      const main = best;
      // The newest copy wins: a change may have gone to localStorage while the database failed, or
      // as the page closed.
      const kept = readLS(LS_KEY);
      // Versions before this was noted wrote such a copy in either case, so it is not trusted.
      if (kept) kept.blind ??= true;
      for (const copy of [kept, readLS(PENDING)])
        if (copy && (!best || (copy.at > best.at && !(main && copy.blind)))) best = copy;
      blind = hasIDB && !read && (!best || !!best.blind);
      // Not the same as nothing stored: a first visit would be shown over someone's own data.
      if (!best && blind) throw new Error('the database could not be read');
      if (!best) return undefined;
      if (best !== (read ? main : kept)) {
        try {
          await write(best);
        } catch {
          /* the copy stays where it is for next time */
        }
      } else dropUpTo(best.at, PENDING, ...(read ? [LS_KEY] : []));
      return best.data;
    },
    save: (data, at) => write({ at, data }),
    saveSync(data, at) {
      try {
        localStorage.setItem(PENDING, JSON.stringify({ at, data, blind }));
      } catch {
        /* storage full or blocked: nothing more can be done while closing */
      }
    },
    async clear() {
      if (hasIDB) await db('readwrite', (s) => s.delete(KEY));
      blind = false;
      try {
        localStorage.removeItem(LS_KEY);
        localStorage.removeItem(PENDING);
      } catch {
        /* blocked, so nothing of ours is in there */
      }
    },
  };
}

export function memoryPersistence(initial?: unknown): Persistence {
  let value: unknown = initial;
  return {
    async load() {
      return value === undefined ? undefined : structuredClone(value);
    },
    async save(data) {
      value = structuredClone(data);
    },
    async clear() {
      value = undefined;
    },
  };
}
