import { inflateRawSync } from 'node:zlib';

/**
 * Plain text from the Office and OpenDocument files a reader attaches: Word, PowerPoint, Excel, and the Open formats. A file is a
 * ZIP of XML parts. The reader uses the ZIP's own table of entries, and falls back to scanning from the start for files that have none.
 * Nothing here runs anything from the file.
 */
const MAX_PART_BYTES = 64 * 1024 * 1024;

function inflate(buf: Buffer, method: number): Buffer | undefined {
  if (method === 0) return buf;
  if (method === 8) return inflateRawSync(buf, { maxOutputLength: MAX_PART_BYTES });
  return undefined;
}

/** Every entry whose name matches, as text, in the order the ZIP lists them. */
export function zipTextEntries(buf: Buffer, wanted: (name: string) => boolean): Array<{ name: string; text: string }> {
  const found: Array<{ name: string; text: string }> = [];
  const take = (name: string, data: Buffer, method: number) => {
    try { const raw = inflate(data, method); if (raw) found.push({ name, text: raw.toString('utf8') }); } catch { /* a damaged part is skipped */ }
  };
  // The table at the end names every entry with its true size, which the headers at the start may leave empty.
  let end = -1;
  for (let at = buf.length - 22; at >= Math.max(0, buf.length - 66_000); at -= 1) if (buf.readUInt32LE(at) === 0x06054b50) { end = at; break; }
  if (end >= 0) {
    const count = buf.readUInt16LE(end + 10);
    let at = buf.readUInt32LE(end + 16);
    for (let index = 0; index < count && at + 46 <= buf.length && buf.readUInt32LE(at) === 0x02014b50; index += 1) {
      const method = buf.readUInt16LE(at + 10);
      const size = buf.readUInt32LE(at + 20);
      const nameLength = buf.readUInt16LE(at + 28), extraLength = buf.readUInt16LE(at + 30), commentLength = buf.readUInt16LE(at + 32);
      const local = buf.readUInt32LE(at + 42);
      const name = buf.subarray(at + 46, at + 46 + nameLength).toString('utf8');
      at += 46 + nameLength + extraLength + commentLength;
      if (!wanted(name) || local + 30 > buf.length) continue;
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      take(name, buf.subarray(start, start + size), method);
    }
    if (found.length) return found;
  }
  let offset = 0;
  while (offset + 30 < buf.length && buf.readUInt32LE(offset) === 0x04034b50) {
    const method = buf.readUInt16LE(offset + 8);
    const size = buf.readUInt32LE(offset + 18);
    const nameLength = buf.readUInt16LE(offset + 26), extraLength = buf.readUInt16LE(offset + 28);
    const name = buf.subarray(offset + 30, offset + 30 + nameLength).toString('utf8');
    const start = offset + 30 + nameLength + extraLength;
    offset = start + size;
    if (wanted(name)) take(name, buf.subarray(start, start + size), method);
  }
  return found;
}

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (text: string) => text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_all, code: string) =>
  code[0] === '#' ? String.fromCodePoint(code[1]!.toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)) : entities[code.toLowerCase()] ?? '');

/** Text runs of one XML part. Each paragraph ends a line and each table cell is separated, so structure survives. */
function runs(xml: string, run: string, paragraph: string, cell?: string): string {
  const marked = xml
    .replace(new RegExp(`</${paragraph}>`, 'g'), '\n')
    .replace(/<w:tab\s*\/>|<w:br\s*\/>|<text:tab\s*\/>|<text:line-break\s*\/>/g, ' ')
    .replace(cell ? new RegExp(`</${cell}>`, 'g') : /$^/, ' | ');
  const out = [...marked.matchAll(new RegExp(`<${run}(?:\\s[^>]*)?>([^<]*)</${run}>|(\\n)|( \\| )`, 'g'))].map(match => match[1] !== undefined ? decode(match[1]) : match[2] ?? match[3] ?? '');
  return out.join('').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function docxText(buf: Buffer): string {
  const parts = zipTextEntries(buf, name => name === 'word/document.xml' || /^word\/(header|footer|footnotes|endnotes)\d*\.xml$/.test(name));
  return parts.map(part => runs(part.text, 'w:t', 'w:p', 'w:tc')).filter(Boolean).join('\n\n');
}

export function pptxText(buf: Buffer): string {
  const slides = zipTextEntries(buf, name => /^ppt\/(slides\/slide|notesSlides\/notesSlide)\d+\.xml$/.test(name));
  const number = (name: string) => Number(/(\d+)\.xml$/.exec(name)?.[1] ?? 0);
  const ordered = [...slides].sort((a, b) => number(a.name) - number(b.name) || a.name.localeCompare(b.name));
  return ordered.map(part => {
    const text = runs(part.text, 'a:t', 'a:p');
    return text ? `${part.name.includes('notesSlide') ? 'Notes for slide' : 'Slide'} ${number(part.name)}:\n${text}` : '';
  }).filter(Boolean).join('\n\n');
}

export function odfText(buf: Buffer): string {
  const body = zipTextEntries(buf, name => name === 'content.xml')[0]?.text ?? '';
  const flat = body.replace(/<text:s\s*\/>|<text:tab\s*\/>|<text:line-break\s*\/>/g, ' ').replace(/<\/table:table-cell>/g, ' | ')
    .replace(/<\/(?:text:p|text:h|table:table-row)>/g, '\n').replace(/<[^>]+>/g, '');
  return decode(flat).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Sheets as rows of text. Large sheets are cut at a generous size and the cut is said, never silent. */
export async function xlsxText(buf: Buffer, maxCells = 400_000): Promise<string> {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(buf as unknown as ArrayBuffer);
  let cells = 0, cut = false;
  const sheets: string[] = [];
  book.eachSheet(sheet => {
    const rows: string[] = [];
    sheet.eachRow({ includeEmpty: false }, row => {
      if (cells >= maxCells) { cut = true; return; }
      const values = (row.values as unknown[]).slice(1).map(value => {
        if (value === null || value === undefined) return '';
        if (value instanceof Date) return value.toISOString().slice(0, 10);
        if (typeof value === 'object') {
          const item = value as { result?: unknown; text?: unknown; richText?: Array<{ text: string }> };
          if (item.richText) return item.richText.map(part => part.text).join('');
          return String(item.result ?? item.text ?? '');
        }
        return String(value);
      });
      cells += values.length;
      rows.push(values.join('\t').replace(/\s+$/g, ''));
    });
    if (rows.length) sheets.push(`Sheet "${sheet.name}" (${sheet.rowCount} rows, ${sheet.columnCount} columns):\n${rows.join('\n')}`);
  });
  return sheets.join('\n\n') + (cut ? '\n\n[The sheet was cut here because it is very large; ask for a specific range or sheet.]' : '');
}
