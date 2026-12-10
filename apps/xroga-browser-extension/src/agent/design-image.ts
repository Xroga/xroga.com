// A finished, designed picture from a few words: headline, supporting line, points, a call to action, a theme. The layout is decided here with the rules a
// designer uses (a grid with margins, one accent colour, a clear type scale, text that never runs into the edge or into the next block), then drawn by the same
// on-device composer as every other picture, so it costs no model credits and uses no outside service. The model chooses WORDS and a theme; it does not
// hand-place layers, which is what made pictures look random.
//
// compose_video { design: {...} } builds this and saves a PNG; the result is also kept as an attachment so `upload` can put it on a website.

import { ICONS } from './design-icons';

export interface DesignInput {
  /** square 1080×1080 (a LinkedIn or Instagram post, the default), link 1200×628, story 1080×1920, thumbnail 1280×720, banner 1584×396 (a profile cover), portrait 1080×1350. */
  kind?: string;
  /** navy (default), midnight, light, sunrise, forest, mono, or a custom { background: [two colours], text, accent }. */
  theme?: string | { background?: [string, string]; text?: string; muted?: string; accent?: string };
  /** Overrides the theme's accent colour. */
  accent?: string;
  eyebrow?: string;
  headline: string;
  subline?: string;
  /** Up to 4 short lines; each is a string, or { text, icon } with an icon name (see the list in ICON_NAMES). */
  points?: (string | { text: string; icon?: string })[];
  /** A large icon in a round tile above the eyebrow (a name from ICON_NAMES, such as rocket, shield-check, chart-line, users, code, database, cloud, target). */
  icon?: string;
  cta?: string;
  footer?: string;
  /** left (default, editorial) or center. */
  align?: 'left' | 'center';
}

interface Theme { bg: [string, string]; text: string; muted: string; accent: string; onAccent: string }

const THEMES: Record<string, Theme> = {
  navy: { bg: ['#0B1533', '#17275A'], text: '#FFFFFF', muted: '#B9C5E3', accent: '#F5B642', onAccent: '#0B1533' },
  midnight: { bg: ['#09090F', '#1C1B33'], text: '#FFFFFF', muted: '#B4B3CC', accent: '#7C6CFF', onAccent: '#FFFFFF' },
  light: { bg: ['#F8F9FD', '#E8ECF8'], text: '#0F172A', muted: '#475569', accent: '#2F5BFF', onAccent: '#FFFFFF' },
  sunrise: { bg: ['#2A0F52', '#7B2D6E'], text: '#FFFFFF', muted: '#F0D2E6', accent: '#FFB86B', onAccent: '#2A0F52' },
  forest: { bg: ['#0C2823', '#14473D'], text: '#FFFFFF', muted: '#BFE3D6', accent: '#7EE0A1', onAccent: '#0C2823' },
  mono: { bg: ['#101010', '#232323'], text: '#FFFFFF', muted: '#BDBDBD', accent: '#FFFFFF', onAccent: '#101010' },
};

const SIZES: Record<string, [number, number]> = {
  square: [1080, 1080], post: [1080, 1080], link: [1200, 628], story: [1080, 1920], thumbnail: [1280, 720], banner: [1584, 396], portrait: [1080, 1350],
};

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Readable text on a colour: dark ink on a light background, white on a dark one. */
function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}

function themeOf(input: DesignInput): Theme {
  const given = input.theme;
  let t: Theme = THEMES.navy!;
  if (typeof given === 'string' && THEMES[given.toLowerCase()]) t = THEMES[given.toLowerCase()]!;
  else if (given && typeof given === 'object') {
    const bg = Array.isArray(given.background) && given.background.length === 2 && given.background.every(c => HEX.test(c)) ? (given.background as [string, string]) : t.bg;
    const dark = luminance(bg[0]) < 0.4;
    const text = given.text && HEX.test(given.text) ? given.text : dark ? '#FFFFFF' : '#0F172A';
    t = { bg, text, muted: given.muted && HEX.test(given.muted) ? given.muted : dark ? '#C4CCE0' : '#475569', accent: given.accent && HEX.test(given.accent) ? given.accent : t.accent, onAccent: '#FFFFFF' };
  }
  if (input.accent && HEX.test(input.accent)) t = { ...t, accent: input.accent };
  return { ...t, onAccent: luminance(t.accent) > 0.35 ? '#0B1020' : '#FFFFFF' };
}

const clip = (s: unknown, n: number): string => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, n) : '');

export type Measure = (text: string, sizePx: number, weight: number) => number;

/** Real text widths where a canvas exists (the extension's worker): the layout then matches what is drawn on any font the person's computer has. */
export function canvasMeasure(): Measure | undefined {
  try {
    if (typeof OffscreenCanvas === 'undefined') return undefined;
    const ctx = new OffscreenCanvas(8, 8).getContext('2d');
    if (!ctx) return undefined;
    return (text, size, weight) => { ctx.font = `${weight} ${size}px "Segoe UI", Arial, sans-serif`; return ctx.measureText(text).width; };
  } catch {
    return undefined;
  }
}

/** Lines a text takes when wrapped at a width, the way the drawing wraps it (word by word); measured when a measure is given, estimated otherwise. */
function lineCount(text: string, sizePx: number, widthPx: number, weight: number, measure?: Measure): number {
  if (!text) return 0;
  const width = (s: string) => (measure ? measure(s, sizePx, weight) : s.length * sizePx * (weight >= 700 ? 0.55 : 0.5));
  let lines = 1;
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && width(next) > widthPx) { lines++; line = word; } else line = next;
  }
  return lines;
}

export interface DesignResult { spec: Record<string, unknown>; notes: string[] }

interface Built { layers: Record<string, unknown>[]; endY: number; ctaTop: number; limit: number }

/** The composition description (for compose_video's normaliser) for a designed picture. */
export function designSpec(input: DesignInput, measure?: Measure): DesignResult {
  const notes: string[] = [];
  const [W, H] = SIZES[String(input.kind ?? 'square').toLowerCase()] ?? SIZES.square!;
  const t = themeOf(input);
  const u = Math.min(W, H);
  const wide = W / H > 1.6;
  const tall = H > W * 1.3;
  const center = input.align === 'center';
  const M = Math.round(wide ? 0.07 * H * 1.5 : 0.085 * u);
  // the drawing wraps every text at 80% of the width; the layout counts lines at exactly that width
  const wrapW = W * 0.8;

  const headline = clip(input.headline, 110);
  const eyebrow = clip(input.eyebrow, 40).toUpperCase();
  const subline0 = clip(input.subline, 180);
  type Point = { text: string; icon?: string };
  const iconOf = (name: unknown): string | undefined => (typeof name === 'string' && name in ICONS ? name : undefined);
  const points0: Point[] = (Array.isArray(input.points) ? input.points : [])
    .map((p): Point => (typeof p === 'string' ? { text: clip(p, 70) } : { text: clip(p?.text, 70), icon: iconOf(p?.icon) }))
    .filter(p => p.text)
    .slice(0, 4);
  const heroIcon = iconOf(input.icon);
  const unknownIcons = [input.icon, ...(Array.isArray(input.points) ? input.points.map(p => (typeof p === 'object' ? p?.icon : undefined)) : [])].filter(n => typeof n === 'string' && n && !(n in ICONS));
  if (unknownIcons.length) notes.push(`unknown icon name(s) ignored: ${unknownIcons.join(', ')}`);
  const cta = clip(input.cta, 36);
  const footer = clip(input.footer, 60).toUpperCase();
  if (!headline) notes.push('no headline was given');

  const baseHead = (headline.length <= 26 ? 0.1 : headline.length <= 50 ? 0.083 : headline.length <= 80 ? 0.07 : 0.06) * (wide ? 1.22 : 1);
  let headPx = Math.round(baseHead * u);
  const maxHeadLines = wide ? 3 : 4;
  while (lineCount(headline, headPx, wrapW, 800, measure) > maxHeadLines && headPx > 0.04 * u) headPx -= 2;
  const subPx = Math.round((wide ? 0.05 : 0.036) * u);
  const ptPx = Math.round((wide ? 0.044 : 0.034) * u);
  const eyePx = Math.round((wide ? 0.042 : 0.03) * u);
  const ctaPx = Math.round((wide ? 0.044 : 0.032) * u);
  const footPx = Math.round((wide ? 0.032 : 0.024) * u);

  const fx = (px: number) => +(px / W).toFixed(4);
  const fy = (px: number) => +(px / H).toFixed(4);
  const fz = (px: number) => +(px / u).toFixed(4);
  const left = center ? 0.5 : fx(M);
  const originX = center ? 'center' : 'left';
  const text = (value: string, y: number, sizePx: number, color: string, weight: number, spacing = 0) => ({
    type: 'title', text: value, color, fontSize: fz(sizePx), weight, shadow: false, charSpacing: spacing, zoomDirection: null,
    position: { x: left, y: fy(y), originX, originY: 'top' },
  });

  const bottom = H - Math.round(wide ? 0.09 * H : 0.07 * u);
  const ctaW = Math.round(Math.min(W * 0.8, Math.max(0.3 * u, cta.length * ctaPx * 0.62 + ctaPx * 2.4)));
  const ctaH = Math.round(ctaPx * 2.5);
  const footY = bottom - footPx;
  const ctaTop = (footer ? footY - Math.round(0.035 * u) : bottom) - ctaH;
  const limit = cta ? ctaTop - Math.round(0.03 * u) : footer ? footY - Math.round(0.03 * u) : bottom;

  const build = (withSub: boolean, points: Point[]): Built => {
    const layers: Record<string, unknown>[] = [];
    layers.push({ type: 'linear-gradient', colors: t.bg });
    // two soft light shapes give depth without clutter; they sit in the corners, away from the text
    layers.push({ type: 'shape', shape: 'ellipse', color: t.accent, opacity: 0.1, x: fx(W * 0.55), y: fy(-H * 0.28), width: 0.75, height: wide ? 1.1 : 0.7 });
    layers.push({ type: 'shape', shape: 'ellipse', color: t.accent, opacity: 0.06, x: fx(-W * 0.2), y: fy(H * 0.72), width: 0.6, height: wide ? 0.9 : 0.55 });
    let y = Math.round(wide ? H * 0.1 : H * (tall ? 0.1 : 0.09));
    if (heroIcon) {
      // a round tile with the icon inside, instead of the accent bar
      const tile = Math.round((wide ? 0.13 : 0.115) * u);
      const tx = center ? (W - tile) / 2 : M;
      const inner = Math.round(tile * 0.52);
      layers.push({ type: 'shape', shape: 'ellipse', color: t.accent, opacity: 0.18, x: fx(tx), y: fy(y), width: fx(tile), height: fy(tile) });
      layers.push({ type: 'icon', name: heroIcon, color: t.accent, stroke: 2, x: fx(tx + (tile - inner) / 2), y: fy(y + (tile - inner) / 2), width: fx(inner), height: fy(inner) });
      y += tile + Math.round(0.025 * u);
    } else {
      if (!center) layers.push({ type: 'shape', shape: 'rect', color: t.accent, x: fx(M), y: fy(y), width: fx(Math.round(0.09 * u)), height: fy(Math.max(5, Math.round(0.008 * u))) });
      y += Math.round(0.03 * u);
    }
    if (eyebrow) { layers.push(text(eyebrow, y, eyePx, t.accent, 700, 0.45)); y += Math.round(eyePx * 1.9); }
    y += Math.round(0.014 * u);
    layers.push(text(headline, y, headPx, t.text, 800));
    y += Math.round(lineCount(headline, headPx, wrapW, 800, measure) * headPx * 1.2 + 0.03 * u);
    if (withSub && subline0) {
      layers.push(text(subline0, y, subPx, t.muted, 400));
      y += Math.round(lineCount(subline0, subPx, wrapW, 400, measure) * subPx * 1.2 + 0.03 * u);
    }
    for (const p of points) {
      const iconPx = Math.round(ptPx * 1.25);
      const indent = p.icon && !center ? iconPx + Math.round(ptPx * 0.45) : Math.round(ptPx * 0.85);
      const rowH = Math.max(Math.round(lineCount(p.text, ptPx, wrapW - indent, 600, measure) * ptPx * 1.2), p.icon && !center ? iconPx : 0);
      if (p.icon && !center) layers.push({ type: 'icon', name: p.icon, color: t.accent, stroke: 2, x: fx(M), y: fy(y - Math.round(ptPx * 0.03)), width: fx(iconPx), height: fy(iconPx) });
      else if (!center) layers.push({ type: 'shape', shape: 'ellipse', color: t.accent, x: fx(M), y: fy(y + ptPx * 0.3), width: fx(Math.round(ptPx * 0.42)), height: fy(Math.round(ptPx * 0.42)) });
      layers.push({ ...text(p.text, y, ptPx, t.text, 600), position: { x: center ? 0.5 : fx(M + indent), y: fy(y + (p.icon && !center ? Math.round((iconPx - ptPx * 1.2) / 2) : 0)), originX, originY: 'top' } });
      y += rowH + Math.round(0.018 * u);
    }
    if (cta) {
      const cx = center ? (W - ctaW) / 2 : M;
      const ty = ctaTop + (ctaH - ctaPx * 1.2) / 2;
      layers.push({ type: 'shape', shape: 'rect', color: t.accent, x: fx(cx), y: fy(ctaTop), width: fx(ctaW), height: fy(ctaH) });
      layers.push({ ...text(cta, ty, ctaPx, t.onAccent, 800), position: { x: fx(cx + ctaW / 2), y: fy(ty), originX: 'center', originY: 'top' } });
    }
    if (footer) layers.push(text(footer, footY, footPx, t.muted, 600, 0.3));
    return { layers, endY: y, ctaTop, limit };
  };

  // fit: keep everything that fits; if it does not, drop the last point, then the next, then the supporting line, and say so
  let points = points0;
  let withSub = true;
  let built = build(withSub, points);
  while (built.endY > built.limit && points.length) { points = points.slice(0, -1); built = build(withSub, points); }
  if (built.endY > built.limit && subline0) { withSub = false; built = build(withSub, points); }
  if (points.length < points0.length) notes.push(`${points0.length - points.length} point(s) were left out because they did not fit this size; choose portrait or story for more room`);
  if (!withSub) notes.push('the supporting line was left out because it did not fit this size');
  if (built.endY > built.limit) notes.push('the headline alone is long for this size: shorten it or choose a taller kind');

  return { spec: { format: 'png', width: W, height: H, clips: [{ duration: 1, layers: built.layers }] }, notes };
}

/** The raw composition for a compose_video call: the designed picture when `design` is given, otherwise the spec the model wrote. */
export function specFromArgs(args: Record<string, unknown>): { spec: unknown; notes: string[] } {
  const d = args.design;
  if (d && typeof d === 'object' && !Array.isArray(d)) {
    const made = designSpec(d as DesignInput, canvasMeasure());
    return { spec: made.spec, notes: made.notes };
  }
  return { spec: args.spec, notes: [] };
}
