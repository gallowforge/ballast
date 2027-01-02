import { roleFor, type Role } from './detect';
import { namesBalance } from './statement';
import { looksLikeAmount, looksLikeDate } from './values';

/** A run of text on a PDF page, top-left origin, in PDF points. */
export interface TextItem {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
  page: number;
}

export interface Cell {
  text: string;
  x0: number;
  x1: number;
}

export interface Line {
  page: number;
  y: number;
  h: number;
  cells: Cell[];
}

/** Groups text runs into lines (same baseline) and joins nearby runs into cells. */
export function groupLines(items: readonly TextItem[]): Line[] {
  const lines: Line[] = [];
  const pages = new Map<number, TextItem[]>();
  for (const it of items) {
    if (!it.str.trim()) continue;
    const list = pages.get(it.page) ?? [];
    list.push(it);
    pages.set(it.page, list);
  }
  for (const [page, list] of [...pages].sort((a, b) => a[0] - b[0])) {
    list.sort((a, b) => a.y - b.y || a.x - b.x);
    let current: { y: number; h: number; items: TextItem[] } | null = null;
    const flush = () => {
      if (current) lines.push({ page, y: current.y, h: current.h, cells: toCells(current.items) });
    };
    for (const it of list) {
      const tol = Math.max(2, Math.min(it.h, current?.h ?? it.h) * 0.45);
      if (current && Math.abs(it.y - current.y) <= tol) current.items.push(it);
      else {
        flush();
        current = { y: it.y, h: it.h || 8, items: [it] };
      }
    }
    flush();
  }
  return lines;
}

function toCells(items: TextItem[]): Cell[] {
  const sorted = [...items].sort((a, b) => a.x - b.x);
  const cells: Cell[] = [];
  for (const it of sorted) {
    const charW = it.w / Math.max(1, it.str.length) || 4;
    const last = cells[cells.length - 1];
    const gap = last ? it.x - last.x1 : Infinity;
    if (last && gap < Math.max(2.5, charW * 1.3)) {
      last.text +=
        (gap > charW * 0.2 && !last.text.endsWith(' ') && !it.str.startsWith(' ') ? ' ' : '') +
        it.str;
      last.x1 = Math.max(last.x1, it.x + it.w);
    } else cells.push({ text: it.str, x0: it.x, x1: it.x + it.w });
  }
  return cells
    .map((c) => ({ ...c, text: c.text.replace(/\s+/g, ' ').trim() }))
    .filter((c) => c.text);
}

interface Column {
  role: Role;
  name: string;
  x0: number;
  x1: number;
}

const NUMERIC: Role[] = ['debit', 'credit', 'amount', 'balance'];
const FOOTER = /^(page\s*\d+(\s*(of|\/)\s*\d+)?|\d+\s*(of|\/)\s*\d+)$/i;

function headerColumns(line: Line): Column[] | null {
  const cols: Column[] = [];
  for (const cell of line.cells) {
    const role = roleFor(cell.text);
    if (role) cols.push({ role, name: cell.text, x0: cell.x0, x1: cell.x1 });
  }
  const roles = new Set(cols.map((c) => c.role));
  const hasDate = roles.has('date') || roles.has('valueDate');
  const hasMoney = NUMERIC.some((r) => roles.has(r));
  return roles.size >= 3 && hasDate && hasMoney ? cols : null;
}

function isHeaderRepeat(line: Line, header: Column[]): boolean {
  const roles = line.cells.map((c) => roleFor(c.text)).filter(Boolean);
  return roles.length >= Math.min(3, header.length);
}

/** Written like money: with a decimal mark, which a reference or a card number does not have. */
const isMoney = (text: string) => looksLikeAmount(text) && /[.,]\d/.test(text);

/**
 * Gives every figure the column it is nearest to. A column holds one figure: when two want it,
 * the nearer one gets it and the other is left as text.
 */
function placeFigures(
  figures: readonly Cell[],
  columns: readonly number[],
  distance: (cell: Cell, column: number) => number,
): Map<Cell, number> {
  const taken = new Map<number, { cell: Cell; d: number }>();
  for (const cell of figures) {
    let best = columns[0]!;
    for (const c of columns) if (distance(cell, c) < distance(cell, best)) best = c;
    const d = distance(cell, best);
    const holder = taken.get(best);
    if (!holder || d < holder.d) taken.set(best, { cell, d });
  }
  return new Map([...taken].map(([column, { cell }]) => [cell, column]));
}

/**
 * Rebuilds the transaction table from a statement's lines. With a header row, cells are placed
 * by their position under each heading: numbers by right edge (amounts are right-aligned), on
 * whichever side of the date their headings stand, dates by order, text into the description. Lines
 * without a date continue the row above; one with a figure of its own under a money heading is kept
 * apart, so that the parser can say it was left out.
 */
export function linesToTable(lines: readonly Line[]): string[][] | null {
  let headerIdx = -1;
  let cols: Column[] | null = null;
  for (let i = 0; i < lines.length; i++) {
    cols = headerColumns(lines[i]!);
    if (cols) {
      headerIdx = i;
      break;
    }
  }
  if (!cols) return clusterTable(lines);

  if (!cols.some((c) => c.role === 'description')) {
    // Give text a home: the gap after the last date column.
    const lastDate = Math.max(
      ...cols.filter((c) => c.role === 'date' || c.role === 'valueDate').map((c) => c.x1),
    );
    cols.push({ role: 'description', name: 'Description', x0: lastDate + 1, x1: lastDate + 2 });
  }
  cols.sort((a, b) => a.x0 - b.x0);
  const out: string[][] = [cols.map((c) => c.name)];
  const index = (role: Role) => cols!.findIndex((c) => c.role === role);
  const descIdx = index('description');
  const dateCols = cols
    .map((c, i) => (c.role === 'date' || c.role === 'valueDate' ? i : -1))
    .filter((i) => i >= 0);
  const numCols = cols.map((c, i) => (NUMERIC.includes(c.role) ? i : -1)).filter((i) => i >= 0);
  const refIdx = index('reference');
  const curIdx = index('currency');
  // Money headings stand right of the date, left of it, or on both sides.
  const dateX = cols[dateCols[0]!]!.x0;
  const before = numCols.filter((i) => cols![i]!.x1 <= dateX);
  const after = numCols.filter((i) => cols![i]!.x1 > dateX);
  const lastBeforeX = Math.max(...before.map((i) => cols![i]!.x1));
  const firstAfterX = Math.min(...after.map((i) => cols![i]!.x0));
  const fromHeading = (cell: Cell, i: number) => {
    const c = cols![i]!;
    return Math.min(
      Math.abs(cell.x1 - c.x1),
      Math.abs((cell.x0 + cell.x1) / 2 - (c.x0 + c.x1) / 2),
    );
  };

  let row: string[] | null = null;
  /** The line above is part of the transactions. */
  let within = false;
  let lastY = 0;
  let lastPage = -1;
  for (const line of lines.slice(headerIdx + 1)) {
    if (isHeaderRepeat(line, cols)) continue;
    const text = line.cells.map((c) => c.text).join(' ');
    if (FOOTER.test(text.trim())) continue;
    const cells: string[] = Array<string>(cols.length).fill('');
    let numbers = 0;
    const left = line.cells.filter((c) => c.x1 <= lastBeforeX + 40);
    const dates = line.cells
      .filter((c) => looksLikeDate(c.text) && c.x1 < firstAfterX)
      .slice(0, dateCols.length);
    const placed = new Map([
      ...placeFigures(
        left.filter((c) => isMoney(c.text)),
        before,
        fromHeading,
      ),
      ...placeFigures(
        line.cells.filter((c) => isMoney(c.text) && !dates.includes(c) && c.x0 >= firstAfterX - 40),
        after,
        fromHeading,
      ),
    ]);
    for (const cell of line.cells) {
      if (placed.has(cell)) {
        cells[placed.get(cell)!] = cell.text;
        numbers++;
        continue;
      }
      if (dates.includes(cell)) {
        cells[dateCols[dates.indexOf(cell)]!] = cell.text;
        continue;
      }
      const center = (cell.x0 + cell.x1) / 2;
      if (refIdx >= 0 && center >= cols[refIdx]!.x0 - 4 && center <= cols[refIdx]!.x1 + 30)
        cells[refIdx] = cell.text;
      else if (
        curIdx >= 0 &&
        /^[A-Z]{3}$/.test(cell.text) &&
        Math.abs(center - (cols[curIdx]!.x0 + cols[curIdx]!.x1) / 2) < 30
      )
        cells[curIdx] = cell.text;
      else cells[descIdx] = `${cells[descIdx]} ${cell.text}`.trim();
    }
    const desc = cells[descIdx]!;
    const near = line.page === lastPage && line.y - lastY < line.h * 2.6;
    if (dates.length) {
      row = cells;
      within = true;
      out.push(row);
    } else if (row && numbers === 0 && desc && near) {
      row[descIdx] = `${row[descIdx]} ${desc}`.trim();
    } else if (numbers > 0 || desc) {
      // A transaction whose date is missing or cannot be read stands right under the others.
      const undated: boolean = within && near && numbers > 0 && !!desc && !namesBalance(desc);
      // Opening and closing balance lines keep their place so the parser can read them.
      if (undated || /balance|brought|carried/i.test(text)) out.push(cells);
      within = undated || (within && near && numbers === 0);
      row = null;
    }
    lastY = line.y;
    lastPage = line.page;
  }
  return out.length > 1 ? out : null;
}

/**
 * No header row: keep lines that start with a date, put the text in a description, and sort the
 * numbers into columns by clustering their right edges across the whole statement.
 */
function clusterTable(lines: readonly Line[]): string[][] | null {
  const rows = lines.filter((l) => l.cells[0] && looksLikeDate(l.cells[0].text));
  if (rows.length < 2) return null;
  const edges: number[] = [];
  for (const l of rows) for (const c of l.cells.slice(1)) if (isMoney(c.text)) edges.push(c.x1);
  edges.sort((a, b) => a - b);
  const clusters: number[][] = [];
  for (const e of edges) {
    const last = clusters[clusters.length - 1];
    if (last && e - last[last.length - 1]! < 18) last.push(e);
    else clusters.push([e]);
  }
  const centers = clusters
    .filter((c) => c.length >= Math.max(2, rows.length * 0.15))
    .map((c) => c.reduce((s, v) => s + v, 0) / c.length);
  if (!centers.length) return null;
  const names =
    centers.length >= 3
      ? [...centers.slice(0, -3).map(() => 'Amount'), 'Debit', 'Credit', 'Balance']
      : centers.length === 2
        ? ['Amount', 'Balance']
        : ['Amount'];
  const out: string[][] = [['Date', 'Description', ...names]];
  for (const l of rows) {
    const nums: string[] = Array<string>(centers.length).fill('');
    const text: string[] = [];
    const rest = l.cells.slice(1);
    const placed = placeFigures(
      rest.filter((c) => isMoney(c.text)),
      [...centers.keys()],
      (c, i) => Math.abs(c.x1 - centers[i]!),
    );
    for (const c of rest) {
      if (placed.has(c)) nums[placed.get(c)!] = c.text;
      else if (!looksLikeDate(c.text) || text.length) text.push(c.text);
    }
    out.push([l.cells[0]!.text, text.join(' '), ...nums]);
  }
  return out;
}

/** All the text of the first page, for what the statement says about itself (its currency). */
export function pageText(items: readonly TextItem[], page = 1): string {
  return groupLines(items.filter((i) => i.page === page))
    .map((l) => l.cells.map((c) => c.text).join(' '))
    .join('\n');
}
