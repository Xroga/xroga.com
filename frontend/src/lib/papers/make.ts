/** Makes the files an answer asked for from the PDFs and pictures of this conversation, on the person's own device. */
import type { MadeCard } from '@/lib/video/made';
import { csvCell } from '@/lib/xrogaCsv';
import type { PageWords, PdfJob } from './engine';
import type { PaperRequest } from './requests';

const TYPES = { pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', md: 'text/markdown', txt: 'text/plain', png: 'image/png', jpg: 'image/jpeg', zip: 'application/zip' };
/** More than this and they come as one ZIP. */
const LOOSE = 6;

export async function readers() {
  const [engine, PDFLib, pdfjs] = await Promise.all([import('./engine'), import('pdf-lib'), import('pdfjs-dist/legacy/build/pdf.mjs')]);
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString();
  return { engine, PDFLib, pdfjs };
}

/** Numbers become numbers, so that a sheet can add them up. Codes with a leading zero, dates and long ids stay as written. */
export function cellOf(text: string): string | number {
  const bare = text.replace(/^\((.*)\)$/, '-$1').replace(/^([-−]?)[$€£¥₹]\s?/, '$1').replace(/^−/, '-');
  if (!/^-?(?:\d{1,3}(?:,\d{3})+|\d{1,15})(?:\.\d+)?$/.test(bare) || /^-?0\d/.test(bare)) return text;
  return Number(bare.replace(/,/g, ''));
}

async function sheetFile(tables: ReadonlyArray<{ rows: string[][]; pages: number[] }>): Promise<ArrayBuffer> {
  const pack = await import('exceljs'), Excel = pack.default ?? pack, book = new Excel.Workbook(), used = new Set<string>();
  book.creator = 'Xroga';
  tables.forEach((table, i) => {
    const base = `Table ${i + 1} p${table.pages[0]}`, sheet = book.addWorksheet(used.has(base) ? `${base} ${i}` : base);
    used.add(base);
    // Words of a document are written as words: nothing in it becomes a formula.
    table.rows.forEach((row) => sheet.addRow(row.map(cellOf)));
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    table.rows[0]!.forEach((_, column) => { sheet.getColumn(column + 1).width = Math.min(48, Math.max(9, ...table.rows.slice(0, 300).map((row) => (row[column] ?? '').length + 2))); });
  });
  return await book.xlsx.writeBuffer() as ArrayBuffer;
}

export interface PaperOutput { name: string; type: string; data: BlobPart; notes: string[]; pages?: number }

/** One request, from bytes to files. It knows nothing of the chat, so the computer agent can call it with files it has read. */
export async function runPaperRequest(request: PaperRequest, files: Record<string, Uint8Array>, tools?: Awaited<ReturnType<typeof readers>>): Promise<PaperOutput[]> {
  const { engine, PDFLib, pdfjs } = tools ?? await readers(), { format, name, job } = request, stem = name.replace(/\.\w+$/, '');
  if (format === 'pdf') {
    const made = await engine.makePdf(job, { files, PDFLib, pdfjs });
    return made.files.map((file, i) => ({ name: file.label ? `${stem} ${file.label}.pdf` : name, type: TYPES.pdf, data: file.bytes as BlobPart, notes: i ? [] : made.notes, pages: file.pages }));
  }
  // Everything else is read from the pages: first the pages as they were asked for, changes included.
  const { parts, ...changes } = job, changed = Object.keys(changes).some((key) => key !== 'each' && key !== 'title');
  const single = parts?.length === 1 && !changed && engine.isPdf(files[parts[0]!.file] ?? new Uint8Array()), whole = { ...job, each: undefined } as PdfJob;
  const source = single ? files[parts![0]!.file]! : (await engine.makePdf(whole, { files, PDFLib, pdfjs })).files[0]!.bytes;
  const wanted = single && parts![0]!.pages !== undefined ? parts![0]!.pages : undefined;
  if (format === 'png' || format === 'jpg') {
    const count = (await engine.openPdf(PDFLib, source, name)).getPageCount(), list = engine.pageList(wanted, count), out: PaperOutput[] = [];
    for (const page of list) out.push({ name: list.length === 1 ? name : `${stem} page ${page}.${format}`, type: TYPES[format], data: (await engine.paintPage(pdfjs, source, page, { dpi: request.dpi ?? 150, type: TYPES[format], quality: 0.9 })).bytes as BlobPart, notes: [] });
    return out;
  }
  let words: PageWords[] = await engine.wordsOf(pdfjs, source);
  if (wanted !== undefined) { const list = engine.pageList(wanted, words.length); words = list.map((page) => words[page - 1]!); }
  const blind = words.filter((page) => !page.words.length).map((page) => page.number), scans = blind.length ? `Page${blind.length > 1 ? 's' : ''} ${blind.join(', ')} ${blind.length > 1 ? 'are pictures' : 'is a picture'} without readable words` : '';
  if (format === 'xlsx' || format === 'csv') {
    const tables = engine.tablesOf(words);
    if (!tables.length) throw new Error(scans ? `${scans}, and no table was found elsewhere. Read the pages that are attached as pictures and write the table in the answer` : 'no table was found in the words of these pages');
    const where = `${tables.length === 1 ? 'One table' : `${tables.length} tables`} from page${new Set(tables.flatMap((table) => table.pages)).size > 1 ? 's' : ''} ${[...new Set(tables.flatMap((table) => table.pages))].join(', ')}. The cells come from where the words stand on the page, so check the totals.`, notes = [where, ...(scans ? [`${scans} and ${blind.length > 1 ? 'were' : 'was'} left out.`] : [])];
    if (format === 'xlsx') return [{ name, type: TYPES.xlsx, data: await sheetFile(tables), notes }];
    // The mark at the start tells Excel that the letters are UTF-8.
    return tables.map((table, i) => ({ name: tables.length === 1 ? name : `${stem} ${i + 1}.csv`, type: TYPES.csv, data: `\uFEFF${table.rows.map((row) => row.map((cell) => csvCell(cellOf(cell))).join(',')).join('\r\n')}\r\n`, notes: i ? [] : notes }));
  }
  if (blind.length === words.length) throw new Error('these pages are pictures without readable words. Read them as they are attached and write the text in the answer');
  const text = await wrote(pdfjs, source, words.map((page) => page.number)), notes = scans ? [`${scans} and ${blind.length > 1 ? 'are' : 'is'} missing in it.`] : [];
  if (format === 'docx') {
    const { exportDocumentDocx } = await import('@/lib/xrogaFileExports'), made = await exportDocumentDocx({ type: 'document', title: stem, content: text, format: 'markdown' } as Parameters<typeof exportDocumentDocx>[0]);
    return [{ name, type: TYPES.docx, data: made.blob, notes: [...notes, 'It holds the words, headings and tables. Pictures and the exact layout of the PDF are not in it.'] }];
  }
  return [{ name, type: TYPES[format], data: format === 'txt' ? text.replace(/^#{1,2} /gm, '').replace(/^\|(?: --- \|)+\n/gm, '') : text, notes }];
}

/** The words of the pages with headings and tables, read the way documents are read for an answer. */
async function wrote(pdfjs: Awaited<ReturnType<typeof readers>>['pdfjs'], bytes: Uint8Array, wanted: readonly number[]): Promise<string> {
  const { linesOf, pagesText } = await import('@/lib/pdfLayout'), task = pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false }), pdf = await task.promise;
  try {
    const lines = [];
    for (const number of wanted) { const page = await pdf.getPage(number), content = await page.getTextContent(); lines.push(linesOf(content.items.filter((item) => 'str' in item && item.str) as Parameters<typeof linesOf>[0])); page.cleanup(); }
    return pagesText(lines).pages.map((page) => markdown(page ?? '')).filter(Boolean).join('\n\n');
  } finally { await task.destroy(); }
}
/** Rows of cells become a table of the document; lines of running text join into paragraphs. */
export function markdown(page: string): string {
  const out: string[] = [];
  let table = 0;
  for (const line of page.split('\n')) {
    if (/^\[The table of page \d+ goes on/.test(line)) continue;
    const cells = line.split(' | ');
    if (cells.length > 1) {
      if (table !== cells.length) { if (out.length) out.push(''); out.push(`| ${cells.join(' | ')} |`, `|${' --- |'.repeat(cells.length)}`); table = cells.length; } else out.push(`| ${cells.join(' | ')} |`);
      continue;
    }
    const last = out.at(-1);
    if (table || /^#/.test(line)) { if (out.length) out.push(''); out.push(line); if (/^#/.test(line)) out.push(''); } else if (last && !/[.!?:।۔。]$/.test(last) && !/^(?:[-•*▪]|\(?\d{1,3}[.)])\s/.test(line)) out[out.length - 1] = `${last} ${line}`; else { if (last && /[.!?:।۔。]$/.test(last)) out.push(''); out.push(line); }
    table = 0;
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** The list the assistant works from: which files there are, how long, and what a form asks. */
export async function paperIndex(papers: ReadonlyArray<{ id: string; file: File }>, pictures: ReadonlyArray<{ id: string; name: string }>): Promise<string> {
  const { engine, PDFLib } = await readers(), lines: string[] = [];
  for (const { id, file } of papers) {
    try {
      const doc = await engine.openPdf(PDFLib, new Uint8Array(await file.arrayBuffer()), id), count = doc.getPageCount(), fields = engine.fieldsOf(PDFLib, doc), size = doc.getPage(0).getSize();
      lines.push(`${id} "${file.name}": ${count} page${count === 1 ? '' : 's'}, first page ${Math.round(size.width)} by ${Math.round(size.height)} points, ${(file.size / 1_048_576).toFixed(1)} MB. ${fields.length ? `Form fields: ${fields.slice(0, 150).map((field) => `"${field.name}" (${field.kind}${field.options ? `: ${field.options.slice(0, 20).join(' / ')}` : ''}${field.value ? `, now ${String(field.value).slice(0, 60)}` : ''})`).join('; ')}${fields.length > 150 ? `; and ${fields.length - 150} more` : ''}.` : 'No form fields.'}`);
    } catch (error) { lines.push(`"${file.name}": ${error instanceof Error ? error.message : 'it could not be opened'}. It cannot be worked on.`); }
  }
  return [`PDFs of this conversation that can be worked on here: ${papers.length}.`, ...lines, ...(pictures.length ? ['Pictures that can be pages, stamps or signatures:', ...pictures.map((one) => `${one.id} "${one.name}"`)] : [])].join('\n');
}

/** Every file an answer asked for. One that fails is reported; the others are still made. */
export async function makePapers(requests: readonly PaperRequest[], fileOf: (id: string) => File | undefined, keep: (file: File, notes: string[]) => MadeCard, onProgress?: (text: string) => void, signal?: AbortSignal): Promise<{ files: MadeCard[]; failed: string[] }> {
  const files: MadeCard[] = [], failed: string[] = [];
  let tools: Awaited<ReturnType<typeof readers>>;
  try { tools = await readers(); } catch { return { files, failed: requests.map((request) => `${request.name}: the PDF tools could not be loaded. Check the connection and try again.`) }; }
  for (const request of requests) {
    signal?.throwIfAborted();
    onProgress?.(`Making ${request.name}…`);
    try {
      const names = new Set([...(request.job.parts ?? []).map((part) => part.file), ...(request.job.stamp ?? []).flatMap((stamp) => stamp.picture ?? [])]), given: Record<string, Uint8Array> = {};
      for (const id of names) { const file = fileOf(id); if (!file) throw new Error(`${id} is not here any more. Ask the person to attach it again`); given[id] = new Uint8Array(await file.arrayBuffer()); }
      const made = await runPaperRequest(request, given, tools);
      signal?.throwIfAborted();
      if (made.length > LOOSE) {
        const { default: JSZip } = await import('jszip'), zip = new JSZip();
        for (const one of made) zip.file(one.name, one.data as Blob | ArrayBuffer | string);
        files.push(keep(new File([await zip.generateAsync({ type: 'arraybuffer' })], `${request.name.replace(/\.\w+$/, '')}.zip`, { type: TYPES.zip }), [`${made.length} files in one ZIP.`, ...made.flatMap((one) => one.notes)]));
      } else for (const one of made) files.push(keep(new File([one.data], one.name, { type: one.type }), [...(one.pages ? [`${one.pages} page${one.pages === 1 ? '' : 's'}`] : []), ...one.notes]));
    } catch (error) {
      if (signal?.aborted) throw error;
      failed.push(`${request.name}: ${error instanceof Error ? error.message : 'it could not be made'}.`);
    }
  }
  return { files, failed };
}
