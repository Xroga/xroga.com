/**
 * Labelled points on a thing that is turned around: a button stays on its part, and pressing it shows the note.
 * Xroga's own code.
 */
/** Where a label sits: its own point, or the middle of the named part of the model. */
function placeOfSpot(model, spot) {
  if (Array.isArray(spot.at)) return spot.at;
  const seek = (parts) => { for (const part of parts || []) { if (part.name === spot.part) return part.at || part.points?.[0] || [0, 0, 0]; const inside = seek(part.children); if (inside) return inside; } return null; };
  return seek(model.parts);
}

/** Puts the labels over `canvas`; returns their holder and a function to call after each drawn picture. */
function pinSpots(THREE, canvas, model, spots) {
  const holder = document.createElement('div'), point = new THREE.Vector3(), middle = new THREE.Vector3();
  holder.style.cssText = 'position:relative;width:100%';
  holder.append(canvas);
  const pins = spots.map((spot) => ({ spot, at: placeOfSpot(model, spot) })).filter((pin) => pin.at).map(({ spot, at }) => {
    const button = document.createElement('button'), note = document.createElement('span');
    button.type = 'button';
    button.textContent = spot.label || spot.part || '•';
    button.setAttribute('aria-expanded', 'false');
    button.style.cssText = 'position:absolute;transform:translate(-50%,-50%);min-height:32px;padding:4px 10px;border-radius:999px;border:1px solid rgba(0,0,0,.2);background:#fff;color:#111;font:600 13px system-ui,sans-serif;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.3)';
    note.textContent = spot.text || '';
    note.style.cssText = 'display:none;position:absolute;left:50%;top:calc(100% + 6px);transform:translateX(-50%);width:max-content;max-width:220px;padding:8px 10px;border-radius:10px;background:#111;color:#fff;font:400 13px/1.4 system-ui,sans-serif;text-align:left;white-space:normal';
    button.append(note);
    button.onclick = () => { const open = note.style.display === 'none' && Boolean(spot.text); note.style.display = open ? 'block' : 'none'; button.setAttribute('aria-expanded', String(open)); };
    holder.append(button);
    return { button, at };
  });
  const follow = (camera, object) => {
    object.updateMatrixWorld();
    const far = middle.setFromMatrixPosition(object.matrixWorld).distanceTo(camera.position);
    for (const { button, at } of pins) {
      point.set(at[0], at[1], at[2] || 0).applyMatrix4(object.matrixWorld);
      // A point on the far side is shown faintly.
      button.style.opacity = point.distanceTo(camera.position) > far * 1.06 ? '0.35' : '1';
      point.project(camera);
      button.style.left = `${((point.x + 1) / 2) * 100}%`;
      button.style.top = `${((1 - point.y) / 2) * 100}%`;
    }
  };
  return { holder, follow };
}
export { placeOfSpot, pinSpots };
