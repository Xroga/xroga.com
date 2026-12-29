/**
 * Work on any 3D model: open it whatever its format, round it off, smooth it and give it texture coordinates.
 * Xroga's own code. subdivide follows the Loop scheme as written in the PMP Library (MIT); smooth is Taubin's two-step;
 * opening other formats uses Assimp (BSD) as compiled by the assimpjs package, fetched only when asked.
 */

const ASSIMP = 'https://cdn.jsdelivr.net/npm/assimpjs@0.0.10/dist/';

/**
 * Any model file as .glb bytes: const glb = await importModel([{ name: 'chair.obj', bytes }, { name: 'chair.mtl', bytes }]);
 * then new GLTFLoader().parseAsync(glb.buffer, ''). Reads 3DS, 3MF, BLEND (old), COLLADA, DXF, FBX, IFC, LWO, OBJ, PLY,
 * STEP (IFC), STL, X, glTF and more. Give a model's companion files with it.
 */
async function importModel(files, { engine } = {}) {
  let assimp = engine;
  if (!assimp) {
    if (!globalThis.assimpjs) await new Promise((done, fail) => { const tag = document.createElement('script'); tag.src = `${ASSIMP}assimpjs.js`; tag.onload = done; tag.onerror = () => fail(new Error('The model reader could not be fetched')); document.head.append(tag); });
    assimp = await globalThis.assimpjs({ locateFile: (name) => ASSIMP + name });
  }
  const list = new assimp.FileList();
  for (const file of files) list.AddFile(file.name, new Uint8Array(file.bytes.buffer || file.bytes));
  const out = assimp.ConvertFileList(list, 'glb2');
  if (!out.IsSuccess() || !out.FileCount()) throw new Error(`This model could not be read (${out.GetErrorCode()})`);
  return new Uint8Array(out.GetFile(0).GetContent());
}

/* A mesh with shared corners: corners in the same place become one, so edges are found. */
function welded(geometry) {
  const pos = geometry.attributes.position, index = geometry.index, seen = new Map(), points = [], faces = [];
  const corner = (i) => {
    const key = `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
    let at = seen.get(key);
    if (at === undefined) { at = points.length; points.push([pos.getX(i), pos.getY(i), pos.getZ(i)]); seen.set(key, at); }
    return at;
  };
  const many = index ? index.count : pos.count;
  for (let i = 0; i + 2 < many; i += 3) { const f = [0, 1, 2].map((k) => corner(index ? index.getX(i + k) : i + k)); if (f[0] !== f[1] && f[1] !== f[2] && f[0] !== f[2]) faces.push(f); }
  return { points, faces };
}
function links({ points, faces }) {
  const near = points.map(() => new Set()), edges = new Map();
  faces.forEach((f) => f.forEach((a, k) => {
    const b = f[(k + 1) % 3], key = a < b ? `${a}-${b}` : `${b}-${a}`;
    near[a].add(b); near[b].add(a);
    const edge = edges.get(key) || { a, b, across: [] }; edge.across.push(f[(k + 2) % 3]); edges.set(key, edge);
  }));
  const rim = points.map(() => []);
  for (const e of edges.values()) if (e.across.length === 1) { rim[e.a].push(e.b); rim[e.b].push(e.a); }
  return { near, edges, rim };
}
const mix = (list) => list.reduce((sum, [p, w]) => [sum[0] + p[0] * w, sum[1] + p[1] * w, sum[2] + p[2] * w], [0, 0, 0]);
function built(THREE, { points, faces }) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
  geometry.setIndex(faces.flat()); geometry.computeVertexNormals();
  return geometry;
}

/** A rounder mesh with four times the faces each step (Loop's scheme): subdivide(THREE, geometry, 2). Open edges keep their line. */
function subdivide(THREE, geometry, steps = 1) {
  let mesh = welded(geometry);
  for (let step = 0; step < steps && mesh.faces.length < 200000; step += 1) {
    const { near, edges, rim } = links(mesh), { points, faces } = mesh;
    const moved = points.map((p, v) => {
      if (rim[v].length >= 2) return mix([[p, 0.75], [points[rim[v][0]], 0.125], [points[rim[v][1]], 0.125]]);
      const n = near[v].size; if (n < 3) return p;
      const b = (0.625 - (0.375 + 0.25 * Math.cos((2 * Math.PI) / n)) ** 2) / n;
      return mix([[p, 1 - n * b], ...[...near[v]].map((o) => [points[o], b])]);
    });
    const middle = new Map();
    for (const [key, e] of edges) {
      middle.set(key, moved.length);
      moved.push(e.across.length === 2 ? mix([[points[e.a], 0.375], [points[e.b], 0.375], [points[e.across[0]], 0.125], [points[e.across[1]], 0.125]]) : mix([[points[e.a], 0.5], [points[e.b], 0.5]]));
    }
    const at = (a, b) => middle.get(a < b ? `${a}-${b}` : `${b}-${a}`);
    mesh = { points: moved, faces: faces.flatMap(([a, b, c]) => { const ab = at(a, b), bc = at(b, c), ca = at(c, a); return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]; }) };
  }
  return built(THREE, mesh);
}

/** Takes the lumps out without shrinking the thing: smooth(THREE, geometry, { steps: 8 }). */
function smooth(THREE, geometry, { steps = 8, pull = 0.5, push = -0.53 } = {}) {
  const mesh = welded(geometry), { near, rim } = links(mesh);
  let points = mesh.points;
  for (let i = 0; i < steps * 2; i += 1) {
    const by = i % 2 ? push : pull;
    points = points.map((p, v) => {
      const around = rim[v].length ? rim[v] : [...near[v]];
      if (!around.length) return p;
      const mean = mix(around.map((o) => [points[o], 1 / around.length]));
      return [p[0] + (mean[0] - p[0]) * by, p[1] + (mean[1] - p[1]) * by, p[2] + (mean[2] - p[2]) * by];
    });
  }
  return built(THREE, { points, faces: mesh.faces });
}

/** Texture coordinates for a model that has none, each face laid flat from the side it faces: boxUV(THREE, geometry, 1). */
function boxUV(THREE, geometry, size = 1) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry.clone(), pos = flat.attributes.position, uv = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i + 2 < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    const n = b.clone().sub(a).cross(c.clone().sub(a)), big = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)], side = big.indexOf(Math.max(...big));
    for (const p of [a, b, c]) uv.push((side === 0 ? p.z : p.x) / size, (side === 1 ? p.z : p.y) / size);
  }
  flat.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  flat.computeVertexNormals();
  return flat;
}

export { boxUV, importModel, smooth, subdivide };
