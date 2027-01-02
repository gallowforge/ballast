import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyData } from '../defaults';
import { browserPersistence, unstamp, type Persistence } from '../store/persist';

const named = (name: string) => ({ ...emptyData(), settings: { ...emptyData().settings, name } });
const nameIn = async (p: Persistence) =>
  ((await p.load()) as ReturnType<typeof named> | undefined)?.settings.name;

/** localStorage as a Map. */
function fakeStorage() {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  });
  return kept;
}

/** As much of IndexedDB as the app uses, with switches for what can go wrong in a browser. */
function fakeDatabase() {
  const kept = new Map<string, unknown>();
  const fail = { open: false, read: false, write: false };
  let connection = 0;
  /** Connections up to this one were lost; asking one for a transaction throws, as in a browser. */
  let lost = 0;
  const connect = () => {
    const mine = ++connection;
    return {
      createObjectStore: () => undefined,
      transaction(_store: string, mode: 'readonly' | 'readwrite') {
        if (mine <= lost) throw new Error('InvalidStateError');
        const t: Record<string, unknown> & { oncomplete?: () => void; onabort?: () => void } = {};
        const req: { result?: unknown } = {};
        let work = () => undefined as unknown;
        const ask = (fn: () => unknown) => ((work = fn), req);
        t.objectStore = () => ({
          get: (k: string) => ask(() => (req.result = structuredClone(kept.get(k)))),
          put: (v: unknown, k: string) => ask(() => kept.set(k, structuredClone(v))),
          delete: (k: string) => ask(() => kept.delete(k)),
        });
        setTimeout(() => {
          if (mode === 'readonly' ? fail.read : fail.write) return t.onabort?.();
          work();
          t.oncomplete?.();
        });
        return t;
      },
    };
  };
  vi.stubGlobal('indexedDB', {
    open() {
      const req: { result?: unknown; onsuccess?: () => void; onerror?: () => void } = {};
      setTimeout(() => {
        if (fail.open) return req.onerror?.();
        req.result = connect();
        req.onsuccess?.();
      });
      return req;
    },
  });
  return { kept, fail, lose: () => (lost = connection) };
}

afterEach(() => vi.unstubAllGlobals());

describe('the database and the copies beside it', () => {
  let local: Map<string, string>;
  let idb: ReturnType<typeof fakeDatabase>;
  beforeEach(() => {
    local = fakeStorage();
    idb = fakeDatabase();
  });

  it('keeps everything in the database, and nothing beside it', async () => {
    const p = browserPersistence();
    expect(await p.load()).toBeUndefined();
    await p.save(named('A'), 1);
    expect(local.size).toBe(0);
    expect(await nameIn(browserPersistence())).toBe('A');
    await p.clear();
    expect(await browserPersistence().load()).toBeUndefined();
  });

  it('opens a new connection when the old one is lost', async () => {
    const p = browserPersistence();
    await p.save(named('A'), 1);
    idb.lose();
    await p.save(named('B'), 2);
    expect(local.size).toBe(0);
    expect(await nameIn(p)).toBe('B');
  });

  it('finds a change that had to go to localStorage, and brings it into the database', async () => {
    const p = browserPersistence();
    await p.save(named('A'), 1);
    idb.fail.write = true;
    await p.save(named('B'), 2);
    expect(local.size).toBe(1);
    // The database still refuses: the copy is read and stays.
    expect(await nameIn(browserPersistence())).toBe('B');
    expect(local.size).toBe(1);
    idb.fail.write = false;
    expect(await nameIn(browserPersistence())).toBe('B');
    expect(local.size).toBe(0);
    expect(await nameIn(browserPersistence())).toBe('B');
  });

  it('drops the copy once a later change has reached the database', async () => {
    const p = browserPersistence();
    idb.fail.write = true;
    await p.save(named('A'), 1);
    idb.fail.write = false;
    await p.save(named('B'), 2);
    expect(local.size).toBe(0);
    expect(await nameIn(browserPersistence())).toBe('B');
  });

  it('removes a copy that is older than the database', async () => {
    await browserPersistence().save(named('B'), 2);
    local.set('ledger:data:v1', JSON.stringify({ at: 1, data: named('A') }));
    local.set('ledger:pending:v1', JSON.stringify({ at: 1, data: named('A') }));
    expect(await nameIn(browserPersistence())).toBe('B');
    expect(local.size).toBe(0);
  });

  it('never puts a visit that could not read the database over what is in it', async () => {
    await browserPersistence().save(named('Everything'), 1);
    idb.fail.open = true;
    const p = browserPersistence();
    await expect(p.load()).rejects.toThrow('could not be read');
    await p.save(named('Empty'), 2);
    p.saveSync!(named('Empty'), 3);
    // Until the database answers, the copy is all there is.
    expect(await nameIn(browserPersistence())).toBe('Empty');
    idb.fail.open = false;
    // It answers now, and holds something this visit never saw: the change is refused.
    await expect(p.save(named('Empty'), 4)).rejects.toThrow('could not be read');
    expect(await nameIn(browserPersistence())).toBe('Everything');
  });

  it('tells a database it could not read from one that holds nothing', async () => {
    idb.fail.read = true;
    await expect(browserPersistence().load()).rejects.toThrow('could not be read');
    idb.fail.read = false;
    expect(await browserPersistence().load()).toBeUndefined();
  });

  it('says so when the database does not delete, and leaves the rest as it was', async () => {
    const p = browserPersistence();
    await p.save(named('A'), 1);
    p.saveSync!(named('B'), 2);
    idb.fail.write = true;
    await expect(p.clear()).rejects.toThrow();
    expect(local.size).toBe(1);
    idb.fail.write = false;
    await p.clear();
    expect(local.size).toBe(0);
    expect(idb.kept.size).toBe(0);
  });

  it('does not trust a copy by an earlier version, which did not say how it was made', async () => {
    await browserPersistence().save(named('Everything'), 1);
    local.set('ledger:data:v1', JSON.stringify({ at: 2, data: named('Empty') }));
    expect(await nameIn(browserPersistence())).toBe('Everything');
    // A snapshot taken while the page closed always came from what had been read.
    local.set('ledger:pending:v1', JSON.stringify({ at: 3, data: named('Closing') }));
    expect(await nameIn(browserPersistence())).toBe('Closing');
    expect(local.size).toBe(0);
  });

  it('moves to the database when it turns out to be empty', async () => {
    idb.fail.open = true;
    const p = browserPersistence();
    await p.load().catch(() => undefined);
    await p.save(named('A'), 1);
    idb.fail.open = false;
    await p.save(named('B'), 2);
    expect(local.size).toBe(0);
    expect(idb.kept.get('data')).toEqual({ at: 2, data: named('B') });
    // And a visit that starts from the copy finds its way there too.
    idb.kept.clear();
    local.set('ledger:data:v1', JSON.stringify({ at: 3, data: named('C'), blind: true }));
    expect(await nameIn(browserPersistence())).toBe('C');
    expect(local.size).toBe(0);
    expect(idb.kept.get('data')).toEqual({ at: 3, data: named('C') });
  });

  it('goes on from a copy known to be the newest, though the database cannot be read', async () => {
    const p = browserPersistence();
    await p.save(named('A'), 1);
    idb.fail.write = true;
    await p.save(named('B'), 2);
    idb.fail.open = true;
    const next = browserPersistence();
    expect(await nameIn(next)).toBe('B');
    await next.save(named('C'), 3);
    idb.fail.open = idb.fail.write = false;
    expect(await nameIn(browserPersistence())).toBe('C');
  });

  it('says so when neither place takes the change', async () => {
    const p = browserPersistence();
    await p.load();
    idb.fail.write = true;
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => undefined,
    });
    await expect(p.save(named('A'), 1)).rejects.toThrow('QuotaExceededError');
    p.saveSync!(named('A'), 2); // closing: nothing more can be done, and nothing breaks
  });
});

describe('saving with stamps (localStorage fallback, as in a browser without IndexedDB)', () => {
  beforeEach(() => void fakeStorage());

  it('a snapshot taken while closing wins when it is newer', async () => {
    const p = browserPersistence();
    await p.save(named('A'), 1);
    p.saveSync!(named('B'), 2);
    expect(((await p.load()) as ReturnType<typeof named>).settings.name).toBe('B');
    // Picked up once, then gone: the next load reads the saved copy.
    expect(((await p.load()) as ReturnType<typeof named>).settings.name).toBe('B');
  });

  it('an older snapshot never overwrites a newer save', async () => {
    const p = browserPersistence();
    p.saveSync!(named('A'), 1); // the tab hid mid-write
    await p.save(named('B'), 2); // came back, edited more, saved
    expect(((await p.load()) as ReturnType<typeof named>).settings.name).toBe('B');
  });

  it('a save of an older change does not drop a newer snapshot', async () => {
    const p = browserPersistence();
    p.saveSync!(named('C'), 5);
    await p.save(named('A'), 3);
    expect(((await p.load()) as ReturnType<typeof named>).settings.name).toBe('C');
  });

  it('reads data saved before stamps existed', () => {
    expect(unstamp({ settings: {} })).toEqual({ at: 0, data: { settings: {} } });
    expect(unstamp({ at: 4, data: 1 })).toEqual({ at: 4, data: 1 });
    expect(unstamp(undefined)).toBeNull();
  });
});
