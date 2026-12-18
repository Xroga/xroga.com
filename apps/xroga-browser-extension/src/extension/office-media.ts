// Pictures for the Office files `make_document` writes: an https address is fetched (PNG and JPEG are embedded as they are; other kinds the browser can draw are re-encoded as PNG), and a chart
// is drawn with the same plot drawing the video layers use, on a white page, then embedded as a PNG. Runs where OffscreenCanvas is: the service worker or the offscreen document.
import { drawPlot } from './plot-draw';
import { normalizePlot } from '@src/agent/plot';
import type { MediaEnv } from '@src/agent/document-tool';
import type { Picture } from '@src/agent/office-write';

const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

async function toPng(bitmap: ImageBitmap): Promise<Uint8Array> {
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0);
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
}

export async function fetchPicture(url: string): Promise<Picture> {
  const u = new URL(url);
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('a picture is fetched from an http or https address');
  const r = await fetch(u.href, { credentials: 'omit', redirect: 'follow' });
  if (!r.ok) throw new Error(`the picture at ${u.host} answered HTTP ${r.status}`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new Error('the picture is larger than 25 MB');
  const type = (r.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: type || (isPng ? 'image/png' : isJpeg ? 'image/jpeg' : '') })).catch(() => {
    throw new Error(`the file at ${u.host} is not a picture the browser can read${type ? ` (${type})` : ''}`);
  });
  try {
    if (isPng) return { data: bytes, format: 'png', width: bitmap.width, height: bitmap.height };
    if (isJpeg) return { data: bytes, format: 'jpeg', width: bitmap.width, height: bitmap.height };
    return { data: await toPng(bitmap), format: 'png', width: bitmap.width, height: bitmap.height };
  } finally {
    bitmap.close();
  }
}

export async function drawChart(spec: Record<string, unknown>): Promise<Picture> {
  const made = normalizePlot({ ...spec, kind: spec.kind ?? 'bar', textColor: '#222222', color: spec.color ?? '#2f5496' }, (v, d) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : d));
  if (!made.ok) throw new Error(`the chart cannot be drawn: ${made.error}`);
  const w = 1280;
  const h = 720;
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  // the end of the draw-in: the whole chart
  drawPlot(ctx, { ...made.plot, textColor: '#222222' }, { x: 30, y: 20, w: w - 60, h: h - 40 }, 1e6);
  const data = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
  return { data, format: 'png', width: w, height: h, alt: typeof spec.title === 'string' ? spec.title : 'chart' };
}

export const officeMedia: MediaEnv = { fetchImage: fetchPicture, renderChart: drawChart };
