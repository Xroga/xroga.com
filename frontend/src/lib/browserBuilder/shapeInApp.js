/* The part of xroga-shape that joins the 3D engine (model3d/shape.js) to a page and to three.js. */
import { buildShape } from '../model3d/shape.js';
import { lengthOf, placeOf } from '../model3d/shapeFiles.js';

/** Words as a drawing, so text can be a shape. */
function drawLetters(text, look) {
  const canvas = document.createElement('canvas'), c = canvas.getContext('2d', { willReadFrequently: true }), lines = text.split('\n').slice(0, 12); let size = 170;
  const set = () => { c.font = `${look.italic ? 'italic ' : ''}${look.bold ? 800 : 500} ${size}px ${look.font ? `"${look.font.replace(/["\\]/g, '')}", ` : ''}system-ui, "Segoe UI", "Noto Sans", sans-serif`; }; set();
  const wide = Math.max(1, ...lines.map((line) => c.measureText(line).width)); if (wide > 3600) { size *= 3600 / wide; set(); }
  const w = canvas.width = Math.ceil(Math.min(wide, 3600) + size * 0.5), h = canvas.height = Math.ceil(size * 1.25 * lines.length + size * 0.6); set(); c.fillStyle = '#fff'; c.textAlign = 'center'; lines.forEach((line, i) => c.fillText(line, w / 2, size * (1.1 + i * 1.25)));
  const line = c.measureText('H').actualBoundingBoxAscent || size * 0.72, data = c.getImageData(0, 0, w, h).data; return { data: Uint8Array.from({ length: w * h }, (_, i) => data[i * 4 + 3]), w, h, line };
}
/** The model of a plan. detail 0.5 is quick enough while a measure is being dragged, 1 is for showing and saving. */
function makeShape(plan, detail) { return buildShape(plan, { letters: drawLetters }, detail); }

/** The model as a three.js group in metres with y up, each part a mesh by its id. Pass the THREE the app imports. */
function toThree(THREE, model) {
  const group = new THREE.Group(), inner = new THREE.Group(); inner.scale.setScalar(0.001); inner.rotation.x = -Math.PI / 2; group.add(inner); group.name = model.name;
  for (const part of model.parts) {
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(part.positions, 3)); geometry.setAttribute('normal', new THREE.BufferAttribute(part.normals, 3)); geometry.setIndex(new THREE.BufferAttribute(part.index, 1));
    if (part.colors) geometry.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: part.positions.length }, (_, i) => Math.pow(part.colors[Math.floor(i / 3) * 4 + i % 3] / 255, 2.2)), 3));
    const color = part.colors ? '#ffffff' : part.color, material = new THREE.MeshPhysicalMaterial({ color, metalness: part.metal, roughness: part.rough, vertexColors: Boolean(part.colors), ...(part.cover < 1 ? { transparent: true, opacity: part.cover, depthWrite: false } : {}), ...(part.glow ? { emissive: color, emissiveIntensity: 1 } : {}) });
    const mesh = new THREE.Mesh(geometry, material); mesh.name = part.id; mesh.castShadow = part.cover === 1; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; inner.add(mesh);
  }
  return group;
}
/** Puts the parts where the plan's moves have them at a time in seconds; lengthOf(model) is how long they take. */
function moveTo(group, model, seconds) {
  if (!lengthOf(model)) return;
  for (const mesh of group.children[0].children) { const m = placeOf(model, mesh.name, seconds); mesh.matrix.set(m[0], m[1], m[2], m[9], m[3], m[4], m[5], m[10], m[6], m[7], m[8], m[11], 0, 0, 0, 1); mesh.matrixWorldNeedsUpdate = true; }
}
/** Saves bytes such as toStlFile(model) under a name. */
function saveFile(bytes, name) { const link = document.createElement('a'), url = URL.createObjectURL(new Blob([bytes])); link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 10000); }

export { makeShape, toThree, moveTo, saveFile };
