/** From a plan and the person's own files to a model. Runs in a worker, or in the page where there is none. */
import { meshOfFile, showFile, type ShownModel } from './seen';
import { buildShape, readPlan, type Drawn, type Shade } from './shape';
import { simplify } from './simplify';
import type { LoadDraco } from './unpack';

export interface ShapeAsk { text: string; files: Array<{ name: string; file: Blob }>; detail?: number }

const paper = (w: number, h: number) => { const canvas = typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : new OffscreenCanvas(w, h); return canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D; };

/** Words as a drawing, large enough that their outline can be followed closely. */
export function letters(text: string, { font, bold, italic }: { font: string; bold: boolean; italic: boolean }): Drawn {
  const lines = text.split('\n').slice(0, 12), family = font ? `"${font.replace(/["\\]/g, '')}", ` : '', first = paper(8, 8);
  let size = 170;
  const set = (c: CanvasRenderingContext2D) => { c.font = `${italic ? 'italic ' : ''}${bold ? 800 : 500} ${size}px ${family}system-ui, "Segoe UI", "Noto Sans", sans-serif`; };
  set(first);
  const wide = Math.max(1, ...lines.map((line) => first.measureText(line).width));
  if (wide > 3_600) { size *= 3_600 / wide; set(first); }
  const box = lines.map((line) => first.measureText(line)), step = size * 1.25, w = Math.ceil(Math.max(...box.map((one) => one.width)) + size * 0.5), h = Math.ceil(step * lines.length + size * 0.6), line = first.measureText('H').actualBoundingBoxAscent || size * 0.72;
  const c = paper(w, h); set(c); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  lines.forEach((one, i) => c.fillText(one, w / 2, size * 1.1 + i * step));
  const { data } = c.getImageData(0, 0, w, h);
  return { data: Uint8Array.from({ length: w * h }, (_, i) => data[i * 4 + 3]!), w, h, line };
}

/** A picture as heights, and as what stands out from its background. */
export async function shade(file: Blob): Promise<Shade> {
  const bitmap = await createImageBitmap(file), scale = Math.min(1, 480 / Math.max(bitmap.width, bitmap.height)), w = Math.max(2, Math.round(bitmap.width * scale)), h = Math.max(2, Math.round(bitmap.height * scale)), c = paper(w, h);
  c.drawImage(bitmap, 0, 0, w, h); bitmap.close();
  const { data } = c.getImageData(0, 0, w, h), light = new Uint8Array(w * h), dark = new Uint8Array(w * h); let clear = 0;
  for (let i = 0; i < light.length; i += 1) { const a = data[i * 4 + 3]!; if (a < 40) clear += 1; light[i] = ((data[i * 4]! * 0.299 + data[i * 4 + 1]! * 0.587 + data[i * 4 + 2]! * 0.114) * a) / 255 + 255 - a; }
  // A cut-out picture says itself what belongs to it. Otherwise the edge of the picture is the background.
  if (clear > light.length * 0.03) { for (let i = 0; i < dark.length; i += 1) dark[i] = data[i * 4 + 3]!; return { w, h, light, dark }; }
  const edge: number[] = []; for (let x = 0; x < w; x += 1) edge.push(light[x]!, light[(h - 1) * w + x]!); for (let y = 0; y < h; y += 1) edge.push(light[y * w]!, light[y * w + w - 1]!);
  const ground = edge.sort((a, b) => a - b)[edge.length >> 1]!, away = Uint8Array.from(light, (v) => Math.abs(v - ground)), count = new Float64Array(256); for (const v of away) count[v]! += 1;
  // The one level that divides the two kinds of points best.
  let best = 0, level = 60, below = 0, sum = 0; const all = count.reduce((t, n, v) => t + n * v, 0);
  for (let v = 0; v < 255; v += 1) { below += count[v]!; sum += count[v]! * v; const above = away.length - below; if (!below || !above) continue; const apart = below * above * (sum / below - (all - sum) / above) ** 2; if (apart > best) { best = apart; level = v; } }
  for (let i = 0; i < dark.length; i += 1) dark[i] = Math.min(255, Math.max(0, 128 + (away[i]! - level - 0.5) * 4));
  return { w, h, light, dark };
}

export async function shapeFrom({ text, files, detail }: ShapeAsk, loadDraco: LoadDraco): Promise<ShownModel> {
  const named = (name: string) => files.find((one) => one.name === name) ?? files.find((one) => one.name.toLowerCase() === name.toLowerCase());
  let whole: { file?: unknown; parts?: unknown } = {}; try { whole = JSON.parse(text) as typeof whole; } catch { /* readPlan says what is wrong. */ }
  if (whole && typeof whole.file === 'string' && !Array.isArray(whole.parts)) {
    const held = named(whole.file); if (!held) throw new Error(`${whole.file} is no longer here. Attach it again to see it.`);
    return showFile(new Uint8Array(await held.file.arrayBuffer()), held.name, loadDraco);
  }
  const plan = readPlan(text), meshes = new Map<string, Awaited<ReturnType<typeof meshOfFile>>>(), pictures = new Map<string, Shade>(), missing: string[] = [];
  const asked: Array<Record<string, unknown>> = []; const walk = (parts: unknown) => { if (Array.isArray(parts)) for (const part of parts.slice(0, 400) as Array<Record<string, unknown>>) if (part && typeof part === 'object') { asked.push(part); walk(part.parts); } }; walk(plan.parts);
  for (const part of asked) {
    for (const [key, keep] of [['file', meshes], ['picture', pictures]] as const) {
      const name = part[key]; if (typeof name !== 'string' || keep.has(name)) continue;
      const held = named(name); if (!held) continue;
      try { if (key === 'file') meshes.set(name, await meshOfFile(new Uint8Array(await held.file.arrayBuffer()), held.name, loadDraco)); else pictures.set(name, await shade(held.file)); } catch (error) { missing.push(`${name}: ${error instanceof Error ? error.message : 'it could not be read'}`); }
    }
  }
  const until = Date.now() + 5_000;
  const model = buildShape(plan, {
    letters, picture: (name) => pictures.get(name), mesh: (name) => meshes.get(name),
    thin: (positions, index, moved) => (Date.now() > until ? undefined : simplify(Float32Array.from(positions), index, 0, moved, until).index),
  }, detail);
  model.notes.unshift(...missing);
  return model;
}
