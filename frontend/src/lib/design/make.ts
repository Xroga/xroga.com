/** Makes the file of a design: gathers fonts, codes and pictures, checks the layout, draws it at full size and checks what was written. */
import { canvasOf, drawing, throwIfStopped } from '@/lib/video/decoder';
import { cleanEdges } from '@/lib/video/cutout';
import type { MadeFile } from '@/lib/video/render';
import { askLocal, type Picture } from '@/lib/local/ai';
import { followUp, MARKER, readDesign, type Design, type DesignRequest, type ImageLayer, type Ink, type RawDesign, type TextLayer } from './design';
import { codePlace, drawBackground, drawLayer, drawStrip, laidOut, textBox, toSvg, type Asset, type Assets } from './draw';
import { rgb } from './gl';
import { pngWriter } from './png';
import { designProject, keepDesign, nextDesignId, revised, type DesignProject } from './projects';

export interface DesignHelp { fileOf(id: string): File | undefined; onProgress?: (text: string) => void; signal?: AbortSignal }

export const pointsOf = (canvas: HTMLCanvasElement): Picture => drawing(canvas, true).getImageData(0, 0, canvas.width, canvas.height);
export function canvasFrom({ width, height, data }: Picture): HTMLCanvasElement { const out = canvasOf(width, height); drawing(out).putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0); return out; }
const blobOf = (canvas: HTMLCanvasElement, type: string, quality?: number) => new Promise<Blob | null>(done => { canvas.toBlob(done, type, quality); });
export async function openPicture(file: Blob, longest = 4096): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error('This picture format cannot be opened by this browser. JPG, PNG and WebP work.'); });
  const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height)), out = canvasOf(bitmap.width * scale, bitmap.height * scale);
  drawing(out).drawImage(bitmap, 0, 0, out.width, out.height); bitmap.close();
  return out;
}

const asked = new Map<string, Promise<boolean>>();
/** Brings a typeface by its name; a page without it falls back to the device's own letters and says so. */
export function font(family: string, weight: number, italic: boolean, text: string): Promise<boolean> {
  const key = `${family} ${weight} ${italic}`;
  if (!asked.has(key)) asked.set(key, new Promise<boolean>(done => {
    const link = document.createElement('link');
    link.rel = 'stylesheet'; link.crossOrigin = 'anonymous'; link.referrerPolicy = 'no-referrer';
    link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}:${italic ? 'ital,' : ''}wght@${italic ? '1,' : ''}${weight}&display=swap`;
    link.onload = () => done(true); link.onerror = () => { link.remove(); done(false); };
    document.head.append(link);
  }));
  return asked.get(key)!.then(async found => found && (await document.fonts.load(`${italic ? 'italic ' : ''}${weight} 40px "${family}"`, text).catch(() => [])).length > 0);
}

const middleOf = (ink: Ink) => { const all = (typeof ink === 'string' ? [ink] : ink.stops.map(([, one]) => one)).map(rgb); return [0, 1, 2].map(i => all.reduce((sum, one) => sum + one[i]!, 0) / all.length); };
const light = (colour: readonly number[]) => colour.reduce((sum, value, i) => sum + [0.2126, 0.7152, 0.0722][i]! * (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4), 0);
/** Words that leave the page or lie on each other are a mistake of the layout, found before anything slow is done. */
function checkWords(design: Design) {
  const [width, height] = design.size, texts = design.layers.filter((layer): layer is TextLayer => layer.type === 'text').map(layer => ({ layer, box: textBox(layer, laidOut(layer, height)) }));
  for (const { layer, box: [x, y, w, h] } of texts) if (!layer.rotate && !layer.overlap && (x < -2 || y < -h * 0.12 || x + w > width + 2 || y + h > height * 1.01)) throw new Error(`The words of "${layer.id}" go past the edge of the ${width}×${height} page.`);
  for (const [i, a] of texts.entries()) for (const b of texts.slice(i + 1)) {
    if (a.layer.overlap || b.layer.overlap || a.layer.rotate || b.layer.rotate || a.layer.opacity < 0.4 || b.layer.opacity < 0.4) continue;
    const wide = Math.min(a.box[0] + a.box[2], b.box[0] + b.box[2]) - Math.max(a.box[0], b.box[0]), tall = Math.min(a.box[1] + a.box[3], b.box[1] + b.box[3]) - Math.max(a.box[1], b.box[1]);
    if (wide > 0 && tall > Math.min(a.box[3], b.box[3]) * 0.3 && wide * tall > Math.min(a.box[2] * a.box[3], b.box[2] * b.box[3]) * 0.12) throw new Error(`The words of "${a.layer.id}" and "${b.layer.id}" lie on top of each other. Move one, or set overlap true if it is meant.`);
  }
}
/** A small drawing of the page tells whether every line of words can be read against what is behind it. */
function checkContrast(design: Design, assets: Assets) {
  const scale = 420 / Math.max(...design.size), canvas = canvasOf(design.size[0] * scale, design.size[1] * scale), context = drawing(canvas, true);
  context.setTransform(scale, 0, 0, scale, 0, 0); drawBackground(context, design);
  for (const layer of design.layers) {
    if (layer.type === 'text' && !layer.stroke && !layer.shadow && !layer.rotate && !layer.overlap && layer.opacity > 0.4 && layer.blend === 'source-over') {
      const [x, y, w, h] = textBox(layer, laidOut(layer, design.size[1])).map(value => value * scale) as [number, number, number, number], { data } = context.getImageData(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))), behind = [0, 0, 0]; let seen = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i + 3]! > 200) { seen += 1; for (let c = 0; c < 3; c += 1) behind[c]! += data[i + c]! / 255; }
      if (seen > data.length / 8) { const a = light(middleOf(layer.fill)), b = light(behind.map(value => value / seen)), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); if (ratio < 1.6) throw new Error(`The words of "${layer.id}" can hardly be seen: their colour is almost that of what is behind them. Use a clearly lighter or darker colour.`); }
    }
    drawLayer(context, layer, design, assets, scale);
  }
}

const said = (value: string) => value.replace(/\s+/g, ' ').trim();
/** Reads every code back out of the finished picture. */
async function checkCodes(design: Design, assets: Assets, scale: number, signal?: AbortSignal) {
  for (const layer of design.layers) {
    if (layer.type !== 'code') continue;
    const place = codePlace(layer, assets.codes.get(layer.id)!), rim = place.step * (place.flat ? 10 : 4), look = Math.min(scale, 1400 / Math.max(layer.w, layer.h)), canvas = canvasOf((place.w + rim * 2) * look, (place.h + rim * 2) * look), context = drawing(canvas, true);
    context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(look, 0, 0, look, -(place.x - rim) * look, -(place.y - rim) * look);
    drawBackground(context, design); for (const one of design.layers) drawLayer(context, one, design, assets, look);
    if (place.step * scale < 1.6) throw new Error(`The code "${layer.id}" is too small to be scanned: each of its dots would be ${(place.step * scale).toFixed(1)} pixels. Make it at least ${Math.ceil((layer.w * 2) / (place.step * scale))} wide.`);
    if (MARKER.test(layer.format)) {
      const { findMarkers } = await import('@/lib/video/markers'), { data } = pointsOf(canvas), grey = Uint8Array.from({ length: canvas.width * canvas.height }, (_none, i) => data[i * 4]! * 0.299 + data[i * 4 + 1]! * 0.587 + data[i * 4 + 2]! * 0.114);
      if (!findMarkers(grey, canvas.width, canvas.height, [layer.format]).some(one => one.id === Number(layer.text))) throw new Error(`The marker "${layer.id}" was made but could not be read back, so it is not offered. Leave a white rim around it.`);
      continue;
    }
    const found = await askLocal('codes', { image: pointsOf(canvas) }, { signal }), digits = (value: string) => value.replace(/^0+/, '');
    if (!found.some(one => said(one.text) === said(layer.text) || (/^(?:EAN|UPC|ITF)/.test(layer.format) && digits(one.text).length - digits(layer.text).length <= 1 && digits(one.text).startsWith(digits(layer.text)) && one.text.length >= layer.text.length && layer.text.length >= 6)))
      throw new Error(found.length ? `The code "${layer.id}" was made but reads as "${found[0]!.text.slice(0, 80)}" instead, so it is not offered.` : `The code "${layer.id}" was made but could not be read back, so it is not offered. Give it dark dots on a light, plain back${layer.logo ? ', without a logo' : ''}.`);
  }
}

const seeThrough = (ink: Ink) => typeof ink === 'string' ? ink === 'transparent' || /^(?:rgba|#.{8}$|#.{4}$)/.test(ink) : ink.stops.some(([, one]) => one === 'transparent' || /^(?:rgba|#.{8}$|#.{4}$)/.test(one));
async function written(design: Design, assets: Assets, scale: number, notes: string[], { onProgress, signal }: DesignHelp): Promise<File> {
  const width = Math.round(design.size[0] * scale), height = Math.round(design.size[1] * scale), area = width * height, stem = design.name.replace(/\.\w+$/, '');
  if (design.format === 'svg') {
    const text = toSvg(design, assets, asset => { const canvas = canvasOf(asset.width, asset.height); drawing(canvas).drawImage(asset, 0, 0); return canvas.toDataURL('image/png'); });
    if (design.layers.some(layer => layer.type === 'text')) notes.push('The words stay words in this file, so a program that opens it needs the same typeface.');
    return new File([text], design.name, { type: 'image/svg+xml' });
  }
  if (design.format !== 'png' || area <= 16_000_000) {
    const canvas = canvasOf(width, height), type = design.format === 'jpg' || (design.format === 'pdf' && !seeThrough(design.background)) ? 'image/jpeg' : design.format === 'webp' ? 'image/webp' : 'image/png', context = canvas.getContext('2d');
    if (context) {
      drawStrip(context, design, assets, scale);
      if (type === 'image/jpeg' && seeThrough(design.background)) { context.globalCompositeOperation = 'destination-over'; context.setTransform(1, 0, 0, 1, 0, 0); context.fillStyle = '#ffffff'; context.fillRect(0, 0, width, height); }
      const blob = await blobOf(canvas, type, type === 'image/png' ? undefined : 0.94);
      canvas.width = canvas.height = 1;
      if (blob && blob.type === type) {
        if (design.format !== 'pdf') return new File([blob], design.name, { type });
        const { PDFDocument } = await import('pdf-lib'), pdf = await PDFDocument.create(), bytes = await blob.arrayBuffer(), image = type === 'image/jpeg' ? await pdf.embedJpg(bytes) : await pdf.embedPng(bytes), page = pdf.addPage([design.size[0] * 0.75, design.size[1] * 0.75]);
        page.drawImage(image, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
        return new File([await pdf.save() as Uint8Array<ArrayBuffer>], design.name, { type: 'application/pdf' });
      }
    }
    if (design.format !== 'png') notes.push(`This browser cannot write a ${design.format} of ${width}×${height}, so it was saved as PNG.`);
  }
  // A strip at a time: the whole picture never has to fit in one canvas.
  const strip = 512, canvas = canvasOf(width, Math.min(strip, height)), context = drawing(canvas, true), png = pngWriter(width, height, seeThrough(design.background));
  for (let top = 0; top < height; top += strip) {
    throwIfStopped(signal);
    drawStrip(context, design, assets, scale, top);
    await png.add(context.getImageData(0, 0, width, Math.min(strip, height - top)).data);
    onProgress?.(`Writing ${design.name}… ${Math.round(Math.min(1, (top + strip) / height) * 100)}%`);
  }
  return new File([await png.end()], `${stem}.png`, { type: 'image/png' });
}

/** A size near one million points in the proportions asked for, in the steps the picture model works in. */
export function drawnSize(width: number, height: number): [number, number] {
  const ratio = Math.max(0.4, Math.min(2.5, width / height)), step = (value: number) => Math.max(16, Math.round(value / 32)) * 32;
  return [step(Math.sqrt(1024 * 1024 * ratio)), step(Math.sqrt(1024 * 1024 / ratio))];
}

export async function makeDesign(request: DesignRequest, help: DesignHelp): Promise<MadeFile & { designId: string }> {
  const { onProgress, signal } = help, notes: string[] = [];
  let project: DesignProject | undefined, raw: RawDesign;
  if (request.from) {
    project = await designProject(request.from);
    if (!project) throw new Error(`${request.from} is no longer kept in this browser. Make it again with all its layers.`);
    const base = request.revision === undefined ? project.raw : [...project.revisions, project.raw][request.revision < 0 ? project.revisions.length + request.revision : request.revision - 1];
    if (!base) throw new Error(`${request.from} has versions 1 to ${project.revisions.length + 1}.`);
    const next = followUp(base, request);
    if (typeof next === 'string') throw new Error(next);
    raw = next;
  } else raw = structuredClone(request.raw);
  const kept: Record<string, Blob> = project?.assets ?? {}, used: Record<string, Blob> = {};
  // The person's own pictures are kept with the design under names of its own, because P1 means another picture tomorrow.
  const settle = (value: unknown): unknown => {
    if (typeof value !== 'string') return value;
    if (/^F\d+$/.test(value)) { if (!kept[value]) throw new Error(`${value} is not part of this design.`); used[value] = kept[value]; return value; }
    const file = help.fileOf(value);
    if (!file) throw new Error(`${value} is not open on this page any more. Attach it again.`);
    const known = Object.keys({ ...kept, ...used }).find(key => /^F\d+$/.test(key) && (used[key] ?? kept[key]) === file), name = known ?? `F${Math.max(0, ...Object.keys({ ...kept, ...used }).map(key => /^F(\d+)$/.exec(key)?.[1]).map(Number).filter(Boolean)) + 1}`;
    used[name] = file;
    return name;
  };
  raw.layers = raw.layers.map(layer => ({ ...layer, ...(layer.source ? { source: settle(layer.source) } : {}), ...(layer.logo ? { logo: settle(layer.logo) } : {}) }));
  if (raw.like) {
    // Without a size of its own, a changed photo keeps the size of the photo.
    const own = await openPicture(used[String(raw.layers[0]!.source)]!, 8192), scale = Math.min(1, 4096 / Math.max(own.width, own.height)); raw.size = [Math.round(own.width * scale), Math.round(own.height * scale)];
    Object.assign(raw.layers[0]!, { w: raw.size[0], h: raw.size[1] }); delete raw.like;
  }
  const design = readDesign(raw);
  if (typeof design === 'string') throw new Error(design);
  const scale = design.scale, assets: Assets = { pictures: new Map(), codes: new Map() }, missing = new Set<string>();
  await Promise.all(design.layers.map(async layer => { if (layer.type === 'text' && layer.font && !await font(layer.font, layer.weight, layer.italic, layer.text)) { missing.add(layer.font); layer.font = ''; } }));
  if (missing.size) notes.push(`The typeface ${[...missing].join(', ')} could not be loaded, so this device's own letters were used.`);
  if (design.layers.some(layer => layer.type === 'text')) { drawing(canvasOf(1, 1)).font = '16px sans-serif'; checkWords(design); }

  const keep = async (key: string, make: () => Promise<HTMLCanvasElement>, type = 'image/png'): Promise<HTMLCanvasElement> => {
    if (kept[key]) { used[key] = kept[key]; return openPicture(kept[key], 8192); }
    const canvas = await make(), blob = await blobOf(canvas, type, 0.95);
    if (blob) used[key] = blob;
    return canvas;
  };
  const step = (text: string) => onProgress?.(text), local = { signal, onProgress: (text: string, part?: number) => step(part ? `${text}… ${Math.round(part * 100)}%` : `${text}…`) };
  for (const layer of design.layers) {
    throwIfStopped(signal);
    const w = layer.w * scale, h = (layer.h || layer.w) * scale;
    if (layer.type === 'code') {
      if (MARKER.test(layer.format)) { const { markerDots } = await import('@/lib/video/markers'); assets.codes.set(layer.id, markerDots(layer.format, Number(layer.text))); continue; }
      assets.codes.set(layer.id, await askLocal('code', { text: layer.text, format: layer.format, ...(layer.logo ? { strength: 'H' as const } : layer.format === 'QRCode' ? { strength: 'M' as const } : {}) }, { signal }));
      if (layer.logo) assets.pictures.set(`${layer.id} logo`, await openPicture(used[layer.logo]!, 1024));
    } else if (layer.type === 'texture') { const { texture } = await import('./textures'); assets.pictures.set(layer.id, await texture(layer, w, h)); }
    else if (layer.type === 'scene') {
      const tall = Math.min(1, 2400 / Math.max(w, h)), size = [Math.round(w * tall), Math.round(h * tall)] as const;
      const canvas = await keep(`scene ${JSON.stringify([layer.scene, size])}`, async () => { const { photograph } = await import('./studio'); return (await photograph(layer.scene, size[0], size[1], { signal, onProgress: part => step(`Photographing "${layer.id}"… ${Math.round(part * 100)}%`) })).canvas; });
      if (canvas.width < w * 0.75) notes.push(`The 3D set "${layer.id}" was photographed at ${canvas.width}×${canvas.height}, as large as this device's graphics chip manages in reasonable time, and scaled to fit.`);
      assets.pictures.set(layer.id, canvas);
    } else if (layer.type === 'image') assets.pictures.set(layer.id, await pictureOf(layer, w, h));
  }
  async function pictureOf(layer: ImageLayer, w: number, h: number): Promise<Asset> {
    let canvas = layer.source ? await openPicture(used[layer.source]!, 8192) : undefined, key = layer.source ?? '';
    if (layer.prompt) {
      const [width, height] = drawnSize(w, h); key = `picture ${JSON.stringify([layer.source, layer.prompt, layer.seed, layer.source ? layer.change : 0, width, height])}`;
      canvas = await keep(key, async () => canvasFrom(await askLocal('picture', { prompt: layer.prompt!, width, height, seed: layer.seed, ...(canvas ? { image: covering(canvas, width, height), strength: layer.change } : {}) }, local)));
    }
    if (layer.cutout) { const before = canvas!; key = `cut ${key}`; canvas = await keep(key, async () => { step(`Cutting out "${layer.id}"…`); const image = pointsOf(before.width * before.height > 12e6 ? await openPicture((await blobOf(before, 'image/png'))!, 3000) : before), alpha = await askLocal('matte', { image }, local); cleanEdges(image, alpha as unknown as Uint8ClampedArray<ArrayBuffer>); for (let i = 0; i < alpha.length; i += 1) image.data[i * 4 + 3] = alpha[i]!; return canvasFrom(image); }); }
    const need = Math.max(w / canvas!.width, h / canvas!.height);
    if (need > 1.3 && (layer.prompt || layer.enhance) && canvas!.width * canvas!.height <= 4_200_000) { const small = canvas!; canvas = await keep(`large ${key}`, async () => canvasFrom(await askLocal('enlarge', { image: pointsOf(small) }, { signal, onProgress: (_text, part) => step(`Adding detail to "${layer.id}"… ${Math.round((part ?? 0) * 100)}%`) }))); notes.push(layer.prompt ? `The picture "${layer.id}" was made at ${small.width}×${small.height} and enlarged with added detail.` : `Enlarged from ${small.width}×${small.height}; the fine detail is added by a model, not taken from the original.`); }
    return canvas!;
  }
  throwIfStopped(signal);
  if (design.layers.some(layer => layer.type === 'text')) checkContrast(design, assets);
  await checkCodes(design, assets, scale, signal);
  step(`Writing ${design.name}…`);
  const file = await written(design, assets, scale, notes, help), width = Math.round(design.size[0] * scale), height = Math.round(design.size[1] * scale);
  if (file.type.startsWith('image/') && design.format !== 'svg') {
    const opened = await createImageBitmap(file).catch(() => undefined);
    if (!opened || opened.width !== width || opened.height !== height) throw new Error('The file was written but did not open again as it should, so it is not offered.');
    opened.close();
  }
  const id = project?.id ?? await nextDesignId();
  await keepDesign(project ? revised(project, raw, { ...kept, ...used }) : { id, raw, revisions: [], assets: used, changed: Date.now() });
  return { file, width, height, notes, designId: id };
}
function covering(canvas: HTMLCanvasElement, width: number, height: number): Picture {
  const out = canvasOf(width, height), scale = Math.max(width / canvas.width, height / canvas.height), context = drawing(out, true);
  context.fillStyle = '#ffffff'; context.fillRect(0, 0, width, height);
  context.drawImage(canvas, (width - canvas.width * scale) / 2, (height - canvas.height * scale) / 2, canvas.width * scale, canvas.height * scale);
  return pointsOf(out);
}
