/** A PNG written strip by strip, so a very large picture never lies in memory as a whole. */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function chunk(name: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length + 12), view = new DataView(out.buffer); view.setUint32(0, data.length); for (let i = 0; i < 4; i += 1) out[4 + i] = name.charCodeAt(i); out.set(data, 8);
  let c = 0xffffffff; for (let i = 4; i < data.length + 8; i += 1) c = TABLE[(c ^ out[i]!) & 255]! ^ (c >>> 8); view.setUint32(data.length + 8, (c ^ 0xffffffff) >>> 0); return out;
}
/** `strip` gives the rows from `top` on, four values a point, the first row first. What is see-through is not kept. */
export async function pngOf(width: number, height: number, high: number, strip: (top: number, rows: number) => Uint8Array): Promise<Blob> {
  const pressed = new CompressionStream('deflate'), into = pressed.writable.getWriter(), from = pressed.readable.getReader(), size = new Uint8Array(13), v = new DataView(size.buffer);
  v.setUint32(0, width); v.setUint32(4, height); size.set([8, 2, 0, 0, 0], 8);
  const parts: BlobPart[] = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk('IHDR', size) as BlobPart];
  const read = (async () => { for (;;) { const { done, value } = await from.read(); if (done) return; parts.push(new Blob([chunk('IDAT', value) as BlobPart])); } })();
  const write = async () => {
    let above = new Uint8Array(width * 3);
    for (let top = 0; top < height; top += high) {
      const rows = Math.min(high, height - top), seen = strip(top, rows), lines = new Uint8Array((width * 3 + 1) * rows);
      // Each point is told as its difference from the one above, which presses far smaller.
      for (let y = 0, to = 0, at = 0; y < rows; y += 1) { const row = new Uint8Array(width * 3); lines[to] = 2; to += 1; for (let x = 0, k = 0; x < width; x += 1, at += 4) for (let i = 0; i < 3; i += 1, k += 1, to += 1) { row[k] = seen[at + i]!; lines[to] = row[k]! - above[k]!; } above = row; }
      await into.write(lines); await new Promise((next) => setTimeout(next));
    }
    await into.close();
  };
  try { await Promise.all([write(), read]); } catch (error) { await into.abort(error).catch(() => undefined); throw error; }
  return new Blob([...parts, chunk('IEND', new Uint8Array()) as BlobPart], { type: 'image/png' });
}
