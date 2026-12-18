// Old binary Excel files (.xls, BIFF8 inside an OLE compound file): cell values of every tab, so an old export can be read instead of being sent back to the
// person. Written fresh from the published record layout; SheetJS (Apache-2.0) reads far more of the format, but adding it would change the dependency lock.
// Formulas give their saved result; their text is not decoded.
import type { SheetData } from './office-read';

const u16 = (b: Uint8Array, o: number) => b[o]! | (b[o + 1]! << 8);
const u32 = (b: Uint8Array, o: number) => (u16(b, o) | (u16(b, o + 2) << 16)) >>> 0;
const f64 = (b: Uint8Array, o: number) => new DataView(b.buffer, b.byteOffset + o, 8).getFloat64(0, true);
const END = 0xfffffffa;

/** The workbook stream of the compound file, or null when there is none. */
function workbookStream(file: Uint8Array): Uint8Array | null {
  if (file.length < 512 || u32(file, 0) !== 0xe011cfd0) return null;
  const size = 1 << u16(file, 30), miniSize = 1 << u16(file, 32);
  const sector = (n: number) => file.subarray((n + 1) * size, (n + 2) * size);
  const fatSectors: number[] = [];
  for (let i = 0; i < 109 && fatSectors.length < u32(file, 44); i++) fatSectors.push(u32(file, 76 + i * 4));
  for (let next = u32(file, 68), hops = 0; next < END && hops < 1000; hops++) {
    const s = sector(next);
    for (let i = 0; i < size / 4 - 1 && fatSectors.length < u32(file, 44); i++) fatSectors.push(u32(s, i * 4));
    next = u32(s, size - 4);
  }
  const table = (sectors: Uint8Array[]) => sectors.flatMap(s => Array.from({ length: s.length >> 2 }, (_, i) => u32(s, i * 4)));
  const fat = table(fatSectors.map(sector));
  const chain = (start: number, links: number[], read: (n: number) => Uint8Array) => {
    const parts: Uint8Array[] = [];
    for (let n = start; n < END && parts.length <= links.length; n = links[n] ?? END) parts.push(read(n));
    const out = new Uint8Array(parts.reduce((t, p) => t + p.length, 0));
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  };
  const dir = chain(u32(file, 48), fat, sector);
  const entries = Array.from({ length: dir.length / 128 }, (_, i) => {
    const e = dir.subarray(i * 128, i * 128 + 128);
    const name = String.fromCharCode(...Array.from({ length: Math.max(0, u16(e, 64) / 2 - 1) }, (_, k) => u16(e, k * 2)));
    return { name, type: e[66], start: u32(e, 116), length: u32(e, 120) };
  });
  const book = entries.find(e => e.type === 2 && (e.name === 'Workbook' || e.name === 'Book'));
  if (!book) return null;
  if (book.length >= u32(file, 56)) return chain(book.start, fat, sector).subarray(0, book.length);
  const root = entries.find(e => e.type === 5)!;
  const mini = chain(root.start, fat, sector);
  return chain(book.start, table([chain(u32(file, 60), fat, sector)]), n => mini.subarray(n * miniSize, (n + 1) * miniSize)).subarray(0, book.length);
}

interface Record_ { type: number; at: number; data: Uint8Array }
function records(stream: Uint8Array, from = 0): Record_[] {
  const out: Record_[] = [];
  for (let o = from; o + 4 <= stream.length;) {
    const type = u16(stream, o), len = u16(stream, o + 2);
    out.push({ type, at: o, data: stream.subarray(o + 4, o + 4 + len) });
    o += 4 + len;
  }
  return out;
}

/** Shared strings: a string may run into CONTINUE records, where its characters start again with their own width flag. */
function sharedStrings(chunks: Uint8Array[]): string[] {
  let c = 0, o = 8;
  const count = u32(chunks[0]!, 4);
  const next = () => { while (c < chunks.length && o >= chunks[c]!.length) { o -= chunks[c]!.length; c++; } };
  const byte = () => { next(); return chunks[c]![o++]!; };
  const word = () => byte() | (byte() << 8);
  const out: string[] = [];
  for (let n = 0; n < count && c < chunks.length; n++) {
    const chars = word();
    let flags = byte();
    const runs = flags & 8 ? word() : 0;
    const extra = flags & 4 ? (word() | (word() << 16)) >>> 0 : 0;
    let s = '';
    for (let i = 0; i < chars; i++) {
      if (o >= chunks[c]!.length) { next(); flags = (flags & ~1) | (byte() & 1); }
      s += String.fromCharCode(flags & 1 ? word() : byte());
    }
    o += runs * 4 + extra;
    next();
    out.push(s);
  }
  return out;
}

const text8 = (d: Uint8Array, o: number, chars: number) => {
  const wide = d[o]! & 1;
  return String.fromCharCode(...Array.from({ length: chars }, (_, i) => wide ? u16(d, o + 1 + i * 2) : d[o + 1 + i]!));
};
const rk = (v: number) => {
  let n: number;
  if (v & 2) n = v >> 2;
  else { const b = new DataView(new ArrayBuffer(8)); b.setUint32(4, v & 0xfffffffc, true); n = b.getFloat64(0, true); }
  return v & 1 ? n / 100 : n;
};
const ERRORS: Record<number, string> = { 0: '#NULL!', 7: '#DIV/0!', 15: '#VALUE!', 23: '#REF!', 29: '#NAME?', 36: '#NUM!', 42: '#N/A' };
const DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

/** Every tab of an .xls, or null when the bytes are not a BIFF8 workbook. Throws for a password-protected one. */
export function readXls(file: Uint8Array): SheetData[] | null {
  const stream = workbookStream(file);
  if (!stream) return null;
  const globals = records(stream);
  if (globals[0]?.type !== 0x0809 || u16(globals[0].data, 0) !== 0x0600) return null;
  const tabs: Array<{ name: string; hidden: boolean; at: number }> = [];
  const formats = new Map<number, string>();
  const xf: number[] = [];
  let strings: string[] = [], date1904 = false;
  for (let i = 1; i < globals.length && globals[i]!.type !== 0x000a; i++) {
    const { type, data } = globals[i]!;
    if (type === 0x002f) throw new Error('the workbook is password-protected');
    if (type === 0x0022) date1904 = u16(data, 0) === 1;
    if (type === 0x0085 && data[5] === 0) tabs.push({ at: u32(data, 0), hidden: data[4] !== 0, name: text8(data, 7, data[6]!) });
    if (type === 0x041e) formats.set(u16(data, 0), text8(data, 4, u16(data, 2)));
    if (type === 0x00e0) xf.push(u16(data, 2));
    if (type === 0x00fc) {
      const chunks = [data];
      while (globals[i + 1]?.type === 0x003c) chunks.push(globals[++i]!.data);
      strings = sharedStrings(chunks);
    }
  }
  const shown = (n: number, style: number) => {
    const id = xf[style] ?? 0;
    const code = (formats.get(id) ?? '').replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '');
    if (!DATE_FORMATS.has(id) && !/[ymdhs]/i.test(code)) return String(n);
    const iso = new Date(Date.UTC(date1904 ? 1904 : 1899, date1904 ? 0 : 11, date1904 ? 1 : 30) + Math.round(n * 86_400_000)).toISOString();
    return n % 1 === 0 ? iso.slice(0, 10) : iso.slice(0, 19).replace('T', ' ');
  };
  return tabs.map(tab => {
    const cells = new Map<number, string[]>();
    let columns = 0, waiting: [number, number] | null = null;
    const put = (r: number, c: number, v: string) => {
      const row = cells.get(r) ?? [];
      row[c] = v;
      cells.set(r, row);
      columns = Math.max(columns, c + 1);
    };
    let depth = 0;
    for (const { type, data } of records(stream, tab.at)) {
      if (type === 0x0809) depth++;
      if (type === 0x000a && --depth === 0) break;
      if (depth !== 1) continue; // a chart inside the sheet has records of its own
      if (type === 0x0207 && waiting) { put(waiting[0], waiting[1], text8(data, 2, u16(data, 0))); waiting = null; continue; }
      if (![0x00fd, 0x0203, 0x027e, 0x00bd, 0x0204, 0x0006, 0x0205].includes(type)) continue;
      const r = u16(data, 0), c = u16(data, 2), style = u16(data, 4);
      if (type === 0x00fd) put(r, c, strings[u32(data, 6)] ?? '');
      else if (type === 0x0203) put(r, c, shown(f64(data, 6), style));
      else if (type === 0x027e) put(r, c, shown(rk(u32(data, 6)), style));
      else if (type === 0x00bd) for (let k = 0; 4 + k * 6 + 6 <= data.length - 2; k++) put(r, c + k, shown(rk(u32(data, 6 + k * 6)), u16(data, 4 + k * 6)));
      else if (type === 0x0204) put(r, c, text8(data, 8, u16(data, 6)));
      else if (type === 0x0205) put(r, c, data[7] ? ERRORS[data[6]!] ?? '#ERROR!' : data[6] ? 'TRUE' : 'FALSE');
      else if (u16(data, 12) !== 0xffff) put(r, c, shown(f64(data, 6), style));
      else if (data[6] === 0) waiting = [r, c];
      else if (data[6] === 1) put(r, c, data[8] ? 'TRUE' : 'FALSE');
      else if (data[6] === 2) put(r, c, ERRORS[data[8]!] ?? '#ERROR!');
    }
    const rows = [...cells].sort((a, b) => a[0] - b[0]).map(([r, row]) => ({ n: r + 1, cells: Array.from(row, v => v ?? '') }));
    return { name: tab.name, hidden: tab.hidden, rows, formulas: [], columns, rowCount: rows.length };
  });
}
