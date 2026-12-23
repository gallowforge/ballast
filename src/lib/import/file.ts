import { CONTROL_CHARS, parseCSV } from './csv';
import { roleFor } from './detect';
import { PdfNoTextError } from './pdf-text';

/**
 * What a chosen file is, decided before anything tries to read it: a PDF for pdf.js, text for the
 * CSV reader, or something that is not a statement at all, said plainly. Every message a person
 * can see comes from here or from the PDF reader's own errors, never from a library's internals.
 */

/** A problem with the file itself, worded for the person who chose it. */
export class StatementFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StatementFileError';
  }
}

export const MAX_BYTES = 25 * 1024 * 1024;

export const FILE_MESSAGES = {
  tooBig: 'That file is over 25 MB, which is far bigger than a statement. Is it the right file?',
  empty: 'This file is empty: there is nothing in it to read. Try downloading the statement again.',
  notStatement: 'This does not look like a statement. Ballast reads PDF and CSV files.',
  spreadsheet:
    'This is a spreadsheet file, which Ballast cannot open directly. Save it as CSV from your spreadsheet app, then bring that in.',
  noRows:
    'Ballast found no rows of transactions in this file. Is it the CSV export of a statement?',
  noPdfTable:
    'Ballast read this PDF but could not find a table of transactions in it. If your bank offers a CSV export, that will work.',
  damagedPdf:
    "This PDF could not be opened. It may be damaged: download the statement again, or use your bank's CSV export.",
  unreadable: 'Ballast could not read this file. Is it a statement in PDF or CSV form?',
} as const;

export type FileKind = 'pdf' | 'text';

const ext = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? '';

/** Formats that are never a statement, whatever their content. */
const NOT_STATEMENT_EXT = new Set(
  (
    'png jpg jpeg gif webp heic heif avif bmp tif tiff svg ico mp3 m4a wav aac ogg flac mp4 mov ' +
    'm4v avi mkv webm zip gz tgz 7z rar bz2 xz doc docx odt pages rtf ppt pptx key odp exe dmg ' +
    'pkg apk msi iso'
  ).split(' '),
);
const SPREADSHEET_EXT = new Set(['xls', 'xlsx', 'xlsm', 'xlsb', 'ods', 'numbers']);

function startsWith(bytes: Uint8Array, sig: number[], at = 0): boolean {
  return sig.every((b, i) => bytes[at + i] === b);
}

/** "%PDF-" in the first kilobyte, where readers look for it. */
function hasPdfHeader(bytes: Uint8Array): boolean {
  const end = Math.min(bytes.length - 4, 1024);
  for (let i = 0; i < end; i++)
    if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d], i)) return true;
  return false;
}

/** Images, media and archives, recognised by their first bytes. */
function binarySignature(bytes: Uint8Array): 'archive' | 'other' | null {
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) || startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0]))
    return 'archive'; // zip (xlsx, docx, ods, numbers) or the old Office container (xls, doc)
  if (
    startsWith(bytes, [0x89, 0x50, 0x4e, 0x47]) || // PNG
    startsWith(bytes, [0xff, 0xd8, 0xff]) || // JPEG
    startsWith(bytes, [0x47, 0x49, 0x46, 0x38]) || // GIF
    startsWith(bytes, [0x1f, 0x8b]) || // gzip
    (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
      startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) || // WebP
    startsWith(bytes, [0x66, 0x74, 0x79, 0x70], 4) // HEIC, MP4, MOV
  )
    return 'other';
  return null;
}

function isBlank(bytes: Uint8Array): boolean {
  for (const b of bytes) if (b !== 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d) return false;
  return true;
}

/**
 * Which reader gets the file. Throws a StatementFileError for a file that is empty, too big, or
 * plainly something else (an image, a document, an archive), so it never reaches the CSV reader.
 */
export function fileKind(name: string, type: string, bytes: Uint8Array): FileKind {
  if (bytes.length > MAX_BYTES) throw new StatementFileError(FILE_MESSAGES.tooBig);
  if (isBlank(bytes)) throw new StatementFileError(FILE_MESSAGES.empty);
  const sig = binarySignature(bytes);
  // An image or archive can carry "%PDF-" in its metadata; only a file that is not one is a PDF.
  if (!sig && hasPdfHeader(bytes)) return 'pdf';
  const e = ext(name);
  // Text saved as UTF-16 (often a tab-separated export named .xls) is text, not a spreadsheet.
  const utf16 =
    startsWith(bytes, [0xff, 0xfe]) ||
    startsWith(bytes, [0xfe, 0xff]) ||
    (!sig && !!unmarkedUtf16(bytes));
  if (SPREADSHEET_EXT.has(e) && !utf16 && (sig || looksBinary(bytes)))
    throw new StatementFileError(FILE_MESSAGES.spreadsheet);
  if (sig || NOT_STATEMENT_EXT.has(e) || /^(image|audio|video|font|model)\//.test(type))
    throw new StatementFileError(FILE_MESSAGES.notStatement);
  // Named as a PDF but without the header: pdf.js still tries, since it can mend some damage.
  if (e === 'pdf' || type === 'application/pdf') return 'pdf';
  return 'text';
}

const SAMPLE = 64 * 1024;

/** True when more than one character in twenty is a control character or undecodable. */
function binaryShare(text: string): boolean {
  // Some exports pad their end with NUL bytes; that padding says nothing about the content.
  const s = text.replace(/\u0000+$/, '').slice(0, SAMPLE);
  if (!s.length) return false;
  const odd = s.match(CONTROL_CHARS)?.length ?? 0;
  const lost = s.match(/\uFFFD/g)?.length ?? 0;
  return (odd + lost) / s.length > 0.05;
}

function looksBinary(bytes: Uint8Array): boolean {
  return binaryShare(new TextDecoder('windows-1252').decode(bytes.subarray(0, SAMPLE)));
}

/**
 * The encodings exports were saved in before UTF-8, by the language of the people who use them.
 * The file's own headings decide which one it is; the browser's language only breaks a tie.
 */
const LEGACY: [encoding: string, languages: string][] = [
  ['windows-1252', 'en fr de es pt it nl sv da nb no fi is id ms'],
  ['shift_jis', 'ja'],
  ['gb18030', 'zh'],
  ['big5', 'zh-tw zh-hk zh-hant'],
  ['euc-kr', 'ko'],
  ['windows-1251', 'ru uk bg sr mk be'],
  ['windows-1250', 'pl cs sk hu ro hr sl'],
  ['windows-1256', 'ar fa ur'],
  ['windows-1253', 'el'],
  ['windows-1254', 'tr az'],
  ['windows-1255', 'he'],
  ['windows-1257', 'lt lv et'],
  ['windows-1258', 'vi'],
  ['windows-874', 'th'],
];

function browserLanguages(): readonly string[] {
  const nav = typeof navigator === 'undefined' ? undefined : navigator;
  return nav?.languages?.length ? nav.languages : nav?.language ? [nav.language] : [];
}

/** How many different columns the best heading row names, reading the text as a table. */
function headingScore(text: string): number {
  let best = 0;
  for (const row of parseCSV(text.slice(0, 8192)).slice(0, 40))
    best = Math.max(best, new Set(row.map(roleFor).filter(Boolean)).size);
  return best;
}

/** UTF-16 saved without a byte-order mark: every other byte of plain text is zero. */
function unmarkedUtf16(bytes: Uint8Array): 'utf-16le' | 'utf-16be' | null {
  const n = Math.min(bytes.length & ~1, 4096);
  if (n < 8) return null;
  let even = 0;
  let odd = 0;
  for (let i = 0; i < n; i += 2) {
    if (bytes[i] === 0) even++;
    if (bytes[i + 1] === 0) odd++;
  }
  const pairs = n / 2;
  if (odd > pairs * 0.6 && even < pairs * 0.1) return 'utf-16le';
  if (even > pairs * 0.6 && odd < pairs * 0.1) return 'utf-16be';
  return null;
}

/**
 * Text that is not UTF-8, in the encoding under which it reads as a statement: the one whose
 * heading row names the most columns. With no headings to go by, the encoding that goes with the
 * browser's language, and failing that the Western one.
 */
function decodeLegacy(bytes: Uint8Array, languages: readonly string[]): string {
  const sample = bytes.subarray(0, SAMPLE);
  const tags = languages.map((l) => l.toLowerCase());
  // The position of the first language an encoding serves, exact tags ("zh-tw") before bare
  // languages ("zh"); encodings for none of the reader's languages come last, in list order.
  const rank = (langs: string) => {
    const mine = langs.split(' ');
    const at = tags.findIndex((t) => mine.includes(t) || mine.includes(t.split('-')[0]!));
    const exact = tags.some((t) => mine.includes(t));
    return at < 0 ? tags.length + 1 : at - (exact ? 0.5 : 0);
  };
  const order = LEGACY.map(([encoding, langs], i) => ({ encoding, rank: rank(langs), i })).sort(
    (a, b) => a.rank - b.rank || a.i - b.i,
  );
  let best: { encoding: string; score: number } | undefined;
  for (const { encoding } of order) {
    let text: string;
    try {
      // As a stream, so a sample that ends in the middle of a character is not an error.
      text = new TextDecoder(encoding, { fatal: true }).decode(sample, { stream: true });
    } catch {
      continue; // not valid in this encoding, or one this browser does not carry
    }
    const score = headingScore(text);
    if (!best || score > best.score) best = { encoding, score };
  }
  return new TextDecoder(best?.encoding ?? 'windows-1252').decode(bytes);
}

/**
 * Bytes to text: UTF-8 (with or without a byte-order mark), UTF-16 (with or without one), or one
 * of the older encodings bank exports are still saved in around the world: Western, Central
 * European, Cyrillic, Greek, Turkish, Hebrew, Arabic, Baltic, Vietnamese, Thai, Japanese, Chinese
 * and Korean. A file that decodes to mostly control characters is binary, not a statement; a stray
 * one here and there is dropped by the CSV reader.
 */
export function decodeText(
  bytes: Uint8Array,
  languages: readonly string[] = browserLanguages(),
): string {
  let text: string;
  const unmarked = unmarkedUtf16(bytes);
  if (startsWith(bytes, [0xff, 0xfe])) text = new TextDecoder('utf-16le').decode(bytes);
  else if (startsWith(bytes, [0xfe, 0xff])) text = new TextDecoder('utf-16be').decode(bytes);
  else if (unmarked) text = new TextDecoder(unmarked).decode(bytes);
  else {
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      text = decodeLegacy(bytes, languages);
    }
  }
  if (binaryShare(text)) throw new StatementFileError(FILE_MESSAGES.notStatement);
  if (
    !text
      .replace(CONTROL_CHARS, '')
      .replace(/^\uFEFF/, '')
      .trim()
  )
    throw new StatementFileError(FILE_MESSAGES.empty);
  return text;
}

/** The sentence to show when reading failed: Ballast's own words, never a library's. */
export function readFailure(err: unknown, kind: FileKind): string {
  // Ballast's own errors are already in plain words (a scanned page has no text, for one).
  if (err instanceof StatementFileError || err instanceof PdfNoTextError) return err.message;
  return kind === 'pdf' ? FILE_MESSAGES.damagedPdf : FILE_MESSAGES.unreadable;
}
