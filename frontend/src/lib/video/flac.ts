/** Writes FLAC, sound packed without any loss, since not every browser does. Written for Xroga from the published format (RFC 9639): two channels, 16 bits, 48 kHz. */
const BLOCK = 4096;
class Bits {
  bytes = new Uint8Array(BLOCK * 6); at = 0; private held = 0; private count = 0;
  put(value: number, size: number) {
    let left = size;
    while (left) {
      const take = Math.min(left, 8 - this.count);
      left -= take; this.held = this.held << take | (value >>> left & (1 << take) - 1); this.count += take;
      if (this.count === 8) { if (this.at === this.bytes.length) { const more = new Uint8Array(this.at * 2); more.set(this.bytes); this.bytes = more; } this.bytes[this.at++] = this.held; this.held = 0; this.count = 0; }
    }
  }
  noughts(count: number) { for (let left = count; left > 0; left -= 24) this.put(0, Math.min(24, left)); }
  full() { if (this.count) this.put(0, 8 - this.count); }
}
const crcTable = (poly: number, size: number) => Uint16Array.from({ length: 256 }, (_unused, n) => { let c = n << size - 8; for (let k = 0; k < 8; k += 1) c = c & 1 << size - 1 ? c << 1 ^ poly : c << 1; return c & (1 << size) - 1; });
const CRC8 = crcTable(0x07, 8), CRC16 = crcTable(0x8005, 16);

/** One channel: the difference to a guess from the last few samples, in groups that each have their own size. */
function channel(bits: Bits, samples: Int32Array, wide: number) {
  const size = samples.length;
  let order = 0, least = Infinity, rest = samples, tried = samples;
  for (let one = 0; one <= Math.min(4, size - 1); one += 1) {
    if (one) { const next = new Int32Array(size); for (let i = one; i < size; i += 1) next[i] = tried[i]! - tried[i - 1]!; tried = next; }
    let sum = 0;
    for (let i = 4; i < size; i += 1) sum += Math.abs(tried[i]!);
    if (sum < least) { least = sum; order = one; rest = tried; }
  }
  if (!least && samples.every(value => value === samples[0])) { bits.put(0, 8); bits.put(samples[0]!, wide); return; }
  bits.put(8 + order << 1, 8);
  for (let i = 0; i < order; i += 1) bits.put(samples[i]!, wide);
  const groups = size === BLOCK ? 4 : 0, long = size >> groups;
  bits.put(1, 2); bits.put(groups, 4);
  for (let g = 0; g < 1 << groups; g += 1) {
    const from = g ? g * long : order, to = (g + 1) * long;
    let sum = 0;
    for (let i = from; i < to; i += 1) sum += rest[i]! < 0 ? -2 * rest[i]! - 1 : 2 * rest[i]!;
    const own = Math.max(0, Math.min(30, Math.floor(Math.log2(Math.max(1, sum / Math.max(1, to - from))))));
    bits.put(own, 5);
    for (let i = from; i < to; i += 1) { const value = rest[i]! < 0 ? -2 * rest[i]! - 1 : 2 * rest[i]!; bits.noughts(value >>> own); bits.put(1, 1); if (own) bits.put(value & 2 ** own - 1, own); }
  }
}

export interface FlacTags { title?: string; artist?: string; album?: string; comment?: string }
export function flacWriter() {
  let kept: Float32Array[] = [new Float32Array(0), new Float32Array(0)], frames = 0, total = 0, smallest = Infinity, largest = 0;
  const frame = (block: readonly Float32Array[]): Uint8Array<ArrayBuffer> => {
    const size = block[0]!.length, whole = (samples: Float32Array) => Int32Array.from(samples, value => Math.max(-32768, Math.min(32767, Math.round(value * 32767)))), left = whole(block[0]!), right = whole(block[1]!);
    const mid = left.map((value, i) => value + right[i]! >> 1), side = left.map((value, i) => value - right[i]!), weigh = (samples: Int32Array) => { let sum = 0; for (let i = 1; i < size; i += 1) sum += Math.abs(samples[i]! - samples[i - 1]!); return sum; };
    const joint = weigh(mid) + weigh(side) < weigh(left) + weigh(right), bits = new Bits();
    bits.put(0xfff8, 16); bits.put(size === BLOCK ? 12 : 7, 4); bits.put(10, 4); bits.put(joint ? 10 : 1, 4); bits.put(4, 3); bits.put(0, 1);
    // The number of the frame, written the way UTF-8 writes a letter.
    if (frames < 0x80) bits.put(frames, 8);
    else { const more = frames < 0x800 ? 1 : frames < 0x10000 ? 2 : frames < 0x200000 ? 3 : 4; bits.put(0xff & 0xff << 6 - more + 1 | frames >>> 6 * more, 8); for (let i = more - 1; i >= 0; i -= 1) bits.put(0x80 | frames >>> 6 * i & 63, 8); }
    if (size !== BLOCK) bits.put(size - 1, 16);
    let sum = 0;
    for (let i = 0; i < bits.at; i += 1) sum = CRC8[sum ^ bits.bytes[i]!]!;
    bits.put(sum, 8);
    channel(bits, joint ? mid : left, 16); channel(bits, joint ? side : right, joint ? 17 : 16);
    bits.full(); sum = 0;
    for (let i = 0; i < bits.at; i += 1) sum = (sum << 8 ^ CRC16[sum >> 8 ^ bits.bytes[i]!]!) & 0xffff;
    bits.put(sum, 16);
    frames += 1; total += size; smallest = Math.min(smallest, bits.at); largest = Math.max(largest, bits.at);
    return bits.bytes.slice(0, bits.at);
  };
  return {
    push(block: readonly Float32Array[]): BlobPart[] {
      kept = kept.map((old, c) => { const both = new Float32Array(old.length + block[c]!.length); both.set(old); both.set(block[c]!, old.length); return both; });
      const out: BlobPart[] = [], length = kept[0]!.length;
      let at = 0;
      for (; at + BLOCK <= length; at += BLOCK) out.push(frame(kept.map(samples => samples.subarray(at, at + BLOCK))));
      kept = kept.map(samples => samples.slice(at));
      return out;
    },
    /** What is left, and the beginning of the file, which can only be written once its length is known. */
    end(tags: FlacTags = {}, cover?: { type: string; bytes: Uint8Array; width: number; height: number }): { head: Uint8Array<ArrayBuffer>; tail: BlobPart[] } {
      const tail: BlobPart[] = kept[0]!.length ? [frame(kept)] : [], text = new TextEncoder(), info = new Uint8Array(34), view = new DataView(info.buffer);
      view.setUint16(0, BLOCK); view.setUint16(2, BLOCK);
      for (const [at, value] of [[4, frames ? smallest : 0], [7, largest]] as const) { info[at] = value >>> 16; info[at + 1] = value >>> 8; info[at + 2] = value; }
      view.setUint32(10, (48_000 << 12 | 1 << 9 | 15 << 4 | Math.floor(total / 2 ** 32)) >>> 0); view.setUint32(14, total >>> 0);
      const little = (value: number) => [value & 255, value >>> 8 & 255, value >>> 16 & 255, value >>> 24], big = (value: number) => little(value).reverse(), said = (words: string) => { const bytes = [...text.encode(words)]; return [...little(bytes.length), ...bytes]; };
      const lines = Object.entries(tags).filter(([, value]) => value).map(([key, value]) => `${key.toUpperCase()}=${value}`), blocks: Array<[number, Uint8Array]> = [[0, info], [4, Uint8Array.from([...said('Xroga'), ...little(lines.length), ...lines.flatMap(said)])]];
      if (cover) { const type = [...text.encode(cover.type)], start = [...big(3), ...big(type.length), ...type, ...big(0), ...big(cover.width), ...big(cover.height), ...big(24), ...big(0), ...big(cover.bytes.length)], block = new Uint8Array(start.length + cover.bytes.length); block.set(start); block.set(cover.bytes, start.length); blocks.push([6, block]); }
      const head = new Uint8Array(4 + blocks.reduce((sum, [, block]) => sum + 4 + block.length, 0));
      head.set([0x66, 0x4c, 0x61, 0x43]);
      let at = 4;
      blocks.forEach(([kind, block], i) => { head.set([i === blocks.length - 1 ? kind | 128 : kind, block.length >>> 16, block.length >>> 8 & 255, block.length & 255], at); head.set(block, at + 4); at += 4 + block.length; });
      return { head, tail };
    },
  };
}
