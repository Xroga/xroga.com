/*
 * Close views of what a build made. A creature is often small in the game's own frame, so whoever judges the picture
 * cannot see its head, feet or skin. Each model that is watched is photographed again from fixed sides, in the game's
 * own scene and light, and the views are laid out as one sheet over the page. The method (the same views every time,
 * then fix the worst fault first) follows GeoMeshy (MIT, Lucas Luchetta); the code is Xroga's own.
 */

import { checkParts } from './modelcheck.js';

/** What measuring finds wrong with a model built from parts: the parts that touch nothing, worst first. */
function modelFaults(entry) {
  const object = entry.object;
  if (entry.around || !object.children || object.children.length < 2) return '';
  let shape = null, skinned = false;
  object.traverse((part) => { if (part.isSkinnedMesh) skinned = true; else if (!shape && part.isMesh && part.geometry.boundingBox) shape = part.geometry; });
  if (skinned || !shape) return '';
  const THREE = { Vector3: entry.middle.constructor, Matrix4: object.matrixWorld.constructor, Box3: shape.boundingBox.constructor };
  try {
    const loose = checkParts(THREE, object).floating.sort((a, b) => b.gap - a.gap);
    return loose.length ? `FAULT, parts touching nothing: ${loose.slice(0, 4).map((part) => `${part.name} (${part.gap} from ${part.nearest})`).join(', ')}` : '';
  } catch { return ''; }
}

/** Watches one model: `object` is its root in the scene, facing +z, and `name` is what it is. Returns the object. */
function watchModel(object, name = 'model', around) {
  const here = globalThis;
  if (!object || !object.traverse) return object;
  const list = here.__xrogaModels || (here.__xrogaModels = []);
  if (!list.some((entry) => entry.object === object)) list.push({ object, name, around });
  // The renderer, scene and camera are learned from the drawing itself: nothing has to be handed in.
  object.traverse((part) => {
    if (!part.isMesh || part.userData.xrogaWatched) return;
    part.userData.xrogaWatched = true;
    const before = part.onBeforeRender;
    part.onBeforeRender = function (renderer, scene, camera, ...rest) {
      if (!here.__xrogaDrawing && camera.isPerspectiveCamera) here.__xrogaView = { renderer, scene, camera };
      if (before) before.call(this, renderer, scene, camera, ...rest);
    };
  });
  here.__xrogaSheet = drawModelSheet;
  return object;
}

/** The space a model takes in the world, or null when nothing of it is shown. */
function modelSpace(object) {
  let low = null, high = null;
  object.updateWorldMatrix(true, true);
  object.traverseVisible((part) => {
    if (!part.isMesh || !part.geometry || !part.geometry.attributes.position) return;
    const own = part.isInstancedMesh || part.isSkinnedMesh;
    if (own) part.computeBoundingBox(); else if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
    const box = own ? part.boundingBox : part.geometry.boundingBox;
    if (!box || box.min.x > box.max.x) return;
    for (let corner = 0; corner < 8; corner += 1) {
      const at = box.min.clone().set((corner & 1 ? box.max : box.min).x, (corner & 2 ? box.max : box.min).y, (corner & 4 ? box.max : box.min).z).applyMatrix4(part.matrixWorld);
      if (!low) { low = at.clone(); high = at.clone(); } else { low.min(at); high.max(at); }
    }
  });
  return low ? { middle: low.clone().add(high).multiplyScalar(0.5), size: high.distanceTo(low) } : null;
}

/** Where the camera stands for each view, as [right, up, ahead] of the model. */
const MODEL_VIEWS = [['front', 0.12, 0.16, 1], ['side', 1, 0.14, 0], ['three-quarter', 0.7, 0.42, 0.7]];

/** Draws the sheet over the page and returns it; nothing when there is no model to show. */
function drawModelSheet() {
  const here = globalThis, seen = here.__xrogaView, page = here.document;
  if (!seen || !page) return null;
  // One row for each kind of thing: a herd of twenty deer is judged once.
  const rows = [], named = new Set();
  for (const entry of here.__xrogaModels || []) {
    let root = entry.object; while (root.parent) root = root.parent;
    if (root !== seen.scene || named.has(entry.name)) continue;
    const space = entry.around ? entry.around() : modelSpace(entry.object);
    if (space && space.size > 0) { named.add(entry.name); rows.push({ ...entry, ...space }); }
  }
  if (!rows.length) return null;
  const { renderer, scene } = seen, source = renderer.domElement;
  const width = Math.max(page.documentElement.clientWidth || 0, 960), height = Math.round(width * 0.625);
  // As many side by side as gives the largest tiles.
  let across = 1, wide = 0, tall = 0;
  for (let count = 1; count <= rows.length; count += 1) {
    const each = Math.min(width / (count * MODEL_VIEWS.length), (height / Math.ceil(rows.length / count)) / 0.75);
    if (each > wide) { across = count; wide = each; tall = each * 0.75; }
  }
  const sheet = page.createElement('canvas');
  sheet.width = width; sheet.height = height; sheet.id = '__xrogaSheet';
  sheet.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:auto;z-index:2147483647;margin:0';
  const paint = sheet.getContext('2d');
  paint.fillStyle = '#101216'; paint.fillRect(0, 0, width, height);
  const before = renderer.getRenderTarget ? renderer.getRenderTarget() : null;
  here.__xrogaDrawing = true;
  try {
    rows.forEach((row, index) => {
      // Only the one being looked at is shown: the others would stand in front of it or behind it.
      const hidden = rows.filter((other) => other !== row && other.object.visible);
      for (const other of hidden) other.object.visible = false;
      const turn = seen.camera.quaternion.clone(); row.object.getWorldQuaternion(turn);
      const ahead = row.middle.clone().set(0, 0, 1).applyQuaternion(turn), right = row.middle.clone().set(1, 0, 0).applyQuaternion(turn);
      MODEL_VIEWS.forEach(([, side, up, front], view) => {
        const camera = seen.camera.clone();
        camera.fov = 30; camera.aspect = source.width / source.height; camera.zoom = 1;
        // Far enough that a tall figure fits from crown to feet (the view is about as high as the model is across).
        const away = row.size * 1.95;
        camera.near = Math.max(row.size / 100, 0.001); camera.far = Math.max(seen.camera.far, away * 4);
        const toward = right.clone().multiplyScalar(side).add(ahead.clone().multiplyScalar(front));
        toward.y += up;
        camera.position.copy(row.middle).add(toward.normalize().multiplyScalar(away));
        camera.up.set(0, 1, 0); camera.lookAt(row.middle); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        renderer.setRenderTarget(null); renderer.clear(); renderer.render(scene, camera);
        // The middle of the game's canvas, cut to the shape of the tile.
        const shape = wide / tall, cut = Math.min(source.width, source.height * shape), cutTall = cut / shape;
        const left = (index % across) * MODEL_VIEWS.length * wide + view * wide, top = Math.floor(index / across) * tall;
        paint.drawImage(source, (source.width - cut) / 2, (source.height - cutTall) / 2, cut, cutTall, left, top, wide - 2, tall - 2);
      });
      for (const other of hidden) other.object.visible = true;
      paint.fillStyle = '#ffffff'; paint.font = '16px system-ui, sans-serif';
      const left = (index % across) * MODEL_VIEWS.length * wide + 6, top = Math.floor(index / across) * tall + 20;
      paint.fillText(row.name, left, top);
      const fault = modelFaults(row);
      if (fault) { paint.fillStyle = '#ff5a4a'; paint.fillText(fault, left, top + 20, MODEL_VIEWS.length * wide - 12); }
    });
  } finally {
    renderer.setRenderTarget(before);
    renderer.render(scene, seen.camera);
    here.__xrogaDrawing = false;
  }
  page.body.appendChild(sheet);
  return sheet;
}

export { watchModel };
