/** A small animated GIF writer: one palette for the whole clip, and only the area that changed in each picture. */

/** The 255 colours that best cover the given pixels, found by splitting the widest group of colours again and again. */
export function paletteOf(pixels: Uint8ClampedArray[], colours = 255): Uint8Array {
  const counts = new Map<number, number>();
  for (const rgba of pixels) for (let i = 0; i < rgba.length; i += 4 * 3) {
    const key = (rgba[i]! >> 3) << 10 | (rgba[i + 1]! >> 3) << 5 | rgba[i + 2]! >> 3;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  type Colour = { rgb: [number, number, number]; count: number };
  const all: Colour[] = [...counts].map(([key, count]) => ({ rgb: [(key >> 10 & 31) * 8 + 4, (key >> 5 & 31) * 8 + 4, (key & 31) * 8 + 4], count }));
  const measure = (group: Colour[]) => {
    let channel = 0, spread = 0, weight = 0;
    for (const one of group) weight += one.count;
    for (let c = 0; c < 3; c += 1) {
      let low = 255, high = 0;
      for (const one of group) { low = Math.min(low, one.rgb[c]!); high = Math.max(high, one.rgb[c]!); }
      if (high - low > spread) { spread = high - low; channel = c; }
    }
    return { group, channel, weight, worth: group.length > 1 ? spread * Math.sqrt(weight) : 0 };
  };
  const groups = [measure(all)];
  while (groups.length < colours) {
    let widest = 0;
    groups.forEach((one, i) => { if (one.worth > groups[widest]!.worth) widest = i; });
    const { group, channel, weight, worth } = groups[widest]!;
    if (!worth) break;
    group.sort((a, b) => a.rgb[channel]! - b.rgb[channel]!);
    let half = 0, at = 0;
    while (at < group.length - 1 && (half += group[at]!.count) < weight / 2) at += 1;
    at = Math.max(1, Math.min(group.length - 1, at));
    groups.splice(widest, 1, measure(group.slice(0, at)), measure(group.slice(at)));
  }
  const palette = new Uint8Array(256 * 3);
  groups.forEach(({ group, weight }, i) => { for (let c = 0; c < 3; c += 1) palette[i * 3 + c] = Math.round(group.reduce((sum, one) => sum + one.rgb[c]! * one.count, 0) / Math.max(1, weight)); });
  return palette;
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export function createGif(width: number, height: number, palette: Uint8Array, fps: number) {
  const out: Uint8Array[] = [], nearest = new Int16Array(32768).fill(-1);
  const short = (value: number) => [value & 255, value >> 8 & 255];
  out.push(Uint8Array.from([...'GIF89a'].map(letter => letter.charCodeAt(0)).concat(short(width), short(height), [0xf7, 0, 0])), palette.slice(0, 768),
    Uint8Array.from([0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map(letter => letter.charCodeAt(0)), 3, 1, 0, 0, 0]));
  let before: Uint8Array | undefined, written = 0, shown = 0;
  const closest = (r: number, g: number, b: number) => {
    const key = (r >> 3) << 10 | (g >> 3) << 5 | b >> 3;
    if (nearest[key]! >= 0) return nearest[key]!;
    let best = 0, least = Infinity;
    for (let i = 0; i < 255; i += 1) {
      const far = (palette[i * 3]! - r) ** 2 * 3 + (palette[i * 3 + 1]! - g) ** 2 * 6 + (palette[i * 3 + 2]! - b) ** 2;
      if (far < least) { least = far; best = i; }
    }
    return nearest[key] = best;
  };
  return {
    add(rgba: Uint8ClampedArray) {
      const now = new Uint8Array(width * height);
      for (let i = 0; i < now.length; i += 1) {
        const shift = (BAYER[(Math.floor(i / width) & 3) * 4 + (i % width & 3)]! - 7.5) * 1.1, tone = (value: number) => Math.max(0, Math.min(255, Math.round(value + shift)));
        now[i] = closest(tone(rgba[i * 4]!), tone(rgba[i * 4 + 1]!), tone(rgba[i * 4 + 2]!));
      }
      let left = width, top = height, right = -1, bottom = -1;
      for (let y = 0, i = 0; y < height; y += 1) for (let x = 0; x < width; x += 1, i += 1) if (!before || before[i] !== now[i]) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = y; }
      if (right < 0) { left = top = right = bottom = 0; }
      const w = right - left + 1, h = bottom - top + 1, index = new Uint8Array(w * h);
      // Index 255 is see-through: a pixel that did not change keeps the last picture's colour.
      for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) { const at = (top + y) * width + left + x; index[y * w + x] = before && before[at] === now[at] ? 255 : now[at]!; }
      // Times are kept in hundredths of a second, so the rounding is carried on instead of adding up.
      shown += 1;
      const until = Math.round(shown * 100 / fps), wait = until - written;
      written = until;
      out.push(Uint8Array.from([0x21, 0xf9, 4, 5, ...short(wait), 255, 0, 0x2c, ...short(left), ...short(top), ...short(w), ...short(h), 0, 8]), packed(index), Uint8Array.of(0));
      before = now;
    },
    finish: () => new Blob([...out, Uint8Array.of(0x3b)] as BlobPart[], { type: 'image/gif' }),
  };
}

/** GIF's own compression (LZW with codes of 9 to 12 bits), in blocks of at most 255 bytes. */
export function packed(index: Uint8Array): Uint8Array {
  const bytes: number[] = [], codes = new Map<number, number>();
  let bits = 0, held = 0, size = 9, next = 258, block = -1;
  const byte = (value: number) => { if (block < 0 || bytes[block] === 255) { block = bytes.length; bytes.push(0); } bytes.push(value); bytes[block]! += 1; };
  const write = (code: number) => { bits |= code << held; held += size; while (held >= 8) { byte(bits & 255); bits >>>= 8; held -= 8; } };
  write(256);
  let run = index[0]!;
  for (let i = 1; i < index.length; i += 1) {
    const key = run << 8 | index[i]!, known = codes.get(key);
    if (known !== undefined) { run = known; continue; }
    write(run);
    if (next < 4096) {
      codes.set(key, next);
      if (next === 1 << size && size < 12) size += 1;
      next += 1;
    } else { write(256); codes.clear(); size = 9; next = 258; }
    run = index[i]!;
  }
  write(run); write(257);
  if (held) byte(bits & 255);
  return Uint8Array.from(bytes);
}
