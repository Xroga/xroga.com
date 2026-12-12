import { describe, expect, it } from 'vitest';
import { shiftFormula, traceCell } from '../sheet-audit';
import { excelDownloadUrl } from '../sheet-read';
import { readFileContents } from '../file-format';

const le16 = (n: number) => [n & 255, (n >> 8) & 255];
const le32 = (n: number) => [...le16(n & 0xffff), ...le16(n >>> 16)];
const rec = (type: number, data: number[]) => [...le16(type), ...le16(data.length), ...data];
const chars = (s: string) => [...s].map(c => c.charCodeAt(0));

/** A one-tab .xls: header, one FAT sector, one directory sector, then the workbook padded past the mini-stream cutoff. */
function xls(): Uint8Array {
  const sheet = [...rec(0x0809, [...le16(0x600), ...le16(0x10)]), ...rec(0x00fd, [...le16(0), ...le16(0), ...le16(0), ...le32(0)]), ...rec(0x027e, [...le16(1), ...le16(0), ...le16(0), ...le32((1200 << 2) | 2)]), ...rec(0x000a, [])];
  const globals = (at: number) => [...rec(0x0809, [...le16(0x600), ...le16(5)]), ...rec(0x0085, [...le32(at), 0, 0, 4, 0, ...chars('Data')]), ...rec(0x00fc, [...le32(1), ...le32(1), ...le16(4), 0, ...chars('Rent')]), ...rec(0x000a, [])];
  const book = [...globals(globals(0).length), ...sheet];
  while (book.length < 4096) book.push(0);
  const sectors = Math.ceil(book.length / 512);
  const file = new Uint8Array(512 * (3 + sectors));
  const set = (at: number, bytes: number[]) => file.set(bytes, at);
  set(0, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  set(30, [...le16(9), ...le16(6)]);
  set(44, [...le32(1), ...le32(1)]);
  set(56, [...le32(4096), ...le32(0xfffffffe), ...le32(0), ...le32(0xfffffffe), ...le32(0), ...le32(0)]);
  set(512, [...le32(0xfffffffd), ...le32(0xfffffffe), ...Array.from({ length: sectors }, (_, i) => le32(i === sectors - 1 ? 0xfffffffe : i + 3)).flat()]);
  set(1024, [...chars('Workbook').flatMap(c => [c, 0])]);
  set(1024 + 64, [...le16(18), 2]);
  set(1024 + 116, [...le32(2), ...le32(book.length)]);
  set(1536, book);
  return file;
}

describe('old Excel files', () => {
  it('reads cells of a .xls', async () => {
    const r = await readFileContents(xls(), { name: 'old.xls' });
    expect(r.text).toContain('Data (2 rows');
    expect(r.text).toContain('Rent');
    expect(r.text).toContain('1200');
  });
});

describe('Excel on SharePoint', () => {
  it('builds the download address from the tab address only', () => {
    const tab = 'https://acme.sharepoint.com/:x:/r/sites/fin/_layouts/15/Doc.aspx?sourcedoc=%7B11111111-2222-3333-4444-555555555555%7D&file=a.xlsx';
    expect(excelDownloadUrl(tab)).toBe('https://acme.sharepoint.com/sites/fin/_layouts/15/download.aspx?UniqueId=11111111-2222-3333-4444-555555555555');
    expect(excelDownloadUrl(tab.replace('acme.sharepoint.com', 'evil.example'))).toBeNull();
  });
});

describe('trace', () => {
  it('follows a filled-down formula both ways', () => {
    expect(shiftFormula('A2*$B$1', 2, 1)).toBe('B4*$B$1');
    const text = traceCell({ name: 'S', hidden: false, columns: 2, rowCount: 3, rows: [{ n: 2, cells: ['5', '10'] }, { n: 3, cells: ['6', '12'] }],
      formulas: [{ ref: 'B2', row: 2, col: 1, text: 'A2*2', shared: '0' }, { ref: 'B3', row: 3, col: 1, text: '', shared: '0' }] }, 'A3');
    expect(text).toContain('B3 =A3*2');
  });
});
