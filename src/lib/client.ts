/** Starts the store in the browser and handles the URL switches (?demo=1, ?add=1). */
import { backupFileName, backupJSON } from './backup';
import { toast, type ToastInput } from './bus';
import { today } from './dates';
import { untouched } from './defaults';
import { browserPersistence } from './store/persist';
import {
  apply,
  canUndo,
  flushSync,
  getState,
  isReady,
  lastChange,
  start,
  undo,
} from './store/store';
import { replaceAll } from './store/ops';

let booted: Promise<void> | null = null;
let kept = false;

/** True when a link to the demo was opened over someone's own data, which was left as it is. */
export function demoDeclined(): boolean {
  return kept;
}

export function boot(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (!booted) {
    addEventListener('pagehide', flushSync);
    document.addEventListener(
      'visibilitychange',
      () => document.visibilityState === 'hidden' && flushSync(),
    );
  }
  booted ??= begin();
  return booted;
}

async function begin(): Promise<void> {
  const params = new URLSearchParams(location.search);
  // The demo is fetched only when a link asks for it, and before the data is shown, so it is the
  // first thing to appear.
  const demo = params.get('demo') === '1' ? await import('./demo').catch(() => null) : null;
  await start(browserPersistence());
  if (!isReady()) return;
  if (demo) {
    const d = getState();
    if (d.settings.demo || untouched(d)) apply(replaceAll(demo.buildDemo(today())));
    else kept = true;
    params.delete('demo');
    const q = params.toString();
    history.replaceState(history.state, '', location.pathname + (q ? `?${q}` : '') + location.hash);
  }
  if (getState().txns.length) void protect();
}

/** Asks the browser to keep this site's data even when storage runs low. */
export async function protect(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

/** Hands a file to the browser to save. */
export function download(name: string, text: string, type: string): void {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function exportBackup(): void {
  download(backupFileName(), backupJSON(getState()), 'application/json');
  toast({ message: 'Backup sent to your downloads', tone: 'good' });
}

/** The Undo button for a message about the change just made. It takes back that change only. */
export function undoAction(): ToastInput['action'] {
  const id = lastChange();
  if (id === null) return undefined;
  const run = () => {
    if (!undo(id))
      toast({
        tone: 'warn',
        message: `Not undone: something newer has changed since.${canUndo() ? ' The quick launcher undoes the newest change first.' : ''}`,
      });
  };
  return { label: 'Undo', run };
}

export async function loadDemo(): Promise<void> {
  const { buildDemo } = await import('./demo');
  apply(replaceAll(buildDemo(today())), 'Load demo data');
}
