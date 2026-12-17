// Finding the controls of a picture that no text or outline gives away: icons, small buttons, toolbar glyphs, floating handles. OmniParser (microsoft/OmniParser) trains a small
// YOLOv8 detector for exactly this; its ONNX export (about 3 MB quantised, onnx-community/OmniParser-icon_detect_640x640) runs on the person's own computer in the offscreen document
// next to the text recognition, downloaded once on first use and kept by the browser. This file is the pure part: the letterbox that fits a picture into the 640 square, the decoding of
// the detector's 5 x 8400 answer (centre x, centre y, width, height, score) and the suppression of overlapping boxes, with every box given back as a fraction of the original
// picture. Written fresh from the model's published input and output shapes (checked against the real model).

export const ICON_MODEL = 'onnx-community/OmniParser-icon_detect_640x640';
export const ICON_SIDE = 640;

export interface Letterbox {
  /** Size of the picture inside the square, and where its top left corner sits. */
  w: number;
  h: number;
  dx: number;
  dy: number;
}

/** How a picture of this size is placed in the 640 square (scaled to fit, centred, the rest grey padding). */
export function letterbox(width: number, height: number, side = ICON_SIDE): Letterbox {
  const r = Math.min(side / width, side / height);
  const w = Math.max(1, Math.round(width * r));
  const h = Math.max(1, Math.round(height * r));
  return { w, h, dx: Math.floor((side - w) / 2), dy: Math.floor((side - h) / 2) };
}

export type IconBox = [number, number, number, number];
export interface IconHit {
  /** [x0, y0, x1, y1] as fractions of the original picture. */
  box: IconBox;
  score: number;
}

function iou(a: IconBox, b: IconBox): number {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
  const h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (w <= 0 || h <= 0) return 0;
  const i = w * h;
  return i / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i);
}

/**
 * The detector's answer as boxes. `data` is the flat 5 x N output (four rows of box numbers in the 640 square, then the score row); boxes under `threshold` are dropped, the rest are
 * thinned so that of two boxes overlapping more than `overlap` only the stronger stays, and the survivors are mapped back through the letterbox to fractions of the picture.
 */
export function decodeIcons(
  data: ArrayLike<number>,
  count: number,
  box: Letterbox,
  options: { threshold?: number; overlap?: number; limit?: number } = {},
): IconHit[] {
  const threshold = options.threshold ?? 0.15;
  const overlap = options.overlap ?? 0.5;
  const cand: IconHit[] = [];
  for (let i = 0; i < count; i++) {
    const score = Number(data[4 * count + i]);
    if (!(score >= threshold)) continue;
    const cx = Number(data[i]);
    const cy = Number(data[count + i]);
    const w = Number(data[2 * count + i]);
    const h = Number(data[3 * count + i]);
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    const x0 = clamp((cx - w / 2 - box.dx) / box.w);
    const y0 = clamp((cy - h / 2 - box.dy) / box.h);
    const x1 = clamp((cx + w / 2 - box.dx) / box.w);
    const y1 = clamp((cy + h / 2 - box.dy) / box.h);
    if (x1 - x0 < 0.004 || y1 - y0 < 0.004) continue;
    cand.push({ box: [x0, y0, x1, y1], score });
  }
  cand.sort((a, b) => b.score - a.score);
  const kept: IconHit[] = [];
  for (const c of cand) {
    if (kept.length >= (options.limit ?? 120)) break;
    if (kept.every(k => iou(k.box, c.box) < overlap)) kept.push(c);
  }
  const r = (n: number) => Math.round(n * 1000) / 1000;
  return kept.map(k => ({ box: [r(k.box[0]), r(k.box[1]), r(k.box[2]), r(k.box[3])] as IconBox, score: Math.round(k.score * 100) / 100 }));
}

/** The detected boxes that no existing mark already covers (a detected box mostly inside a mark's box is the same control). */
export function newIcons(found: readonly IconHit[], marks: ReadonlyArray<{ box: IconBox }>, cover = 0.5): IconHit[] {
  const area = (b: IconBox) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
  return found.filter(f => {
    for (const m of marks) {
      const w = Math.min(f.box[2], m.box[2]) - Math.max(f.box[0], m.box[0]);
      const h = Math.min(f.box[3], m.box[3]) - Math.max(f.box[1], m.box[1]);
      if (w > 0 && h > 0 && (w * h) / Math.max(1e-9, area(f.box)) >= cover) return false;
    }
    return true;
  });
}
