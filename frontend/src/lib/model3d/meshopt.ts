/**
 * Unpacks EXT_meshopt_compression, the codec gltfpack writes, in plain code: the page's rules allow no WebAssembly.
 * The steps follow the reference decoder by Jasper St. Pierre in meshoptimizer.
 * Copyright (c) 2016-2024 Arseny Kapoulkine, MIT License: Permission is hereby granted, free of charge, to any person
 * obtaining a copy of this software and associated documentation files, to deal in the Software without restriction,
 * provided this copyright notice and permission notice are included in all copies or substantial portions of the
 * Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.
 */
const signed = (v: number) => (v & 1 ? ~(v >>> 1) : v >>> 1);
const damaged = () => new Error('its compressed shapes are damaged or cut short');

function attributes(out: Uint8Array, count: number, stride: number, source: Uint8Array): void {
  if (source[0] !== 0xa0) throw new Error('its shapes use a newer kind of compression that is not read here');
  const most = Math.min(Math.floor(0x2000 / stride) & ~15, 256), last = source.slice(source.length - stride), delta = new Uint8Array(16);
  let at = 1;
  for (let base = 0; base < count; base += most) {
    const groups = (Math.min(count - base, most) + 15) >>> 4, header = (groups + 3) >>> 2;
    for (let lane = 0; lane < stride; lane += 1) {
      const heads = at;
      at += header;
      if (at > source.length) throw damaged();
      for (let group = 0; group < groups; group += 1) {
        const mode = (source[heads + (group >>> 2)]! >>> ((group & 3) << 1)) & 3;
        if (mode === 0) delta.fill(0);
        else if (mode === 3) { delta.set(source.subarray(at, at + 16)); at += 16; } else {
          const bits = mode === 1 ? 2 : 4, each = 8 / bits, full = (1 << bits) - 1, from = at;
          at += 16 / each;
          for (let m = 0; m < 16; m += 1) { const value = (source[from + Math.floor(m / each)]! >>> (8 - bits - (m % each) * bits)) & full; delta[m] = value === full ? source[at++]! : value; }
        }
        const first = base + (group << 4), stop = Math.min(16, count - first);
        for (let m = 0; m < stop; m += 1) out[(first + m) * stride + lane] = last[lane] = (last[lane]! + signed(delta[m]!)) & 255;
      }
    }
  }
}

function triangles(out: Uint16Array | Uint32Array, count: number, source: Uint8Array): void {
  if (source[0] !== 0xe1 || count % 3) throw damaged();
  const edges = new Uint32Array(32), corners = new Uint32Array(16), side = source.length - 16;
  let code = 1, data = 1 + count / 3, next = 0, last = 0, e = 0, c = 0, at = 0;
  // Both lists are rings: the newest item is number 0.
  const edge = (a: number, b: number) => { edges[e * 2] = a; edges[e * 2 + 1] = b; e = (e + 1) & 15; };
  const corner = (v: number) => { corners[c] = v; c = (c + 1) & 15; return v; };
  const old = (n: number) => corners[(c - 1 - n) & 15]!;
  const far = () => { let n = 0; for (let shift = 0; shift < 35; shift += 7) { const b = source[data++]!; n |= (b & 127) << shift; if (!(b >= 128)) break; } return (last = (last + signed(n >>> 0)) >>> 0); };
  while (at < count) {
    const b = source[code++]!, high = b >>> 4, low = b & 15;
    let p: number, q: number, r: number;
    if (high < 15) {
      const i = ((e - 1 - high) & 15) * 2;
      p = edges[i]!; q = edges[i + 1]!;
      r = low === 0 ? corner(next++) : low < 13 ? old(low) : corner(low === 13 ? (last = (last - 1) >>> 0) : low === 14 ? (last = (last + 1) >>> 0) : far());
      edge(r, q); edge(p, r);
    } else {
      const extra = low < 14 ? source[side + low]! : source[data++]!, z = extra >>> 4, w = extra & 15;
      if (low >= 14 && extra === 0) next = 0;
      p = low < 15 ? next++ : far();
      const qNew = z === 0 || (low >= 14 && z === 15), rNew = w === 0 || (low >= 14 && w === 15);
      q = z === 0 ? next++ : qNew ? far() : old(z - 1);
      r = w === 0 ? next++ : rNew ? far() : old(w - 1);
      corner(p); if (qNew) corner(q); if (rNew) corner(r);
      edge(q, p); edge(r, q); edge(p, r);
    }
    out[at++] = p; out[at++] = q; out[at++] = r;
  }
  if (data > source.length) throw damaged();
}

function sequence(out: Uint16Array | Uint32Array, count: number, source: Uint8Array): void {
  if (source[0] !== 0xd1) throw damaged();
  const last = [0, 0];
  let at = 1;
  for (let i = 0; i < count; i += 1) {
    let n = 0;
    for (let shift = 0; shift < 35; shift += 7) { const b = source[at++]!; n |= (b & 127) << shift; if (!(b >= 128)) break; }
    n >>>= 0;
    out[i] = last[n & 1] = (last[n & 1]! + signed(n >>> 1)) >>> 0;
  }
  if (at > source.length) throw damaged();
}

function filtered(out: Uint8Array, count: number, stride: number, filter: string): void {
  if (filter === 'EXPONENTIAL') {
    const from = new Int32Array(out.buffer), to = new Float32Array(out.buffer);
    for (let i = 0; i < from.length; i += 1) { const v = from[i]!; to[i] = 2 ** (v >> 24) * ((v << 8) >> 8); }
  } else if (filter === 'OCTAHEDRAL') {
    const to = stride === 4 ? new Int8Array(out.buffer) : new Int16Array(out.buffer), full = stride === 4 ? 127 : 32767;
    for (let i = 0; i < 4 * count; i += 4) {
      let x = to[i]! / to[i + 2]!, y = to[i + 1]! / to[i + 2]!;
      const z = 1 - Math.abs(x) - Math.abs(y), t = Math.max(-z, 0);
      x -= x >= 0 ? t : -t; y -= y >= 0 ? t : -t;
      const h = full / Math.hypot(x, y, z);
      to[i] = Math.round(x * h); to[i + 1] = Math.round(y * h); to[i + 2] = Math.round(z * h);
    }
  } else if (filter === 'QUATERNION') {
    const to = new Int16Array(out.buffer);
    for (let i = 0; i < 4 * count; i += 4) {
      const largest = to[i + 3]! & 3, s = Math.SQRT1_2 / (to[i + 3]! | 3), x = to[i]! * s, y = to[i + 1]! * s, z = to[i + 2]! * s;
      const all = [Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z)), x, y, z];
      for (let k = 0; k < 4; k += 1) to[i + ((largest + k) & 3)] = Math.round(all[k]! * 32767);
    }
  } else if (filter !== 'NONE') throw new Error('its shapes use a newer kind of compression that is not read here');
}

/** One packed block as the plain bytes glTF describes. */
export function meshopt(source: Uint8Array, count: number, stride: number, mode: string, filter = 'NONE'): Uint8Array {
  const out = new Uint8Array(count * stride);
  if (mode === 'ATTRIBUTES') { attributes(out, count, stride, source); filtered(out, count, stride, filter); return out; }
  const list = stride === 2 ? new Uint16Array(out.buffer) : new Uint32Array(out.buffer);
  if (mode === 'TRIANGLES') triangles(list, count, source); else if (mode === 'INDICES') sequence(list, count, source); else throw damaged();
  return out;
}
