/**
 * A person shaped from measurements: MakeHuman's base body, shape files, skeleton, skin weights and eyes (all CC0),
 * read by Xroga's own loader. Hair, clothing, skin colouring and expressions are Xroga's own.
 *
 * const p = await sculptedPerson(THREE, { gender: 0, age: 27, face: { 'nose/nose-scale-horiz': -0.6 },
 *   hair: { style: 'long', colour: '#8a2a14' }, clothes: { top: { colour: '#223355' } } });
 * scene.add(p.object); p.express('smile'); each frame p.update(dt).
 */
const SCULPT_URL = 'https://raw.githubusercontent.com/makehumancommunity/makehuman/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data/';
const sculptKept = new Map();

function sculptFile(base, path) {
  const url = base + path;
  if (!sculptKept.has(url)) sculptKept.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error(r.status + ' ' + url); return r.text(); }).catch((e) => { sculptKept.delete(url); throw e; }));
  return sculptKept.get(url);
}

function parseSculptObj(text) {
  const v = [], uv = [], faces = []; let group = '';
  for (const line of text.split('\n')) {
    const p = line.trim().split(/\s+/);
    if (p[0] === 'v') v.push(+p[1], +p[2], +p[3]);
    else if (p[0] === 'vt') uv.push(+p[1], +p[2]);
    else if (p[0] === 'g') group = p[1];
    else if (p[0] === 'f') faces.push({ group, corners: p.slice(1).map((c) => { const [a, b] = c.split('/'); return [Number(a) - 1, b ? Number(b) - 1 : -1]; }) });
  }
  return { v, uv, faces };
}

function parseSculptTarget(text) {
  const out = [];
  for (const line of text.split('\n')) { if (line[0] === '#') continue; const p = line.trim().split(/\s+/); if (p.length === 4) out.push([+p[0], +p[1], +p[2], +p[3]]); }
  return out;
}

/** The shape files to add and how much of each, for a sex, an age in years, muscle, weight and origins. */
function sculptMix({ gender = 0.5, age = 28, muscle = 0.5, weight = 0.5, ethnicity } = {}) {
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const split = (value, stops) => {
    if (value <= stops[0][1]) return [[stops[0][0], 1]];
    for (let i = 1; i < stops.length; i += 1) if (value <= stops[i][1]) { const t = (value - stops[i - 1][1]) / (stops[i][1] - stops[i - 1][1]); return [[stops[i - 1][0], 1 - t], [stops[i][0], t]].filter((x) => x[1] > 0); }
    return [[stops[stops.length - 1][0], 1]];
  };
  const sexes = [['female', 1 - clamp(gender)], ['male', clamp(gender)]].filter((x) => x[1] > 0);
  const ages = split(age, [['baby', 1], ['child', 11], ['young', 25], ['old', 90]]);
  const origins = Object.entries(ethnicity || { african: 1, asian: 1, caucasian: 1 }).filter((x) => x[1] > 0);
  const total = origins.reduce((s, x) => s + x[1], 0) || 1;
  const mix = [];
  for (const [sex, s] of sexes) for (const [years, a] of ages) {
    for (const [origin, o] of origins) mix.push([`targets/macrodetails/${origin}-${sex}-${years}.target`, s * a * (o / total)]);
    for (const [m, mw] of split(clamp(muscle), [['minmuscle', 0], ['averagemuscle', 0.5], ['maxmuscle', 1]])) for (const [w, ww] of split(clamp(weight), [['minweight', 0], ['averageweight', 0.5], ['maxweight', 1]])) {
      mix.push([`targets/macrodetails/universal-${sex}-${years}-${m}-${w}.target`, s * a * mw * ww]);
    }
  }
  return mix;
}

/* One face measurement, by whichever names its files go under. */
async function sculptFeature(base, key, value) {
  const [folder, name] = key.split('/'), way = value > 0 ? 'incr' : 'decr';
  const tries = [[`${name}-${way}`], [`l-${name}-${way}`, `r-${name}-${way}`], value > 0 ? [name] : [], value > 0 ? [`l-${name}`, `r-${name}`] : []];
  for (const files of tries) {
    if (!files.length) continue;
    const got = await Promise.all(files.map((f) => sculptFile(base, `targets/${folder}/${f}.target`).catch(() => null)));
    if (got.every(Boolean)) return got.flatMap((t) => parseSculptTarget(t).map(([i, x, y, z]) => [i, x * Math.abs(value), y * Math.abs(value), z * Math.abs(value)]));
  }
  return [];
}

const SCULPT_FACES = {
  neutral: {},
  smile: { 'mouth-corner-puller': 1, 'mouth-elevation': 0.3, 'eye-left-slit': 0.25, 'eye-right-slit': 0.25 },
  sad: { 'mouth-depression': 1, 'eyebrows-left-inner-up': 0.9, 'eyebrows-right-inner-up': 0.9 },
  angry: { 'eyebrows-left-down': 1, 'eyebrows-right-down': 1, 'mouth-compression': 0.8, 'nose-compression': 0.5 },
  surprised: { 'eye-left-opened-up': 1, 'eye-right-opened-up': 1, 'eyebrows-left-up': 1, 'eyebrows-right-up': 1, 'mouth-open': 0.6 },
  afraid: { 'eye-left-opened-up': 0.8, 'eye-right-opened-up': 0.8, 'eyebrows-left-inner-up': 1, 'eyebrows-right-inner-up': 1, 'mouth-part-later': 0.8 },
  talk: { 'mouth-open': 0.45, 'mouth-parling': 0.5 },
};
const SCULPT_UNITS = ['mouth-open', 'mouth-corner-puller', 'mouth-depression', 'mouth-elevation', 'mouth-compression', 'mouth-pursing', 'mouth-part-later', 'mouth-parling', 'nose-compression', 'eye-left-closure', 'eye-right-closure', 'eye-left-slit', 'eye-right-slit', 'eye-left-opened-up', 'eye-right-opened-up', 'eyebrows-left-inner-up', 'eyebrows-right-inner-up', 'eyebrows-left-up', 'eyebrows-right-up', 'eyebrows-left-down', 'eyebrows-right-down'];

// The skeleton's bones under the names the movement transfer knows them by.
const SCULPT_BONES = { root: 'pelvis', spine05: 'spine_01', spine03: 'spine_02', spine01: 'spine_03', neck01: 'neck_01' };
function sculptBoneName(raw) {
  const [name, side] = raw.split('.');
  const s = side ? '_' + side.toLowerCase() : '';
  const known = { upperarm01: 'upperarm', lowerarm01: 'lowerarm', wrist: 'hand', upperleg01: 'thigh', lowerleg01: 'calf', clavicle: 'clavicle', foot: 'foot' }[name];
  if (known) return known + s;
  const finger = /^finger([1-5])-([123])$/.exec(name);
  if (finger) return ['thumb', 'index', 'middle', 'ring', 'pinky'][finger[1] - 1] + '_0' + finger[2] + s;
  return (SCULPT_BONES[name] || name) + s;
}

/* A small repeating skin grain, so light breaks up as it does on skin. */
function sculptGrain(THREE, size = 256) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  const g = canvas.getContext('2d'), img = g.createImageData(size, size);
  let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < img.data.length; i += 4) { const v = 128 + (random() - 0.5) * 90; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
  g.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(canvas); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(40, 40);
  return map;
}

/* Ribbons along guide curves that fall under their own weight and lie round the head instead of through it. */
function sculptHair(THREE, roots, head, { style = 'long', colour = '#2b1a10', length, count = 11000, curl = 0, width = 1 } = {}) {
  const reach = length ?? ({ buzz: 0.008, short: 0.05, bob: 0.17, long: 0.38, ponytail: 0.34, curly: 0.14, mohawk: 0.09 }[style] ?? 0.2);
  if (style === 'curly' && !curl) curl = 0.012;
  const steps = style === 'buzz' ? 2 : 14, position = [], normal = [], tint = [], index = [];
  const base = new THREE.Color(colour), point = new THREE.Vector3(), way = new THREE.Vector3(), out = new THREE.Vector3(), side = new THREE.Vector3(), from = new THREE.Vector3();
  let seed = 11; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const { centre, radius, faceY } = head;
  for (let n = 0; n < count; n += 1) {
    const root = roots(random);
    if (style === 'mohawk' && Math.abs(root.point.x - centre.x) > radius.x * 0.22) continue;
    point.copy(root.point);
    way.copy(root.normal);
    // Combed back and away from the face, parted down the middle.
    way.z -= 0.7; way.x += (root.point.x >= centre.x ? 0.3 : -0.3) * (0.3 + random()) * (style === 'mohawk' || style === 'buzz' ? 0 : 1); way.y += style === 'mohawk' ? 0.5 : 0.1;
    way.normalize();
    const long = reach * (0.75 + random() * 0.4), step = long / steps, shade = 0.7 + random() * 0.55, phase = random() * 6.28, lift = 1 + random() * 0.05;
    const wide = (0.00045 + random() * 0.0003) * width, first = position.length / 3;
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      if (i) {
        from.copy(point);
        way.y -= (style === 'mohawk' ? 0.1 : style === 'short' ? 0.26 : 0.34) * (1 + t);
        if (style === 'ponytail') {
          // Drawn to a tie behind the head, then hanging from it.
          out.set(centre.x, centre.y + radius.y * 0.15, centre.z - radius.z * 1.25).sub(point);
          if (t < 0.45) way.addScaledVector(out.normalize(), 1.6);
        }
        way.normalize();
        point.addScaledVector(way, step);
        if (curl) { point.x += Math.sin(t * 34 + phase) * curl * 0.45; point.z += Math.cos(t * 34 + phase) * curl * 0.45; }
        // Outside the skull, and never hanging in front of the face.
        out.set((point.x - centre.x) / radius.x, (point.y - centre.y) / radius.y, (point.z - centre.z) / radius.z);
        const d = out.length();
        if (d < lift) { out.multiplyScalar(lift / (d || 1)); point.set(centre.x + out.x * radius.x, centre.y + out.y * radius.y, centre.z + out.z * radius.z); }
        if (point.y < faceY && point.z > centre.z + radius.z * 0.25 && Math.abs(point.x - centre.x) < radius.x * 1.15) point.x += (centre.x + (point.x >= centre.x ? 1 : -1) * radius.x * 1.15 - point.x) * 0.45;
        const sideways = way.x;
        way.subVectors(point, from).normalize();
        // Being moved aside must not send the strand off sideways.
        way.x = sideways * 0.7 + way.x * 0.3;
        way.normalize();
      }
      out.subVectors(point, centre).normalize();
      side.crossVectors(way, out).normalize().multiplyScalar(wide * (1 - t * 0.85));
      const light = shade * (0.72 + t * 0.5);
      for (const s of [-1, 1]) {
        position.push(point.x + side.x * s, point.y + side.y * s, point.z + side.z * s);
        normal.push(out.x, out.y * 0.6 + 0.4, out.z);
        tint.push(base.r * light, base.g * light, base.b * light);
      }
      if (i) { const a = first + (i - 1) * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  shape.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  shape.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  shape.setIndex(index);
  const hair = new THREE.Mesh(shape, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, sheen: 0.4, sheenColor: base.clone().multiplyScalar(2.2), side: THREE.DoubleSide }));
  hair.name = 'hair'; hair.castShadow = true;
  return hair;
}

async function sculptedPerson(THREE, {
  gender = 0.5, age = 28, muscle = 0.5, weight = 0.5, ethnicity, face = {}, height,
  skin, eyes = '#5a3a22', lips, hair = { style: 'short' }, clothes = { top: {}, bottom: {}, shoes: {} }, base = SCULPT_URL,
} = {}) {
  const [objText, rigText, weightText, eyeObj, eyeFit] = await Promise.all(['3dobjs/base.obj', 'rigs/default.mhskel', 'rigs/default_weights.mhw', 'eyes/high-poly/high-poly.obj', 'eyes/high-poly/high-poly.mhclo'].map((f) => sculptFile(base, f)));
  const obj = parseSculptObj(objText), rig = JSON.parse(rigText), heft = JSON.parse(weightText).weights;
  const V = Float32Array.from(obj.v);
  const mix = sculptMix({ gender, age, muscle, weight, ethnicity });
  const shapes = await Promise.all(mix.map(([file]) => sculptFile(base, file).then(parseSculptTarget)));
  shapes.forEach((shape, k) => { for (const [i, x, y, z] of shape) { V[i * 3] += x * mix[k][1]; V[i * 3 + 1] += y * mix[k][1]; V[i * 3 + 2] += z * mix[k][1]; } });
  const features = await Promise.all(Object.entries(face).filter((x) => x[1]).map(([key, value]) => sculptFeature(base, key, value)));
  for (const shape of features) for (const [i, x, y, z] of shape) { V[i * 3] += x; V[i * 3 + 1] += y; V[i * 3 + 2] += z; }

  // Heights in the files are in decimetres, feet below the middle.
  let low = Infinity, high = -Infinity;
  const inGroup = (name) => { const set = new Set(); for (const f of obj.faces) if (f.group === name) for (const [i] of f.corners) set.add(i); return [...set]; };
  const body = inGroup('body');
  for (const i of body) { low = Math.min(low, V[i * 3 + 1]); high = Math.max(high, V[i * 3 + 1]); }
  const scale = height ? height / (high - low) : 0.1;
  const P = new Float32Array(V.length);
  for (let i = 0; i < V.length; i += 3) { P[i] = V[i] * scale; P[i + 1] = (V[i + 1] - low) * scale; P[i + 2] = V[i + 2] * scale; }
  const at = (i) => new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
  const mean = (list) => list.reduce((s, i) => s.add(at(i)), new THREE.Vector3()).divideScalar(list.length || 1);

  // Skeleton, from the joint markers of this very body.
  const names = Object.keys(rig.bones), order = [], seen = new Set();
  const visit = (name) => { if (seen.has(name)) return; const parent = rig.bones[name].parent; if (parent) visit(parent); seen.add(name); order.push(name); };
  names.forEach(visit);
  const bones = {}, heads = {}, list = [], object = new THREE.Group();
  object.name = 'person';
  for (const name of order) {
    const bone = new THREE.Bone(), parent = rig.bones[name].parent;
    bone.name = sculptBoneName(name);
    heads[name] = mean(rig.joints[rig.bones[name].head]);
    bone.position.copy(heads[name]);
    if (parent) { bone.position.sub(heads[parent]); list[order.indexOf(parent)].add(bone); } else object.add(bone);
    list.push(bone); bones[bone.name] = bone;
  }
  const skinOf = new Map();
  for (const [name, pairs] of Object.entries(heft)) { const b = order.indexOf(name); if (b >= 0) for (const [i, w] of pairs) { if (!skinOf.has(i)) skinOf.set(i, []); skinOf.get(i).push([b, w]); } }
  const headBone = order.indexOf('head');
  const four = (i) => { const best = (skinOf.get(i) || [[headBone, 1]]).slice().sort((a, b) => b[1] - a[1]).slice(0, 4), all = best.reduce((s, x) => s + x[1], 0) || 1; return [0, 1, 2, 3].map((k) => [best[k]?.[0] ?? 0, (best[k]?.[1] ?? 0) / all]); };

  // Smooth normals per point of the whole body, so that seams in the texture layout do not show.
  const N = new Float32Array(V.length);
  for (const f of obj.faces) {
    if (f.group.startsWith('joint')) continue;
    const c = f.corners.map(([i]) => at(i)), n = c[1].clone().sub(c[0]).cross(c[c.length - 1].clone().sub(c[0]));
    for (let k = 2; k < c.length - 1; k += 1) n.add(c[k].clone().sub(c[0]).cross(c[k + 1].clone().sub(c[0])));
    for (const [i] of f.corners) { N[i * 3] += n.x; N[i * 3 + 1] += n.y; N[i * 3 + 2] += n.z; }
  }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }

  const skeleton = () => new THREE.Skeleton(list);
  object.updateMatrixWorld(true);
  const normalOf = (i) => new THREE.Vector3(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
  /* A skinned mesh from chosen faces. A corner is a body point, or { a, b, t } part of the way from a to b.
     where(i) may move a point, paint(i) colours it. */
  const build = (faces, material, { where = at, paint, name } = {}) => {
    const position = [], normal = [], uv = [], colour = [], skinIndex = [], skinWeight = [], index = [], source = [], made = new Map();
    for (const f of faces) {
      const corners = f.corners.map(([i, t]) => {
        const cut = typeof i === 'object';
        const key = cut ? i.a + '_' + i.b : i + ':' + t;
        if (!made.has(key)) {
          made.set(key, source.length); source.push(cut ? i : { a: i, b: i, t: 0 });
          const { a, b, t: k } = cut ? i : { a: i, b: i, t: 0 };
          const q = where(a).clone().lerp(where(b), k), n = normalOf(a).lerp(normalOf(b), k).normalize();
          position.push(q.x, q.y, q.z); normal.push(n.x, n.y, n.z);
          const ta = cut ? t[0] : t, tb = cut ? t[1] : t;
          uv.push((obj.uv[ta * 2] ?? 0) * (1 - k) + (obj.uv[tb * 2] ?? 0) * k, (obj.uv[ta * 2 + 1] ?? 0) * (1 - k) + (obj.uv[tb * 2 + 1] ?? 0) * k);
          if (paint) { const c = paint(a).lerp(paint(b), k); colour.push(c.r, c.g, c.b); }
          const sum = new Map();
          for (const [v, share] of [[a, 1 - k], [b, k]]) for (const [bone, w] of four(v)) if (w * share > 0) sum.set(bone, (sum.get(bone) || 0) + w * share);
          const best = [...sum].sort((x, y) => y[1] - x[1]).slice(0, 4), all = best.reduce((m, x) => m + x[1], 0) || 1;
          for (let j = 0; j < 4; j += 1) { skinIndex.push(best[j]?.[0] ?? 0); skinWeight.push((best[j]?.[1] ?? 0) / all); }
        }
        return made.get(key);
      });
      for (let k = 1; k < corners.length - 1; k += 1) index.push(corners[0], corners[k], corners[k + 1]);
    }
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    shape.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    shape.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (paint) shape.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
    shape.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
    shape.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
    shape.setIndex(index);
    const mesh = new THREE.SkinnedMesh(shape, material);
    mesh.name = name || 'body'; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
    object.add(mesh); mesh.updateMatrixWorld(true); mesh.bind(skeleton());
    mesh.userData.source = source;
    return mesh;
  };
  /* The part of the faces where field is positive (side 1) or negative (side -1), cut exactly along the line where it is nought. */
  const cutFaces = (faces, field, side) => faces.map((f) => {
    const out = [];
    for (let c = 0; c < f.corners.length; c += 1) {
      const [i, ti] = f.corners[c], [j, tj] = f.corners[(c + 1) % f.corners.length];
      const u = field(i) * side, v = field(j) * side;
      if (u >= 0) out.push([i, ti]);
      if ((u >= 0) !== (v >= 0)) out.push(i < j ? [{ a: i, b: j, t: u / (u - v) }, [ti, tj]] : [{ a: j, b: i, t: v / (v - u) }, [tj, ti]]);
    }
    return { corners: out };
  }).filter((f) => f.corners.length > 2);

  // Where the face is, from the eyes of this body.
  const leftEye = mean(inGroup('joint-l-eye')), rightEye = mean(inGroup('joint-r-eye'));
  const eyeY = (leftEye.y + rightEye.y) / 2, crown = (high - low) * scale, up = crown - eyeY, apart = Math.abs(leftEye.x - rightEye.x);
  const mouth = mean(inGroup('joint-mouth'));

  const origin = ethnicity || {};
  const tone = new THREE.Color(skin || ((origin.african || 0) > (origin.caucasian || 0) && (origin.african || 0) >= (origin.asian || 0) ? '#8a5a40' : (origin.asian || 0) > (origin.caucasian || 0) ? '#d6a987' : '#d9a58a'));
  const lipTone = lips ? new THREE.Color(lips) : tone.clone().lerp(new THREE.Color('#9a3038'), gender > 0.5 ? 0.35 : 0.55);
  const lipFiles = await Promise.all(['mouth/mouth-upperlip-volume-incr', 'mouth/mouth-lowerlip-volume-incr'].map((f) => sculptFile(base, `targets/${f}.target`).then(parseSculptTarget)));
  const lipPart = new Map();
  for (const shape of lipFiles) { const most = Math.max(...shape.map(([, x, y, z]) => Math.hypot(x, y, z))); for (const [i, x, y, z] of shape) lipPart.set(i, Math.max(lipPart.get(i) || 0, Math.min(1, Math.max(0, (Math.hypot(x, y, z) / most - 0.3) / 0.3)))); }
  const rose = tone.clone().lerp(new THREE.Color('#c4544a'), 0.35);
  const near = (p, x, y, z, r) => Math.max(0, 1 - Math.hypot(p.x - x, p.y - y, p.z - z) / r);
  const strongest = (i) => order[four(i)[0][0]] || '';
  const limb = (name) => /^(upperarm|shoulder01)/.test(name) ? 'upper' : /^lowerarm/.test(name) ? 'fore' : /^(wrist|finger|metacarpal)/.test(name) ? 'hand' : /^(upperleg|pelvis)/.test(name) ? 'thigh' : /^lowerleg/.test(name) ? 'shin' : /^(foot|toe)/.test(name) ? 'foot' : /^(neck|head|jaw|eye|orbicularis|oris|levator|tongue|oculi|special|risorius|temporalis)/.test(name) ? 'head' : 'trunk';
  const skullZ = (mouth.z + heads.neck01.z) / 2;
  const scalp = (p) => {
    const rise = (p.y - eyeY) / up, ahead = (p.z - skullZ) / (leftEye.z - skullZ || 1), out = Math.abs(p.x) / apart;
    if (ahead > 0.3) return rise > 0.5 + out * 0.04;
    if (ahead > -0.2) return rise > (out > 1.05 ? 0.2 : 0.52);
    return rise > -0.45;
  };
  const root = hair && hair.style !== 'none' ? new THREE.Color(hair.colour || '#2b1a10').multiplyScalar(0.75) : null;
  const skinPaint = (i) => {
    const p = at(i), c = tone.clone();
    // Warmth at cheeks, nose, ears and finger ends, as blood shows through skin.
    const warm = Math.max(near(p, leftEye.x * 1.5, eyeY - apart * 0.55, leftEye.z, apart * 0.7), near(p, rightEye.x * 1.5, eyeY - apart * 0.55, rightEye.z, apart * 0.7), near(p, 0, eyeY - apart * 0.55, leftEye.z + apart * 0.4, apart * 0.45));
    c.lerp(rose, warm * 0.55);
    const shadow = Math.max(near(p, leftEye.x, eyeY, leftEye.z, apart * 0.45), near(p, rightEye.x, eyeY, rightEye.z, apart * 0.45));
    c.multiplyScalar(1 - shadow * 0.12);
    c.multiplyScalar(0.96 + ((i * 7919) % 97) / 97 * 0.08);
    const lip = lipPart.get(i) || 0;
    if (lip && Math.abs(p.y - mouth.y) < apart * 0.4) c.lerp(lipTone, lip);
    // The roots show between the hairs, so the scalp takes their colour.
    if (root && p.y > eyeY - up * 0.45 && limb(strongest(i)) === 'head' && scalp(p)) c.lerp(root, hair.style === 'buzz' ? 0.75 : 0.9);
    return c;
  };
  const grain = sculptGrain(THREE);
  const skinMaterial = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.55, bumpMap: grain, bumpScale: 0.35, sheen: 0.25, sheenColor: new THREE.Color('#ff9a80'), clearcoat: 0.06, clearcoatRoughness: 0.5 });

  // Clothing is cut from the body's own surface and stands a little off it, so it bends exactly as the body does.
  const hips = heads.root.y, neckY = heads.neck01.y, elbowX = Math.abs(heads['lowerarm01.L'].x), wristX = Math.abs(heads['wrist.L'].x), armX = Math.abs(heads['upperarm01.L'].x), kneeY = heads['lowerleg01.L'].y, ankleY = heads['foot.L'].y;
  const bodyFaces = obj.faces.filter((f) => f.group === 'body');
  const { top, bottom, shoes } = clothes || {};
  const wear = [];
  if (top) {
    const sleeves = top.sleeves || 'short', reach = sleeves === 'long' ? wristX * 0.97 : sleeves === 'none' ? armX * 1.05 : armX + (elbowX - armX) * 0.75;
    wear.push({ kind: 'top', spec: top, loose: top.loose ?? 0.008, smooth: 18, field: (i) => { const x = Math.abs(P[i * 3]), y = P[i * 3 + 1]; return Math.min(limb(strongest(i)) === 'hand' ? -0.02 : 1, y - hips + (top.hem ?? 0.03), neckY + (top.collar ?? 0) + Math.max(0, x - 0.075) * 0.8 - y, reach - x); } });
  }
  if (bottom) {
    const skirt = bottom.length === 'skirt', end = bottom.length === 'shorts' ? kneeY + 0.09 : skirt ? hips - 0.24 : ankleY + 0.015;
    wear.push({ kind: 'bottom', spec: bottom, loose: bottom.loose ?? 0.011, smooth: 2, field: (i) => { const x = Math.abs(P[i * 3]), y = P[i * 3 + 1]; return Math.min(limb(strongest(i)) === 'hand' || limb(strongest(i)) === 'fore' ? -0.02 : 1, hips + 0.06 - y, y - end, armX * 1.3 - x); } });
  }
  if (shoes) wear.push({ kind: 'shoes', spec: shoes, loose: shoes.loose ?? 0.007, field: (i) => ankleY + (shoes.boots ? 0.22 : 0.012) - P[i * 3 + 1] });

  // Skin is left out only where cloth certainly hides it; a narrow band stays beneath each edge.
  const hidden = (i) => wear.some((g) => g.field(i) > 0.012);
  const skinMesh = build(bodyFaces.filter((f) => !f.corners.every(([i]) => hidden(i))), skinMaterial, { paint: skinPaint, name: 'skin' });

  /* Points moved towards their neighbours, so that cloth does not repeat every hollow and bump of the skin. */
  const soften = (faces, rounds, start) => {
    const joined = new Map();
    for (const f of faces) f.corners.forEach(([i], c) => { const j = f.corners[(c + 1) % f.corners.length][0]; for (const [a, b] of [[i, j], [j, i]]) { if (!joined.has(a)) joined.set(a, new Set()); joined.get(a).add(b); } });
    let now = new Map([...joined.keys()].map((i) => [i, start?.get(i) || at(i)]));
    for (let r = 0; r < rounds; r += 1) now = new Map([...joined].map(([i, js]) => { const m = new THREE.Vector3(); for (const j of js) m.add(now.get(j)); return [i, m.divideScalar(js.size).lerp(now.get(i), 0.4)]; }));
    return now;
  };
  /* A shoe's points: each slice along the foot filled out to its widest, which closes the gaps between toes. */
  const shoeShape = (faces) => {
    const moved = new Map();
    for (const side of [1, -1]) {
      const mine = [...new Set(faces.flatMap((f) => f.corners.map(([i]) => i)))].filter((i) => P[i * 3] * side > 0);
      if (!mine.length) continue;
      const sole = mine.filter((i) => P[i * 3 + 1] < ankleY), zs = sole.map((i) => P[i * 3 + 2]), back = Math.min(...zs), long = Math.max(...zs) - back || 1;
      const slice = (i) => Math.max(0, Math.min(9, Math.floor(((P[i * 3 + 2] - back) / long) * 10)));
      const xs = sole.map((i) => P[i * 3]), mid = (Math.min(...xs) + Math.max(...xs)) / 2;
      const centre = [...Array(10)].map((_, k) => { const ys = sole.filter((i) => slice(i) === k).map((i) => P[i * 3 + 1]); return ys.length ? (Math.min(...ys) + Math.max(...ys)) / 2 : ankleY / 2; });
      const angle = (i) => Math.floor(((Math.atan2(P[i * 3 + 1] - centre[slice(i)], P[i * 3] - mid) + Math.PI) / (Math.PI * 2)) * 16) % 16;
      const widest = [...Array(10)].map(() => new Array(16).fill(0));
      for (const i of sole) { const k = slice(i), a = angle(i); widest[k][a] = Math.max(widest[k][a], Math.hypot(P[i * 3] - mid, P[i * 3 + 1] - centre[k])); }
      for (const i of sole) {
        const k = slice(i), a = angle(i), r = Math.max(widest[k][a], (widest[k][(a + 1) % 16] + widest[k][(a + 15) % 16]) / 2);
        const dx = P[i * 3] - mid, dy = P[i * 3 + 1] - centre[k], d = Math.hypot(dx, dy) || 1;
        moved.set(i, new THREE.Vector3(mid + (dx / d) * r, Math.max(0, centre[k] + (dy / d) * r), P[i * 3 + 2]));
      }
    }
    return moved;
  };
  for (const g of wear) {
    const faces = cutFaces(bodyFaces, g.field, 1);
    if (!faces.length) continue;
    const near_ = bodyFaces.filter((f) => f.corners.some(([i]) => g.field(i) > 0));
    const off = g.kind === 'shoes' ? soften(near_, 3, shoeShape(near_)) : soften(near_, g.smooth);
    const material = new THREE.MeshPhysicalMaterial({ color: g.spec.colour || (g.kind === 'top' ? '#3d5a80' : g.kind === 'bottom' ? '#2b2b33' : '#241c18'), roughness: g.spec.roughness ?? (g.kind === 'shoes' ? 0.4 : 0.85), metalness: g.spec.metal ?? 0, bumpMap: grain, bumpScale: g.kind === 'shoes' ? 0.2 : 1.2, sheen: g.kind === 'shoes' ? 0 : 0.35, side: THREE.DoubleSide });
    build(faces, material, { name: g.kind, where: (i) => at(i).lerp(off.get(i) || at(i), g.kind === 'shoes' ? 1 : Math.max(0, Math.min(1, g.field(i) / 0.05))).addScaledVector(normalOf(i), g.loose) });
    if (g.spec.length === 'skirt') build(obj.faces.filter((f) => f.group === 'helper-skirt'), material, { name: 'skirt', where: (i) => at(i).addScaledVector(normalOf(i), 0.012) });
  }

  // Teeth and tongue show when the mouth opens.
  const inner = (groups, colour, rough) => build(obj.faces.filter((f) => groups.includes(f.group)), new THREE.MeshStandardMaterial({ color: colour, roughness: rough, side: THREE.DoubleSide }), { name: groups[0] });
  const teeth = [inner(['helper-upper-teeth', 'helper-lower-teeth'], '#e8ded0', 0.3), inner(['helper-tongue'], '#a8484c', 0.5)];
  const lashes = build(obj.faces.filter((f) => /eyelashes/.test(f.group)), new THREE.MeshStandardMaterial({ color: '#1c120c', roughness: 0.8, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }), { name: 'lashes' });

  // Eyes: the fitted eyeball of the set, each riding its own bone so that they can look.
  const fit = eyeFit.split('\n').map((l) => l.trim().split(/\s+/)), ball = parseSculptObj(eyeObj);
  const stretch = [0, 1, 2].map((axis) => { const line = fit.find((p) => p[0] === 'xyz'[axis] + '_scale'); return line ? Math.abs(P[+line[1] * 3 + axis] - P[+line[2] * 3 + axis]) / +line[3] : scale; });
  const first = fit.findIndex((p) => p[0] === 'verts');
  const eyeAt = [];
  for (const p of fit.slice(first + 1)) {
    if (p.length >= 9) {
      const q = new THREE.Vector3();
      for (let k = 0; k < 3; k += 1) q.addScaledVector(at(+p[k]), +p[3 + k]);
      eyeAt.push(q.add(new THREE.Vector3(+p[6] * stretch[0], +p[7] * stretch[1], +p[8] * stretch[2])));
    } else if (p.length === 1 && p[0] !== '') eyeAt.push(at(+p[0]));
  }
  const irisColour = new THREE.Color(eyes), white = new THREE.Color('#e9e4df'), black = new THREE.Color('#050304');
  const eyeMeshes = [];
  for (const side of [1, -1]) {
    const centre = side > 0 ? (leftEye.x > 0 ? leftEye : rightEye) : (leftEye.x > 0 ? rightEye : leftEye);
    const mine = eyeAt.filter((q) => q.x * side > 0);
    if (!mine.length) continue;
    const box = new THREE.Box3().setFromPoints(mine), middle = box.getCenter(new THREE.Vector3()), r = (box.max.x - box.min.x) / 2;
    // A clean ball where the set's eye sits, painted: white, ring, iris and pupil.
    const shape = new THREE.SphereGeometry(r, 48, 32); shape.rotateX(Math.PI / 2);
    const colour = [], where = shape.attributes.position;
    for (let i = 0; i < where.count; i += 1) {
      const angle = Math.acos(Math.max(-1, Math.min(1, where.getZ(i) / r)));
      const c = angle < 0.19 ? black.clone() : angle < 0.5 ? irisColour.clone().multiplyScalar(0.75 + 0.55 * Math.abs(Math.sin(Math.atan2(where.getY(i), where.getX(i)) * 17)) * (angle < 0.42 ? 1 : 0.3)) : angle < 0.56 ? irisColour.clone().multiplyScalar(0.3) : white.clone();
      colour.push(c.r, c.g, c.b);
    }
    shape.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
    const eye = new THREE.Mesh(shape, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03 }));
    const bone = bones[side > 0 ? 'eye_l' : 'eye_r'] || bones.head;
    eye.position.copy(middle).sub(bone.getWorldPosition(new THREE.Vector3()));
    bone.add(eye); eyeMeshes.push(eye); eye.userData.centre = centre;
  }

  // Hair grows from the scalp of this head.
  if (hair && hair.style !== 'none') {
    const onHead = body.filter((i) => limb(strongest(i)) === 'head' && P[i * 3 + 1] > eyeY - up * 0.9);
    const zs = onHead.filter((i) => P[i * 3 + 1] > eyeY).map((i) => P[i * 3 + 2]), back = Math.min(...zs), front = Math.max(...zs);
    const centre = new THREE.Vector3(0, eyeY + up * 0.12, (back + front) / 2);
    const xs = onHead.filter((i) => Math.abs(P[i * 3 + 1] - (eyeY + up * 0.35)) < up * 0.2).map((i) => Math.abs(P[i * 3]));
    const radius = new THREE.Vector3(Math.max(...xs) * 1.02, (crown - centre.y) * 1.01, (front - back) / 2 * 1.01);
    const tris = [];
    let area = 0;
    for (const f of bodyFaces) {
      const q = f.corners.map(([i]) => at(i));
      if (!f.corners.every(([i]) => limb(strongest(i)) === 'head') || !scalp(q.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(q.length))) continue;
      for (let k = 1; k < q.length - 1; k += 1) { area += q[k].clone().sub(q[0]).cross(q[k + 1].clone().sub(q[0])).length(); tris.push([q[0], q[k], q[k + 1], f.corners[0][0], area]); }
    }
    const roots = (random) => {
      const pick = random() * area; let a = 0, b = tris.length - 1;
      while (a < b) { const m = (a + b) >> 1; if (tris[m][4] < pick) a = m + 1; else b = m; }
      const [p, q, r, i] = tris[a];
      let u = random(), v = random(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
      return { point: p.clone().addScaledVector(q.clone().sub(p), u).addScaledVector(r.clone().sub(p), v), normal: new THREE.Vector3(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) };
    };
    if (tris.length) {
      const made = sculptHair(THREE, roots, { centre, radius, faceY: eyeY + up * 0.44 }, hair);
      made.position.sub(bones.head.getWorldPosition(new THREE.Vector3()));
      bones.head.add(made);
    }
  }
  // Brows: short hairs on the surface above each eye.
  const browColour = hair?.brows || hair?.colour || '#2b1a10';
  const browAt = body.map(at).filter((p) => p.y > eyeY + apart * 0.2 && p.y < eyeY + apart * 0.34 && Math.abs(p.x) > apart * 0.17 && Math.abs(p.x) < apart * 0.86 && p.z > leftEye.z);
  if (browAt.length) {
    let pick = 0;
    const brows = sculptHair(THREE, (random) => {
      const side = (pick += 1) % 2 ? 1 : -1, t = random(), x = side * apart * (0.2 + t * 0.66), y = eyeY + apart * (0.24 + Math.sin(t * 2.4) * 0.055) + (random() - 0.5) * apart * 0.05;
      let z = leftEye.z, best = Infinity;
      for (const p of browAt) { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < best) { best = d; z = p.z; } }
      return { point: new THREE.Vector3(x, y, z + 0.0006), normal: new THREE.Vector3(side * 1.6, 0.25, 0.02).normalize() };
    }, { centre: new THREE.Vector3(0, eyeY, leftEye.z - 1), radius: new THREE.Vector3(1e-3, 1e-3, 1e-3), faceY: -1 }, { style: 'brow', colour: browColour, length: apart * 0.11, count: gender > 0.5 ? 380 : 260, width: 0.35 });
    brows.name = 'brows';
    brows.position.sub(bones.head.getWorldPosition(new THREE.Vector3()));
    bones.head.add(brows);
  }

  // Expressions, as shapes the face can move between at any time.
  const units = await Promise.all(SCULPT_UNITS.map((u) => sculptFile(base, `targets/expression/units/caucasian/${u}.target`).then(parseSculptTarget)));
  const moving = [skinMesh, lashes, ...teeth];
  for (const mesh of moving) {
    const source = mesh.userData.source;
    mesh.geometry.morphTargetsRelative = true;
    mesh.geometry.morphAttributes.position = units.map((shape) => {
      const by = new Map(shape.map(([i, x, y, z]) => [i, [x * scale, y * scale, z * scale]])), data = new Float32Array(source.length * 3);
      source.forEach(({ a, b, t }, k) => { const u = by.get(a), v = by.get(b); if (u || v) for (let j = 0; j < 3; j += 1) data[k * 3 + j] = (u ? u[j] : 0) * (1 - t) + (v ? v[j] : 0) * t; });
      return new THREE.BufferAttribute(data, 3);
    });
    mesh.updateMorphTargets();
  }
  let wanted = {}, clock = 0, nextBlink = 2.5, talking = false;
  const now = new Array(SCULPT_UNITS.length).fill(0);
  const me = {
    object, model: object, bones, height: crown, expressions: Object.keys(SCULPT_FACES), units: SCULPT_UNITS,
    /** express('smile'), express('surprised', 0.6), or express({ 'mouth-pursing': 1 }). */
    express(what = 'neutral', strength = 1) {
      const set = typeof what === 'string' ? SCULPT_FACES[what] || {} : what;
      wanted = Object.fromEntries(Object.entries(set).map(([k, v]) => [k, v * strength]));
    },
    talk(on = true) { talking = on; },
    /** Turns the eyes towards a point in the world. */
    look(point) { for (const eye of eyeMeshes) { eye.lookAt(point); } },
    update(dt) {
      clock += dt;
      const blink = clock > nextBlink ? Math.sin(Math.min(1, (clock - nextBlink) / 0.16) * Math.PI) : 0;
      if (clock > nextBlink + 0.16) nextBlink = clock + 2 + ((clock * 7919) % 3);
      SCULPT_UNITS.forEach((unit, k) => {
        now[k] += ((wanted[unit] || 0) - now[k]) * Math.min(1, dt * 9);
        let v = unit.endsWith('closure') ? Math.max(now[k], 0.1) : now[k];
        if (talking && unit === 'mouth-open') v = Math.max(v, Math.max(0, Math.sin(clock * 11) * 0.3 + Math.sin(clock * 17.3) * 0.2));
        if (blink && unit.endsWith('closure')) v = Math.max(v, blink);
        for (const mesh of moving) mesh.morphTargetInfluences[k] = v;
      });
    },
  };
  me.update(0);
  return me;
}

export { sculptedPerson, sculptMix, sculptBoneName, parseSculptObj, parseSculptTarget, SCULPT_FACES };
