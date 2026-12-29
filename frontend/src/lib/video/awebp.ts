/** Moving WebP: the browser writes each picture, this joins them after the published container format. See-through stays. */
const words = (text: string) => Uint8Array.from(text, letter => letter.charCodeAt(0));
function chunk(name: string, ...bodies: Uint8Array[]): Uint8Array {
  const size = bodies.reduce((sum, one) => sum + one.length, 0), out = new Uint8Array(8 + size + size % 2);
  out.set(words(name)); new DataView(out.buffer).setUint32(4, size, true);
  let at = 8;
  for (const one of bodies) { out.set(one, at); at += one.length; }
  return out;
}
const three = (value: number) => [value & 255, value >> 8 & 255, value >> 16 & 255];
/** The picture itself out of a WebP file, without its frame. */
export function insideWebp(file: Uint8Array): { body: Uint8Array; clear: boolean } {
  if (new TextDecoder().decode(file.subarray(0, 4)) !== 'RIFF' || new TextDecoder().decode(file.subarray(8, 12)) !== 'WEBP') throw new Error('This browser cannot write WebP pictures. Ask for apng or gif.');
  const view = new DataView(file.buffer, file.byteOffset), parts: Uint8Array[] = [];
  let clear = false;
  for (let at = 12; at + 8 <= file.length;) {
    const name = new TextDecoder().decode(file.subarray(at, at + 4)), size = view.getUint32(at + 4, true), end = at + 8 + size + size % 2;
    if (name === 'ALPH' || name === 'VP8 ' || name === 'VP8L') { parts.push(file.subarray(at, Math.min(end, file.length))); if (name !== 'VP8 ') clear = true; }
    at = end;
  }
  const body = new Uint8Array(parts.reduce((sum, one) => sum + one.length, 0));
  let at = 0;
  for (const one of parts) { body.set(one, at); at += one.length; }
  return { body, clear };
}
export function awebpWriter(width: number, height: number, fps: number) {
  const frames: Array<{ body: Uint8Array; from: number; to: number }> = [];
  let clear = false, count = 0;
  const at = (frame: number) => Math.round(frame * 1000 / fps);
  return {
    add(file: Uint8Array) {
      const one = insideWebp(file), last = frames.at(-1);
      clear ||= one.clear;
      // A picture that stays the same is shown longer instead of being stored again.
      if (last && last.body.length === one.body.length && last.body.every((value, i) => value === one.body[i])) last.to = at(count + 1);
      else frames.push({ body: one.body, from: at(count), to: at(count + 1) });
      count += 1;
    },
    end(): Blob {
      const size = [...three(width - 1), ...three(height - 1)], parts = [chunk('VP8X', Uint8Array.from([clear ? 0x12 : 0x02, 0, 0, 0, ...size])), chunk('ANIM', new Uint8Array(6)),
        ...frames.map(({ body, from, to }) => chunk('ANMF', Uint8Array.from([0, 0, 0, 0, 0, 0, ...size, ...three(to - from), 0b10]), body))], head = new Uint8Array(12);
      head.set(words('RIFF')); new DataView(head.buffer).setUint32(4, 4 + parts.reduce((sum, one) => sum + one.length, 0), true); head.set(words('WEBP'), 8);
      return new Blob([head, ...parts] as BlobPart[], { type: 'image/webp' });
    },
  };
}
