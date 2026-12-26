/** Draws a design at any scale, and any part of it on its own, so a large picture can be made in strips. */
import { wrapped } from '@/lib/video/cues';
import { canvasOf, drawing } from '@/lib/video/decoder';
import type { CodeLayer, Design, ImageLayer, Ink, Layer, ShapeLayer, TextLayer } from './design';

export type Asset = CanvasImageSource & { width: number; height: number };
export interface CodeDots { width: number; height: number; dots: Uint8Array }
export interface Assets { pictures: Map<string, Asset>; codes: Map<string, CodeDots> }
const SAFE = 'system-ui, "Segoe UI", "Noto Sans", sans-serif';
export const fontOf = (layer: TextLayer, size = layer.size) => `${layer.italic ? 'italic ' : ''}${layer.weight} ${size}px ${layer.font ? `"${layer.font}", ` : ''}${SAFE}`;
export const rightToLeft = (text: string) => /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text);

function painted(context: CanvasRenderingContext2D, ink: Ink, x: number, y: number, w: number, h: number): string | CanvasGradient {
  if (typeof ink === 'string') return ink;
  const cx = x + w / 2, cy = y + h / 2, turn = ink.angle * Math.PI / 180, reach = Math.abs(Math.cos(turn)) * w / 2 + Math.abs(Math.sin(turn)) * h / 2;
  const paint = ink.kind === 'radial' ? context.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(w, h) / 2) : context.createLinearGradient(cx - Math.cos(turn) * reach, cy - Math.sin(turn) * reach, cx + Math.cos(turn) * reach, cy + Math.sin(turn) * reach);
  for (const [at, one] of ink.stops) paint.addColorStop(at, one);
  return paint;
}

export interface Lines { size: number; lines: string[]; width: number; height: number }
let ruler: CanvasRenderingContext2D | undefined;
/** Breaks words into lines and makes them smaller, never cut off, until they fit their box. */
export function laidOut(layer: TextLayer, pageHeight: number): Lines {
  ruler ??= drawing(canvasOf(4, 4));
  const room = layer.w, tall = layer.tall ? layer.h : Math.max(layer.size, pageHeight - layer.y);
  for (let size = layer.size; ; size *= 0.94) {
    ruler.font = fontOf(layer, size); ruler.letterSpacing = `${layer.spacing * size}px`;
    const wide = (words: string) => ruler!.measureText(words).width, lines = layer.text.split('\n').flatMap(part => part.trim() ? wrapped(part, room, wide) : ['']), width = Math.max(...lines.map(wide)), height = lines.length * size * layer.line;
    if ((width <= room * 1.005 && height <= tall * 1.01) || size < Math.max(5, layer.size * 0.3)) {
      if (width > room * 1.02 || height > tall * 1.03) throw new Error(`The words of "${layer.id}" do not fit their box of ${Math.round(room)}×${Math.round(tall)}, even at a third of the size. Give it more room or fewer words.`);
      return { size, lines, width, height };
    }
  }
}
/** Where the words of a layer really stand. */
export function textBox(layer: TextLayer, { width, height }: Lines): [number, number, number, number] {
  return [layer.align === 'left' ? layer.x : layer.align === 'right' ? layer.x + layer.w - width : layer.x + (layer.w - width) / 2, layer.tall ? layer.valign === 'top' ? layer.y : layer.valign === 'bottom' ? layer.y + layer.h - height : layer.y + (layer.h - height) / 2 : layer.y, width, height];
}
function words(context: CanvasRenderingContext2D, layer: TextLayer, page: number) {
  const found = laidOut(layer, page), [, top] = textBox(layer, found), step = found.size * layer.line, back = rightToLeft(layer.text), x = layer.align === 'left' ? layer.x : layer.align === 'right' ? layer.x + layer.w : layer.x + layer.w / 2;
  context.font = fontOf(layer, found.size); context.letterSpacing = `${layer.spacing * found.size}px`; context.direction = back ? 'rtl' : 'ltr'; context.textAlign = layer.align; context.textBaseline = 'alphabetic';
  const box = textBox(layer, found), paint = painted(context, layer.fill, ...box), nudge = layer.align === 'center' ? layer.spacing * found.size / 2 : 0;
  found.lines.forEach((one, i) => {
    const y = top + (i + 0.5) * step + found.size * 0.35;
    if (layer.stroke) { context.lineJoin = 'round'; context.lineWidth = layer.stroke.width * 2; context.strokeStyle = layer.stroke.color; context.strokeText(one, x + nudge, y); }
    context.fillStyle = paint; context.fillText(one, x + nudge, y);
  });
}
function outline(layer: ShapeLayer): Path2D {
  const { x, y, w, h } = layer, path = new Path2D();
  if (layer.type === 'rect') path.roundRect(x, y, w, h || w, Math.min(layer.radius, w / 2, (h || w) / 2));
  else if (layer.type === 'ellipse') path.ellipse(x + w / 2, y + (h || w) / 2, w / 2, (h || w) / 2, 0, 0, Math.PI * 2);
  else path.addPath(new Path2D(layer.d), new DOMMatrix([w / layer.box[0], 0, 0, (h || w) / layer.box[1], x, y]));
  return path;
}
function shape(context: CanvasRenderingContext2D, layer: ShapeLayer) {
  const path = outline(layer);
  if (layer.fill) { context.fillStyle = painted(context, layer.fill, layer.x, layer.y, layer.w, layer.h || layer.w); context.fill(path, 'evenodd'); }
  if (layer.stroke) { if (layer.fill) context.shadowColor = 'transparent'; context.strokeStyle = layer.stroke.color; context.lineWidth = layer.stroke.width; context.lineCap = 'round'; context.lineJoin = 'round'; context.setLineDash(layer.stroke.dash); context.stroke(path); }
}
function picture(context: CanvasRenderingContext2D, layer: Layer, asset: Asset, fit: ImageLayer['fit'], [fx, fy]: [number, number], radius: number | 'circle') {
  const { x, y, w, h } = layer, scale = fit === 'cover' ? Math.max(w / asset.width, h / asset.height) : Math.min(w / asset.width, h / asset.height), sw = Math.min(asset.width, w / scale), sh = Math.min(asset.height, h / scale), dw = sw * scale, dh = sh * scale;
  if (radius) { context.beginPath(); if (radius === 'circle') context.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); else context.roundRect(x, y, w, h, Math.min(radius, w / 2, h / 2)); context.clip(); }
  context.imageSmoothingQuality = 'high';
  context.drawImage(asset, (asset.width - sw) * fx, (asset.height - sh) * fy, sw, sh, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}
/** The place of a code inside its box, with the empty border a reader needs. */
export function codePlace(layer: CodeLayer, dots: CodeDots) {
  const flat = dots.height < dots.width / 1.8 && layer.format !== 'PDF417', rim = flat ? 10 : 4, words = layer.label ? layer.h * 0.16 : 0, step = flat ? layer.w / (dots.width + rim * 2) : Math.min(layer.w / (dots.width + rim * 2), layer.h / (dots.height + rim * 2)), w = dots.width * step, h = flat ? Math.max(step * 8, layer.h * 0.86 - words) : dots.height * step;
  return { flat, step, x: layer.x + (layer.w - w) / 2, y: layer.y + (flat ? layer.h * 0.07 : (layer.h - h) / 2), w, h, words };
}
function code(context: CanvasRenderingContext2D, layer: CodeLayer, dots: CodeDots, logo?: Asset) {
  const at = codePlace(layer, dots), path = new Path2D(), eye = (x: number, y: number) => /^QR/.test(layer.format) && ((x < 7 && y < 7) || (x >= dots.width - 7 && y < 7) || (x < 7 && y >= dots.height - 7));
  context.fillStyle = layer.back; if (layer.back !== 'transparent') context.fillRect(layer.x, layer.y, layer.w, layer.h);
  context.shadowColor = 'transparent';
  for (let y = 0; y < (at.flat ? 1 : dots.height); y += 1) for (let x = 0; x < dots.width; x += 1) {
    if (!dots.dots[y * dots.width + x]) continue;
    if (layer.dots === 'round' && !at.flat && !eye(x, y)) { const r = at.step * 0.46, cx = at.x + (x + 0.5) * at.step, cy = at.y + (y + 0.5) * at.step; path.moveTo(cx + r, cy); path.arc(cx, cy, r, 0, Math.PI * 2); continue; }
    let to = x + 1; while (to < dots.width && dots.dots[y * dots.width + to] && !(layer.dots === 'round' && !eye(to, y))) to += 1;
    // Neighbours overlap by a hair, so no pale line shows between them.
    path.rect(at.x + x * at.step, at.y + y * at.step, (to - x) * at.step, at.flat ? at.h : at.step * 1.02); x = to - 1;
  }
  context.fillStyle = layer.color; context.fill(path);
  if (layer.label) { const size = Math.min(at.words * 0.8, layer.w / Math.max(8, layer.text.length) * 1.4); context.font = `500 ${size}px ui-monospace, Consolas, monospace`; context.textAlign = 'center'; context.textBaseline = 'middle'; context.fillText(layer.text, layer.x + layer.w / 2, at.y + at.h + at.words * 0.55, layer.w * 0.94); }
  if (logo) { const side = Math.min(at.w, at.h) * 0.2, cx = at.x + at.w / 2, cy = at.y + at.h / 2, scale = Math.min(side / logo.width, side / logo.height); context.fillStyle = layer.back === 'transparent' ? '#ffffff' : layer.back; context.beginPath(); context.roundRect(cx - side * 0.6, cy - side * 0.6, side * 1.2, side * 1.2, side * 0.2); context.fill(); context.drawImage(logo, cx - logo.width * scale / 2, cy - logo.height * scale / 2, logo.width * scale, logo.height * scale); }
}

/** One layer, in its own colours and turn. */
export function drawLayer(context: CanvasRenderingContext2D, layer: Layer, design: Design, assets: Assets, scale: number) {
  const h = layer.h || layer.w, cx = layer.x + layer.w / 2, cy = layer.y + (layer.type === 'text' && !layer.tall ? 0 : h / 2), filters: string[] = [];
  context.save();
  context.globalAlpha = layer.opacity; context.globalCompositeOperation = layer.blend;
  // Shadows and blur are measured in real points, whatever the scale.
  if (layer.shadow) { context.shadowColor = layer.shadow.color; context.shadowBlur = layer.shadow.blur * scale; context.shadowOffsetX = layer.shadow.x * scale; context.shadowOffsetY = layer.shadow.y * scale; }
  if (layer.blur) filters.push(`blur(${layer.blur * scale}px)`);
  if (layer.type === 'image') { const { brightness, contrast, saturation } = layer.look; if (brightness !== 1) filters.push(`brightness(${brightness})`); if (contrast !== 1) filters.push(`contrast(${contrast})`); if (saturation !== 1) filters.push(`saturate(${saturation})`); }
  if (filters.length) context.filter = filters.join(' ');
  if (layer.rotate || layer.flip) { context.translate(cx, cy); context.rotate(layer.rotate * Math.PI / 180); if (layer.flip) context.scale(layer.flip === 'horizontal' ? -1 : 1, layer.flip === 'vertical' ? -1 : 1); context.translate(-cx, -cy); }
  if (layer.type === 'text') words(context, layer, design.size[1]);
  else if (layer.type === 'code') { const dots = assets.codes.get(layer.id); if (dots) code(context, layer, dots, assets.pictures.get(`${layer.id} logo`)); }
  else if (layer.type === 'rect' || layer.type === 'ellipse' || layer.type === 'path' || layer.type === 'line') shape(context, layer);
  else { const asset = assets.pictures.get(layer.id); if (asset) picture(context, layer, asset, layer.type === 'image' ? layer.fit : 'cover', layer.type === 'image' ? layer.focus : [0.5, 0.5], layer.type === 'scene' ? 0 : layer.radius); }
  context.restore();
}
export function drawBackground(context: CanvasRenderingContext2D, { background, size: [w, h] }: Design) {
  if (background === 'transparent') return;
  context.fillStyle = painted(context, background, 0, 0, w, h); context.fillRect(0, 0, w, h);
}
/** A strip of the finished picture: `top` and `height` in real points. */
export function drawStrip(context: CanvasRenderingContext2D, design: Design, assets: Assets, scale: number, top = 0, note?: (layer: Layer) => void) {
  context.setTransform(1, 0, 0, 1, 0, 0); context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  context.setTransform(scale, 0, 0, scale, 0, -top);
  drawBackground(context, design);
  for (const layer of design.layers) { note?.(layer); drawLayer(context, layer, design, assets, scale); }
}

const xml = (text: string) => text.replace(/[&<>"]/g, one => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[one]!);
/** The design as lines and words that stay sharp at any size and can be opened in a drawing program. */
export function toSvg(design: Design, assets: Assets, pictureUrl: (asset: Asset) => string): string {
  const defs: string[] = [], [width, height] = design.size, num = (value: number) => +value.toFixed(3);
  const paint = (ink: Ink, [x, y, w, h]: [number, number, number, number]) => {
    if (typeof ink === 'string') return ink === 'transparent' ? 'none' : ink;
    const id = `g${defs.length}`, turn = ink.angle * Math.PI / 180, reach = Math.abs(Math.cos(turn)) * w / 2 + Math.abs(Math.sin(turn)) * h / 2, cx = x + w / 2, cy = y + h / 2, stops = ink.stops.map(([at, one]) => `<stop offset="${at}" stop-color="${one}"/>`).join('');
    defs.push(ink.kind === 'radial' ? `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${num(cx)}" cy="${num(cy)}" r="${num(Math.hypot(w, h) / 2)}">${stops}</radialGradient>` : `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${num(cx - Math.cos(turn) * reach)}" y1="${num(cy - Math.sin(turn) * reach)}" x2="${num(cx + Math.cos(turn) * reach)}" y2="${num(cy + Math.sin(turn) * reach)}">${stops}</linearGradient>`);
    return `url(#${id})`;
  };
  const body = design.layers.map(layer => {
    const h = layer.h || layer.w, cx = layer.x + layer.w / 2, cy = layer.y + (layer.type === 'text' && !layer.tall ? 0 : h / 2), effects = [layer.blur ? `blur(${layer.blur}px)` : '', layer.shadow ? `drop-shadow(${layer.shadow.x}px ${layer.shadow.y}px ${layer.shadow.blur / 2}px ${layer.shadow.color})` : ''].filter(Boolean).join(' '), style = [layer.blend !== 'source-over' ? `mix-blend-mode:${layer.blend}` : '', effects ? `filter:${effects}` : ''].filter(Boolean).join(';');
    let inside = '';
    if (layer.type === 'text') {
      const found = laidOut(layer, design.size[1]), box = textBox(layer, found), x = layer.align === 'left' ? layer.x : layer.align === 'right' ? layer.x + layer.w : cx, back = rightToLeft(layer.text), anchor = layer.align === 'center' ? 'middle' : (layer.align === 'right') === back ? 'start' : 'end';
      inside = found.lines.map((one, i) => `<text x="${num(x)}" y="${num(box[1] + (i + 0.5) * found.size * layer.line + found.size * 0.35)}" font-family="${layer.font ? `${xml(layer.font)}, ` : ''}sans-serif" font-size="${num(found.size)}" font-weight="${layer.weight}"${layer.italic ? ' font-style="italic"' : ''}${layer.spacing ? ` letter-spacing="${num(layer.spacing * found.size)}"` : ''}${back ? ' direction="rtl"' : ''} text-anchor="${anchor}" fill="${paint(layer.fill, box)}"${layer.stroke ? ` stroke="${layer.stroke.color}" stroke-width="${layer.stroke.width * 2}" paint-order="stroke" stroke-linejoin="round"` : ''}>${xml(one)}</text>`).join('');
    } else if (layer.type === 'code') {
      const dots = assets.codes.get(layer.id)!, at = codePlace(layer, dots); let d = '';
      for (let y = 0; y < (at.flat ? 1 : dots.height); y += 1) for (let x = 0; x < dots.width; x += 1) if (dots.dots[y * dots.width + x]) { let to = x + 1; while (to < dots.width && dots.dots[y * dots.width + to]) to += 1; d += `M${num(at.x + x * at.step)} ${num(at.y + y * at.step)}h${num((to - x) * at.step)}v${num(at.flat ? at.h : at.step)}h${num(-(to - x) * at.step)}z`; x = to - 1; }
      inside = `${layer.back === 'transparent' ? '' : `<rect x="${layer.x}" y="${layer.y}" width="${layer.w}" height="${layer.h}" fill="${layer.back}"/>`}<path shape-rendering="crispEdges" fill="${layer.color}" d="${d}"/>${layer.label ? `<text x="${num(cx)}" y="${num(at.y + at.h + at.words * 0.75)}" font-family="monospace" font-size="${num(Math.min(at.words * 0.8, layer.w / Math.max(8, layer.text.length) * 1.4))}" text-anchor="middle" fill="${layer.color}">${xml(layer.text)}</text>` : ''}`;
    } else if (layer.type === 'image' || layer.type === 'texture' || layer.type === 'scene') {
      const asset = assets.pictures.get(layer.id), id = `c${defs.length}`, round = layer.type === 'scene' ? 0 : layer.radius;
      if (!asset) return '';
      if (round) defs.push(`<clipPath id="${id}">${round === 'circle' ? `<ellipse cx="${cx}" cy="${cy}" rx="${layer.w / 2}" ry="${h / 2}"/>` : `<rect x="${layer.x}" y="${layer.y}" width="${layer.w}" height="${h}" rx="${round}"/>`}</clipPath>`);
      inside = `<image x="${layer.x}" y="${layer.y}" width="${layer.w}" height="${h}" preserveAspectRatio="xMidYMid ${layer.type === 'image' && layer.fit === 'contain' ? 'meet' : 'slice'}"${round ? ` clip-path="url(#${id})"` : ''} href="${pictureUrl(asset)}"/>`;
    } else {
      const box: [number, number, number, number] = [layer.x, layer.y, layer.w, h], look = `fill="${layer.fill ? paint(layer.fill, box) : 'none'}" fill-rule="evenodd"${layer.stroke ? ` stroke="${layer.stroke.color}" stroke-width="${layer.stroke.width}" stroke-linecap="round" stroke-linejoin="round"${layer.stroke.dash.length ? ` stroke-dasharray="${layer.stroke.dash.join(' ')}"` : ''}` : ''}`;
      inside = layer.type === 'rect' ? `<rect x="${layer.x}" y="${layer.y}" width="${layer.w}" height="${h}" rx="${Math.min(layer.radius, layer.w / 2, h / 2)}" ${look}/>` : layer.type === 'ellipse' ? `<ellipse cx="${cx}" cy="${cy}" rx="${layer.w / 2}" ry="${h / 2}" ${look}/>` : `<path transform="translate(${layer.x} ${layer.y}) scale(${num(layer.w / layer.box[0])} ${num(h / layer.box[1])})" d="${layer.d}" ${look}${layer.stroke ? ' vector-effect="non-scaling-stroke"' : ''}/>`;
    }
    const turn = `${layer.rotate ? `rotate(${layer.rotate} ${num(cx)} ${num(cy)}) ` : ''}${layer.flip ? `translate(${num(cx)} ${num(cy)}) scale(${layer.flip === 'horizontal' ? '-1 1' : '1 -1'}) translate(${num(-cx)} ${num(-cy)})` : ''}`.trim();
    return `<g id="${xml(layer.id)}"${layer.opacity < 1 ? ` opacity="${layer.opacity}"` : ''}${turn ? ` transform="${turn}"` : ''}${style ? ` style="${xml(style)}"` : ''}>${inside}</g>`;
  }).join('\n');
  const ground = design.background === 'transparent' ? '' : `<rect width="${width}" height="${height}" fill="${paint(design.background, [0, 0, width, height])}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${Math.round(width * design.scale)}" height="${Math.round(height * design.scale)}">${defs.length ? `<defs>${defs.join('')}</defs>` : ''}${ground}\n${body}\n</svg>`;
}
