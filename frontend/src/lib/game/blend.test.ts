import assert from 'node:assert/strict';
import test from 'node:test';
import { blendSkin } from './craft.js';

class Attribute { constructor(public array: ArrayLike<number>, public size: number) {} }
class Geometry { position!: Attribute; index!: number[]; setAttribute(_: string, a: Attribute) { this.position = a; } setIndex(i: number[]) { this.index = i; } }
const THREE = { BufferGeometry: Geometry, Float32BufferAttribute: Attribute };

test('soft volumes weld into one closed skin that faces outward', () => {
  const g = blendSkin(THREE, { of: [{ at: [0, 0, 0], radius: 0.5 }, { from: [0, 0, 0], to: [1.2, 0.3, 0], radius: 0.25, end: 0.12 }], detail: 40 });
  const p = g.position.array, at = (i: number) => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!];
  let volume = 0;
  const edges = new Map<string, number>();
  for (let t = 0; t < g.index.length; t += 3) {
    const tri = [g.index[t], g.index[t + 1], g.index[t + 2]];
    const [u, v, w] = tri.map(at) as [number[], number[], number[]];
    volume += (u[0]! * (v[1]! * w[2]! - v[2]! * w[1]!) - u[1]! * (v[0]! * w[2]! - v[2]! * w[0]!) + u[2]! * (v[0]! * w[1]! - v[1]! * w[0]!)) / 6;
    for (let k = 0; k < 3; k += 1) { const name = [tri[k]!, tri[(k + 1) % 3]!].sort((x, y) => x - y).join(); edges.set(name, (edges.get(name) || 0) + 1); }
  }
  assert.ok(volume > 0.5 && volume < 0.9, `volume ${volume}`);
  const open = [...edges.values()].filter((v) => v !== 2).length;
  assert.ok(open < edges.size * 0.01, `${open} of ${edges.size} edges are not shared by two faces`);
});
