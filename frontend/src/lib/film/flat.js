/**
 * The same bodies drawn flat: a cartoon or motion-graphics hand. Measures are in the model's own units with y upward, a
 * character looks to the right, and a mirrored part gets a darker twin on the far side. Xroga's own code.
 */
import { jointsOf, boundsOf, seeded, seedOf, shade } from './scene.js';
import { tipOf } from './acting.js';

/** A flat model: far twins for mirrored limbs, then the same joints as a solid one. */
function flatBody(model) {
  const twins = (parts) => parts.flatMap((part) => {
    const kids = part.children && twins(part.children);
    const own = kids ? { ...part, children: kids } : part;
    if (!part.mirror) return [own];
    return [far(own, part.apart ?? 0), { ...own, mirror: false, side: 1, z: part.z ?? 1 }];
  });
  const far = (part, apart) => {
    const move = (p) => [p[0] + apart, ...p.slice(1)];
    // An eye of the far side is still on the face; a part with its own order keeps just behind its twin.
    return { ...part, mirror: false, side: -1, z: part.z !== undefined ? part.z - 0.05 : part.joint === 'eye' ? 0.4 : -1, color: shade(part.color || '#999999', -0.22), name: part.name && part.name + '-other', at: apart ? move(part.at || [0, 0]) : part.at, pivot: part.pivot && apart ? move(part.pivot) : part.pivot, children: part.children && part.children.map((c) => far(c, apart)) };
  };
  const list = Array.isArray(model) ? model : model.parts || [model];
  return jointsOf({ parts: twins(list) }, { forward: 0 });
}

const turnAbout = (matrix, pivot, angle, sx = 1, sy = 1) => matrix.translate(pivot[0], pivot[1]).rotate((angle * 180) / Math.PI).scale(sx, sy).translate(-pivot[0], -pivot[1]);

function outlineOf(part) {
  const at = part.at || [0, 0], path = new Path2D(), box = boundsOf(part), w = box[0][1] - box[0][0], h = box[1][1] - box[1][0];
  if (part.shape === 'path' && part.d) { path.addPath(new Path2D(part.d), new DOMMatrix().translate(at[0], at[1])); return path; }
  if (part.points && (!part.shape || part.shape === 'tube')) {
    const pts = part.points.map((p) => [p[0] + at[0], p[1] + at[1]]), radii = [].concat(part.radius ?? 0.1);
    const r = (s) => { const x = s * (radii.length - 1), k = Math.min(Math.max(0, radii.length - 2), Math.floor(x)); return radii.length === 1 ? radii[0] : radii[k] + (radii[k + 1] - radii[k]) * (x - k); };
    const spline = (i, u, a) => { const p0 = pts[Math.max(0, i - 1)][a], p1 = pts[i][a], p2 = pts[Math.min(pts.length - 1, i + 1)][a], p3 = pts[Math.min(pts.length - 1, i + 2)][a]; return 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u * u * u); };
    for (let i = 0; i < Math.max(1, pts.length - 1); i++) for (let k = 0; k <= 14; k++) {
      const u = k / 14, share = (i + u) / Math.max(1, pts.length - 1), x = spline(i, u, 0), y = spline(i, u, 1), radius = r(Math.min(1, share));
      path.moveTo(x + radius, y); path.arc(x, y, radius, 0, Math.PI * 2);
    }
    return path;
  }
  if (part.points) {
    const pts = part.points.map((p) => [p[0] + at[0], p[1] + at[1]]);
    if (part.smooth) {
      const mid = (i) => [(pts[i][0] + pts[(i + 1) % pts.length][0]) / 2, (pts[i][1] + pts[(i + 1) % pts.length][1]) / 2];
      path.moveTo(...mid(pts.length - 1));
      for (let i = 0; i < pts.length; i++) path.quadraticCurveTo(...pts[i], ...mid(i));
    } else pts.forEach((p, i) => (i ? path.lineTo(...p) : path.moveTo(...p)));
    path.closePath();
    return path;
  }
  if (part.shape === 'box' || part.shape === 'plane') { path.roundRect(at[0] - w / 2, at[1] - h / 2, w, h, Math.min(part.round ?? Math.min(w, h) * 0.15, w / 2, h / 2)); return path; }
  if (part.shape === 'cone') { path.moveTo(at[0] - w / 2, at[1] - h / 2); path.lineTo(at[0] + w / 2, at[1] - h / 2); path.lineTo(at[0], at[1] + h / 2); path.closePath(); return path; }
  path.ellipse(at[0], at[1], w / 2, h / 2, ((part.turn?.[2] || 0) * Math.PI) / 180, 0, Math.PI * 2);
  return path;
}

function fillPattern(c, part, pattern, unit) {
  const box = boundsOf(part), [x0, x1] = box[0], [y0, y1] = box[1], size = pattern.size || unit * 8, random = seeded(seedOf(part.color + pattern.kind + x0));
  c.fillStyle = c.strokeStyle = pattern.color || shade(part.color || '#999999', -0.35);
  if (pattern.kind === 'stripes') { c.lineWidth = size * 0.35; for (let x = x0 - (y1 - y0); x < x1 + size; x += size) { c.beginPath(); c.moveTo(x, y0); c.quadraticCurveTo(x + size * (random() - 0.2), (y0 + y1) / 2, x + size * 0.4, y1); c.stroke(); } }
  else if (pattern.kind === 'belly') { c.beginPath(); c.ellipse((x0 + x1) / 2, y0, (x1 - x0) * 0.42, (y1 - y0) * 0.45, 0, 0, Math.PI * 2); c.fill(); }
  else if (pattern.kind === 'fade') { const g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, pattern.color || '#ffffff'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(x0, y0, x1 - x0, y1 - y0); }
  else for (let x = x0; x < x1; x += size) for (let y = y0; y < y1; y += size) { if (random() > (pattern.many ?? 0.5)) continue; c.beginPath(); c.ellipse(x + random() * size, y + random() * size, size * (0.18 + random() * 0.22), size * (0.15 + random() * 0.2), random() * 3, 0, Math.PI * 2); c.fill(); }
}

/**
 * Draws a posed body at [x, y] of the context's current units. `facing` -1 turns it to the left; `look` sets outline and
 * shading ({ outline: 0.02, shade: true }).
 */
function drawFlat(c, body, pose, { x = 0, y = 0, scale = 1, facing = 1, look = {}, held = [] } = {}) {
  const pieces = [], unit = body.height / 100;
  const walk = (joint, matrix) => {
    let m = matrix;
    if (joint.role !== 'root') {
      const t = pose.turns[joint.name] || [0, 0, 0], s = joint.side || 1;
      let angle = -t[0] + t[2] * s + (joint.role === 'tail' || joint.role === 'fin' ? t[1] * 0.6 : 0);
      if (joint.role === 'wheel') angle = -t[0];
      const lifted = joint.role === 'brow' ? matrix.translate(0, pose.raise?.[joint.name] || 0) : matrix;
      m = turnAbout(lifted, joint.pivot, angle, 1, joint.role === 'eye' && joint.shut ? 0.12 : joint.role === 'mouth' ? Math.max(0.2, pose.open?.[joint.name] ?? 1) : joint.role === 'spin' ? Math.cos(t[1]) : 1);
    }
    for (const part of joint.parts) pieces.push({ part, matrix: m, joint, z: part.z ?? (joint.role === 'eye' || joint.role === 'jaw' ? 0.5 : 0), order: pieces.length });
    for (const child of joint.joints) walk(child, m);
    for (const thing of held) if (thing.joint === joint) {
      const tip = tipOf(joint), base = m.translate(tip[0] + (thing.offset?.[0] || 0), tip[1] + (thing.offset?.[1] || 0));
      const put = (part, z) => { for (const one of part.parts) pieces.push({ part: one, matrix: base, joint: part, z: one.z ?? z, order: pieces.length }); for (const child of part.joints) put(child, z); };
      put(thing.body.root, 1.5);
    }
  };
  // A drawing counts downwards: up is minus, and the feet are the largest number.
  let start = new DOMMatrix().translate(x, y - pose.lift * scale).scale(scale * facing, scale);
  start = turnAbout(start, [0, body.bounds[1][1]], -pose.lean, 2 - pose.grow, pose.grow);
  walk(body.root, start);
  pieces.sort((a, b) => a.z - b.z || a.order - b.order);
  const line = look.outline === false ? 0 : (look.outline ?? body.height * 0.014);
  // Parts of one limb are outlined together first, so they read as one shape.
  for (let i = 0; i < pieces.length;) {
    let end = i + 1;
    while (end < pieces.length && pieces[end].joint === pieces[i].joint && pieces[end].z === pieces[i].z) end++;
    const group = pieces.slice(i, end).map((p) => ({ ...p, path: p.part.shape === 'line' ? null : outlineOf(p.part) }));
    for (const { part, matrix, path } of group) {
      if (!line || !path || part.outline === false || part.finish === 'glow') continue;
      c.save(); c.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f);
      c.strokeStyle = look.line || shade(part.color || '#999999', -0.55); c.lineWidth = line * 2; c.lineJoin = 'round'; c.stroke(path); c.restore();
    }
    for (const { part, matrix, path } of group) {
      c.save(); c.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f);
      if (part.opacity !== undefined) c.globalAlpha *= part.opacity;
      if (part.finish === 'glow') { c.shadowColor = part.color; c.shadowBlur = 24; }
      if (!path) {
        const at = part.at || [0, 0];
        c.strokeStyle = part.color || '#222222'; c.lineWidth = part.width ?? unit; c.lineCap = c.lineJoin = 'round'; c.beginPath();
        (part.points || []).forEach((p, k) => (k ? c.lineTo(p[0] + at[0], p[1] + at[1]) : c.moveTo(p[0] + at[0], p[1] + at[1]))); c.stroke();
      } else {
        c.fillStyle = part.color || '#999999'; c.fill(path);
        const small = boundsOf(part)[1][1] - boundsOf(part)[1][0] < body.height * 0.08;
        if (part.pattern) { c.save(); c.clip(path); fillPattern(c, part, part.pattern, unit); c.restore(); }
        if (look.shade !== false && !small && part.finish !== 'glow') {
          const box = boundsOf(part), g = c.createLinearGradient(0, box[1][0], 0, box[1][1]);
          g.addColorStop(0, 'rgba(20,10,50,0.28)'); g.addColorStop(0.45, 'rgba(20,10,50,0.04)'); g.addColorStop(1, 'rgba(255,250,230,0.14)');
          c.fillStyle = g; c.fill(path);
        }
      }
      c.restore();
    }
    i = end;
  }
}
export { flatBody, drawFlat, outlineOf };
