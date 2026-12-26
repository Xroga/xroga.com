/** Drawing the finished picture: colours, words, cards, changes between parts, and moving bars for sound. */
import { wrapped, type Cue } from './cues';
import { canvasOf, drawing } from './decoder';
import type { Card, EditRequest, Look, Move, Place } from './edits';
import type { Region } from './requests';

export interface Size { width: number; height: number }

/** The browser's own colour filters for a look; the graphics chip does them, so they cost next to nothing. */
export function filterOf(look: Look, size: Size): string {
  const steps = [
    look.brightness !== 1 && `brightness(${look.brightness.toFixed(3)})`, look.contrast !== 1 && `contrast(${look.contrast.toFixed(3)})`, look.saturation !== 1 && `saturate(${look.saturation.toFixed(3)})`,
    look.filter === 'grey' && 'grayscale(1)', look.filter === 'sepia' && 'sepia(.85)', look.filter === 'negative' && 'invert(1)', look.filter === 'faded' && 'contrast(.82) brightness(1.1) saturate(.75)',
    look.blur > 0 && `blur(${(look.blur * Math.max(size.width, size.height) / 40).toFixed(1)}px)`,
  ].filter(Boolean);
  return steps.length ? steps.join(' ') : 'none';
}
/** Warmer or cooler light and darker corners, only where something was drawn. */
export function lit(context: CanvasRenderingContext2D, look: Look, { width, height }: Size) {
  context.save();
  context.globalCompositeOperation = 'source-atop';
  if (look.warmth) { context.globalAlpha = Math.abs(look.warmth) * 0.22; context.fillStyle = look.warmth > 0 ? '#ff9a2e' : '#2e8bff'; context.fillRect(0, 0, width, height); context.globalAlpha = 1; }
  if (look.vignette) {
    const shade = context.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.35, width / 2, height / 2, Math.hypot(width, height) / 2);
    shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, `rgba(0,0,0,${(look.vignette * 0.85).toFixed(2)})`);
    context.fillStyle = shade; context.fillRect(0, 0, width, height);
  }
  context.restore();
}

const FONT = 'system-ui, "Segoe UI", "Noto Sans", sans-serif';
const rightToLeft = (text: string) => /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text);
export interface Ink { color?: string; box?: string; size?: number; /** How much of the text has been said, as a share of its characters. */ said?: number }

export function writeText(context: CanvasRenderingContext2D, plan: Size, text: string, place: Place, ink: Ink = {}) {
  const size = Math.round(Math.max(14, Math.min(plan.width / 18, plan.height / 14)) * (ink.size ?? 1)), line = size * 1.28, back = rightToLeft(text);
  context.save();
  context.font = `600 ${size}px ${FONT}`;
  context.textAlign = 'center'; context.textBaseline = 'middle'; context.direction = back ? 'rtl' : 'ltr';
  const wide = (value: string) => context.measureText(value).width, lines = wrapped(text, plan.width * 0.86, wide).slice(0, Math.max(1, Math.floor(plan.height * (ink.size && ink.size > 1 ? 0.88 : 0.6) / line)));
  const tall = lines.length * line, top = place === 'top' ? plan.height * 0.06 : place === 'middle' ? (plan.height - tall) / 2 : plan.height * 0.92 - tall;
  if (ink.box) { const width = Math.max(...lines.map(wide)) + size; context.fillStyle = ink.box; context.beginPath(); context.roundRect((plan.width - width) / 2, top - size * 0.25, width, tall + size * 0.5, size * 0.3); context.fill(); }
  context.lineJoin = 'round'; context.lineWidth = size * 0.22; context.strokeStyle = 'rgba(0,0,0,.85)'; context.fillStyle = ink.color ?? '#fff';
  let passed = 0;
  const all = lines.reduce((sum, words) => sum + words.length, 0), upTo = ink.said === undefined ? -1 : ink.said * all;
  lines.forEach((words, i) => {
    const y = top + (i + 0.5) * line;
    if (!ink.box) context.strokeText(words, plan.width / 2, y);
    context.fillText(words, plan.width / 2, y);
    if (upTo >= passed && upTo < passed + words.length) {
      // The word being said, in colour, at its own place in the line.
      const at = Math.floor(upTo - passed), begin = words.lastIndexOf(' ', at) + 1, stop = words.indexOf(' ', Math.max(begin, at)), word = words.slice(begin, stop < 0 ? undefined : stop), before = wide(words.slice(0, begin)), whole = wide(words);
      context.save(); context.textAlign = back ? 'right' : 'left'; context.fillStyle = '#ffd60a';
      context.fillText(word, back ? (plan.width + whole) / 2 - before : (plan.width - whole) / 2 + before, y);
      context.restore();
    }
    passed += words.length;
  });
  context.restore();
}
/** How far a line has been said at a moment, by the share of its time. */
export const saidOf = (cue: Cue, now: number) => Math.max(0, Math.min(0.9999, (now - cue.start) / (cue.end - cue.start)));

export function drawCard(context: CanvasRenderingContext2D, plan: Size, card: Card, seconds: number, left: number) {
  context.fillStyle = card.background; context.fillRect(0, 0, plan.width, plan.height);
  const show = Math.max(0, Math.min(1, seconds / 0.35, left / 0.2)), base = Math.min(plan.width / 11, plan.height / 7), room = plan.width * 0.82;
  context.save();
  context.globalAlpha = show; context.fillStyle = card.color; context.textAlign = 'center'; context.textBaseline = 'middle'; context.direction = rightToLeft(card.text) ? 'rtl' : 'ltr';
  let size = base, lines: string[] = [], small: string[] = [];
  const under = () => size * 0.46;
  // Long words are made smaller rather than cut off.
  for (;; size *= 0.88) {
    context.font = `700 ${size}px ${FONT}`; lines = wrapped(card.text, room, value => context.measureText(value).width);
    const widest = Math.max(...lines.map(value => context.measureText(value).width));
    context.font = `400 ${under()}px ${FONT}`; small = card.sub ? wrapped(card.sub, room, value => context.measureText(value).width) : [];
    if ((widest <= plan.width * 0.92 && lines.length * size * 1.18 + small.length * under() * 1.4 < plan.height * 0.8) || size < 12) break;
  }
  const tall = lines.length * size * 1.18 + (small.length ? size * 0.35 + small.length * under() * 1.4 : 0);
  let y = (plan.height - tall) / 2 + (1 - Math.min(1, seconds / 0.35)) * size * 0.25;
  context.font = `700 ${size}px ${FONT}`;
  for (const words of lines) { context.fillText(words, plan.width / 2, y + size * 0.59); y += size * 1.18; }
  y += size * 0.35; context.font = `400 ${under()}px ${FONT}`; context.globalAlpha = show * 0.82;
  for (const words of small) { context.fillText(words, plan.width / 2, y + under() * 0.7); y += under() * 1.4; }
  context.restore();
}

/** The last picture of the part before gives way to the new one. `spare` is room to work in. */
export function change(context: CanvasRenderingContext2D, before: HTMLCanvasElement, spare: HTMLCanvasElement, style: NonNullable<EditRequest['transition']>['style'], part: number, { width, height }: Size) {
  const ease = part * part * (3 - 2 * part);
  if (style === 'fade') { context.globalAlpha = 1 - ease; context.drawImage(before, 0, 0); }
  else if (style === 'zoom') { const grow = 1 + ease * 0.35; context.globalAlpha = 1 - ease; context.drawImage(before, (width - width * grow) / 2, (height - height * grow) / 2, width * grow, height * grow); }
  else if (style === 'black') { if (part < 0.5) context.drawImage(before, 0, 0); context.globalAlpha = 1 - Math.abs(2 * part - 1); context.fillStyle = '#000'; context.fillRect(0, 0, width, height); }
  else if (style === 'wipe') { const at = Math.round(width * ease); if (at < width) context.drawImage(before, at, 0, width - at, height, at, 0, width - at, height); }
  else if (style === 'white') { if (part < 0.5) context.drawImage(before, 0, 0); context.globalAlpha = 1 - Math.abs(2 * part - 1); context.fillStyle = '#fff'; context.fillRect(0, 0, width, height); }
  else if (style === 'blur') { context.globalAlpha = 1 - ease; context.filter = `blur(${(ease * width / 40).toFixed(1)}px)`; context.drawImage(before, 0, 0); context.filter = 'none'; }
  else if (style === 'doors') { const half = width / 2, at = half * ease; context.drawImage(before, 0, 0, half, height, -at, 0, half, height); context.drawImage(before, half, 0, half, height, half + at, 0, half, height); }
  else if (style === 'spin') { context.save(); context.globalAlpha = 1 - ease; context.translate(width / 2, height / 2); context.rotate(ease * Math.PI); context.scale(1 - ease * 0.9, 1 - ease * 0.9); context.drawImage(before, -width / 2, -height / 2); context.restore(); }
  else if (style === 'circle' || style === 'clock' || style === 'blinds' || style === 'dissolve') {
    // What is still to be seen of the picture before.
    context.save(); context.beginPath();
    if (style === 'circle') { context.rect(0, 0, width, height); context.arc(width / 2, height / 2, Math.hypot(width, height) / 2 * ease, 0, Math.PI * 2, true); }
    else if (style === 'clock') { context.moveTo(width / 2, height / 2); context.arc(width / 2, height / 2, Math.hypot(width, height), (2 * part - 0.5) * Math.PI, 1.5 * Math.PI); context.closePath(); }
    else if (style === 'blinds') for (let i = 0; i < 12; i += 1) context.rect(0, (i + ease) * height / 12, width, (1 - ease) * height / 12 + 0.5);
    else { const size = Math.ceil(Math.max(width, height) / 48); for (let y = 0; y * size < height; y += 1) for (let x = 0; x * size < width; x += 1) if ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453 % 1 + 1) % 1 > part) context.rect(x * size, y * size, size, size); }
    context.clip('evenodd'); context.drawImage(before, 0, 0); context.restore();
  } else if (style === 'squares') {
    const away = 1 - Math.abs(2 * part - 1), across = Math.max(8, Math.round(width / (1 + away * width / 14))), down = Math.max(5, Math.round(across * height / width)), room = drawing(spare);
    room.clearRect(0, 0, across, down); room.drawImage(part < 0.5 ? before : context.canvas, 0, 0, across, down);
    context.imageSmoothingEnabled = false; context.drawImage(spare, 0, 0, across, down, 0, 0, width, height); context.imageSmoothingEnabled = true;
  } else if (style === 'up' || style === 'down') { const room = drawing(spare), way = style === 'up' ? 1 : -1, at = height * ease * way; room.clearRect(0, 0, width, height); room.drawImage(context.canvas, 0, 0); context.drawImage(before, 0, -at); context.drawImage(spare, 0, height * way - at); }
  else if (style === 'push') { const room = drawing(spare); room.clearRect(0, 0, width, height); room.drawImage(context.canvas, 0, 0); context.drawImage(before, 0, 0); context.drawImage(spare, width * (1 - ease), 0); }
  else { const room = drawing(spare); room.clearRect(0, 0, width, height); room.drawImage(context.canvas, 0, 0); const at = width * ease; context.drawImage(before, -at, 0); context.drawImage(spare, width - at, 0); }
  context.globalAlpha = 1;
}

/** Where a slow camera move over a picture is, as scale and shift in shares of the picture. */
export function moved(move: Move | undefined, part: number): { scale: number; x: number; y: number } {
  if (!move || move === 'orbit') return { scale: 1, x: 0, y: 0 };
  const far = 0.14;
  if (move === 'in' || move === 'out') return { scale: 1 + far * (move === 'in' ? part : 1 - part), x: 0, y: 0 };
  const shift = far / 2 * (1 - 2 * part), way = move === 'left' || move === 'up' ? -1 : 1;
  return move === 'left' || move === 'right' ? { scale: 1 + far, x: shift * way, y: 0 } : { scale: 1 + far, x: 0, y: shift * way };
}

/** Bars around the present moment of a recording, from its loudness at each picture. */
export function drawWave(context: CanvasRenderingContext2D, plan: Size, loud: Float32Array, frame: number, color = '#ffffff') {
  const count = 56, gap = plan.width * 0.8 / count, middle = count >> 1, tall = plan.height * 0.34;
  context.fillStyle = color;
  for (let i = 0; i < count; i += 1) {
    const value = loud[frame + i - middle] ?? 0, height = Math.max(gap * 0.5, tall * value);
    context.globalAlpha = i <= middle ? 1 : 0.4;
    context.beginPath(); context.roundRect(plan.width * 0.1 + i * gap, (plan.height - height) / 2, gap * 0.56, height, gap * 0.28); context.fill();
  }
  context.globalAlpha = 1;
}

/** Other ways to show sound: as a line, around a circle, or as the strength of each pitch. */
export function drawSound(context: CanvasRenderingContext2D, plan: Size, style: 'line' | 'circle' | 'spectrum', now: Float32Array, color = '#ffffff') {
  const { width, height } = plan, low = Math.min(width, height);
  context.save(); context.strokeStyle = context.fillStyle = color; context.lineWidth = Math.max(2, low / 180); context.lineJoin = 'round'; context.beginPath();
  if (style === 'spectrum') { const gap = width * 0.86 / now.length; now.forEach((value, i) => context.roundRect(width * 0.07 + i * gap, height * 0.82 - Math.max(gap * 0.4, height * 0.6 * value), gap * 0.66, Math.max(gap * 0.4, height * 0.6 * value), gap * 0.2)); context.fill(); }
  else if (style === 'line') { now.forEach((value, i) => { const x = width * (0.06 + 0.88 * i / (now.length - 1)), y = height / 2 - value * height * 0.32; if (i) context.lineTo(x, y); else context.moveTo(x, y); }); context.stroke(); }
  else { now.forEach((value, i) => { const angle = i / now.length * Math.PI * 2 - Math.PI / 2, from = low * 0.2, to = from + Math.max(low * 0.008, low * 0.22 * value); context.moveTo(width / 2 + Math.cos(angle) * from, height / 2 + Math.sin(angle) * from); context.lineTo(width / 2 + Math.cos(angle) * to, height / 2 + Math.sin(angle) * to); }); context.lineCap = 'round'; context.stroke(); }
  context.restore();
}

/** One area of a picture, filling a place or wholly inside it. */
export function fitted(context: CanvasRenderingContext2D, picture: CanvasImageSource & Size, [x, y, w, h]: Region, room: Size, fit: 'crop' | 'pad', left = 0, top = 0) {
  const sw = w * picture.width, sh = h * picture.height, scale = fit === 'crop' ? Math.max(room.width / sw, room.height / sh) : Math.min(room.width / sw, room.height / sh);
  const width = Math.min(sw, room.width / scale), height = Math.min(sh, room.height / scale);
  context.drawImage(picture, x * picture.width + (sw - width) / 2, y * picture.height + (sh - height) / 2, width, height, left + (room.width - width * scale) / 2, top + (room.height - height * scale) / 2, width * scale, height * scale);
}

/** Loudness as colour over a picture: blue where little moved, red where most did. */
export function heatPicture(still: HTMLCanvasElement, heat: Float32Array, width: number, height: number): HTMLCanvasElement {
  const small = canvasOf(width, height), context = drawing(small), image = context.createImageData(width, height), most = Float32Array.from(heat).sort()[Math.floor(heat.length * 0.998)] || 1;
  for (let i = 0; i < heat.length; i += 1) {
    const value = Math.min(1, heat[i]! / most) ** 0.6, spread = (centre: number) => Math.max(0, Math.min(1, 1.5 - Math.abs(value * 4 - centre)));
    image.data.set([255 * spread(3), 255 * spread(2), 255 * spread(1), value > 0.04 ? 60 + 150 * value : 0], i * 4);
  }
  context.putImageData(image, 0, 0);
  const out = canvasOf(still.width, still.height), over = drawing(out);
  over.drawImage(still, 0, 0);
  over.filter = `blur(${Math.max(1, still.width / width).toFixed(1)}px)`;
  over.drawImage(small, 0, 0, out.width, out.height);
  over.filter = 'none';
  return out;
}
