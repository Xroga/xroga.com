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

/* Which parts of a picture are the thing in it: what is not see-through, or else what differs from the plain ground
 * round the edge. A picture with no plain ground is all of it. */
function pictureMask(data, width, height, near = 34) {
  const size = width * height, mask = new Uint8Array(size).fill(1);
  let clear = 0;
  for (let i = 0; i < size; i += 1) if (data[i * 4 + 3] < 128) { mask[i] = 0; clear += 1; }
  if (clear > size * 0.02) return { mask, cut: true };
  const ground = new Uint8Array(size), queue = [], like = (a, b) => Math.hypot(data[a * 4] - data[b * 4], data[a * 4 + 1] - data[b * 4 + 1], data[a * 4 + 2] - data[b * 4 + 2]) < near;
  const corner = [0, width - 1, size - width, size - 1];
  if (corner.filter((c) => like(c, 0)).length < 3) return { mask, cut: false };
  for (let x = 0; x < width; x += 1) queue.push(x, size - width + x);
  for (let y = 0; y < height; y += 1) queue.push(y * width, y * width + width - 1);
  for (const at of queue) if (like(at, 0)) ground[at] = 1;
  for (let head = 0; head < queue.length; head += 1) {
    const at = queue[head]; if (!ground[at]) continue;
    const x = at % width;
    for (const next of [x && at - 1, x < width - 1 && at + 1, at - width, at + width]) {
      if (next === 0 || next === false || next < 0 || next >= size || ground[next] || !like(next, at) || !like(next, 0)) continue;
      ground[next] = 1; queue.push(next);
    }
  }
  const taken = ground.reduce((sum, v) => sum + v, 0);
  if (taken < size * 0.05 || taken > size * 0.97) return { mask, cut: false };
  for (let i = 0; i < size; i += 1) mask[i] = ground[i] ? 0 : 1;
  return { mask, cut: true };
}

/* How far each point of a cut-out bulges: round like a limb where it is narrow, full where it is wide. */
function pictureBulge(mask, width, height) {
  const far = new Float32Array(width * height).map((_, i) => (mask[i] ? 1e9 : 0));
  const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= height ? 0 : far[y * width + x]);
  const ease = (x, y, dx, dy) => Math.min(at(x, y), at(x + dx, y) + 1, at(x, y + dy) + 1, at(x + dx, y + dy) + 1.414, at(x - dx, y + dy) + 1.414);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) if (mask[y * width + x]) far[y * width + x] = ease(x, y, -1, -1);
  for (let y = height - 1; y >= 0; y -= 1) for (let x = width - 1; x >= 0; x -= 1) if (mask[y * width + x]) far[y * width + x] = ease(x, y, 1, 1);
  const most = far.reduce((a, b) => Math.max(a, b), 0) || 1;
  // The outermost points are the seam where front and back meet; the creases a distance leaves are eased away.
  const round = far.map((d) => Math.sqrt(Math.max(0, (d - 1) * (2 * most - d - 1))));
  for (let pass = 0; pass < 8; pass += 1) for (let y = 1; y < height - 1; y += 1) for (let x = 1; x < width - 1; x += 1) {
    const i = y * width + x; if (far[i] > 1) round[i] = (round[i] * 2 + round[i - 1] + round[i + 1] + round[i - width] + round[i + width]) / 6;
  }
  return round;
}

/**
 * A 3D model from one picture: const thing = await modelFromPicture(THREE, imageOrUrl, { high: 2, onProgress }). A thing on
 * a plain or see-through ground comes out as a closed, rounded figure seen from both sides; a whole scene comes out as a
 * relief. How near each part is comes from Depth Anything V2 Small (Apache 2.0) run in the browser, fetched only when
 * asked (about 30 MB); depth: false leaves it out. It is what one view can give: the back is the front turned round, so
 * it is for props, emblems, characters seen from the front, terrain and backdrops, not for a model to walk all round.
 */
async function modelFromPicture(THREE, picture, { high = 2, detail = 220, thickness = 1, depth = true, estimator, onProgress, make = (w, h) => Object.assign(globalThis.document.createElement('canvas'), { width: w, height: h }) } = {}) {
  let image = picture;
  if (typeof picture === 'string') { image = new globalThis.Image(); image.crossOrigin = 'anonymous'; image.src = picture; await image.decode(); }
  const wide = image.naturalWidth || image.videoWidth || image.width, tall = image.naturalHeight || image.videoHeight || image.height;
  const scale = Math.min(1, detail / Math.max(wide, tall)), width = Math.max(2, Math.round(wide * scale)), height = Math.max(2, Math.round(tall * scale));
  const small = make(width, height), g = small.getContext('2d', { willReadFrequently: true }); g.drawImage(image, 0, 0, width, height);
  const { mask, cut } = pictureMask(g.getImageData(0, 0, width, height).data, width, height);
  let near;
  if (depth) {
    onProgress?.('measuring depth');
    const read = estimator || await import(/* @vite-ignore */ /* webpackIgnore: true */ 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1/+esm').then(({ pipeline }) => pipeline('depth-estimation', 'onnx-community/depth-anything-v2-small', { dtype: 'q8' }));
    const full = make(wide, tall); full.getContext('2d').drawImage(image, 0, 0, wide, tall);
    const { depth: map } = await read(full.toDataURL('image/png'));
    near = new Float32Array(width * height);
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) near[y * width + x] = map.data[(Math.floor((y / height) * map.height) * map.width + Math.floor((x / width) * map.width)) * (map.channels || 1)] / 255;
  }
  const bulge = cut ? pictureBulge(mask, width, height) : null, one = high / height, place = [], uv = [], index = [];
  let low = 1; if (near) for (let i = 0; i < near.length; i += 1) if (mask[i]) low = Math.min(low, near[i]);
  const front = (i) => (bulge ? bulge[i] * one * 0.55 * thickness + (near ? (near[i] - low) * high * 0.12 * Math.min(1, bulge[i] / 6) : 0) : near ? (near[i] - low) * high * 0.35 * thickness : 0);
  for (const side of bulge ? [1, -1] : [1]) {
    const first = place.length / 3;
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      place.push((x - (width - 1) / 2) * one, (height - 1 - y) * one, side * front(i));
      // At the rim the colour is taken from a little way in, so the plain ground never shows along the seam.
      let from = i;
      if (bulge && mask[i]) for (let step = 0; step < 3; step += 1) {
        const fx = from % width, fy = Math.floor(from / width);
        from = [fx > 0 ? from - 1 : from, fx < width - 1 ? from + 1 : from, fy > 0 ? from - width : from, fy < height - 1 ? from + width : from].reduce((best, next) => (bulge[next] > bulge[best] ? next : best), from);
        if (bulge[from] > 6) break;
      }
      const inward = bulge && mask[i] && bulge[i] < 6 ? from : i;
      uv.push((inward % width) / (width - 1), 1 - Math.floor(inward / width) / (height - 1));
    }
    for (let y = 0; y < height - 1; y += 1) for (let x = 0; x < width - 1; x += 1) {
      const a = first + y * width + x, b = a + 1, c = a + width, d = c + 1;
      for (const three of [[a, c, b], [b, c, d]]) if (three.every((v) => mask[v - first])) index.push(...(side > 0 ? three : [three[0], three[2], three[1]]));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(place, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index); geometry.computeVertexNormals();
  const skin = make(wide, tall); skin.getContext('2d').drawImage(image, 0, 0, wide, tall);
  const texture = new THREE.CanvasTexture(skin); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: texture, roughness: 0.75, side: THREE.DoubleSide }));
  mesh.castShadow = mesh.receiveShadow = true; mesh.userData.cutOut = cut;
  return mesh;
}

/**
 * One solid cut from, joined to or crossed with another: const wall = await combine(THREE, wallMesh, 'subtract',
 * doorMesh). how is 'add', 'subtract' or 'intersect'; both must be closed meshes and are taken where they stand.
 */
async function combine(THREE, a, how, b, { library } = {}) {
  const kinds = { add: 'ADDITION', subtract: 'SUBTRACTION', intersect: 'INTERSECTION' };
  if (!kinds[how]) throw new Error("combine() joins with 'add', 'subtract' or 'intersect', not " + how);
  const made = library || await import(/* @vite-ignore */ /* webpackIgnore: true */ `https://esm.sh/three-bvh-csg@0.0.17?deps=three@0.${THREE.REVISION.replace(/\D.*$/, '')}.0,three-mesh-bvh@0.7.8`);
  const [one, two] = [a, b].map((mesh) => { mesh.updateMatrixWorld(true); const brush = new made.Brush(mesh.geometry.clone().applyMatrix4(mesh.matrixWorld), mesh.material); brush.updateMatrixWorld(); return brush; });
  const result = new made.Evaluator().evaluate(one, two, made[kinds[how]]);
  result.castShadow = result.receiveShadow = true;
  return result;
}

export { boxUV, importModel, smooth, subdivide, modelFromPicture, combine };
