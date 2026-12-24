/** Writes a PNG row by row, so a picture of any size never has to exist in memory at once. */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function chunk(type: string, data: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(data.length + 12), view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  let sum = 0xffffffff;
  for (let i = 4; i < out.length - 4; i += 1) sum = TABLE[(sum ^ out[i]!) & 255]! ^ (sum >>> 8);
  view.setUint32(out.length - 4, (sum ^ 0xffffffff) >>> 0);
  return out;
}
export function pngWriter(width: number, height: number, alpha: boolean, dotsPerInch = 0) {
  const bands = alpha ? 4 : 3, wide = width * bands, parts: BlobPart[] = [], packing = new CompressionStream('deflate'), writer = packing.writable.getWriter();
  const head = new Uint8Array(13), view = new DataView(head.buffer);
  view.setUint32(0, width); view.setUint32(4, height); head[8] = 8; head[9] = alpha ? 6 : 2;
  parts.push(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('sRGB', new Uint8Array(1)));
  if (dotsPerInch) { const size = new Uint8Array(9), one = new DataView(size.buffer), perMetre = Math.round(dotsPerInch / 0.0254); one.setUint32(0, perMetre); one.setUint32(4, perMetre); size[8] = 1; parts.push(chunk('pHYs', size)); }
  const done = (async () => { const reader = packing.readable.getReader(); for (;;) { const { done: end, value } = await reader.read(); if (end) return; parts.push(chunk('IDAT', value)); } })();
  let before = new Uint8Array(wide), row = new Uint8Array(wide);
  return {
    /** Points as red, green, blue and see-through, in whole rows. */
    async add(points: Uint8ClampedArray) {
      const rows = points.length / 4 / width, out = new Uint8Array(rows * (wide + 1));
      for (let y = 0; y < rows; y += 1) {
        for (let x = 0, from = y * width * 4, to = 0; x < width; x += 1, from += 4) { row[to++] = points[from]!; row[to++] = points[from + 1]!; row[to++] = points[from + 2]!; if (alpha) row[to++] = points[from + 3]!; }
        let left = 0, up = 0;
        // The way with the smaller differences packs better.
        for (let i = 0; i < wide; i += 5) { const l = (row[i]! - (i < bands ? 0 : row[i - bands]!)) << 24 >> 24, u = (row[i]! - before[i]!) << 24 >> 24; left += l < 0 ? -l : l; up += u < 0 ? -u : u; }
        let at = y * (wide + 1);
        if (left < up) { out[at++] = 1; for (let i = 0; i < wide; i += 1) out[at + i] = row[i]! - (i < bands ? 0 : row[i - bands]!); }
        else { out[at++] = 2; for (let i = 0; i < wide; i += 1) out[at + i] = row[i]! - before[i]!; }
        [before, row] = [row, before];
      }
      await writer.write(out);
    },
    async end(): Promise<Blob> { await writer.close(); await done; parts.push(chunk('IEND', new Uint8Array(0))); return new Blob(parts, { type: 'image/png' }); },
  };
}
