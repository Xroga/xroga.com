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
/** Scanned pages read on the device with Tesseract, loaded only when asked for: [{ number, text, words, sure }]. languages: 'eng', 'urd+eng', … */
async function ocrPdf(file, options = {}) {
  const url = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.esm.min.js';
  const { default: Tesseract } = await import(/* webpackIgnore: true */ /* @vite-ignore */ url);
  const bytes = await asBytes(file), worker = await Tesseract.createWorker(options.languages || 'eng'), out = [];
  try {
    const blank = (await wordsOf(pdfReader(), bytes, options.pages)).filter((page) => !page.words.length).map((page) => page.number);
    await worker.setParameters({ user_defined_dpi: '200' });
    for (const number of blank) {
      if (options.onProgress) options.onProgress(number, blank.length);
      const picture = await paintPage(pdfReader(), bytes, number, { dpi: 200, type: 'image/png' });
      const { data } = await worker.recognize(new Blob([picture.bytes || picture], { type: 'image/png' }), { rotateAuto: true }, { blocks: true, text: true });
      const words = (data.blocks || []).flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines.flatMap((line) => line.words)))
        .filter((word) => word.confidence >= 35).map((word) => ({ text: word.text, x: word.bbox.x0 * 0.36, y: word.bbox.y0 * 0.36, w: (word.bbox.x1 - word.bbox.x0) * 0.36, h: (word.bbox.y1 - word.bbox.y0) * 0.36 }));
      out.push({ number, text: data.text, words, sure: Math.round(data.confidence) });
    }
  } finally { await worker.terminate(); }
  return out;
}
`;
export const PAPERS = PAPER_ENGINE + BOUND;
export const PAPER_NAMES = ['editPdf', 'readPdf', 'pdfTables', 'pdfPage', 'pdfFields', 'findText', 'ocrPdf'] as const;
export const PAPER_NEEDS = { 'pdf-lib': ['* as PDFLib', '^1.17.1'], 'pdfjs-dist': ['* as pdfjs', '^4.10.38'] } as const;
