import { afterEach, describe, expect, it, vi } from 'vitest';
import { FILE_MESSAGES, MAX_BYTES, StatementFileError, decodeText, fileKind } from '../import/file';

const bytes = (...parts: (string | number[])[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...Buffer.from(p)] : p)));
const utf16le = (text: string) => [...Buffer.from(text, 'utf16le')];
const utf16be = (text: string) => [...Buffer.from(text, 'utf16le').swap16()];
/** Russian text as Windows-1251 bytes. */
const cp1251 = (text: string) =>
  [...text].map((ch) => {
    const c = ch.codePointAt(0)!;
    return c >= 0x410 && c <= 0x44f ? c - 0x410 + 0xc0 : c;
  });
const ZIP = [0x50, 0x4b, 0x03, 0x04];
const CSV = 'Date,Description,Amount\n01/11/2026,Coffee,-1.50\n';

function refused(run: () => unknown): string {
  try {
    run();
  } catch (e) {
    expect(e).toBeInstanceOf(StatementFileError);
    return (e as Error).message;
  }
  throw new Error('expected the file to be refused');
}

afterEach(() => vi.unstubAllGlobals());

describe('a file error', () => {
  it('carries its own name', () => {
    expect(new StatementFileError('x').name).toBe('StatementFileError');
  });
});

describe('deciding what a chosen file is, at the edges', () => {
  it('goes by the last extension of a name', () => {
    expect(fileKind('statement.png.csv', '', bytes(CSV))).toBe('text');
    expect(refused(() => fileKind('statement.csv.png', '', bytes(CSV)))).toBe(
      FILE_MESSAGES.notStatement,
    );
  });
  it('refuses every image, media, archive, document and installer extension', () => {
    const all =
      'png jpg jpeg gif webp heic heif avif bmp tif tiff svg ico mp3 m4a wav aac ogg flac mp4 mov ' +
      'm4v avi mkv webm zip gz tgz 7z rar bz2 xz doc docx odt pages rtf ppt pptx key odp exe dmg ' +
      'pkg apk msi iso';
    for (const e of all.split(' ')) {
      expect(
        refused(() => fileKind(`statement.${e}`, '', bytes(CSV))),
        e,
      ).toBe(FILE_MESSAGES.notStatement);
    }
  });
  it('asks for a CSV for every spreadsheet extension', () => {
    for (const e of ['xls', 'xlsx', 'xlsm', 'xlsb', 'ods', 'numbers']) {
      expect(
        refused(() => fileKind(`statement.${e.toUpperCase()}`, '', bytes(ZIP, CSV))),
        e,
      ).toBe(FILE_MESSAGES.spreadsheet);
    }
  });
  it('asks for a CSV for a spreadsheet with no known first bytes, when it is binary', () => {
    const junk = Array.from({ length: 200 }, (_, i) => (i % 2 ? 0x01 : 0x41));
    expect(refused(() => fileKind('statement.xls', '', bytes(junk)))).toBe(
      FILE_MESSAGES.spreadsheet,
    );
  });
  it('refuses an archive or an old Office file under a statement name', () => {
    expect(refused(() => fileKind('statement.csv', 'text/csv', bytes(ZIP, CSV)))).toBe(
      FILE_MESSAGES.notStatement,
    );
    expect(
      refused(() => fileKind('statement.csv', 'text/csv', bytes([0xd0, 0xcf, 0x11, 0xe0], CSV))),
    ).toBe(FILE_MESSAGES.notStatement);
  });
  it('refuses a WebP image, and only a WebP image, by its two marks', () => {
    const webp = bytes('RIFF', [0x24, 0, 0, 0], 'WEBPVP8 ');
    expect(refused(() => fileKind('statement.csv', '', webp))).toBe(FILE_MESSAGES.notStatement);
    expect(fileKind('statement.csv', '', bytes('RIFFLE,1,2\nWEB,3,4\n'))).toBe('text');
    expect(fileKind('statement.csv', '', bytes('Payee,X,WEBP shop\n'))).toBe('text');
  });
  it('looks for the PDF header in the first kilobyte only', () => {
    const pad = (n: number) => 'a'.repeat(n);
    expect(fileKind('statement.csv', '', bytes(pad(1023), '%PDF-1.7', pad(100)))).toBe('pdf');
    expect(fileKind('statement.csv', '', bytes(pad(1024), '%PDF-1.7', pad(100)))).toBe('text');
    expect(fileKind('statement.csv', '', bytes(pad(2000), '%PDF-1.7', pad(100)))).toBe('text');
  });
  it('takes a file of exactly the size limit', () => {
    expect(fileKind('statement.csv', '', new Uint8Array(MAX_BYTES).fill(0x61))).toBe('text');
  });
  it('sends a file typed as a PDF to the PDF reader, whatever its name', () => {
    expect(fileKind('statement', 'application/pdf', bytes('not a header'))).toBe('pdf');
  });
  it('reads UTF-16 text saved under a spreadsheet name, marked or not, long or short', () => {
    expect(fileKind('statement.xls', '', bytes([0xff, 0xfe], utf16le(CSV)))).toBe('text');
    expect(fileKind('statement.xls', '', bytes([0xfe, 0xff], utf16be(CSV)))).toBe('text');
    expect(fileKind('statement.xls', '', bytes([0xff, 0xfe], utf16le('a,')))).toBe('text');
    expect(fileKind('statement.xls', '', bytes([0xfe, 0xff], utf16be('a,')))).toBe('text');
    expect(fileKind('statement.xls', '', bytes(utf16le(CSV)))).toBe('text');
  });
});

describe('reading a text export, at the edges', () => {
  it('reads UTF-16 with either byte-order mark, however short', () => {
    expect(decodeText(bytes([0xff, 0xfe], utf16le('a,')))).toBe('a,');
    expect(decodeText(bytes([0xfe, 0xff], utf16be('a,')))).toBe('a,');
  });
  it('reads UTF-16 with no byte-order mark, in either byte order, from four characters up', () => {
    expect(decodeText(bytes(utf16le(CSV)))).toBe(CSV);
    expect(decodeText(bytes(utf16be(CSV)))).toBe(CSV);
    expect(decodeText(bytes(utf16le('Łabc')))).toBe('Łabc');
    expect(decodeText(bytes(utf16be('Łabc')))).toBe('Łabc');
  });
  it('does not take fewer than four characters for UTF-16 without a mark', () => {
    expect(refused(() => decodeText(bytes(utf16le('a,b'))))).toBe(FILE_MESSAGES.notStatement);
    expect(refused(() => decodeText(bytes(utf16be('a,b'))))).toBe(FILE_MESSAGES.notStatement);
  });
  it('takes text for UTF-16 only when well over half of every other byte is zero', () => {
    // Six characters in ten with a zero byte is not enough; seven is.
    expect(decodeText(bytes(utf16le('日本語日abcdefg')))).toBe('日本語日abcdefg');
    expect(refused(() => decodeText(bytes(utf16le('日本語日abcdef'))))).toBe(
      FILE_MESSAGES.notStatement,
    );
    expect(refused(() => decodeText(bytes(utf16be('日本語日abcdef'))))).toBe(
      FILE_MESSAGES.notStatement,
    );
    // One zero in ten on the other side is too many.
    expect(refused(() => decodeText(bytes(utf16le('Āabcdefghi'))))).toBe(
      FILE_MESSAGES.notStatement,
    );
    expect(refused(() => decodeText(bytes(utf16be('Āabcdefghi'))))).toBe(
      FILE_MESSAGES.notStatement,
    );
  });

  it('judges UTF-16 by whole pairs of bytes: a last odd byte is not counted', () => {
    // Thirty characters, two of them with a zero in the other half of the pair: just under the
    // one in ten allowed. A stray zero byte after the last pair does not make it three.
    const text = 'ĀĀ' + 'Date,Description,Amount\n1,a,';
    expect(text).toHaveLength(30);
    expect(decodeText(bytes(utf16le(text), [0]))).toBe(text + '\uFFFD');
  });
  it('does not let padding at the end water down what comes before it', () => {
    // One control character in ten is binary, however many zero bytes follow.
    expect(refused(() => decodeText(bytes('abcdefghi', [0x01], [0, 0, 0, 0])))).toBe(
      FILE_MESSAGES.notStatement,
    );
  });

  it('says a file is empty when it holds nothing, only padding, or only marks', () => {
    expect(refused(() => decodeText(new Uint8Array(0)))).toBe(FILE_MESSAGES.empty);
    expect(refused(() => decodeText(new Uint8Array(16)))).toBe(FILE_MESSAGES.empty);
    expect(refused(() => decodeText(bytes(' '.repeat(40), [0x01])))).toBe(FILE_MESSAGES.empty);
    expect(refused(() => decodeText(bytes([0xef, 0xbb, 0xbf, 0xef, 0xbb, 0xbf])))).toBe(
      FILE_MESSAGES.empty,
    );
  });
  it('calls a file binary above one odd character in twenty', () => {
    expect(decodeText(bytes('a'.repeat(19), [0x01]))).toHaveLength(20);
    expect(refused(() => decodeText(bytes('a'.repeat(18), [0x01])))).toBe(
      FILE_MESSAGES.notStatement,
    );
  });
  it('counts characters that could not be decoded as odd ones', () => {
    const loneSurrogates = Array.from({ length: 20 }, () => [0x00, 0xd8]).flat();
    expect(refused(() => decodeText(bytes([0xff, 0xfe], loneSurrogates)))).toBe(
      FILE_MESSAGES.notStatement,
    );
  });
  it('judges the first 64 KB, and no padding at the end', () => {
    const long = bytes('a'.repeat(64 * 1024), Array<number>(20_000).fill(0x01));
    expect(decodeText(long)).toHaveLength(64 * 1024 + 20_000);
    const padded = bytes([0], 'a'.repeat(30), [0, 0, 0, 0, 0]);
    expect(decodeText(padded)).toHaveLength(36);
  });
});

describe('older encodings', () => {
  // A few bytes that are not UTF-8 and name no column: the reader's language decides.
  it.each([
    ['ja', [0x93, 0xfa], '日'],
    ['zh', [0xc8, 0xd5], '日'],
    ['zh-TW', [0xa4, 0xe9], '日'],
    ['ko', [0xc0, 0xcf], '일'],
    ['ar', [0xc7], 'ا'],
    ['el', [0xc1], 'Α'],
    ['tr', [0xfd], 'ı'],
    ['he', [0xe0], 'א'],
    ['lt', [0xe0], 'ą'],
    ['vi', [0xd5], 'Ơ'],
    ['th', [0xa1], 'ก'],
  ])('are read as the one that goes with %s', (language, raw, text) => {
    expect(decodeText(bytes(raw), [language])).toBe(text);
  });

  it('go by the first of the reader’s languages that an encoding serves', () => {
    expect(decodeText(bytes([0xe9]), ['fr', 'ru'])).toBe('é');
    expect(decodeText(bytes([0xe9]), ['ru', 'fr'])).toBe('й');
    expect(decodeText(bytes([0xe9]), [])).toBe('é');
  });
  it('put an exact language tag before the bare language', () => {
    expect(decodeText(bytes([0xa4, 0xe9]), ['zh-TW', 'en'])).toBe('日');
  });
  it('pass over an encoding the bytes are not valid in', () => {
    expect(decodeText(bytes([0xc1, 0x20, 0x41]), ['ko', 'el'])).toBe('Α A');
    expect(decodeText(bytes([0xc1, 0x20, 0x41]), ['ko', 'el-GR'])).toBe('Α A');
  });
  it('read a long file whose first 64 KB end in the middle of a character', () => {
    const text = decodeText(bytes('a', Array<number[]>(40_000).fill([0x93, 0xfa]).flat()), ['ja']);
    expect(text.slice(0, 3)).toBe('a日日');
    expect(text).toHaveLength(40_001);
  });
  it('go by the headings before the language, counting only columns that are named', () => {
    const table = bytes(cp1251('Date;Amount;Остаток\n01/11/2026;1.50;98.50\n'));
    expect(decodeText(table, [])).toContain('Остаток');
  });
  it('look for headings in the first forty rows and the first 8,192 characters only', () => {
    const head = cp1251('Дата,Описание,Сумма\n');
    const western = (b: Uint8Array) => new TextDecoder('windows-1252').decode(b);
    const near = bytes('x\n'.repeat(39), head);
    expect(decodeText(near, ['fr'])).toContain('Дата,Описание,Сумма');
    const far = bytes('x\n'.repeat(40), head);
    expect(decodeText(far, ['fr'])).toBe(western(far));
    const wide = bytes('x'.repeat(8192), '\n', head);
    expect(decodeText(wide, ['fr'])).toBe(western(wide));
  });

  describe('with no languages given', () => {
    it('ask the browser for its list', () => {
      vi.stubGlobal('navigator', { languages: ['el', 'en'], language: 'en' });
      expect(decodeText(bytes([0xc1]))).toBe('Α');
    });
    it('ask the browser for its one language when it has no list', () => {
      vi.stubGlobal('navigator', { language: 'el' });
      expect(decodeText(bytes([0xc1]))).toBe('Α');
      vi.stubGlobal('navigator', { languages: [], language: 'el' });
      expect(decodeText(bytes([0xc1]))).toBe('Α');
    });
    it('fall back to the Western one where there is no browser at all', () => {
      const saved = Object.getOwnPropertyDescriptor(globalThis, 'navigator')!;
      delete (globalThis as { navigator?: unknown }).navigator;
      try {
        expect(typeof navigator).toBe('undefined');
        expect(decodeText(bytes([0xc1]))).toBe('Á');
      } finally {
        Object.defineProperty(globalThis, 'navigator', saved);
      }
    });
  });
});
