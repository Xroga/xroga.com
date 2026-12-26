/**
 * xroga-cad, written into a build when it imports it (see helpers.ts). A short script of shapes and operations becomes
 * a real 3D model in the page, on the visitor's own device. The loader is Xroga's own code. The modelling engine is
 * Sculta (GPL-3.0): the page downloads it from its npm package at a pinned version and checks it before running it,
 * so Xroga neither ships nor hosts it. The engine imports nothing from the page: it can read and write only its own memory.
 */
export const CAD_ENGINE = 'https://cdn.jsdelivr.net/npm/sculta-3d@0.5.1/wasm/sculta.wasm';
export const CAD_ENGINE_HASH = 'sha256-E5K6D1yoD45kCf1WJNZWdnqKk/9AW+Xfysw3FSkplBY=';

const CAD = String.raw`
// Modelling engine: Sculta, GPL-3.0, source https://github.com/wrong-nebula/sculta/tree/v0.5.1
let cadEngine;
function loadCadEngine() {
  if (!cadEngine) cadEngine = fetch('${CAD_ENGINE}', { integrity: '${CAD_ENGINE_HASH}' })
    .then((r) => { if (!r.ok) throw new Error('The 3D engine could not be downloaded (' + r.status + ').'); return r.arrayBuffer(); })
    .then((bytes) => WebAssembly.compile(bytes))
    .catch((error) => { cadEngine = undefined; throw error; });
  return cadEngine;
}

// Gives { parts, warnings, object(loader), file(kind), save(name, kind) }; kind is glb, stl, obj, step or 3mf.
// object(new GLTFLoader()) is the model as a three.js object measured in the script's own units, Y up.
// The files keep what each format expects: glb is in metres.
async function buildModel(script) {
  const x = (await WebAssembly.instantiate(await loadCadEngine(), {})).exports;
  const encoder = new TextEncoder(), decoder = new TextDecoder();
  const send = (text, call) => {
    const bytes = encoder.encode(text), at = x.sculta_alloc(bytes.length) >>> 0;
    new Uint8Array(x.memory.buffer, at, bytes.length).set(bytes);
    try { call(at, bytes.length); } finally { x.sculta_dealloc(at, bytes.length); }
  };
  const answer = () => {
    const bytes = new Uint8Array(x.memory.buffer, x.sculta_result_ptr() >>> 0, x.sculta_result_len() >>> 0).slice();
    if (x.sculta_result_is_err()) throw new Error('3D script: ' + decoder.decode(bytes));
    return bytes;
  };
  const session = x.sculta_session_new();
  send(String(script), (at, length) => x.sculta_session_eval(session, at, length, 0, 0));
  const seen = JSON.parse(decoder.decode(answer()));
  const file = (kind = 'glb') => {
    send(kind, (at, length) => x.sculta_session_export_scene_format(session, at, length));
    return answer();
  };
  const unit = /^\s*units\(\s*["'](cm|mm|um|in|ft)["']/m.exec(String(script));
  const perMetre = unit ? { cm: 100, mm: 1000, um: 1000000, in: 1000 / 25.4, ft: 1000 / 304.8 }[unit[1]] : 1;
  const object = async (loader) => {
    const gltf = await new Promise((done, fail) => loader.parse(file('glb').buffer, '', done, fail));
    // The file bakes each part's place into its points, so turning a part would swing it round the
    // model's origin. Give every part its own centre instead.
    gltf.scene.traverse((part) => {
      const shape = part.geometry;
      if (!shape) return;
      shape.computeBoundingBox();
      const middle = shape.boundingBox.min.clone().add(shape.boundingBox.max).multiplyScalar(0.5);
      shape.translate(-middle.x, -middle.y, -middle.z);
      part.position.add(middle.multiply(part.scale).applyQuaternion(part.quaternion));
    });
    gltf.scene.scale.setScalar(perMetre);
    gltf.scene.updateMatrixWorld(true);
    return gltf.scene;
  };
  const save = (name = 'model', kind = 'glb') => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([file(kind)]));
    link.download = name + '.' + kind;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  };
  const parts = Object.entries(seen.parts || {}).map(([name, part]) => ({ name, triangles: part.tris, watertight: part.watertight }));
  return { parts, warnings: seen.warnings || [], object, file, save };
}
`;

export const XROGA_CAD = { body: CAD, names: ['buildModel'], global: 'xrogaCad' } as const;
