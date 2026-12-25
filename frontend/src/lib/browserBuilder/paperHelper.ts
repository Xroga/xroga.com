/** xroga-documents: the engine that works on PDFs in chat (papers/engine.js), with its two readers bound, for apps people build. */
import { PAPER_ENGINE } from './paperEngineText';

const BOUND = String.raw`
/** pdf.js reads in a worker of its own version. An app that serves the worker itself sets pdfjs.GlobalWorkerOptions first. */
function pdfReader() {
  if (!pdfjs.GlobalWorkerOptions.workerSrc && !pdfjs.GlobalWorkerOptions.workerPort) pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@' + pdfjs.version + '/build/pdf.worker.min.mjs';
  return pdfjs;
}
/** Files as bytes, whatever they came as: File, Blob, ArrayBuffer or Uint8Array. */
const asBytes = async (file) => (file instanceof Uint8Array ? file : new Uint8Array(file instanceof ArrayBuffer ? file : await file.arrayBuffer()));
/** editPdf(job, { F1: file, P1: picture }) gives { files: [{ bytes, pages, label }], notes }. */
async function editPdf(job, files) { const given = {}; for (const [id, file] of Object.entries(files)) given[id] = await asBytes(file); return makePdf(job, { files: given, PDFLib, pdfjs: pdfReader() }); }
/** The words of each page with their places: [{ number, width, height, text, words: [{ text, x, y, w, h }] }]. A page without words is a scan. */
async function readPdf(file, pages) { return (await wordsOf(pdfReader(), await asBytes(file), pages)).map((page) => ({ ...page, text: rowsOf(page).map((row) => row.words.map((word) => word.text).join(' ').replace(/\s+/g, ' ')).join('\n') })); }
/** The tables: [{ rows: [[cell, …], …], pages: [number, …] }]. */
async function pdfTables(file) { return tablesOf(await wordsOf(pdfReader(), await asBytes(file))); }
/** One page as a picture: { bytes, width, height, pixels }. options: { dpi, type, quality }. */
async function pdfPage(file, number, options) { return paintPage(pdfReader(), await asBytes(file), number, options); }
/** What a form asks: [{ name, kind, options, value }]. */
async function pdfFields(file) { return fieldsOf(PDFLib, await openPdf(PDFLib, await asBytes(file), 'the file')).map(({ field, ...one }) => one); }
`;
export const PAPERS = PAPER_ENGINE + BOUND;
export const PAPER_NAMES = ['editPdf', 'readPdf', 'pdfTables', 'pdfPage', 'pdfFields', 'findText'] as const;
export const PAPER_NEEDS = { 'pdf-lib': ['* as PDFLib', '^1.17.1'], 'pdfjs-dist': ['* as pdfjs', '^4.10.38'] } as const;
