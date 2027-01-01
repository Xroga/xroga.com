/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { XROGA_GEOLOGY } from './helpersGeology';

// three.js is the game's, not the repository's: this stands in for the few parts the rock library touches.
class Vec { x = 0; y = 0; z = 0; constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); } set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; return this; } setScalar(v: number) { return this.set(v, v, v); } }
class Node3 { children: any[] = []; position = new Vec(); rotation = new Vec(); scale = new Vec(1, 1, 1); matrix = {}; userData = {}; add(child: any) { this.children.push(child); return this; } addLevel(child: any) { return this.add(child); } updateMatrix() {} traverse(visit: (o: any) => void) { visit(this); this.children.forEach((c) => c.traverse(visit)); } }
class Geometry {
  attributes: Record<string, any> = {}; boundingBox: any;
  setAttribute(name: string, value: any) { this.attributes[name] = value; } setIndex() {} computeBoundingSphere() {} dispose() {}
  computeBoundingBox() { const a = this.attributes.position.array; const min = new Vec(Infinity, Infinity, Infinity), max = new Vec(-Infinity, -Infinity, -Infinity);
    for (let i = 0; i < a.length; i += 3) { min.set(Math.min(min.x, a[i]), Math.min(min.y, a[i + 1]), Math.min(min.z, a[i + 2])); max.set(Math.max(max.x, a[i]), Math.max(max.y, a[i + 1]), Math.max(max.z, a[i + 2])); }
    this.boundingBox = { min, max, getCenter: (out: Vec) => out.set((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2) }; }
  translate() {}
}
class Mesh extends Node3 { constructor(public geometry?: any, public material?: any) { super(); } }
class Instanced extends Mesh { setMatrixAt() {} computeBoundingSphere() {} }
const THREE: any = {
  Vector3: Vec, Object3D: Node3, Group: Node3, LOD: Node3, Mesh, InstancedMesh: Instanced, BufferGeometry: Geometry,
  BufferAttribute: class { constructor(public array: any, public itemSize: number) {} },
  MeshStandardMaterial: class { constructor(o: object) { Object.assign(this, o); } },
  DataTexture: class {}, RGBAFormat: 1, RedFormat: 2, RepeatWrapping: 3, LinearMipmapLinearFilter: 4, LinearFilter: 5, DoubleSide: 6,
};

const { body, names } = XROGA_GEOLOGY;

test('the rock library is plain script that defines the kit and keeps its licence', () => {
  assert.deepEqual(names, ['geologyKit']);
  assert.equal(typeof new Function(body + '\nreturn geologyKit;')(), 'function');
  assert.match(body, /MIT License[\s\S]*function geologyLibrary/);
  assert.doesNotMatch(body, /import\.meta|\bfetch\(|XMLHttpRequest|\beval\(/);
});

test('a formation stands on the ground, turns with its heading and keeps a player out of its stone', () => {
  const geologyKit = new Function(body + '\nreturn geologyKit;')() as (three: unknown, options: unknown) => any;
  const rock = geologyKit(THREE, { ground: () => 3 }).create('mesa', { at: { x: 40, z: -20 }, heading: 1, seed: 5 });
  assert.equal(rock.form, 'mesa');
  assert.equal(rock.object.position.y, 3);
  assert.ok(rock.peak.y > 5);
  assert.ok(rock.blocked(40, -20, 0.4));
  assert.ok(!rock.blocked(100, 100, 0.4));
});

test('loose stones are strewn as asked, the same for the same seed', () => {
  const geologyKit = new Function(body + '\nreturn geologyKit;')() as (three: unknown, options: unknown) => any;
  const kit = geologyKit(THREE, {});
  const first = kit.stones({ count: 20, radius: 10, seed: 9 });
  assert.equal(first.positions.length, 20);
  assert.deepEqual(first.positions, kit.stones({ count: 20, radius: 10, seed: 9 }).positions);
});
