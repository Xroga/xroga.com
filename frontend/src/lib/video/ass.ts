/**
 * Subtitles of the ASS kind drawn as their maker meant them: styles, places, colours, movement, karaoke, fades, turns,
 * drawings and cut-outs. Written for Xroga from the published description of the format.
 */
export interface AssStyle { font: string; size: number; fill: string; second: string; edge: string; back: string; bold: boolean; italic: boolean; under: boolean; strike: boolean; sx: number; sy: number; spacing: number; turn: number; boxed: boolean; border: number; shadow: number; align: number; left: number; right: number; low: number }
interface Tag { name: string; args: string[]; /** Tags reached gradually. */ inner?: Tag[] }
type Piece = { tags: Tag[] } | { text: string };
export interface AssLine { layer: number; start: number; end: number; style: string; left: number; right: number; low: number; effect: string; pieces: Piece[] }
export interface AssScript { width: number; height: number; wrap: number; styles: Map<string, AssStyle>; lines: AssLine[]; fonts: Array<{ name: string; data: Uint8Array }> }

const PLAIN: AssStyle = { font: 'Arial', size: 48, fill: '#ffffffff', second: '#ff0000ff', edge: '#000000ff', back: '#00000080', bold: false, italic: false, under: false, strike: false, sx: 1, sy: 1, spacing: 0, turn: 0, boxed: false, border: 2, shadow: 2, align: 2, left: 20, right: 20, low: 20 };
/** `&HAABBGGRR`, where AA 0 is solid, as a colour of the web; `known` is what an incomplete one keeps. */
export function assColour(text: string, known = '#ffffffff'): string {
  const digits = /^\s*&?H?([0-9a-f]{1,8})&?/i.exec(text)?.[1] ?? (/^-?\d+$/.test(text.trim()) ? (Number(text) >>> 0).toString(16) : undefined);
  if (!digits) return known;
  const all = digits.padStart(8, '0').toLowerCase(), alpha = digits.length > 6 ? (255 - parseInt(all.slice(0, 2), 16)).toString(16).padStart(2, '0') : known.slice(7);
  return `#${all.slice(6, 8)}${all.slice(4, 6)}${all.slice(2, 4)}${alpha}`;
}
const alphaed = (colour: string, text: string) => colour.slice(0, 7) + (255 - Math.min(255, parseInt(/([0-9a-f]{1,2})&?\s*$/i.exec(text)?.[1] ?? '0', 16))).toString(16).padStart(2, '0');
const timeOf = (text: string) => { const parts = /(\d+):(\d+):(\d+)[.,](\d+)/.exec(text); return parts ? Number(parts[1]) * 3600 + Number(parts[2]) * 60 + Number(parts[3]) + Number(`0.${parts[4]}`) : NaN; };

function readTags(text: string): Tag[] {
  const out: Tag[] = [];
  let at = text.indexOf('\\');
  while (at >= 0 && at < text.length) {
    const name = /^(?:[1-4][ac]|fscx|fscy|fsp|fs|frx|fry|frz|fr|fn|fade|fad|fax|fay|fe|bord|xbord|ybord|shad|xshad|yshad|blur|be|alpha|an|a|iclip|clip|move|pos|org|pbo|p|kf|ko|k|K|q|r|t|b|i|u|s|c)/.exec(text.slice(at + 1))?.[0];
    if (!name) { at = text.indexOf('\\', at + 1); continue; }
    let from = at + 1 + name.length, to: number, args: string[], inner: Tag[] | undefined;
    if (text[from] === '(') {
      let deep = 0; to = from;
      do { if (text[to] === '(') deep += 1; if (text[to] === ')') deep -= 1; to += 1; } while (deep && to < text.length);
      const held = text.slice(from + 1, deep ? to : to - 1);
      if (name === 't') { const first = held.indexOf('\\'), head = (first < 0 ? held : held.slice(0, first)).split(',').map(one => one.trim()).filter(Boolean); args = head; inner = first < 0 ? [] : readTags(held.slice(first)); } else args = held.split(',').map(one => one.trim());
    } else { to = text.indexOf('\\', from); if (to < 0) to = text.length; args = [text.slice(from, to).trim()]; }
    out.push({ name, args, ...(inner ? { inner } : {}) });
    from = to; at = text.indexOf('\\', from);
  }
  return out;
}
function decoded(lines: readonly string[]): Uint8Array {
  const text = lines.join(''), out: number[] = [];
  for (let i = 0; i < text.length; i += 4) { const four = [0, 1, 2, 3].map(k => i + k < text.length ? text.charCodeAt(i + k) - 33 : -1), all = four.reduce((sum, value) => sum * 64 + Math.max(0, value), 0), held = four.filter(value => value >= 0).length; if (held > 1) out.push(all >> 16 & 255); if (held > 2) out.push(all >> 8 & 255); if (held > 3) out.push(all & 255); }
  return Uint8Array.from(out);
}

export function parseAss(text: string): AssScript {
  const script: AssScript = { width: 0, height: 0, wrap: 0, styles: new Map(), lines: [], fonts: [] };
  let part = '', styleNames = ['name', 'fontname', 'fontsize', 'primarycolour', 'secondarycolour', 'outlinecolour', 'backcolour', 'bold', 'italic', 'underline', 'strikeout', 'scalex', 'scaley', 'spacing', 'angle', 'borderstyle', 'outline', 'shadow', 'alignment', 'marginl', 'marginr', 'marginv', 'encoding'], names = ['layer', 'start', 'end', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text'];
  let font: { name: string; lines: string[] } | undefined;
  const keepFont = () => { if (font?.lines.length) script.fonts.push({ name: font.name, data: decoded(font.lines) }); font = undefined; };
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (/^\s*\[[^\]]+\]\s*$/.test(line)) { keepFont(); part = line.trim().toLowerCase(); continue; }
    if (part === '[fonts]') { const name = /^fontname:\s*(.+)$/i.exec(line)?.[1]; if (name) { keepFont(); font = { name: name.trim(), lines: [] }; } else if (font && line.trim()) font.lines.push(line.trim()); continue; }
    const [, key = '', value = ''] = /^\s*([^:;!][^:]*):\s*(.*)$/.exec(line) ?? [], kind = key.trim().toLowerCase();
    if (part === '[script info]') { if (kind === 'playresx') script.width = Number(value) || 0; if (kind === 'playresy') script.height = Number(value) || 0; if (kind === 'wrapstyle') script.wrap = Number(value) || 0; }
    else if (/styles\]$/.test(part)) {
      if (kind === 'format') { styleNames = value.split(',').map(one => one.trim().toLowerCase()); continue; }
      if (kind !== 'style') continue;
      const cells = value.split(','), cell = (name: string) => cells[styleNames.indexOf(name)]?.trim() ?? '', number = (name: string, other: number) => cell(name) !== '' && Number.isFinite(Number(cell(name))) ? Number(cell(name)) : other, old = part === '[v4 styles]', yes = (name: string) => number(name, 0) !== 0, place = number('alignment', 2);
      script.styles.set(cell('name').replace(/^\*/, ''), { font: cell('fontname').replace(/^@/, '') || PLAIN.font, size: number('fontsize', PLAIN.size), fill: assColour(cell('primarycolour'), PLAIN.fill), second: assColour(cell('secondarycolour'), PLAIN.second), edge: assColour(cell(old ? 'tertiarycolour' : 'outlinecolour'), PLAIN.edge), back: assColour(cell('backcolour'), '#000000ff'), bold: yes('bold'), italic: yes('italic'), under: yes('underline'), strike: yes('strikeout'), sx: number('scalex', 100) / 100, sy: number('scaley', 100) / 100, spacing: number('spacing', 0), turn: number('angle', 0), boxed: number('borderstyle', 1) === 3, border: number('outline', 2), shadow: number('shadow', 0), align: old ? oldPlace(place) : place, left: number('marginl', 20), right: number('marginr', 20), low: number('marginv', 20) });
    } else if (part === '[events]') {
      if (kind === 'format') { names = value.split(',').map(one => one.trim().toLowerCase()); continue; }
      if (kind !== 'dialogue') continue;
      const cells = value.split(','), row = [...cells.slice(0, names.length - 1), cells.slice(names.length - 1).join(',')], cell = (name: string) => row[names.indexOf(name)]?.trim() ?? '', start = timeOf(cell('start')), end = timeOf(cell('end'));
      if (!(end > start)) continue;
      const pieces: Piece[] = [];
      for (const [, tags, words] of cell('text').matchAll(/\{([^}]*)\}|([^{]+|\{)/g)) pieces.push(tags === undefined ? { text: words!.replace(/\\h/g, '\u00a0') } : { tags: readTags(tags) });
      script.lines.push({ layer: Number(cell('layer')) || 0, start, end, style: cell('style').replace(/^\*/, ''), left: Number(cell('marginl')) || 0, right: Number(cell('marginr')) || 0, low: Number(cell('marginv')) || 0, effect: cell('effect'), pieces });
    }
  }
  keepFont();
  // The size the script was made for; players fall back on these.
  if (!script.width && !script.height) { script.width = 384; script.height = 288; } else if (!script.height) script.height = script.width === 1280 ? 1024 : Math.round(script.width * 0.75); else if (!script.width) script.width = script.height === 1024 ? 1280 : Math.round(script.height * 4 / 3);
  script.lines.sort((a, b) => a.layer - b.layer || a.start - b.start);
  return script;
}
/** The older numbers for a place: 1-3 below, 5-7 above, 9-11 in the middle. */
function oldPlace(value: number) { const across = value & 3 || 2; return across + (value & 4 ? 6 : value & 8 ? 3 : 0); }

export interface AssState extends AssStyle { edgeX: number; edgeY: number; dropX: number; dropY: number; soft: number; tiltX: number; tiltY: number; shearX: number; shearY: number; drawing: number; drop: number }
/** What holds for a whole line. */
export interface AssPlace { align: number; at?: [number, number]; about?: [number, number]; shown: number; wrap: number; clip?: { box?: [number, number, number, number]; path?: string; outside: boolean } }
export interface AssRun extends AssState { text: string; /** Karaoke: when this syllable is sung, and how it changes. */ sung?: { from: number; to: number; way: 'k' | 'kf' | 'ko' } }

const stateOf = (style: AssStyle): AssState => ({ ...style, edgeX: style.border, edgeY: style.border, dropX: style.shadow, dropY: style.shadow, soft: 0, tiltX: 0, tiltY: 0, shearX: 0, shearY: 0, drawing: 0, drop: 0 });
const mixed = (from: string, to: string, share: number) => `#${[1, 3, 5, 7].map(i => Math.round(parseInt(from.slice(i, i + 2), 16) * (1 - share) + parseInt(to.slice(i, i + 2), 16) * share).toString(16).padStart(2, '0')).join('')}`;

/** A line as it stands `now` seconds after it began. */
export function assMoment(script: AssScript, line: AssLine, now: number): { runs: AssRun[]; place: AssPlace; style: AssStyle } {
  const style = script.styles.get(line.style) ?? script.styles.get('Default') ?? { ...PLAIN, size: script.height / 15 }, long = line.end - line.start, place: AssPlace = { align: style.align, shown: 1, wrap: script.wrap }, runs: AssRun[] = [], state = stateOf(style);
  let sung = 0, singing: AssRun['sung'];
  const apply = (tags: readonly Tag[], share: number) => {
    const slide = (key: { [K in keyof AssState]: AssState[K] extends number ? K : never }[keyof AssState], value: number) => { if (Number.isFinite(value)) state[key] = state[key] + (value - state[key]) * share; };
    const tint = (key: 'fill' | 'second' | 'edge' | 'back', value: string) => { state[key] = mixed(state[key], value, share); };
    for (const { name, args, inner } of tags) {
      const first = args[0] ?? '', value = first === '' ? NaN : Number(first), given = (other: number) => first === '' ? other : value;
      switch (name) {
        case 't': {
          const numbers = args.map(Number), [t1, t2] = numbers.length > 1 ? [numbers[0]! / 1000, numbers[1]! / 1000] : [0, long], speed = (numbers.length === 1 ? numbers[0] : numbers[2]) ?? 1, part = now <= t1 ? 0 : now >= t2 ? 1 : ((now - t1) / Math.max(1e-6, t2 - t1)) ** speed;
          apply(inner ?? [], share * part); break;
        }
        case 'pos': if (args.length > 1) place.at ??= [Number(args[0]), Number(args[1])]; break;
        case 'move': { const [x1 = 0, y1 = 0, x2 = 0, y2 = 0, t1 = 0, t2 = 0] = args.map(Number), from = t1 / 1000, to = t2 > t1 ? t2 / 1000 : long, part = Math.max(0, Math.min(1, (now - from) / Math.max(1e-6, to - from))); place.at ??= [x1 + (x2 - x1) * part, y1 + (y2 - y1) * part]; break; }
        case 'org': if (args.length > 1) place.about = [Number(args[0]), Number(args[1])]; break;
        case 'fad': { const [enter = 0, leave = 0] = args.map(one => Number(one) / 1000); place.shown *= Math.max(0, Math.min(1, enter ? now / enter : 1, leave ? (long - now) / leave : 1)); break; }
        case 'fade': { const [a1 = 0, a2 = 0, a3 = 0, t1 = 0, t2 = 0, t3 = 0, t4 = 0] = args.map(Number), ms = now * 1000, alpha = ms < t1 ? a1 : ms < t2 ? a1 + (a2 - a1) * (ms - t1) / (t2 - t1) : ms < t3 ? a2 : ms < t4 ? a2 + (a3 - a2) * (ms - t3) / (t4 - t3) : a3; place.shown *= 1 - alpha / 255; break; }
        case 'an': if (value >= 1 && value <= 9) place.align = value; break;
        case 'a': if (value) place.align = oldPlace(value); break;
        case 'q': if (first) place.wrap = value; break;
        case 'clip': case 'iclip': {
          const outside = name === 'iclip';
          if (args.length === 4) { const box = args.map(Number) as [number, number, number, number], was = place.clip?.box; place.clip = { outside, box: was && share < 1 ? box.map((one, i) => was[i]! + (one - was[i]!) * share) as typeof box : box }; }
          else { const scale = args.length > 1 ? 2 ** (Number(args[0]) - 1) : 1; place.clip = { outside, path: drawn(args.at(-1) ?? '', 1 / scale) }; }
          break;
        }
        case 'r': Object.assign(state, stateOf(script.styles.get(first) ?? style)); break;
        case 'fn': state.font = first ? first.replace(/^@/, '') : style.font; break;
        case 'fs': slide('size', /^[+-]/.test(first) ? state.size * (1 + value / 10) : given(style.size)); break;
        case 'fscx': slide('sx', given(style.sx * 100) / 100); break;
        case 'fscy': slide('sy', given(style.sy * 100) / 100); break;
        case 'fsp': slide('spacing', given(style.spacing)); break;
        case 'fr': case 'frz': slide('turn', given(style.turn)); break;
        case 'frx': slide('tiltX', given(0)); break;
        case 'fry': slide('tiltY', given(0)); break;
        case 'fax': slide('shearX', given(0)); break;
        case 'fay': slide('shearY', given(0)); break;
        case 'bord': slide('edgeX', given(style.border)); slide('edgeY', given(style.border)); break;
        case 'xbord': slide('edgeX', given(style.border)); break;
        case 'ybord': slide('edgeY', given(style.border)); break;
        case 'shad': slide('dropX', given(style.shadow)); slide('dropY', given(style.shadow)); break;
        case 'xshad': slide('dropX', given(style.shadow)); break;
        case 'yshad': slide('dropY', given(style.shadow)); break;
        case 'blur': case 'be': slide('soft', given(0)); break;
        case 'b': if (share >= 1) state.bold = first === '' ? style.bold : value === 1 || value >= 600; break;
        case 'i': if (share >= 1) state.italic = first === '' ? style.italic : value === 1; break;
        case 'u': if (share >= 1) state.under = first === '' ? style.under : value === 1; break;
        case 's': if (share >= 1) state.strike = first === '' ? style.strike : value === 1; break;
        case 'c': case '1c': tint('fill', assColour(first || style.fill, state.fill)); break;
        case '2c': tint('second', assColour(first, state.second)); break;
        case '3c': tint('edge', assColour(first, state.edge)); break;
        case '4c': tint('back', assColour(first, state.back)); break;
        case 'alpha': for (const key of ['fill', 'second', 'edge', 'back'] as const) tint(key, first ? alphaed(state[key], first) : state[key].slice(0, 7) + style[key].slice(7)); break;
        case '1a': tint('fill', alphaed(state.fill, first)); break;
        case '2a': tint('second', alphaed(state.second, first)); break;
        case '3a': tint('edge', alphaed(state.edge, first)); break;
        case '4a': tint('back', alphaed(state.back, first)); break;
        case 'p': state.drawing = value > 0 ? value : 0; break;
        case 'pbo': state.drop = given(0); break;
        case 'k': case 'kf': case 'K': case 'ko': { const lasts = (value || 0) / 100; singing = { from: sung, to: sung + lasts, way: name === 'K' ? 'kf' : name }; sung += lasts; break; }
      }
    }
  };
  for (const piece of line.pieces) if ('tags' in piece) apply(piece.tags, 1); else runs.push({ ...state, text: piece.text, ...(singing ? { sung: singing } : {}) });
  return { runs, place, style };
}

/** The commands of a drawing as those of an SVG path. */
export function drawn(text: string, scale = 1): string {
  const parts = text.trim().split(/\s+/), out: string[] = [];
  let way = '', numbers: number[] = [];
  const flush = () => {
    const at = (i: number) => `${+(numbers[i]! * scale).toFixed(3)} ${+(numbers[i + 1]! * scale).toFixed(3)}`;
    if (way === 'm' || way === 'n') { for (let i = 0; i + 1 < numbers.length; i += 2) out.push(`${i ? 'L' : out.length && way === 'm' ? 'ZM' : 'M'}${at(i)}`); }
    else if (way === 'l') for (let i = 0; i + 1 < numbers.length; i += 2) out.push(`L${at(i)}`);
    else if (way === 'b') for (let i = 0; i + 5 < numbers.length; i += 6) out.push(`C${at(i)} ${at(i + 2)} ${at(i + 4)}`);
    else if (way === 's' && numbers.length >= 6) {
      // A smooth line through near points, as the curves of one design program are described.
      const last = out.at(-1)?.match(/-?[\d.]+/g)?.slice(-2).map(value => Number(value) / scale) ?? [numbers[0]!, numbers[1]!], points = [...last, ...numbers];
      for (let i = 0; i + 7 < points.length; i += 2) { const p = (k: number, c: number) => points[i + k * 2 + c]!, mix = (a: number, b: number, share: number, c: number) => p(a, c) + (p(b, c) - p(a, c)) * share, end = (c: number) => (p(1, c) + 4 * p(2, c) + p(3, c)) / 6; out.push(`C${[mix(1, 2, 1 / 3, 0), mix(1, 2, 1 / 3, 1), mix(1, 2, 2 / 3, 0), mix(1, 2, 2 / 3, 1), end(0), end(1)].map(value => +(value * scale).toFixed(3)).join(' ')}`); }
    }
    numbers = [];
  };
  for (const part of parts) { if (/^[a-z]$/i.test(part)) { flush(); way = part.toLowerCase(); } else if (Number.isFinite(Number(part))) numbers.push(Number(part)); }
  flush();
  return out.length ? `${out.join('')}Z` : '';
}

type Pen = CanvasRenderingContext2D;
const heights = new Map<string, number>();
/** Sizes in these scripts count from the top of the tallest letter to the bottom of the lowest, not the size of the type itself. */
function typeOf(pen: Pen, one: AssState, scale: number) {
  const face = `${one.italic ? 'italic ' : ''}${one.bold ? '700' : '400'}`, family = `"${one.font.replace(/["\\]/g, '')}", Arial, "Noto Sans", sans-serif`, key = `${face} ${family}`;
  if (!heights.has(key)) { pen.font = `${face} 100px ${family}`; const { fontBoundingBoxAscent: up = 90, fontBoundingBoxDescent: down = 22 } = pen.measureText('x'); heights.set(key, Math.max(0.6, Math.min(1.1, 100 / (up + down)))); }
  return `${face} ${Math.max(1, one.size * scale * heights.get(key)!)}px ${family}`;
}

/** Fonts that travel inside the file, made known to the page. */
export async function assFonts(script: AssScript): Promise<void> {
  if (typeof FontFace === 'undefined') return;
  await Promise.all(script.fonts.slice(0, 40).map(async ({ name, data }) => {
    // The file name is all the script says; its own family names are read from the name table.
    for (const family of new Set([...familiesOf(data), name.replace(/(?:_\w+)?\.\w+$/, '')])) try { const face = new FontFace(family, data.slice().buffer as ArrayBuffer); await face.load(); document.fonts.add(face); } catch { /* A typeface the browser cannot read is replaced by a common one. */ }
  }));
  // A typeface named but neither carried nor installed is looked for among the free ones; without it a common one is drawn.
  if (typeof document !== 'undefined') {
    const pen = document.createElement('canvas').getContext('2d')!, wide = (family: string) => { pen.font = `72px ${family}`; return pen.measureText('mmwwiillÀgQ').width; }, names = new Set([...script.styles.values()].map(style => style.font));
    for (const line of script.lines) for (const piece of line.pieces) if ('tags' in piece) for (const tag of piece.tags) if (tag.name === 'fn' && tag.args[0]) names.add(tag.args[0].replace(/^@/, ''));
    const lost = [...names].filter(name => /^[\w -]{2,60}$/.test(name) && !['monospace', 'serif'].some(other => wide(`"${name}", ${other}`) !== wide(other))).slice(0, 12);
    if (lost.length) { const { font } = await import('@/lib/design/make'); await Promise.all(lost.map(name => font(name, 400, false, 'Aa').catch(() => false))); }
  }
  heights.clear();
}
function familiesOf(data: Uint8Array): string[] {
  try {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength), tables = view.getUint16(4), names: string[] = [];
    for (let i = 0; i < tables; i += 1) {
      const at = 12 + i * 16;
      if (view.getUint32(at) !== 0x6e616d65) continue;
      const base = view.getUint32(at + 8), count = view.getUint16(base + 2), text = base + view.getUint16(base + 4);
      for (let k = 0; k < count; k += 1) { const row = base + 6 + k * 12, platform = view.getUint16(row), kind = view.getUint16(row + 6); if (platform === 3 && [1, 4, 16].includes(kind)) { const from = text + view.getUint16(row + 10); names.push(new TextDecoder('utf-16be').decode(data.subarray(from, from + view.getUint16(row + 8)))); } }
    }
    return [...new Set(names)];
  } catch { return []; }
}

/** Every line of the script that shows at `time`, on a picture of `width` by `height`. */
export function drawAss(pen: Pen, width: number, height: number, script: AssScript, time: number): void {
  const across = width / script.width, down = height / script.height, scale = Math.min(across, down), taken = new Map<string, number>();
  for (const line of script.lines) {
    if (time < line.start || time >= line.end) continue;
    const now = time - line.start, { runs, place, style } = assMoment(script, line, now);
    if (place.shown <= 0) continue;
    const left = (line.left || style.left) * across, right = (line.right || style.right) * across, low = (line.low || style.low) * down, banner = /^(banner|scroll up|scroll down)\s*;(.*)$/i.exec(line.effect), room = place.wrap === 2 || (banner && /^banner/i.test(banner[1]!)) ? Infinity : Math.max(20, width - left - right);
    // Words are laid out in rows first.
    interface Bit { run: AssRun; text: string; path?: Path2D; w: number; up: number; down: number; x: number; from: number; whole: number }
    const rows: Bit[][] = [[]];
    let wide = 0, spare = 0;
    for (const run of runs) {
      if (run.drawing) {
        const step = scale / 2 ** (run.drawing - 1), d = drawn(run.text, 1), numbers = d.match(/-?[\d.]+/g)?.map(Number) ?? [], xs = numbers.filter((_unused, i) => i % 2 === 0), ys = numbers.filter((_unused, i) => i % 2 === 1);
        if (!d) continue;
        const path = new Path2D(); path.addPath(new Path2D(d), new DOMMatrix([step * run.sx, 0, 0, step * run.sy, 0, run.drop * scale]));
        const w = Math.max(...xs) * step * run.sx, h = Math.max(...ys) * step * run.sy;
        rows.at(-1)!.push({ run, text: '', path, w, up: h, down: 0, x: 0, from: 0, whole: w }); wide += w; continue;
      }
      pen.font = typeOf(pen, run, scale); if ('letterSpacing' in pen) pen.letterSpacing = `${run.spacing * scale}px`;
      const size = pen.measureText('x'), up = (size.fontBoundingBoxAscent ?? run.size * scale * 0.8) * run.sy, below = (size.fontBoundingBoxDescent ?? run.size * scale * 0.2) * run.sy;
      const bits: Bit[] = [];
      for (const [i, part] of run.text.split(place.wrap === 2 ? /\\[Nn]/ : /\\N/).entries()) {
        if (i) { rows.push([]); wide = 0; spare = 0; }
        for (const word of (place.wrap === 2 ? part : part.replace(/\\n/g, ' ')).split(/(?<=\s)/)) {
          if (!word) continue;
          const w = pen.measureText(word).width * run.sx, solid = pen.measureText(word.trimEnd()).width * run.sx;
          if (wide && wide + solid > room) { rows.push([]); wide = 0; }
          const bit: Bit = { run, text: word, w, up, down: below, x: 0, from: 0, whole: 0 };
          rows.at(-1)!.push(bit); bits.push(bit); wide += w; spare = w - solid;
        }
      }
      // A syllable may be written over two rows; the colour runs through all of it.
      const whole = bits.reduce((sum, bit) => sum + bit.w, 0); bits.reduce((sum, bit) => { bit.from = sum; bit.whole = whole; return sum + bit.w; }, 0);
    }
    void spare;
    if ('letterSpacing' in pen) pen.letterSpacing = '0px';
    const full = rows.map(row => ({ row, w: row.reduce((sum, bit, i) => sum + (i === row.length - 1 && bit.text ? (bit.w - Math.max(0, bit.text.length - bit.text.trimEnd().length) * bit.w / Math.max(1, bit.text.length)) : bit.w), 0), up: Math.max(0, ...row.map(bit => bit.up)) || style.size * scale * 0.8, down: Math.max(0, ...row.map(bit => bit.down)) })), tall = full.reduce((sum, row) => sum + row.up + row.down, 0), most = Math.max(...full.map(row => row.w));
    const column = (place.align - 1) % 3, band = Math.floor((place.align - 1) / 3), at = place.at && [place.at[0] * across, place.at[1] * down] as const;
    let x = at ? at[0] - most * column / 2 : column === 0 ? left : column === 1 ? (left + width - right - most) / 2 : width - right - most, y = at ? at[1] - (band === 0 ? tall : band === 1 ? tall / 2 : 0) : band === 0 ? height - low - tall : band === 1 ? (height - tall) / 2 : low;
    if (banner) {
      const [a = '0', b = '0', c = '0'] = banner[2]!.split(';'), kind = banner[1]!.toLowerCase();
      if (kind === 'banner') { const gone = now * 1000 / Math.max(1, Number(a) / Math.max(across, 0.01)); x = Number(b) ? gone - most : width - gone; }
      else { const [top, bottom] = [Number(a), Number(b)].sort((p, q) => p - q), from = top! * down, to = (bottom || script.height) * down, gone = now * 1000 / Math.max(1, Number(c) / Math.max(down, 0.01)); y = kind === 'scroll up' ? to - gone : from - tall + gone; }
    } else if (!at) { const key = `${line.layer} ${band} ${column}`, used = taken.get(key) ?? 0; if (band === 0) y -= used; else y += used; taken.set(key, used + tall); }
    const centre = place.about ? [place.about[0] * across, place.about[1] * down] as const : at ?? [x + most * column / 2, y + (band === 0 ? tall : band === 1 ? tall / 2 : 0)] as const;
    pen.save();
    if (place.clip) {
      const area = new Path2D(), { box, path, outside } = place.clip;
      if (outside) area.rect(0, 0, width, height);
      if (box) area.rect(box[0] * across, box[1] * down, (box[2] - box[0]) * across, (box[3] - box[1]) * down); else if (path) area.addPath(new Path2D(path), new DOMMatrix([across, 0, 0, down, 0, 0]));
      pen.clip(area, outside ? 'evenodd' : 'nonzero');
    }
    // First everything behind the letters, so no edge lies on a neighbour.
    for (const stage of ['shadow', 'edge', 'fill'] as const) {
      let top = y;
      for (const { row, w, up, down: below } of full) {
        let from = x + (most - w) * column / 2;
        for (const bit of row) {
          const { run } = bit, base = top + up, along = from; from += bit.w;
          if (!bit.path && !bit.text.trim() && !run.under && !run.strike && !run.boxed) continue;
          const sung = run.sung, done = !sung ? 1 : sung.way === 'kf' ? Math.max(0, Math.min(1, (now - sung.from) / Math.max(1e-6, sung.to - sung.from))) : now >= sung.from ? 1 : 0, edged = (run.edgeX > 0 || run.edgeY > 0) && !(sung?.way === 'ko' && !done);
          if ((stage === 'edge' && !edged) || (stage === 'shadow' && !run.dropX && !run.dropY)) continue;
          pen.save();
          pen.globalAlpha *= place.shown;
          if (run.soft && 'filter' in pen) pen.filter = stage === 'fill' && edged ? 'none' : `blur(${(run.soft * scale).toFixed(2)}px)`;
          if (stage === 'shadow') pen.translate(run.dropX * scale, run.dropY * scale);
          if (run.turn || run.tiltX || run.tiltY || run.shearX || run.shearY) {
            const [cx, cy] = centre, rad = Math.PI / 180;
            // Leaning away from the viewer is shown as getting narrower, which is what the eye notices.
            pen.translate(cx, cy); pen.rotate(-run.turn * rad); pen.scale(Math.cos(run.tiltY * rad) || 1e-3, Math.cos(run.tiltX * rad) || 1e-3); pen.transform(1, run.shearY, run.shearX, 1, 0, 0); pen.translate(-cx, -cy);
          }
          pen.translate(along, bit.path ? base - bit.up : base);
          const widest = Math.max(run.edgeX, run.edgeY) * scale;
          if (!bit.path) { pen.scale(run.sx || 1e-3, run.sy || 1e-3); pen.font = typeOf(pen, run, scale); if ('letterSpacing' in pen) pen.letterSpacing = `${run.spacing * scale}px`; }
          pen.textBaseline = 'alphabetic'; pen.textAlign = 'left'; pen.lineJoin = 'round'; pen.lineCap = 'round';
          const fill = () => { if (bit.path) pen.fill(bit.path); else pen.fillText(bit.text, 0, 0); }, rim = () => { pen.lineWidth = widest * 2 / (bit.path ? 1 : Math.sqrt(Math.abs(run.sx * run.sy)) || 1); if (bit.path) pen.stroke(bit.path); else pen.strokeText(bit.text, 0, 0); }, wideHere = bit.path ? bit.w : bit.w / (run.sx || 1);
          const box = () => pen.fillRect(-widest, -(bit.up + widest) / (run.sy || 1), wideHere + widest * 2, (up + below + widest * 2) / (run.sy || 1));
          if (stage === 'shadow') { pen.fillStyle = pen.strokeStyle = run.back; if (run.boxed) box(); else { fill(); if (edged) rim(); } }
          else if (stage === 'edge') { pen.fillStyle = pen.strokeStyle = run.edge; if (run.boxed) box(); else rim(); }
          else {
            const lines = () => { const size = run.size * scale; for (const [on, high] of [[run.under, 0.1], [run.strike, -0.28]] as const) if (on) pen.fillRect(0, size * high, wideHere, Math.max(1, size * 0.05)); };
            if (done < 1) { pen.fillStyle = run.second; fill(); lines(); }
            if (done > 0) {
              if (done < 1) { const reach = Math.max(0, Math.min(1, (done * bit.whole - bit.from) / bit.w)); pen.beginPath(); pen.rect(-size0(run, scale), -run.size * scale * 3, wideHere * reach + size0(run, scale), run.size * scale * 6); pen.clip(); }
              pen.fillStyle = run.fill; fill(); lines();
            }
          }
          pen.restore();
        }
        top += up + below;
      }
    }
    pen.restore();
  }
}
const size0 = (run: AssRun, scale: number) => run.size * scale;
