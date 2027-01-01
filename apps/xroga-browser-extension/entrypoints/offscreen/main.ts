// The offscreen document: it does the things the worker cannot.
import type { OutlineEntry, PdfTextItem } from '@src/agent/pdf-structure';
import { fetchRetry, recordings, resolveAddress } from '@src/extension/net';
import { trackProp } from '@src/agent/track-props';
import { loadTransformers, transcribeUrl, type OrtSession } from '@src/extension/speech';
import { ICON_MODEL, ICON_SIDE, decodeIcons, letterbox } from '@src/agent/icon-detect';
//  - Turn text into a Blob and a URL for chrome.downloads, and revoke the URL when the worker says the download ended (uses only the runtime API).
//  - Recognise text in a picture (the `ocr` tool): the Tesseract engine and its English model are vendored in public/ocr and run in a Web Worker started from here,
//    because a service worker cannot start workers. Nothing leaves the device. The engine is loaded on the first request and let go after a minute without one.
const urls = new Set<string>();

interface OcrWord {
  text: string;
  confidence: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}
interface OcrLine extends OcrWord {
  words?: OcrWord[];
}
interface OcrWorker {
  recognize(image: string): Promise<{ data: { text: string; lines?: OcrLine[]; words?: OcrWord[]; blocks?: Array<{ paragraphs: Array<{ lines: OcrLine[] }> }> } }>;
  terminate(): Promise<void>;
}

const progress: string[] = [];
const workers = new Map<string, Promise<OcrWorker>>();
let idle: ReturnType<typeof setTimeout> | undefined;

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src;
    el.onload = () => resolve();
    el.onerror = () => reject(new Error('the text recognition engine could not be loaded'));
    document.head.appendChild(el);
  });
}

async function startWorker(lang: string): Promise<OcrWorker> {
  const url = (path: string) => chrome.runtime.getURL(path);
  await loadScript(url('ocr/tesseract.min.js'));
  const T = (globalThis as unknown as { Tesseract: { createWorker(lang: string, oem: number, options: object): Promise<OcrWorker> } }).Tesseract;
  return T.createWorker(lang, 1, {
    workerPath: url('ocr/worker.min.js'),
    corePath: url('ocr/core'),
    langPath: url('ocr/lang'),
    workerBlobURL: false,
    gzip: true,
    cacheMethod: 'none',
    logger: (m: { status?: string; progress?: number }) => void progress.push(`${m.status ?? ''} ${Math.round((m.progress ?? 0) * 100)}%`),
    errorHandler: (e: unknown) => void progress.push('error ' + String(e)),
  });
}

/** The picture drawn `scale` times as large, for small or faint text the engine reads badly at its own size. */
async function enlarge(base64: string, mimeType: string, scale: number): Promise<string> {
  const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes], { type: mimeType }));
  const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function recognize(base64: string, mimeType: string, lang: string, options: { fresh?: boolean; scale?: number } = {}) {
  if (options.fresh) {
    // a worker that came back empty may be stuck: let it go and start a new one
    const old = [...workers.values()];
    workers.clear();
    for (const w of old) void w.then(x => x.terminate()).catch(() => undefined);
  }
  const scale = options.scale && options.scale > 1 ? Math.min(options.scale, 4) : 1;
  if (scale > 1) {
    try { base64 = await enlarge(base64, mimeType, scale); mimeType = 'image/png'; } catch { /* read it at its own size */ }
  }
  if (!workers.has(lang)) {
    workers.set(
      lang,
      startWorker(lang).catch(error => {
        workers.delete(lang);
        throw error;
      }),
    );
  }
  const worker = workers.get(lang)!;
  clearTimeout(idle);
  try {
    const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('the engine did not answer in 90 seconds (' + progress.slice(-4).join('; ') + ')')), 90_000));
    const w = await Promise.race([worker, timeout]);
    const read = async (image: string) => {
      const { data } = await Promise.race([w.recognize(image), timeout]);
      const lines: OcrLine[] = data.lines ?? (data.blocks ?? []).flatMap(b => b.paragraphs.flatMap(p => p.lines));
      // boxes are given in the original picture's pixels
      const back = (b: { x0: number; y0: number; x1: number; y1: number }) => (scale > 1 ? { x0: Math.round(b.x0 / scale), y0: Math.round(b.y0 / scale), x1: Math.round(b.x1 / scale), y1: Math.round(b.y1 / scale) } : b);
      return { text: data.text, lines: lines.map(l => ({ text: l.text.trim(), confidence: l.confidence, bbox: back(l.bbox), words: (l.words ?? []).map(x => ({ text: x.text, confidence: x.confidence, bbox: back(x.bbox) })) })) };
    };
    const first = await read(`data:${mimeType};base64,${base64}`);
    return first;
  } finally {
    idle = setTimeout(() => {
      const old = [...workers.values()];
      workers.clear();
      for (const w of old) void w.then(x => x.terminate()).catch(() => undefined);
    }, 60_000);
  }
}

// Reading a PDF (the read_pdf tool): the file is fetched here (an extension page may read any address the extension has access to, as the person's own tab did), pdf.js (vendored in
// public/pdf, Apache-2.0) gives each page's text, and a page with no text, or all pages when asked, is drawn to a canvas and read with the same text recognition as above.
// Page layout (read_pdf with layout true): Docling's layout model (Heron, Apache-2.0, RT-DETR v2, about 171 MB, ONNX) finds the regions of a drawn page (title, heading, text, list item,
// table, picture, caption, formula, code, header, footer); the words come from the PDF's text layer (or from text recognition for a scanned page) and src/agent/layout-assemble.ts puts them together.
const LAYOUT_MODEL = 'docling-project/docling-layout-heron-onnx';
type Detect = (canvas: OffscreenCanvas, options: { threshold: number }) => Promise<Array<{ score: number; label: string; box: { xmin: number; ymin: number; xmax: number; ymax: number } }>>;
const LAYOUT_SIDE = 640;
let layoutDetect: Promise<Detect> | undefined;
function layoutDetector(): Promise<Detect> {
  layoutDetect ??= (async () => {
    const tf = await loadTransformers();
    // The exported model takes `images` (1x3x640x640, red-green-blue, whole numbers 0 to 255) and `orig_target_sizes`, and returns labels, boxes (corners, in that size) and scores.
    const model = await tf.AutoModelForObjectDetection.from_pretrained(LAYOUT_MODEL, { subfolder: '', dtype: 'fp32', device: 'wasm' });
    const session = model.sessions.model;
    const detect: Detect = async (canvas, { threshold }) => {
      const small = new OffscreenCanvas(LAYOUT_SIDE, LAYOUT_SIDE);
      const ctx = small.getContext('2d')!;
      ctx.drawImage(canvas, 0, 0, LAYOUT_SIDE, LAYOUT_SIDE);
      const rgba = ctx.getImageData(0, 0, LAYOUT_SIDE, LAYOUT_SIDE).data;
      const plane = LAYOUT_SIDE * LAYOUT_SIDE;
      const chw = new Uint8Array(3 * plane);
      for (let i = 0; i < plane; i++) {
        chw[i] = rgba[i * 4]!;
        chw[plane + i] = rgba[i * 4 + 1]!;
        chw[2 * plane + i] = rgba[i * 4 + 2]!;
      }
      const feeds: Record<string, unknown> = {
        [session.inputNames.find(n => /image/i.test(n)) ?? 'images']: new tf.Tensor('uint8', chw, [1, 3, LAYOUT_SIDE, LAYOUT_SIDE]).ort_tensor,
        [session.inputNames.find(n => /size/i.test(n)) ?? 'orig_target_sizes']: new tf.Tensor('int64', BigInt64Array.from([BigInt(LAYOUT_SIDE), BigInt(LAYOUT_SIDE)]), [1, 2]).ort_tensor,
      };
      const out = await session.run(feeds);
      const named = (re: RegExp) => out[session.outputNames.find(n => re.test(n)) ?? ''];
      const labels = named(/label/i);
      const boxes = named(/box/i);
      const scores = named(/score/i);
      if (!labels || !boxes || !scores) throw new Error('the layout model answered with ' + session.outputNames.join(', ') + ' (expected labels, boxes, scores)');
      const sx = canvas.width / LAYOUT_SIDE;
      const sy = canvas.height / LAYOUT_SIDE;
      const found: Awaited<ReturnType<Detect>> = [];
      for (let i = 0; i < scores.data.length; i++) {
        const score = Number(scores.data[i]);
        if (score < threshold) continue;
        const b = boxes.data;
        found.push({ score, label: model.config.id2label[String(Number(labels.data[i]))] ?? 'text', box: { xmin: Number(b[i * 4]) * sx, ymin: Number(b[i * 4 + 1]) * sy, xmax: Number(b[i * 4 + 2]) * sx, ymax: Number(b[i * 4 + 3]) * sy } });
      }
      return found;
    };
    return detect;
  })();
  layoutDetect.catch(() => (layoutDetect = undefined));
  return layoutDetect;
}
// Icons and small controls that have no text or outline: OmniParser's detector (microsoft/OmniParser icon_detect, a YOLOv8 export, about 3 MB quantised) runs here on the device. The weights are
// downloaded from Hugging Face on first use and kept by the browser, never bundled. The picture is fitted into a 640 square (grey padding), and src/agent/icon-detect.ts decodes the answer.
let iconSession: Promise<{ session: OrtSession; tf: Awaited<ReturnType<typeof loadTransformers>> }> | undefined;
function iconModel() {
  iconSession ??= (async () => {
    const tf = await loadTransformers();
    const model = await tf.PreTrainedModel.from_pretrained(ICON_MODEL, { dtype: 'q8', device: 'wasm' });
    return { session: model.sessions.model, tf };
  })();
  iconSession.catch(() => (iconSession = undefined));
  return iconSession;
}
async function detectIcons(base64: string, mimeType: string) {
  const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes], { type: mimeType }));
  const lb = letterbox(bitmap.width, bitmap.height);
  const canvas = new OffscreenCanvas(ICON_SIDE, ICON_SIDE);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = 'rgb(114,114,114)';
  ctx.fillRect(0, 0, ICON_SIDE, ICON_SIDE);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, lb.dx, lb.dy, lb.w, lb.h);
  const rgba = ctx.getImageData(0, 0, ICON_SIDE, ICON_SIDE).data;
  const plane = ICON_SIDE * ICON_SIDE;
  const chw = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    chw[i] = rgba[i * 4]! / 255;
    chw[plane + i] = rgba[i * 4 + 1]! / 255;
    chw[2 * plane + i] = rgba[i * 4 + 2]! / 255;
  }
  const { session, tf } = await iconModel();
  const input = new tf.Tensor('float32', chw, [1, 3, ICON_SIDE, ICON_SIDE]).ort_tensor;
  const out = await session.run({ [session.inputNames[0] ?? 'images']: input });
  const answer = out[session.outputNames[0]!];
  if (!answer || answer.dims.length !== 3 || answer.dims[1] !== 5) throw new Error('the icon model answered with an unexpected shape ' + JSON.stringify(answer?.dims));
  return decodeIcons(answer.data as ArrayLike<number>, answer.dims[2]!, lb);
}
// Table structure: Microsoft's Table Transformer (MIT, DETR, 30 MB quantised; the Xenova ONNX conversion) finds the rows, columns, header rows and spanning cells inside each table region.
const TABLE_MODEL = 'Xenova/table-transformer-structure-recognition-v1.1-all';
type TableDetect = (image: string, options: { threshold: number }) => Promise<Array<{ score: number; label: string; box: { xmin: number; ymin: number; xmax: number; ymax: number } }>>;
let tableDetect: Promise<TableDetect> | undefined;
function tableDetector(): Promise<TableDetect> {
  tableDetect ??= (async () => (await (await loadTransformers()).pipeline('object-detection', TABLE_MODEL, { dtype: 'q8', device: 'wasm' })) as TableDetect)();
  tableDetect.catch(() => (tableDetect = undefined));
  return tableDetect;
}
/** The structure of one table: crop it from the drawn page with a margin, ask the model, and put the answers back in page coordinates. */
async function tableStructure(canvas: OffscreenCanvas, box: { x0: number; y0: number; x1: number; y1: number }) {
  const pad = 12;
  const x0 = Math.max(0, Math.floor(box.x0 - pad));
  const y0 = Math.max(0, Math.floor(box.y0 - pad));
  const x1 = Math.min(canvas.width, Math.ceil(box.x1 + pad));
  const y1 = Math.min(canvas.height, Math.ceil(box.y1 + pad));
  if (x1 - x0 < 20 || y1 - y0 < 20) return [];
  const crop = new OffscreenCanvas(x1 - x0, y1 - y0);
  crop.getContext('2d')!.drawImage(canvas, x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0);
  const url = URL.createObjectURL(await crop.convertToBlob({ type: 'image/png' }));
  try {
    const found = await (await tableDetector())(url, { threshold: 0.5 });
    return found.map(r => ({ label: r.label, score: r.score, x0: r.box.xmin + x0, y0: r.box.ymin + y0, x1: r.box.xmax + x0, y1: r.box.ymax + y0 }));
  } finally {
    URL.revokeObjectURL(url);
  }
}

const LAYOUT_SCALE = 2;
async function layoutPage(page: PdfPageLike, n: number, notes: string[], textItems: Array<{ str?: string; transform: number[]; width?: number; height?: number }> | undefined, lang: string) {
  const { assembleLayout, itemBox } = await import('@src/agent/layout-assemble');
  const viewport = page.getViewport({ scale: LAYOUT_SCALE });
  const canvas = new OffscreenCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  await Promise.race([page.render({ canvasContext: canvas.getContext('2d') as unknown as CanvasRenderingContext2D, viewport }).promise, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('drawing page ' + n + ' took more than 40 seconds')), 40_000))]);
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  const found = await (await layoutDetector())(canvas, { threshold: 0.35 });
  const hasText = (textItems ?? []).filter(i => typeof i.str === 'string' && i.str.trim()).length >= 5;
  let items: Array<{ str: string; x0: number; y0: number; x1: number; y1: number }>;
  if (hasText) {
    // the viewport's own transform carries the page rotation, so a page set sideways reads as it looks
    items = (textItems ?? []).flatMap(i => {
      const box = typeof i.str === 'string' ? itemBox({ str: i.str, transform: i.transform, width: i.width, height: i.height }, viewport.transform) : undefined;
      return box && box.horizontal ? [{ str: box.str, x0: box.x0, y0: box.y0, x1: box.x1, y1: box.y1 }] : [];
    });
  } else {
    const read = await recognize(await blobToBase64(blob), 'image/png', lang);
    items = read.lines.filter(l => l.text).map(l => ({ str: l.text, x0: l.bbox.x0, y0: l.bbox.y0, x1: l.bbox.x1, y1: l.bbox.y1 }));
  }
  const regions: Array<{ label: string; score: number; x0: number; y0: number; x1: number; y1: number; cells?: Awaited<ReturnType<typeof tableStructure>> }> = found.map(f => ({ label: f.label, score: f.score, x0: f.box.xmin, y0: f.box.ymin, x1: f.box.xmax, y1: f.box.ymax }));
  let tableNo = 0;
  for (const r of regions) {
    if (r.label !== 'table') continue;
    tableNo++;
    try {
      r.cells = await tableStructure(canvas, r);
      const rows = r.cells.filter(c => c.label === 'table row' && c.score >= 0.5).length;
      const cols = r.cells.filter(c => c.label === 'table column' && c.score >= 0.5).length;
      notes.push(`page ${n} table ${tableNo}: table model found ${rows} rows and ${cols} columns${rows >= 2 && cols >= 2 ? '' : ', too few, so the gaps between words were used instead'}`);
    } catch (error) {
      r.cells = [];
      notes.push(`page ${n} table ${tableNo}: table model failed (${(error instanceof Error ? error.message : String(error)).slice(0, 120)}), the gaps between words were used instead`);
    }
  }
  const out = assembleLayout(regions, items, { width: viewport.width, height: viewport.height });
  return { text: out.markdown, source: hasText ? ('text' as const) : ('picture' as const) };
}

const MAX_PDF_BYTES = 500 * 1024 * 1024;
const pdfSteps: string[] = [];
async function readPdf(url: string, spec: string | undefined, forcePicture: boolean, lang: string, structure = false, useLayout = false) {
  pdfSteps.length = 0;
  pdfSteps.push('start');
  // A hidden document never gets a screen refresh, and pdf.js draws a page on the next one: make the refresh a timer here, as it is not seen by anyone.
  window.requestAnimationFrame = (cb: FrameRequestCallback) => window.setTimeout(() => cb(performance.now()), 0);
  const { parsePages } = await import('@src/agent/pdf-format');
  const pdfjs = (await import(/* @vite-ignore */ chrome.runtime.getURL('pdf/pdf.min.mjs'))) as unknown as {
    GlobalWorkerOptions: { workerSrc: string };
    getDocument(o: object): { promise: Promise<PdfDoc> };
  };
  // The page-processing code runs in this document's own thread (it has no screen to keep responsive): loading the worker module first makes pdf.js use it directly, with no Web Worker to start.
  (globalThis as unknown as { pdfjsWorker?: unknown }).pdfjsWorker = await import(/* @vite-ignore */ chrome.runtime.getURL('pdf/pdf.worker.min.mjs'));
  pdfSteps.push('library and worker module loaded');
  pdfjs.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('pdf/pdf.worker.min.mjs');
  // A PDF attached to the chat is read from the device's own store.
  const res = url.startsWith('attachment:') ? await fetchRetry(url) : await fetch(url, { credentials: 'include' });
  pdfSteps.push('fetched ' + res.status);
  if (!res.ok) throw new Error('the address answered ' + res.status);
  const size = Number(res.headers.get('content-length') ?? 0);
  if (size > MAX_PDF_BYTES) throw new Error('the file is larger than 60 MB');
  const data = new Uint8Array(await res.arrayBuffer());
  if (data.length > MAX_PDF_BYTES) throw new Error('the file is larger than 60 MB');
  if (String.fromCharCode(...data.subarray(0, 5)) !== '%PDF-') throw new Error('the address did not return a PDF');
  pdfSteps.push('file read');
  const task = pdfjs.getDocument({ data, isEvalSupported: false, useSystemFonts: false, standardFontDataUrl: chrome.runtime.getURL('pdf/standard_fonts/'), cMapUrl: chrome.runtime.getURL('pdf/cmaps/'), cMapPacked: true } as object) as unknown as { promise: Promise<PdfDoc>; onProgress?: unknown };
  const opening = task.promise;
  const doc = await Promise.race([opening, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('the PDF reader did not open the file in 60 seconds')), 60_000))]);
  const wanted = parsePages(spec, doc.numPages);
  const pages: Array<{ page: number; text: string; source: 'text' | 'picture' }> = [];
  const layout = new Map<number, { items: PdfTextItem[]; width: number }>();
  const notes: string[] = [];
    for (const n of wanted) {
    const page = await doc.getPage(n);
    let text = '';
    let textItems: Array<{ str?: string; transform: number[]; width?: number; height?: number }> | undefined;
    if (!forcePicture) {
      const content = await page.getTextContent();
      textItems = content.items;
      if (structure) {
        layout.set(n, {
          width: page.getViewport({ scale: 1 }).width,
          items: content.items.filter(i => typeof i.str === 'string' && Math.abs(i.transform[1]!) <= 0.2 * Math.abs(i.transform[0]!)).map(i => ({ str: i.str as string, x: i.transform[4]!, y: i.transform[5]!, w: i.width ?? 0, h: Math.abs(i.transform[3]!) || i.height || 10 })),
        });
      }
      let lastY: number | undefined;
      for (const item of content.items) {
        if (!('str' in item)) continue;
        const y = item.transform[5];
        if (lastY !== undefined && Math.abs(y - lastY) > 2) text += String.fromCharCode(10);
        else if (text && !text.endsWith(' ') && !text.endsWith(String.fromCharCode(10))) text += ' ';
        text += item.str;
        lastY = y;
      }
      text = text.replace(/[ \t]+/g, ' ').trim();
    }
    if (useLayout) {
      const laid = await layoutPage(page, n, notes, forcePicture ? undefined : textItems, lang);
      pages.push({ page: n, text: laid.text || text, source: laid.source });
    } else if (forcePicture || text.length < 20) {
      const viewport = page.getViewport({ scale: 2 });
      // An off-screen canvas: a page drawn on a canvas of the document waits for the next screen refresh, which a hidden document never gets.
      const canvas = new OffscreenCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      await Promise.race([page.render({ canvasContext: canvas.getContext('2d') as unknown as CanvasRenderingContext2D, viewport }).promise, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('drawing page ' + n + ' took more than 40 seconds')), 40_000))]);
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      const png = await blobToBase64(blob);
      const read = await recognize(png, 'image/png', lang);
      pages.push({ page: n, text: read.lines.map(l => l.text).filter(Boolean).join(String.fromCharCode(10)), source: 'picture' });
    } else pages.push({ page: n, text, source: 'text' });
    page.cleanup();
  }
  let outline: OutlineEntry[] | undefined;
  if (structure) {
    const { bodySize, structurePage } = await import('@src/agent/pdf-structure');
    outline = await readOutline(doc);
    const all = [...layout.values()].map(l => l.items);
    const body = bodySize(all);
    const sizes = all.flat().map(i => i.h);
    for (const p of pages) {
      const l = layout.get(p.page);
      if (l && p.source === 'text') p.text = structurePage(l.items, l.width, { body, sizes, outline, page: p.page }) || p.text;
    }
  }
  const meta = await doc.getMetadata().catch(() => undefined);
  const title = (meta?.info as { Title?: string } | undefined)?.Title;
  await doc.destroy();
  return { pageCount: doc.numPages, title, pages, ...(outline?.length ? { outline } : {}), ...(notes.length ? { notes } : {}) };
}
async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
interface PdfOutlineNode { title: string; dest: unknown; items?: PdfOutlineNode[] }
/** The document's own table of contents (bookmarks) as a flat list with page numbers, best effort and bounded. */
async function readOutline(doc: PdfDoc): Promise<OutlineEntry[]> {
  const nodes = await doc.getOutline().catch(() => null);
  const out: OutlineEntry[] = [];
  const walk = async (list: PdfOutlineNode[], depth: number): Promise<void> => {
    for (const n of list) {
      if (out.length >= 300) return;
      let page: number | undefined;
      try {
        const dest = typeof n.dest === 'string' ? await doc.getDestination(n.dest) : (n.dest as unknown[] | null);
        const ref = dest?.[0];
        if (ref && typeof ref === 'object') page = (await doc.getPageIndex(ref)) + 1;
        else if (typeof ref === 'number') page = ref + 1;
      } catch { /* a bookmark with no usable target keeps no page */ }
      if (n.title?.trim()) out.push({ title: n.title.trim().slice(0, 200), depth, ...(page ? { page } : {}) });
      if (n.items?.length) await walk(n.items, depth + 1);
    }
  };
  if (nodes) await walk(nodes, 1);
  return out;
}
type PdfPageLike = Awaited<ReturnType<PdfDoc['getPage']>>;
interface PdfDoc {
  numPages: number;
  getOutline(): Promise<PdfOutlineNode[] | null>;
  getDestination(id: string): Promise<unknown[] | null>;
  getPageIndex(ref: object): Promise<number>;
  getPage(n: number): Promise<{
    getTextContent(): Promise<{ items: Array<{ str?: string; transform: number[]; width?: number; height?: number }> }>;
    getViewport(o: { scale: number }): { width: number; height: number; transform: number[] };
    render(o: object): { promise: Promise<void> };
    cleanup(): void;
  }>;
  getMetadata(): Promise<{ info?: unknown }>;
  destroy(): Promise<void>;
}

// Speech to text (the `transcribe` tool): transformers.js and its ONNX runtime are vendored in public/speech; the Whisper model (about 41 MB, quantised) is
// downloaded from Hugging Face on first use and kept by the browser cache. The sound is decoded to 16 kHz mono here, so nothing but the model download leaves the device.
// Media files (the `media` tool): mediabunny (MPL-2.0, vendored unmodified in public/media) reads the container and decodes sound and pictures with WebCodecs; the numbers are
// worked out by src/agent/media-analysis.ts. A file is read by range requests where the server allows it, so a long video is not downloaded to look at a few frames.
interface MbTrack {
  type: string;
  codec: string | null;
  languageCode?: string;
  codedWidth?: number;
  codedHeight?: number;
  rotation?: number;
  getDisplayWidth?(): Promise<number>;
  getDisplayHeight?(): Promise<number>;
  getBitrate?(): Promise<number | null>;
  getAverageBitrate?(): Promise<number | null>;
  numberOfChannels?: number;
  sampleRate?: number;
  computePacketStats(n?: number): Promise<{ packetCount: number; averagePacketRate: number; averageBitrate: number }>;
}
interface MbInput {
  getFormat(): Promise<{ name: string; mimeType: string }>;
  computeDuration(): Promise<number>;
  getMetadataTags(): Promise<Record<string, unknown>>;
  getTracks(): Promise<MbTrack[]>;
  getPrimaryVideoTrack(): Promise<MbTrack | null>;
  getPrimaryAudioTrack(): Promise<MbTrack | null>;
  dispose(): void;
}
interface Mb {
  Input: new (o: { source: unknown; formats: unknown }) => MbInput;
  ALL_FORMATS: unknown[];
  HLS_FORMATS: unknown[];
  UrlSource: new (url: string) => unknown;
  BlobSource: new (blob: Blob) => unknown;
  AudioBufferSink: new (track: MbTrack) => { buffers(start?: number, end?: number): AsyncGenerator<{ buffer: AudioBuffer; timestamp: number; duration: number }> };
  CanvasSink: new (track: MbTrack, o: { width?: number; height?: number; fit?: string }) => {
    getCanvas(t: number): Promise<{ canvas: OffscreenCanvas; timestamp: number } | null>;
    canvases(start?: number, end?: number): AsyncGenerator<{ canvas: OffscreenCanvas; timestamp: number }>;
  };
}
const MAX_MEDIA_BYTES = 2048 * 1024 * 1024;
const MAX_ANALYSIS_SECONDS = 7200;

/** Every container the library reads, and the HLS playlists with the formats of their segments. */
const allFormats = (mb: Mb): unknown[] => [...new Set([...mb.ALL_FORMATS, ...mb.HLS_FORMATS])];

async function openMedia(mb: Mb, url: string): Promise<{ input: MbInput; bytes?: number }> {
  try {
    const input = new mb.Input({ source: new mb.UrlSource(resolveAddress(url)), formats: allFormats(mb) });
    await input.getFormat();
    return { input };
  } catch {
    // a server without range requests: the whole file, within a limit
    const response = await fetchRetry(url, { credentials: 'omit' });
    if (!response.ok) throw new Error(`the file answered ${response.status}`);
    const declared = Number(response.headers.get('content-length') ?? 0);
    if (declared > MAX_MEDIA_BYTES) throw new Error(`the file is ${Math.round(declared / 1048576)} MB; the limit is ${MAX_MEDIA_BYTES / 1048576} MB`);
    const blob = await response.blob();
    if (blob.size > MAX_MEDIA_BYTES) throw new Error(`the file is ${Math.round(blob.size / 1048576)} MB; the limit is ${MAX_MEDIA_BYTES / 1048576} MB`);
    const input = new mb.Input({ source: new mb.BlobSource(blob), formats: allFormats(mb) });
    await input.getFormat();
    return { input, bytes: blob.size };
  }
}

async function decodeSound(mb: Mb, track: MbTrack, from: number, seconds: number) {
  const sink = new mb.AudioBufferSink(track);
  const parts: Float32Array[][] = [];
  let rate = 0;
  let channels = 0;
  let frames = 0;
  for await (const { buffer } of sink.buffers(from, from + seconds)) {
    rate = buffer.sampleRate;
    channels = Math.min(2, buffer.numberOfChannels);
    parts.push(Array.from({ length: channels }, (_, c) => buffer.getChannelData(c).slice()));
    frames += buffer.length;
    if (frames >= seconds * rate) break;
  }
  if (!parts.length) throw new Error('the sound track could not be decoded in this browser');
  const out = Array.from({ length: channels }, () => new Float32Array(frames));
  let at = 0;
  for (const p of parts) {
    for (let c = 0; c < channels; c++) out[c]!.set(p[c]!, at);
    at += p[0]!.length;
  }
  return { channels: out, rate };
}

async function mediaWork(url: string, action: string, o: { from: number; seconds: number; count: number; times?: number[]; width: number; grid?: boolean; look?: boolean; thresholdDb: number; minSeconds: number }) {
  const mb = (await import(/* @vite-ignore */ chrome.runtime.getURL('media/mediabunny.min.mjs'))) as unknown as Mb;
  const A = await import('@src/agent/media-analysis');
  const { input, bytes } = await openMedia(mb, url);
  try {
    // a live stream never ends: its length is not asked for twice, and it is said to be live
    const duration = await Promise.race([input.computeDuration(), new Promise<number>(resolve => setTimeout(() => resolve(Infinity), 20_000))]);
    if (action === 'info') {
      const tags = await input.getMetadataTags();
      const cover = Array.isArray((tags as { images?: unknown[] }).images) && (tags as { images: unknown[] }).images.length > 0;
      const clean: Record<string, string> = {};
      for (const [k, v] of Object.entries(tags)) if (['title', 'artist', 'album', 'albumArtist', 'genre', 'description', 'comment', 'date', 'creationTime', 'beatsPerMinute'].includes(k) && v) clean[k] = v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 200);
      const tracks = [];
      for (const t of await input.getTracks()) {
        const stream = /hls/i.test((await input.getFormat()).name);
        // a stream's packets are many small downloads: its bitrate is taken from the playlist, not measured
        const stats = stream ? undefined : await t.computePacketStats(120).catch(() => undefined);
        const declared = stream ? ((await t.getAverageBitrate?.().catch(() => null)) ?? (await t.getBitrate?.().catch(() => null))) : null;
        tracks.push({ type: t.type, codec: (await trackProp<string | null>(t, 'codec')) ?? null, language: await trackProp<string>(t, 'languageCode'), width: (await t.getDisplayWidth?.().catch(() => undefined)) ?? (await trackProp<number>(t, 'codedWidth')), height: (await t.getDisplayHeight?.().catch(() => undefined)) ?? (await trackProp<number>(t, 'codedHeight')), rotation: await trackProp<number>(t, 'rotation'), channels: await trackProp<number>(t, 'numberOfChannels'), sampleRate: await trackProp<number>(t, 'sampleRate'), fps: t.type === 'video' && stats ? Math.round(stats.averagePacketRate * 100) / 100 : undefined, bitrate: stats ? Math.round(stats.averageBitrate) : declared ? Math.round(declared) : undefined });
      }
      const format = await input.getFormat();
      return { kind: 'info', format: format.name, mime: format.mimeType, duration: Number.isFinite(duration) ? duration : 0, ...(Number.isFinite(duration) ? {} : { live: true }), tags: clean, tracks, bytes, ...(cover ? { cover: true } : {}) };
    }
    const from = Math.min(Math.max(0, o.from), Math.max(0, duration - 1));
    if (action === 'cover') {
      const tags = (await input.getMetadataTags()) as { images?: Array<{ data: Uint8Array; mimeType: string; kind: string }> };
      const image = tags.images?.find(i => i.kind === 'coverFront') ?? tags.images?.[0];
      if (!image) throw new Error('this file has no cover picture');
      let binary = '';
      for (let i = 0; i < image.data.length; i += 0x8000) binary += String.fromCharCode(...image.data.subarray(i, i + 0x8000));
      return { kind: 'cover', base64: btoa(binary), mimeType: image.mimeType || 'image/jpeg', bytes: image.data.length };
    }
    const span = Math.min(o.seconds, Math.max(1, (duration || o.seconds + from) - from), MAX_ANALYSIS_SECONDS);
    if (action === 'audio' || action === 'beats') {
      const track = await input.getPrimaryAudioTrack();
      if (!track) throw new Error('this file has no sound track');
      const { channels, rate } = await decodeSound(mb, track, from, span);
      const seconds = channels[0]!.length / rate;
      if (action === 'beats') {
        const factor = Math.max(1, Math.round(rate / 11025));
        const beats = A.trackBeats(A.decimate(A.toMono(channels), factor), rate / factor);
        return { kind: 'beats', from, seconds, beats: { ...beats, beats: beats.beats.map(t => Math.round((t + from) * 1000) / 1000) } };
      }
      const mono = A.toMono(channels);
      const env = A.computeEnvelope(mono, rate, 0.05);
      let sum = 0;
      for (let i = 0; i < mono.length; i++) sum += mono[i]! * mono[i]!;
      const report = { seconds, sampleRate: rate, channels: channels.length, loudnessLufs: A.integratedLoudness(channels, rate), peakDb: A.samplePeakDb(channels), rmsDb: Math.round(A.toDb(Math.sqrt(sum / Math.max(1, mono.length))) * 10) / 10, silences: A.detectSilences(env, { thresholdDb: o.thresholdDb, minSeconds: o.minSeconds }), line: A.waveformLine(env, 60), levels: A.windowLevels(env, 1).slice(0, 700) };
      return { kind: 'audio', from, report: { ...report, silences: report.silences.map(x => ({ start: Math.round((x.start + from) * 100) / 100, end: Math.round((x.end + from) * 100) / 100 })) } };
    }
    const video = await input.getPrimaryVideoTrack();
    if (!video) throw new Error('this file has no picture track');
    if (action === 'scenes') {
      const sink = new mb.CanvasSink(video, { width: 64, height: 36, fit: 'fill' });
      const times: number[] = [];
      const diffs: number[] = [];
      let prev: Uint8Array | undefined;
      let last = -1;
      const step = Math.max(0.25, span / 600);
      for await (const { canvas, timestamp } of sink.canvases(from, from + span)) {
        if (timestamp - last < step) continue;
        last = timestamp;
        const px = (canvas.getContext('2d') as OffscreenCanvasRenderingContext2D).getImageData(0, 0, canvas.width, canvas.height).data;
        const grey = new Uint8Array(px.length / 4);
        for (let i = 0; i < grey.length; i++) grey[i] = Math.round(0.299 * px[i * 4]! + 0.587 * px[i * 4 + 1]! + 0.114 * px[i * 4 + 2]!);
        if (prev) {
          times.push(timestamp);
          diffs.push(A.frameDifference(prev, grey));
        }
        prev = grey;
      }
      return { kind: 'scenes', from, seconds: span, sampled: times.length + 1, cuts: A.detectCuts(times, diffs) };
    }
    if (action === 'frames') {
      const stamps = o.times?.length ? o.times : Array.from({ length: o.count }, (_, i) => (duration * (i + 0.5)) / o.count);
      const w = o.width;
      const dw = (await video.getDisplayWidth?.().catch(() => undefined)) ?? (await trackProp<number>(video, 'codedWidth')) ?? 16;
      const dh = (await video.getDisplayHeight?.().catch(() => undefined)) ?? (await trackProp<number>(video, 'codedHeight')) ?? 9;
      const ratio = dh / (dw || 16);
      const h = Math.max(1, Math.round(w * ratio));
      const sink = new mb.CanvasSink(video, { width: w, height: h, fit: 'fill' });
      const cols = Math.min(4, stamps.length);
      const rows = Math.ceil(stamps.length / cols);
      const label = 18;
      const sheet = new OffscreenCanvas(cols * w, rows * (h + label));
      const ctx = sheet.getContext('2d')!;
      ctx.fillStyle = '#111';
      ctx.fillRect(0, 0, sheet.width, sheet.height);
      ctx.font = '13px sans-serif';
      ctx.textBaseline = 'middle';
      const got: number[] = [];
      const stats: Array<import('@src/agent/grade').LookStats | null> = [];
      const measure = o.look ? await import('@src/agent/grade') : undefined;
      for (let i = 0; i < stamps.length; i++) {
        const frame = await sink.getCanvas(Math.min(Math.max(0, stamps[i]!), Math.max(0, duration - 0.05)));
        const x = (i % cols) * w;
        const y = Math.floor(i / cols) * (h + label);
        if (frame) {
          ctx.drawImage(frame.canvas, x, y + label);
          if (o.grid) (await import('@src/extension/grid')).drawGrid(ctx, x, y + label, w, h);
          if (measure) stats.push(measure.measureLook(ctx.getImageData(x, y + label, w, h).data, w, h));
          got.push(Math.round(frame.timestamp * 100) / 100);
        }
        ctx.fillStyle = '#fff';
        ctx.fillText(`${i + 1}  ${Math.round(stamps[i]! * 10) / 10} s`, x + 4, y + label / 2);
        if (measure && stats.length <= i) stats.push(null);
      }
      const blob = await sheet.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
      return { kind: 'frames', base64: await blobToBase64(blob), width: sheet.width, height: sheet.height, times: stamps.map(t => Math.round(t * 100) / 100), decoded: got.length, ...(measure ? { stats } : {}) };
    }
    throw new Error('unknown action ' + action);
  } finally {
    input.dispose();
  }
}

// run_code programs: each runs in its own sandboxed frame (ptc-sandbox.html); its tool calls are relayed to the worker (target ptc-host) and the
// answers posted back. Removing the frame stops the program.
const programs = new Map<string, { frame: HTMLIFrameElement; finish: (r: { output: string; error?: string }) => void }>();

function runProgram(id: string, code: string, tools: string[], reply: (r: unknown) => void, again = true): void {
  const frame = document.createElement('iframe');
  frame.src = chrome.runtime.getURL('ptc.html');
  frame.style.display = 'none';
  // The page answers in well under a second. When it never does, the program did not start, and that is said at once instead of waiting for ever.
  // Nothing has run when the page is silent, so one fresh page is tried before giving up (a busy machine can be slow to load it).
  const started = setTimeout(() => {
    if (!again) return finish({ output: '', error: 'the program could not start (its page did not answer), so nothing ran. Use the tools directly instead.' });
    if (!programs.delete(id)) return;
    window.removeEventListener('message', onMessage);
    frame.remove();
    runProgram(id, code, tools, reply, false);
  }, 8_000);
  const finish = (r: { output: string; error?: string }) => {
    clearTimeout(started);
    if (!programs.delete(id)) return;
    window.removeEventListener('message', onMessage);
    frame.remove();
    reply(r);
  };
  const onMessage = async (event: MessageEvent) => {
    if (event.source !== frame.contentWindow) return;
    const data = event.data as { type?: string; seq?: number; name?: string; args?: unknown; output?: string; error?: string };
    if (data.type === 'ready') clearTimeout(started);
    if (data.type === 'ready') frame.contentWindow!.postMessage({ type: 'run', code, tools }, '*');
    else if (data.type === 'call') {
      const answer = (await chrome.runtime.sendMessage({ target: 'ptc-host', id, name: data.name, args: data.args }).catch((e: unknown) => ({ ok: false, error: String(e) }))) as { ok: boolean; value?: unknown; error?: string } | undefined;
      frame.contentWindow?.postMessage({ type: 'result', seq: data.seq, ok: !!answer?.ok, value: answer?.value, error: answer?.error ?? 'no answer from the agent' }, '*');
    } else if (data.type === 'done') finish({ output: String(data.output ?? ''), ...(data.error ? { error: data.error } : {}) });
  };
  window.addEventListener('message', onMessage);
  programs.set(id, { frame, finish });
  document.body.appendChild(frame);
}

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message?.target !== 'offscreen') return;
  if (message.type === 'beep') {
    // Two short tones: the person touched a page a run is working on.
    const sound = new AudioContext();
    for (const at of [0, 0.22]) {
      const tone = sound.createOscillator();
      const volume = sound.createGain();
      tone.frequency.value = 880;
      volume.gain.value = 0.25;
      tone.connect(volume).connect(sound.destination);
      tone.start(sound.currentTime + at);
      tone.stop(sound.currentTime + at + 0.15);
    }
    setTimeout(() => void sound.close(), 800);
    reply({ ok: true });
    return;
  }
  if (message.type === 'ptc-run') {
    runProgram(String(message.id), String(message.code), (message.tools as string[]) ?? [], reply);
    return true;
  }
  if (message.type === 'ptc-stop') {
    programs.get(String(message.id))?.finish({ output: '', error: 'stopped' });
    reply({ ok: true });
    return;
  }
  if (message.type === 'record-begin') {
    void import('@src/extension/record-render').then(m => m.recordBegin(String(message.id)));
    reply({ ok: true });
    return true;
  }
  if (message.type === 'record-frames') {
    import('@src/extension/record-render').then(
      m => {
        m.recordFrames(String(message.id), message.frames as Array<{ t: number; data: string }>);
        reply({ ok: true });
      },
      error => reply({ ok: false, error: String(error) }),
    );
    return true;
  }
  if (message.type === 'record-finish') {
    recordings.release = url => {
      URL.revokeObjectURL(url);
      urls.delete(url);
    };
    import('@src/extension/record-render').then(m =>
      m.recordFinish(
        String(message.id),
        () => import(/* @vite-ignore */ chrome.runtime.getURL('media/mediabunny.min.mjs')),
        blob => {
          const url = URL.createObjectURL(blob);
          urls.add(url);
          return url;
        },
      ),
    ).then(
      result => reply({ ok: true, ...result }),
      error => reply({ ok: false, error: error instanceof Error ? error.message : String(error) }),
    );
    return true;
  }
  if (message.type === 'embed') {
    Promise.race([
      import('@src/extension/embed-render').then(m => m.embedTexts(Array.isArray(message.texts) ? message.texts.map(String).slice(0, 64) : [])),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('the meaning model did not answer in 5 minutes')), 300_000)),
    ]).then(
      result => reply({ ok: true, ...result }),
      error => reply({ ok: false, error: error instanceof Error ? error.message : String(error) }),
    );
    return true;
  }
  if (message.type === 'convert-image') {
    Promise.race([
      import('@src/extension/image-render').then(m =>
        m.convertImage(message.request, blob => {
          const url = URL.createObjectURL(blob);
          urls.add(url);
          return url;
        }),
      ),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('the picture was not finished in 5 minutes')), 300_000)),
    ]).then(
      result => reply({ ok: true, ...result }),
      error => reply({ ok: false, error: error instanceof Error ? error.message : String(error) }),
    );
    return true;
  }
  if (message.type === 'convert') {
    Promise.race([
      import('@src/extension/convert-render').then(m =>
        m.convertMedia(
          message.request,
          () => import(/* @vite-ignore */ chrome.runtime.getURL('media/mediabunny.min.mjs')),
          blob => {
            const url = URL.createObjectURL(blob);
            urls.add(url);
            return url;
          },
        ),
      ),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('the conversion was not finished in 10 minutes')), 600_000)),
    ]).then(
      result => reply({ ok: true, ...result }),
      error => reply({ ok: false, error: error instanceof Error ? error.message : String(error) }),
    );
    return true;
  }
  if (message.type === 'compose-preview') {
    Promise.race([
      import('@src/extension/compose-render').then(m => m.previewComposition(message.spec, Array.isArray(message.times) ? (message.times as unknown[]).filter((t): t is number => typeof t === 'number') : [], () => import(/* @vite-ignore */ chrome.runtime.getURL('media/mediabunny.min.mjs')), message.grid === true)),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('the preview was not finished in 5 minutes')), 300_000)),
    ]).then(
      result => reply({ ok: true, ...result }),
      error => reply({ ok: false, error: error instanceof Error ? error.message : String(error) }),
    );
    return true;
  }
  if (message.type === 'compose') {
    Promise.race([
      import('@src/extension/compose-render').then(m =>
        m.renderComposition(
          message.spec,
          () => import(/* @vite-ignore */ chrome.runtime.getURL('media/mediabunny.min.mjs')),
          blob => {
            const url = URL.createObjectURL(blob);
            urls.add(url);
            return url;
          },
        ),
      ),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('the video was not finished in 10 minutes')), 600_000)),
    ]).then(
      result => reply({ ok: true, ...result }),
      error => reply({ ok: false, error: error instanceof Error ? error.message : String(error) }),
    );
    return true;
  }
  if (message.type === 'media') {
    const n = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
    Promise.race([
      mediaWork(String(message.url), String(message.action), {
        from: Math.max(0, n(message.from, 0)),
        seconds: Math.min(MAX_ANALYSIS_SECONDS, Math.max(5, n(message.seconds, 300))),
        count: Math.min(24, Math.max(1, Math.floor(n(message.count, 8)))),
        times: Array.isArray(message.times) ? (message.times as unknown[]).filter((t): t is number => typeof t === 'number' && t >= 0).slice(0, 24) : undefined,
        width: Math.min(640, Math.max(96, Math.floor(n(message.width, 320)))),
        grid: message.grid === true,
        look: message.look === true,
        thresholdDb: Math.min(-10, Math.max(-90, n(message.thresholdDb, -40))),
        minSeconds: Math.min(30, Math.max(0.1, n(message.minSeconds, 0.5))),
      }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('the media reader did not finish in 5 minutes')), 300_000)),
    ]).then(
      result => reply({ ok: true, ...result }),
      error => reply({ ok: false, error: error instanceof Error ? error.message : String(error) }),
    );
    return true;
  }
  if (message.type === 'transcribe') {
    transcribeUrl(String(message.url), { from: Math.max(0, Number(message.from) || 0), seconds: Math.max(5, Math.min(1800, Number(message.seconds) || 300)), multilingual: message.multilingual === true, words: message.words === true }).then(
      result => reply({ ok: true, ...result }),
      error => reply({ ok: false, error: error instanceof Error ? error.message : String(error) }),
    );
    return true;
  }
  if (message.type === 'blob-url') {
    const bytes = message.base64 ? Uint8Array.from(atob(message.content as string), c => c.charCodeAt(0)) : undefined;
    const url = URL.createObjectURL(new Blob([bytes ?? (message.content as string)], { type: message.mimeType as string }));
    urls.add(url);
    reply({ url });
  } else if (message.type === 'revoke') {
    URL.revokeObjectURL(message.url as string);
    urls.delete(message.url as string);
    reply({ held: urls.size });
  } else if (message.type === 'pdf') {
    Promise.race([
      readPdf(String(message.url), message.pages as string | undefined, message.picture === true, /^[a-z_]{3,8}$/.test(String(message.lang)) ? String(message.lang) : 'eng', message.structure === true, message.layout === true),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('the PDF reader stalled (' + pdfSteps.join('; ') + ')')), message.layout === true ? 3_600_000 : 100_000)),
    ]).then(
      result => reply({ ok: true, ...result }),
      error => reply({ ok: false, error: error instanceof Error ? error.message : String(error) }),
    );
    return true;
  } else if (message.type === 'icons') {
    detectIcons(String(message.base64), String(message.mimeType ?? 'image/png')).then(
      icons => reply({ ok: true, icons }),
      error => reply({ ok: false, error: error instanceof Error ? error.message : String(error) }),
    );
    return true;
  } else if (message.type === 'ocr') {
    recognize(String(message.base64), String(message.mimeType ?? 'image/png'), /^[a-z_]{3,8}$/.test(String(message.lang)) ? String(message.lang) : 'eng', { fresh: message.fresh === true, scale: typeof message.scale === 'number' ? message.scale : 1 }).then(
      result => reply({ ok: true, ...result }),
      error => reply({ ok: false, error: error instanceof Error ? error.message : String(error) }),
    );
    return true;
  }
  return undefined;
});
