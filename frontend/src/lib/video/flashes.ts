/**
 * Flashing and flicker eased, for people whom quick changes of light can harm: a single change, such as a cut, stays
 * as it is, and light that changes again and again is held back towards the picture before. Xroga's own code. It
 * lowers the risk; it is not a medical or broadcast certificate.
 */
const ACROSS = 6, DOWN = 4;
/** The most brightness, from 0 to 1, a part of the picture may gain or lose in a second. */
const PACE = 0.6;
/** A change this large counts towards flashing; two of them closer together than this many seconds are flashing. */
const LARGE = 0.1, APART = 0.4;

/** The average brightness of each of the parts of a small copy of the picture, `w` by `h` pixels of RGBA. */
export function brightnessOf(data: Uint8ClampedArray, w: number, h: number): number[] {
  const sum = new Array<number>(ACROSS * DOWN).fill(0), count = new Array<number>(ACROSS * DOWN).fill(0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, part = Math.floor((y * DOWN) / h) * ACROSS + Math.floor((x * ACROSS) / w);
    sum[part]! += (0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!) / 255;
    count[part]! += 1;
  }
  return sum.map((value, i) => value / Math.max(1, count[i]!));
}

/** How much of the picture before to lay over this one, from 0 to 1, so that no part moves faster than `limit`. */
export function holdBack(before: readonly number[], now: readonly number[], limit: number): number {
  const jump = Math.max(...now.map((value, i) => Math.abs(value - before[i]!)));
  return jump > limit ? 1 - limit / jump : 0;
}

/** Given the brightness of each picture in turn, says how much of the one shown before to lay over it. */
export function easing(fps: number) {
  let shown: number[] | undefined, came: number[] | undefined, since = Infinity, calm = Infinity;
  return (now: number[]) => {
    since += 1;
    calm += 1;
    const large = came !== undefined && now.some((value, i) => Math.abs(value - came![i]!) > LARGE);
    const flashing = large && since < APART * fps;
    if (large) since = 0;
    if (flashing) calm = 0;
    came = now;
    // While it flashes, and until it has been quiet again, the light moves only at the set pace.
    const back = shown && calm < APART * fps ? holdBack(shown, now, PACE / fps) : 0;
    shown = back > 0 ? now.map((value, i) => value * (1 - back) + shown![i]! * back) : now;
    return back;
  };
}

/** Call it on every finished picture in order; `first` starts afresh. */
export function flashGuard(width: number, height: number, fps: number) {
  const make = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const last = make(width, height), tiny = make(48, 32);
  const keep = last.getContext('2d')!, look = tiny.getContext('2d', { willReadFrequently: true })!;
  let ease = easing(fps);
  const read = (picture: CanvasImageSource) => { look.drawImage(picture, 0, 0, tiny.width, tiny.height); return brightnessOf(look.getImageData(0, 0, tiny.width, tiny.height).data, tiny.width, tiny.height); };
  return (context: CanvasRenderingContext2D, first: boolean) => {
    if (first) ease = easing(fps);
    const back = ease(read(context.canvas));
    if (back > 0) { context.save(); context.setTransform(1, 0, 0, 1, 0, 0); context.globalAlpha = back; context.drawImage(last, 0, 0); context.restore(); }
    keep.drawImage(context.canvas, 0, 0);
  };
}
