import test from 'node:test';
import assert from 'node:assert/strict';
import { HELPERS, withHelpers } from './helpers';
import { needsEngineFrame } from '../isolatedPreview';
import { CAD_ENGINE, CAD_ENGINE_HASH } from './helpersCad';

/** An engine that keeps the calls made to it, so the helper is tested without a download. */
function standIn(answer: string | Uint8Array, failed = false) {
  const memory = new WebAssembly.Memory({ initial: 4 });
  const sent: string[] = [];
  let next = 16, at = 0, length = 0;
  const reply = (value: string | Uint8Array) => {
    const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
    at = 100_000; length = bytes.length;
    new Uint8Array(memory.buffer, at, length).set(bytes);
  };
  const read = (p: number, l: number) => new TextDecoder().decode(new Uint8Array(memory.buffer, p, l));
  return {
    sent,
    exports: {
      memory,
      sculta_alloc: (n: number) => { const p = next; next += n; return p; },
      sculta_dealloc: () => {},
      sculta_session_new: () => 1,
      sculta_session_eval: (_id: number, p: number, l: number) => { sent.push(read(p, l)); reply(answer); },
      sculta_session_export_scene_format: (_id: number, p: number, l: number) => { sent.push(read(p, l)); failed = false; reply(new Uint8Array([1, 2, 3])); },
      sculta_result_ptr: () => at,
      sculta_result_len: () => length,
      sculta_result_is_err: () => (failed ? 1 : 0),
    },
  };
}

async function buildModelWith(engine: ReturnType<typeof standIn>, asked: unknown[]) {
  const wasm = { compile: async () => ({}), instantiate: async () => ({ exports: engine.exports }) };
  const fetch = async (...args: unknown[]) => { asked.push(args); return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) }; };
  return new Function('fetch', 'WebAssembly', HELPERS['xroga-cad']!.body + 'return buildModel;')(fetch, wasm) as
    (script: string) => Promise<{ parts: Array<{ name: string; triangles: number }>; file(kind?: string): Uint8Array }>;
}

test('a build that imports xroga-cad is given the file, and runs where engines may load', () => {
  const files = withHelpers({ 'main.js': "import { buildModel } from './xroga-cad.js';\nbuildModel('a = box(1,1,1)');" });
  assert.match(files['xroga-cad.js']!, /export \{ buildModel \};/);
  assert.ok(needsEngineFrame(files['xroga-cad.js']!));
  assert.equal(withHelpers({ 'main.js': "import x from './xroga-model-chair.js';" })['xroga-cad.js'], undefined);
});

test('the engine is one pinned version, checked before it runs', async () => {
  const asked: unknown[] = [];
  const build = await buildModelWith(standIn(JSON.stringify({ parts: { seat: { tris: 12, watertight: true } } })), asked);
  const model = await build('seat = box(1,1,1)');
  await build('seat = box(1,1,1)');
  assert.deepEqual(asked, [[CAD_ENGINE, { integrity: CAD_ENGINE_HASH }]]);
  assert.match(CAD_ENGINE, /sculta-3d@\d+\.\d+\.\d+\//);
  assert.deepEqual(model.parts, [{ name: 'seat', triangles: 12, watertight: true }]);
  assert.deepEqual([...model.file('stl')], [1, 2, 3]);
});

test('the object to show is measured in the script\u2019s own units', async () => {
  const build = await buildModelWith(standIn(JSON.stringify({ parts: {} })), []);
  const scaled: number[] = [];
  const scene = { scale: { setScalar: (k: number) => scaled.push(k) }, updateMatrixWorld: () => {}, traverse: () => {} };
  const loader = { parse: (_b: ArrayBuffer, _path: string, done: (gltf: unknown) => void) => done({ scene }) };
  for (const script of ['units("mm")\nbox(1,1,1)', 'box(1,1,1)']) await ((await build(script)) as unknown as { object(l: unknown): Promise<unknown> }).object(loader);
  assert.deepEqual(scaled, [1000, 1]);
});

test('a script the engine refuses fails with its own message, so it can be mended', async () => {
  const build = await buildModelWith(standIn('line 3: bevel(): edge selector matched 0 edges', true), []);
  await assert.rejects(build('x'), /3D script: line 3: bevel\(\): edge selector matched 0 edges/);
});
