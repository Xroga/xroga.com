/**
 * A design is a list of layers with names, kept as written so that a later request can change one of them and leave the
 * rest exactly as they were. Everything the assistant writes is checked and bounded here; nothing is drawn.
 */
export const designLimits = { layers: 80, side: 8192, layoutSide: 4096, text: 2000, objects: 14, revisions: 30 };
export type Ink = string | { kind: 'linear' | 'radial'; angle: number; stops: Array<[at: number, colour: string]> };
export interface Shadow { x: number; y: number; blur: number; color: string }
interface Placed { id: string; x: number; y: number; w: number; h: number; rotate: number; opacity: number; blend: GlobalCompositeOperation; blur: number; shadow?: Shadow; flip?: 'horizontal' | 'vertical' }
export interface ShapeLayer extends Placed { type: 'rect' | 'ellipse' | 'path' | 'line'; fill?: Ink; stroke?: { color: string; width: number; dash: number[] }; radius: number; d?: string; box: [number, number] }
export interface TextLayer extends Placed { type: 'text'; text: string; font: string; size: number; weight: number; italic: boolean; fill: Ink; stroke?: { color: string; width: number; dash: number[] }; align: 'left' | 'center' | 'right'; valign: 'top' | 'middle' | 'bottom'; line: number; spacing: number; tall: boolean; overlap: boolean }
export interface ImageLayer extends Placed { type: 'image'; source?: string; prompt?: string; seed: number; change: number; fit: 'cover' | 'contain'; radius: number | 'circle'; cutout: boolean; enhance: boolean; look: { brightness: number; contrast: number; saturation: number }; focus: [number, number] }
export interface CodeLayer extends Placed { type: 'code'; text: string; format: string; color: string; back: string; dots: 'square' | 'round'; label: boolean; logo?: string }
export interface TextureLayer extends Placed { type: 'texture'; texture: TextureKind; colors: string[]; seed: number; scale: number; radius: number }
export interface SceneLayer extends Placed { type: 'scene'; scene: Scene }
export type Layer = ShapeLayer | TextLayer | ImageLayer | CodeLayer | TextureLayer | SceneLayer;

export const TEXTURES = ['clouds', 'marble', 'paper', 'wood', 'metal', 'water', 'grain', 'stars', 'bokeh', 'aurora', 'rays'] as const;
export type TextureKind = typeof TEXTURES[number];
export const SHAPES = ['perfume', 'bottle', 'wine', 'can', 'jar', 'tube', 'mug', 'phone', 'box', 'sphere', 'cylinder', 'ring', 'capsule', 'lathe', 'text', 'pedestal'] as const;
export const MATERIALS = ['glass', 'frosted', 'gold', 'silver', 'copper', 'steel', 'plastic', 'matte', 'rubber', 'ceramic', 'wood', 'marble'] as const;
export const LIGHTS = ['softbox', 'dramatic', 'golden', 'cool', 'neon', 'window'] as const;
export interface SceneObject { shape: typeof SHAPES[number]; material: typeof MATERIALS[number]; color: string; at: [number, number, number]; size: number; turn: number; tilt: number; stretch: [number, number, number]; profile?: Array<[number, number]>; text?: string; liquid?: { color: string; level: number }; drops: number; label?: { text: string; sub?: string; color: string; back?: string }; cap?: { material: typeof MATERIALS[number]; color: string } }
export interface Scene { objects: SceneObject[]; light: typeof LIGHTS[number]; backdrop: [string, string]; floor: 'matte' | 'glossy' | 'wet' | 'none'; camera: { turn: number; height: number; zoom: number; place: [number, number] }; transparent: boolean }

export type DesignFormat = 'png' | 'jpg' | 'webp' | 'svg' | 'pdf';
export interface Design { name: string; format: DesignFormat; size: [number, number]; scale: number; background: Ink; layers: Layer[] }
type Raw = Record<string, unknown>;
/** What is kept: the words of the request, not what was worked out from them. */
export interface RawDesign { name: string; format?: string; size: [number, number]; resolution?: unknown; background?: unknown; layers: Raw[]; /** The size is that of the photo itself. */ like?: true }
export interface DesignRequest { tool: 'design'; name: string; from?: string; revision?: number; raw: RawDesign; change?: Raw[] }

const isRaw = (value: unknown): value is Raw => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const within = (value: unknown, low: number, high: number, other: number) => typeof value === 'number' && Number.isFinite(value) ? Math.max(low, Math.min(high, value)) : other;
const oneOf = <T extends string>(value: unknown, all: readonly T[], other: T): T => all.find(one => one === value) ?? other;
export const colour = (value: unknown): string | undefined => typeof value === 'string' && (/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value.trim()) || /^rgba?\([\d\s.,%/]{5,40}\)$/i.test(value.trim()) || /^(?:transparent|white|black)$/i.test(value.trim())) ? value.trim().toLowerCase() : undefined;
function ink(value: unknown): Ink | undefined {
  if (!isRaw(value)) return colour(value);
  const stops = (Array.isArray(value.stops) ? value.stops : [value.from, value.to]).flatMap((stop, i, all): Array<[number, string]> => {
    const paint = colour(Array.isArray(stop) ? stop.find(part => typeof part === 'string') : isRaw(stop) ? stop.color : stop), at = Array.isArray(stop) ? stop.find(part => typeof part === 'number') : isRaw(stop) ? stop.at : undefined;
    return paint ? [[within(at, 0, 1, all.length > 1 ? i / (all.length - 1) : 0), paint]] : [];
  }).slice(0, 12).sort((a, b) => a[0] - b[0]);
  return stops.length < 2 ? stops[0]?.[1] : { kind: value.kind === 'radial' || value.radial === true ? 'radial' : 'linear', angle: within(value.angle, -360, 360, 90), stops };
}
const line = (value: unknown) => isRaw(value) && colour(value.color) ? { color: colour(value.color)!, width: within(value.width, 0.1, 400, 2), dash: Array.isArray(value.dash) ? value.dash.slice(0, 6).map(part => within(part, 0, 1000, 0)) : [] } : undefined;
const BLENDS: GlobalCompositeOperation[] = ['source-over', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'luminosity', 'color'];
const file = (value: unknown) => typeof value === 'string' && /^(?:[PF]\d{1,3}|@[^\n"]{1,80})$/i.test(value.trim()) ? value.trim().replace(/^[pf](?=\d)/, one => one.toUpperCase()) : undefined;
/** Letters, numbers and spaces only: the name goes into a style sheet address. */
const fontName = (value: unknown) => typeof value === 'string' && /^[\w ]{2,40}$/.test(value.trim()) ? value.trim() : '';

function readScene(item: Raw): Scene | string {
  const objects: SceneObject[] = [];
  for (const one of (Array.isArray(item.objects) ? item.objects : []).filter(isRaw).slice(0, designLimits.objects)) {
    const shape = SHAPES.find(name => name === one.shape);
    if (!shape) return `a scene object needs one of these shapes: ${SHAPES.join(', ')}`;
    const profile = Array.isArray(one.profile) ? one.profile.filter((point): point is [number, number] => Array.isArray(point) && point.length === 2 && point.every(part => typeof part === 'number' && Number.isFinite(part))).slice(0, 40).map(([r, y]): [number, number] => [Math.max(0, Math.min(3, r)), Math.max(0, Math.min(4, y))]) : undefined;
    if (shape === 'lathe' && (profile?.length ?? 0) < 2) return 'a lathe object needs a profile of [radius, height] points from the bottom up';
    if (shape === 'text' && (typeof one.text !== 'string' || !one.text.trim())) return 'a 3D text object needs text';
    const at = Array.isArray(one.at) ? one.at : [], stretch = Array.isArray(one.stretch) ? one.stretch : [], label = isRaw(one.label) && typeof one.label.text === 'string' ? one.label : undefined, liquid = isRaw(one.liquid) && colour(one.liquid.color) ? one.liquid : undefined, cap = isRaw(one.cap) ? one.cap : undefined;
    const usual = shape === 'perfume' || shape === 'wine' || shape === 'jar' ? 'glass' : shape === 'ring' ? 'gold' : shape === 'can' ? 'steel' : 'plastic';
    objects.push({
      shape, material: oneOf(one.material, MATERIALS, usual), color: colour(one.color) ?? '#ffffff', size: within(one.size, 0.05, 6, 1), turn: within(one.turn, -360, 360, 0), tilt: within(one.tilt, -180, 180, 0), drops: within(one.drops, 0, 1, 0),
      at: at.length === 2 ? [within(at[0], -8, 8, 0), 0, within(at[1], -8, 8, 0)] : [within(at[0], -8, 8, 0), within(at[1], 0, 8, 0), within(at[2], -8, 8, 0)],
      stretch: [within(stretch[0], 0.1, 6, 1), within(stretch[1], 0.1, 6, 1), within(stretch[2], 0.1, 6, 1)],
      ...(profile?.length ? { profile } : {}), ...(typeof one.text === 'string' && one.text.trim() ? { text: one.text.trim().slice(0, 40) } : {}),
      ...(liquid ? { liquid: { color: colour(liquid.color)!, level: within(liquid.level, 0, 1, 0.75) } } : {}),
      ...(label ? { label: { text: String(label.text).slice(0, 60), ...(typeof label.sub === 'string' ? { sub: label.sub.slice(0, 80) } : {}), color: colour(label.color) ?? '#111111', ...(colour(label.back) ? { back: colour(label.back)! } : {}) } } : {}),
      ...(cap ? { cap: { material: oneOf(cap.material, MATERIALS, 'gold'), color: colour(cap.color) ?? '#ffffff' } } : {}),
    });
  }
  if (!objects.length) return 'a scene needs at least one object';
  const camera = isRaw(item.camera) ? item.camera : {}, at = Array.isArray(camera.place) ? camera.place : [], back = Array.isArray(item.backdrop) ? item.backdrop : [item.backdrop, item.backdrop];
  return { objects, light: oneOf(item.light, LIGHTS, 'softbox'), backdrop: [colour(back[0]) ?? '#d9d9de', colour(back[1]) ?? colour(back[0]) ?? '#f4f4f6'], floor: oneOf(item.floor, ['matte', 'glossy', 'wet', 'none'] as const, 'glossy'), camera: { turn: within(camera.turn, -180, 180, 18), height: within(camera.height, -5, 85, 12), zoom: within(camera.zoom, 0.3, 4, 1), place: [within(at[0], 0, 1, 0.5), within(at[1], 0, 1, 0.5)] }, transparent: item.transparent === true };
}

function readLayer(item: Raw, [width, height]: [number, number], at: number): Layer | string {
  const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 60) : `layer ${at + 1}`, type = item.type === 'qr' || item.type === 'barcode' ? 'code' : item.type;
  if (type === 'line' && [item.x1, item.y1, item.x2, item.y2].every(value => typeof value === 'number')) {
    const [x1, y1, x2, y2] = [item.x1, item.y1, item.x2, item.y2] as number[];
    item = { ...item, type: 'line', x: Math.min(x1!, x2!), y: Math.min(y1!, y2!), w: Math.max(1, Math.abs(x2! - x1!)), h: Math.max(1, Math.abs(y2! - y1!)), d: `M${x1! - Math.min(x1!, x2!)} ${y1! - Math.min(y1!, y2!)}L${x2! - Math.min(x1!, x2!)} ${y2! - Math.min(y1!, y2!)}` };
  }
  const limit = designLimits.layoutSide * 2, w = within(item.w, 1, limit, type === 'text' ? width * 0.8 : width), h = within(item.h, 1, limit, type === 'text' ? 0 : item.w === undefined ? height : w), shade = isRaw(item.shadow) ? item.shadow : undefined;
  const placed: Placed = {
    id, w, h, x: within(item.x, -limit, limit, (width - w) / 2), y: within(item.y, -limit, limit, h ? (height - h) / 2 : 0), rotate: within(item.rotate, -360, 360, 0), opacity: within(item.opacity, 0, 1, 1), blur: within(item.blur, 0, 400, 0),
    blend: BLENDS.find(one => one === item.blend) ?? 'source-over', ...(shade ? { shadow: { x: within(shade.x, -400, 400, 0), y: within(shade.y, -400, 400, 8), blur: within(shade.blur, 0, 400, 24), color: colour(shade.color) ?? 'rgba(0,0,0,.35)' } } : {}), ...(item.flip === 'horizontal' || item.flip === 'vertical' ? { flip: item.flip } : {}),
  };
  const stroke = line(item.stroke);
  if (type === 'rect' || type === 'ellipse' || type === 'path' || type === 'line') {
    const d = typeof item.d === 'string' ? item.d.trim() : '';
    if ((type === 'path' || type === 'line') && (!/^[MmLlHhVvCcSsQqTtAaZz\d\s.,+\-eE]{4,20000}$/.test(d) || !/^[Mm]/.test(d))) return `the layer "${id}" needs d, the outline as SVG path commands`;
    const paint = ink(item.fill ?? (type === 'line' || stroke ? undefined : item.color)), box = Array.isArray(item.box) ? item.box : [];
    if (!paint && !stroke) return `the layer "${id}" has neither a fill nor a stroke`;
    return { ...placed, type, radius: within(item.radius, 0, limit, 0), box: [within(box[0], 1, limit, w), within(box[1], 1, limit, h || w)], ...(paint ? { fill: paint } : {}), ...(stroke ? { stroke } : {}), ...(d ? { d } : {}) };
  }
  if (type === 'text') {
    if (typeof item.text !== 'string' || !item.text.trim()) return `the text layer "${id}" has no words`;
    const size = within(item.size, 4, limit, Math.round(height / 16));
    return { ...placed, type, text: item.text.trim().slice(0, designLimits.text), font: fontName(item.font), size, weight: Math.round(within(item.weight, 100, 900, 600) / 100) * 100, italic: item.italic === true, fill: ink(item.fill ?? item.color) ?? '#111111', ...(stroke ? { stroke } : {}), align: oneOf(item.align, ['left', 'center', 'right'] as const, 'center'), valign: oneOf(item.valign, ['top', 'middle', 'bottom'] as const, h ? 'middle' : 'top'), line: within(item.line, 0.7, 3, 1.15), spacing: within(item.spacing, -0.2, 2, 0), tall: h > 0, overlap: item.overlap === true };
  }
  if (type === 'image') {
    const source = file(item.source), prompt = typeof item.prompt === 'string' ? item.prompt.trim().slice(0, 1200) : '', look = isRaw(item.look) ? item.look : {}, focus = Array.isArray(item.focus) ? item.focus : [];
    if (!source && !prompt) return `the image layer "${id}" needs source, such as P1, or prompt, a description of the picture`;
    return { ...placed, type, ...(source ? { source } : {}), ...(prompt ? { prompt } : {}), seed: Math.round(within(item.seed, 0, 4e9, 1)), change: within(item.change, 0.1, 1, 0.6), fit: oneOf(item.fit, ['cover', 'contain'] as const, 'cover'), radius: item.radius === 'circle' ? 'circle' : within(item.radius, 0, limit, 0), cutout: item.cutout === true, enhance: item.enhance === true, look: { brightness: within(look.brightness, 0, 3, 1), contrast: within(look.contrast, 0, 3, 1), saturation: within(look.saturation, 0, 3, 1) }, focus: [within(focus[0], 0, 1, 0.5), within(focus[1], 0, 1, 0.5)] };
  }
  if (type === 'code') {
    const text = typeof item.text === 'string' || typeof item.text === 'number' ? String(item.text) : '', asked = String(item.format ?? (item.type === 'barcode' ? 'Code128' : 'QRCode')).replace(/[\s_-]/g, '').toLowerCase(), format = CODES.find(one => one.toLowerCase() === asked) ?? (asked === 'qr' ? 'QRCode' : undefined);
    if (!text || text.length > 2900) return `the code "${id}" needs text of up to 2,900 characters`;
    if (!format) return `the code "${id}" must be one of ${CODES.join(', ')}`;
    if (MARKER.test(format) && !/^\d{1,4}$/.test(text.trim())) return `the marker "${id}" needs its number as text, such as "7"`;
    if (MARKER.test(format)) return { ...placed, type, text: String(Number(text)), format, color: '#000000', back: '#ffffff', dots: 'square', label: false };
    return { ...placed, type, text, format, color: colour(item.color) ?? '#000000', back: colour(item.back) ?? '#ffffff', dots: item.dots === 'round' ? 'round' : 'square', label: item.label !== false && !SQUARE.test(format), ...(file(item.logo) ? { logo: file(item.logo)! } : {}) };
  }
  if (type === 'texture') {
    const texture = TEXTURES.find(one => one === item.texture);
    if (!texture) return `the texture "${id}" must be one of ${TEXTURES.join(', ')}`;
    const colors = (Array.isArray(item.colors) ? item.colors : []).flatMap(one => colour(one) ?? []).slice(0, 4);
    return { ...placed, type, texture, colors, seed: Math.round(within(item.seed, 0, 99999, 1)), scale: within(item.scale, 0.1, 10, 1), radius: within(item.radius, 0, limit, 0) };
  }
  if (type === 'scene') { const scene = readScene(item); return typeof scene === 'string' ? scene : { ...placed, type, scene }; }
  return `the layer "${id}" has no known type; rect, ellipse, line, path, text, image, qr, barcode, texture and scene can be drawn`;
}
export const CODES = ['QRCode', 'MicroQRCode', 'DataMatrix', 'Aztec', 'PDF417', 'Code128', 'Code39', 'Code93', 'Codabar', 'EAN13', 'EAN8', 'UPCA', 'UPCE', 'ITF', 'ArUco4x4', 'ArUco5x5', 'ArUco6x6', 'ArUco7x7', 'ArUcoOriginal', 'AprilTag36h11', 'AprilTag25h9'];
/** Markers for cameras and robots; what they hold is a number. */
export const MARKER = /^A(?:rUco|prilTag)/;
export const SQUARE = /QR|Matrix|Aztec|PDF417|^ArUco|^AprilTag/;

const SIDES: Record<string, number> = { hd: 1280, fullhd: 1920, '1080p': 1920, '2k': 2560, '1440p': 2560, '4k': 3840, '5k': 5120, '6k': 6144, '8k': 7680 };
/** How many real points one point of the layout becomes. */
function scaleOf(value: unknown, size: [number, number]): number | string {
  if (value === undefined) return 1;
  const longest = Math.max(...size), named = typeof value === 'string' ? SIDES[value.toLowerCase().replace(/[\s_-]/g, '')] : undefined;
  // A named size of a square means that many points each way: 4K square is 4096.
  const target = named ? (size[0] === size[1] && named === 3840 ? 4096 : size[0] === size[1] && named === 7680 ? 8192 : named) : Array.isArray(value) ? Math.max(...value.map(Number)) : typeof value === 'number' ? (value <= 16 ? value * longest : value) : NaN;
  if (!Number.isFinite(target) || target < 16) return 'resolution must be 4k, 8k or the longest side in pixels';
  return target > designLimits.side ? `the longest side can be ${designLimits.side} pixels at most` : target / longest;
}

/** The finished description, or the reason it cannot be drawn. */
export function readDesign(raw: RawDesign): Design | string {
  const scale = scaleOf(raw.resolution, raw.size);
  if (typeof scale === 'string') return scale;
  if (!raw.layers.length) return 'a design needs at least one layer';
  if (raw.layers.length > designLimits.layers) return `a design can have ${designLimits.layers} layers`;
  const layers: Layer[] = [], ids = new Set<string>();
  for (const [i, item] of raw.layers.entries()) {
    if (item.hidden === true) continue;
    const layer = readLayer(item, raw.size, i);
    if (typeof layer === 'string') return layer;
    if (ids.has(layer.id)) return `two layers are called "${layer.id}"`;
    ids.add(layer.id); layers.push(layer);
  }
  const format = oneOf(String(raw.format ?? /\.(\w+)$/.exec(raw.name)?.[1] ?? 'png').toLowerCase().replace('jpeg', 'jpg'), ['png', 'jpg', 'webp', 'svg', 'pdf'] as const, 'png');
  return { name: `${raw.name.replace(/\.\w{2,4}$/, '')}.${format}`, format, size: raw.size, scale, background: ink(raw.background) ?? (raw.background === undefined ? '#ffffff' : 'transparent'), layers };
}

/** The same design with only the named layers different. A layer not known yet is added on top, or behind the one named in `below`. */
export function changedDesign(before: RawDesign, change: readonly Raw[], whole: Partial<RawDesign> = {}): RawDesign | string {
  const layers = before.layers.map((layer, i) => ({ id: `layer ${i + 1}`, ...layer }) as Raw);
  for (const { below, remove, ...one } of change) {
    const at = layers.findIndex(layer => layer.id === one.id);
    if (remove === true) { if (at < 0) return `there is no layer "${String(one.id)}" to remove; the layers are ${layers.map(layer => layer.id).join(', ')}`; layers.splice(at, 1); continue; }
    if (at < 0 && !one.type) return `there is no layer "${String(one.id)}"; the layers are ${layers.map(layer => layer.id).join(', ')}`;
    // Parts of a scene are changed one by one as well, by their place in the list.
    const next = at < 0 ? one : { ...layers[at], ...one };
    for (const [key, value] of Object.entries(next)) if (value === null) delete next[key];
    if (at >= 0) layers.splice(at, 1);
    const under = below === undefined ? -1 : layers.findIndex(layer => layer.id === below);
    layers.splice(under >= 0 ? under : at >= 0 ? at : layers.length, 0, next);
  }
  // Another shape of the page keeps every layer in its proportion to the page.
  const size = whole.size ?? before.size, sx = size[0] / before.size[0], sy = size[1] / before.size[1], even = Math.min(sx, sy), touched = new Set(change.map(one => one.id));
  const moved = sx === 1 && sy === 1 ? layers : layers.map(layer => touched.has(layer.id) ? layer : { ...layer, ...fitTo(layer, before.size, size, even) });
  return { ...before, ...whole, size, layers: moved };
}
function fitTo(layer: Raw, [ow, oh]: [number, number], [nw, nh]: [number, number], even: number): Raw {
  const w = typeof layer.w === 'number' ? layer.w : undefined, h = typeof layer.h === 'number' ? layer.h : undefined, out: Raw = {};
  const full = (w ?? ow) >= ow * 0.98 && (h ?? oh) >= oh * 0.98 && layer.type !== 'text';
  if (full) return w === undefined && h === undefined ? {} : { x: 0, y: 0, w: nw, h: nh };
  const cx = ((typeof layer.x === 'number' ? layer.x : (ow - (w ?? ow * 0.8)) / 2) + (w ?? ow * 0.8) / 2) / ow, cy = ((typeof layer.y === 'number' ? layer.y : (oh - (h ?? 0)) / 2) + (h ?? 0) / 2) / oh;
  const nextW = (w ?? ow * 0.8) * even, nextH = (h ?? 0) * even;
  Object.assign(out, { x: cx * nw - nextW / 2, y: cy * nh - nextH / 2, w: nextW, ...(h === undefined ? {} : { h: nextH }) });
  if (typeof layer.size === 'number') out.size = layer.size * even;
  if (typeof layer.radius === 'number') out.radius = layer.radius * even;
  if (layer.type === 'path') out.box = Array.isArray(layer.box) ? layer.box : [w ?? ow, h ?? oh];
  return out;
}

/** A design, picture or code as an answer asked for it, or why it cannot be read. */
export function readDesignRequest(item: Raw): DesignRequest | string {
  const name = (typeof item.name === 'string' ? item.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim().slice(0, 80) : '') || (item.tool === 'code' ? 'code' : 'design');
  const both = Array.isArray(item.size) ? item.size.map(Number) : undefined;
  if (both && (both.length !== 2 || both.some(value => !Number.isFinite(value) || value < 16 || value > designLimits.side))) return `size must be [width, height] in pixels, up to ${designLimits.side}`;
  let size = both?.map(Math.round) as [number, number] | undefined, resolution = item.resolution;
  // A very large page is laid out smaller and drawn larger, so every number stays easy to read.
  if (size && Math.max(...size) > designLimits.layoutSide && resolution === undefined && item.from === undefined && !Array.isArray(item.layers)) { resolution = Math.max(...size); const longest = Math.max(...size), part = 2048 / longest; size = [Math.round(size[0] * part), Math.round(size[1] * part)]; }
  const from = typeof item.from === 'string' && /^D\d{1,4}$/i.test(item.from.trim()) ? item.from.trim().toUpperCase() : undefined;
  if (item.tool === 'picture' || item.tool === 'code') {
    const square = size ?? (item.tool === 'code' ? [1200, item.format && !SQUARE.test(String(item.format)) && !/qr/i.test(String(item.format)) ? 600 : 1200] : [1024, 1024]) as [number, number];
    const { tool, name: _name, size: _size, resolution: _resolution, from: _from, format, file: _file, ...rest } = item;
    const layer: Raw = tool === 'code' ? { ...rest, id: 'code', type: 'code', format, x: 0, y: 0, w: square[0], h: square[1] } : { ...rest, id: 'picture', type: 'image', x: 0, y: 0, w: square[0], h: square[1], ...(typeof item.from === 'string' && !from ? { source: item.from } : {}) };
    const raw: RawDesign = { name, size: square, background: tool === 'code' ? (item.back ?? '#ffffff') : 'transparent', layers: [layer], ...(tool === 'picture' && layer.source && !size ? { like: true as const } : {}), ...(resolution === undefined ? {} : { resolution }) }, read = readDesign(raw);
    return typeof read === 'string' ? read : { tool: 'design', name: read.name, raw };
  }
  const list = (value: unknown) => Array.isArray(value) ? value.filter(isRaw) : [];
  if (from) return { tool: 'design', name, from, ...(typeof item.revision === 'number' ? { revision: item.revision } : {}), change: list(item.change ?? item.layers), raw: { name: typeof item.name === 'string' ? name : '', size: size ?? [0, 0], layers: [], ...(resolution === undefined ? {} : { resolution }), ...(item.background === undefined ? {} : { background: item.background }), ...(item.format === undefined ? {} : { format: String(item.format) }) } };
  const raw: RawDesign = { name, size: size ?? [1080, 1080], layers: list(item.layers), ...(resolution === undefined ? {} : { resolution }), ...(item.background === undefined ? {} : { background: item.background }), ...(item.format === undefined ? {} : { format: String(item.format) }) }, read = readDesign(raw);
  return typeof read === 'string' ? read : { tool: 'design', name: read.name, raw };
}
/** A follow-up put onto the kept design. */
export function followUp(before: RawDesign, request: DesignRequest): RawDesign | string {
  const { name, size, layers: _none, ...rest } = request.raw;
  const next = changedDesign(before, request.change ?? [], { ...rest, ...(name ? { name } : {}), ...(size[0] ? { size } : {}) });
  if (typeof next === 'string') return next;
  const read = readDesign(next);
  return typeof read === 'string' ? read : next;
}
