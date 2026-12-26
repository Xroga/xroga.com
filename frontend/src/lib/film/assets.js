/**
 * A designed thing as something to take elsewhere: movements baked into the 3D file for a game engine, a solid for a 3D
 * printer, and a sheet of drawn frames for a 2D game. Xroga's own code.
 */
import { jointsOf, poseOf } from './scene.js';
import { flatBody, drawFlat } from './flat.js';

const CYCLES = { walk: 1.3, run: 2.4 };
/** How long one loop of a movement is: one whole step for a walk or run, two seconds otherwise. */
const loopOf = (motion, seconds) => seconds || (CYCLES[motion] ? 1 / CYCLES[motion] : 2);

/**
 * Samples of a movement that end where they began, so that an engine can repeat them. `read(time)` returns a list of
 * numbers for one moment; the last part of the loop is drawn back towards the moment before its beginning.
 */
function loopSamples(seconds, fps, read) {
  const count = Math.max(2, Math.round(seconds * fps)), times = [], values = [], blend = 0.2;
  for (let i = 0; i <= count; i++) {
    const t = (i / count) * seconds, k = Math.max(0, (i / count - (1 - blend)) / blend), now = read(1 + t);
    values.push(k ? now.map((v, n) => v + (read(1 + t - seconds)[n] - v) * k) : now);
    times.push(t);
  }
  return { times, values };
}

/** Clips for the named movements, moving the bones of a made solid. */
function bakeClips(THREE, solid, motions, { seconds, fps = 24 } = {}) {
  const clips = motions.map((motion) => {
    const { times, values } = loopSamples(loopOf(motion, seconds), fps, (time) => {
      solid.pose(poseOf(solid.body, motion, time, {}));
      const out = [];
      for (const bone of solid.bones) out.push(...bone.quaternion.toArray(), ...bone.position.toArray(), ...bone.scale.toArray());
      return out.concat(solid.inner.position.toArray(), solid.inner.quaternion.toArray(), solid.inner.scale.toArray());
    });
    const tracks = [];
    let at = 0;
    const track = (node, property, size, Kind) => {
      const series = values.flatMap((row) => row.slice(at, at + size));
      at += size;
      // A part that never moves in this movement needs no track.
      if (series.some((v, i) => Math.abs(v - series[i % size]) > 1e-5)) tracks.push(new Kind(`${node.uuid}.${property}`, times, series));
    };
    for (const node of [...solid.bones, solid.inner]) { track(node, 'quaternion', 4, THREE.QuaternionKeyframeTrack); track(node, 'position', 3, THREE.VectorKeyframeTrack); track(node, 'scale', 3, THREE.VectorKeyframeTrack); }
    return new THREE.AnimationClip(motion, times[times.length - 1], tracks);
  });
  solid.pose(poseOf(solid.body, 'idle', 0, {}));
  return clips;
}

/** A binary STL from triangles given as [[x, y, z], [x, y, z], [x, y, z]] with y up; written z up, `tall` millimetres high. */
function writeSTL(triangles, tall = 100) {
  let low = Infinity, high = -Infinity;
  for (const triangle of triangles) for (const p of triangle) { low = Math.min(low, p[1]); high = Math.max(high, p[1]); }
  const unit = tall / (high - low || 1), view = new DataView(new ArrayBuffer(84 + triangles.length * 50));
  view.setUint32(80, triangles.length, true);
  let at = 84;
  for (const triangle of triangles) {
    const [a, b, d] = triangle.map((p) => [p[0] * unit, -p[2] * unit, (p[1] - low) * unit]);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], long = Math.hypot(...n) || 1;
    for (const p of [n.map((c) => c / long), a, b, d]) for (const c of p) { view.setFloat32(at, c, true); at += 4; }
    at += 2;
  }
  return new Blob([view.buffer], { type: 'model/stl' });
}

/** The triangles of a made solid as it stands at rest. */
function trianglesOf(THREE, object) {
  object.updateMatrixWorld(true);
  const out = [], p = new THREE.Vector3();
  object.traverse((mesh) => {
    const geometry = mesh.isMesh && mesh.geometry;
    if (!geometry) return;
    const position = geometry.attributes.position, index = geometry.index, count = index ? index.count : position.count;
    for (let i = 0; i < count; i += 3) out.push([0, 1, 2].map((k) => p.fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld).toArray()));
  });
  return out;
}

/** Where each frame of a sheet lies, a movement to a row. */
function sheetLayout(motions, frames, size) {
  return { size: [frames * size, motions.length * size], frames: Object.fromEntries(motions.map((motion, row) => [motion, Array.from({ length: frames }, (_, i) => ({ x: i * size, y: row * size, width: size, height: size, seconds: loopOf(motion) / frames }))])) };
}

/**
 * makeSprites({ model, motions: ['idle', 'walk'], frames: 8, size: 256 }) draws a 2D design into one transparent PNG
 * with a movement in each row, and says where every frame lies. Returns { picture, atlas, canvas }.
 */
async function makeSprites({ model, motions = ['idle', 'walk', 'run', 'jump'], frames = 8, size = 256, look = {} }) {
  const body = flatBody(model), atlas = sheetLayout(motions, frames, size);
  const canvas = Object.assign(document.createElement('canvas'), { width: atlas.size[0], height: atlas.size[1] }), c = canvas.getContext('2d');
  const [across, down] = body.bounds, scale = (size * 0.74) / (Math.max(across[1] - across[0], down[1] - down[0]) || 1);
  motions.forEach((motion, row) => {
    for (let i = 0; i < frames; i++) {
      const pose = poseOf(body, motion, 1 + (i / frames) * loopOf(motion), {});
      c.save();
      c.beginPath(); c.rect(i * size, row * size, size, size); c.clip();
      drawFlat(c, body, pose, { x: (i + 0.5) * size - ((across[0] + across[1]) / 2) * scale, y: (row + 0.5) * size - ((down[0] + down[1]) / 2) * scale, scale, look });
      c.restore();
    }
  });
  const picture = await new Promise((done) => canvas.toBlob(done, 'image/png'));
  return { picture, atlas, canvas };
}
export { loopOf, loopSamples, bakeClips, writeSTL, trianglesOf, sheetLayout, makeSprites, jointsOf };
