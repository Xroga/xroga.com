/**
 * Original animated films, the shared part: time, chance, bodies made of parts, and how joints move. Xroga's own code.
 * Everything seen at a moment depends on that moment alone, so a film plays, scrubs and saves the same way.
 */
const TAU = Math.PI * 2, RAD = Math.PI / 180;
const clampTo = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerpNum = (a, b, t) => a + (b - a) * t;
const lerp3 = (a, b, t) => [lerpNum(a[0], b[0], t), lerpNum(a[1], b[1], t), lerpNum(a[2], b[2], t)];
const softStep = (t) => { const x = clampTo(t, 0, 1); return x * x * (3 - 2 * x); };
const seeded = (seed) => { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const seedOf = (text) => { let h = 2166136261; for (const c of String(text)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const hash2 = (x, y) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise2 = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = softStep(x - i), v = softStep(y - j); return lerpNum(lerpNum(hash2(i, j), hash2(i + 1, j), u), lerpNum(hash2(i, j + 1), hash2(i + 1, j + 1), u), v); };

/** Numbers of a colour written #rgb or #rrggbb, each 0..1. */
function rgbOf(text) {
  let s = String(text || '#999999').trim().replace('#', '');
  if (s.length === 3) s = s.replace(/./g, '$&$&');
  const n = parseInt(s.slice(0, 6), 16);
  return Number.isFinite(n) ? [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] : [0.6, 0.6, 0.6];
}
const hexOf = (c) => '#' + c.map((v) => Math.round(clampTo(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
const shade = (colour, by) => hexOf(rgbOf(colour).map((v) => (by > 0 ? v + (1 - v) * by : v * (1 + by))));

/** The colour of one place of a patterned part. */
function patterned(base, pattern, x, y, z) {
  if (!pattern) return rgbOf(base);
  const other = rgbOf(pattern.color || shade(base, -0.45)), size = pattern.size || 0.2, one = rgbOf(base);
  let t = 0;
  if (pattern.kind === 'stripes') { const along = pattern.along === 'x' ? x : pattern.along === 'y' ? y : z; t = Math.sin((along / size + noise2(x / size, y / size) * (pattern.wavy ?? 0.35)) * TAU) > (pattern.gap ?? 0.35) ? 1 : 0; }
  else if (pattern.kind === 'spots') { const s = size, i = Math.floor(x / s), j = Math.floor(y / s), k = Math.floor(z / s); const h = hash2(i * 31 + k, j * 17 - k); if (h < (pattern.many ?? 0.5)) { const d = Math.hypot(x / s - i - 0.5, y / s - j - 0.5, z / s - k - 0.5); t = d < 0.45 ? 1 : 0; } }
  else if (pattern.kind === 'patches') t = noise2(x / size + z * 1.7 / size, y / size - z * 0.9 / size) > (pattern.gap ?? 0.55) ? 1 : 0;
  else if (pattern.kind === 'belly') t = softStep(((pattern.below ?? 0) - y) / size + 0.5);
  else if (pattern.kind === 'fade') t = softStep((y - (pattern.from ?? 0)) / size);
  return lerp3(one, other, t);
}

const MOVING = ['brow', 'mouth', 'head', 'neck', 'jaw', 'leg', 'shin', 'arm', 'forearm', 'wing', 'tail', 'fin', 'ear', 'eye', 'wheel', 'spin', 'body', 'sway'];

/** The box a part fills, before turning. */
function boundsOf(part) {
  const given = part.at || [0, 0, 0], at = [given[0] || 0, given[1] || 0, given[2] || 0];
  if (part.points && (part.shape === 'tube' || part.shape === 'line' || !part.shape)) {
    const r = Math.max(...[].concat(part.radius ?? 0.1));
    return [0, 1, 2].map((i) => [Math.min(...part.points.map((p) => (p[i] || 0) + (at[i] || 0))) - r, Math.max(...part.points.map((p) => (p[i] || 0) + (at[i] || 0))) + r]);
  }
  if (part.points) {
    const xs = part.points.map((p) => p[0]), ys = part.points.map((p) => p[1]), reach = Math.max(...xs.map(Math.abs)), deep = (part.depth ?? 0.1) / 2;
    const x = part.shape === 'lathe' ? [-reach, reach] : [Math.min(...xs), Math.max(...xs)], z = part.shape === 'lathe' ? [-reach, reach] : [-deep, deep];
    return [[at[0] + x[0], at[0] + x[1]], [at[1] + Math.min(...ys), at[1] + Math.max(...ys)], [at[2] + z[0], at[2] + z[1]]];
  }
  const s = sizeOfPart(part);
  return [0, 1, 2].map((i) => [at[i] - s[i] / 2, at[i] + s[i] / 2]);
}
function sizeOfPart(part) {
  if (Array.isArray(part.size)) return [part.size[0], part.size[1] ?? part.size[0], part.size[2] ?? part.size[0]];
  if (typeof part.size === 'number') return [part.size, part.size, part.size];
  const r = typeof part.radius === 'number' ? part.radius : 0.25;
  return [r * 2, part.height ?? r * 2, r * 2];
}

/** A point of a box nearest another point: where a limb is hung on what carries it. */
const nearestIn = (box, p) => [0, 1, 2].map((i) => clampTo(p[i], box[i][0], box[i][1]));

/**
 * A model as a tree of joints. Parts are copied for `mirror` (left and right), pivots are found where a part meets what
 * carries it, and everything keeps the measures of the model (not of its parent).
 */
function jointsOf(model, { forward = 2 } = {}) {
  const list = Array.isArray(model) ? model : model.parts || [model];
  const root = { name: 'root', role: 'root', pivot: [0, 0, 0], parts: [], joints: [], side: 0, depth: 0 }, all = [root];
  let count = 0;
  const add = (part, parent, centre, side) => {
    if (part.mirror && !side) {
      add(part, parent, centre, 1);
      add(flipped(part), parent, centre, -1);
      return;
    }
    const box = boundsOf(part), middle = [0, 1, 2].map((i) => (box[i][0] + box[i][1]) / 2), role = MOVING.includes(part.joint) ? part.joint : '';
    let holder = parent;
    if (role) {
      const carried = role === 'wheel' || role === 'spin' || role === 'eye' || role === 'brow' || role === 'mouth' || role === 'body';
      const pivot = part.pivot || (carried ? middle : part.points && !part.shape?.startsWith('extr') && part.shape !== 'lathe' ? [0, 1, 2].map((i) => (part.points[0][i] || 0) + (part.at?.[i] || 0)) : nearestIn(box, centre));
      holder = { name: part.name || role + ++count, role, pivot, parts: [], joints: [], side: side || part.side || (forward === 2 ? Math.sign(Math.round(middle[0] * 1000)) : 0), phase: part.phase, depth: parent.role === role ? parent.depth + 1 : 0, middle };
      parent.joints.push(holder); all.push(holder);
    }
    if (part.shape !== 'group') holder.parts.push(part);
    for (const child of part.children || []) add(child, holder, part.shape === 'group' ? centre : middle, side);
  };
  const first = list.find((p) => p.joint === 'body') || list[0];
  const box = first ? boundsOf(first) : [[0, 0], [0, 0], [0, 0]];
  const centre = [0, 1, 2].map((i) => (box[i][0] + box[i][1]) / 2);
  for (const part of list) add(part, root, centre, 0);
  // Pairs of legs step in turn: from the front pair backwards, left and right opposite.
  const legs = all.filter((j) => j.role === 'leg'), row = (j) => Math.round(j.pivot[forward] * 10) / 10, rows = [...new Set(legs.map(row))].sort((a, b) => b - a);
  for (const leg of legs) leg.phase = leg.phase ?? ((leg.side < 0 ? 0.5 : 0) + (rows.indexOf(row(leg)) % 2 ? 0.5 : 0)) % 1;
  const bounds = [[0, 0], [0, 0], [0, 0]];
  let seen = false;
  for (const joint of all) for (const part of joint.parts) boundsOf(part).forEach((b, i) => { bounds[i] = seen ? [Math.min(bounds[i][0], b[0]), Math.max(bounds[i][1], b[1])] : b.slice(); if (i === 2) seen = true; });
  const legLength = legs.length ? Math.max(...legs.map((l) => Math.abs(l.pivot[1] - bounds[1][0]))) : 0;
  return { root, all, legs, bounds, height: bounds[1][1] - bounds[1][0] || 1, legLength };
}
function flipped(part) {
  const x = (p) => [-p[0], ...p.slice(1)];
  return { ...part, mirror: false, name: part.name && part.name + '-other', at: part.at && x(part.at), pivot: part.pivot && x(part.pivot), turn: part.turn && [part.turn[0], -part.turn[1], -part.turn[2]], points: part.points && (part.shape === 'lathe' ? part.points : part.points.map(x)), children: part.children && part.children.map(flipped) };
}

/** How fast the legs of a body go so that its feet do not slide over the ground. */
function stepsFor(body, speed, kind) {
  const stride = Math.max(body.legLength, body.height * 0.25) * (kind === 'run' ? 2.6 : 1.5);
  return speed > 0.01 ? clampTo(speed / stride, 0.5, 4.5) : kind === 'run' ? 2.4 : 1.3;
}

/**
 * Every joint at one moment: { turns: { jointName: [x, y, z] in radians }, lift, lean, squash }. `doing` is one word or
 * several ('walk', ['walk', 'talk']); `mouth` is how loud the voice is there, 0..1.
 */
function poseOf(body, doing, t, { speed = 0, travelled = 0, mouth = 0, seed = 1, energy = 1, keys } = {}) {
  const turns = {}, moves = [].concat(doing || 'idle'), pose = { turns, lift: 0, lean: 0, roll: 0, grow: 1 };
  const add = (joint, x = 0, y = 0, z = 0) => { const at = turns[joint.name] || (turns[joint.name] = [0, 0, 0]); at[0] += x; at[1] += y; at[2] += z; };
  const own = (seed % 97) / 97;
  const has = (word) => moves.includes(word);
  const gait = has('run') || has('gallop') ? 'run' : has('walk') ? 'walk' : '';
  const rate = gait ? stepsFor(body, speed, gait) : 0, swing = (gait === 'run' ? 0.85 : 0.5) * energy, size = body.height;
  for (const j of body.all) {
    const s = j.side || 1, late = j.depth * 0.13;
    // Alive even when nothing is asked: breathing, blinking, a tail and ears that are never quite still.
    if (j.role === 'eye') { const beat = (t + own * 4) % 3.7; if (beat < 0.14 || has('sleep')) j.shut = true; else j.shut = false; }
    if (j.role === 'head' || j.role === 'neck') add(j, Math.sin(t * 0.9 + own * 6) * 0.03, Math.sin(t * 0.55 + own * 9) * 0.09, 0);
    if (j.role === 'tail') add(j, 0, Math.sin(TAU * (t * 0.6 - late + own)) * 0.22, 0);
    if (j.role === 'ear') add(j, 0, 0, ((t * 1.3 + own * 7 + s) % 4.3 < 0.25 ? 0.3 : 0) * s);
    if (j.role === 'sway') add(j, Math.sin(t * 1.1 + j.pivot[0] + own) * 0.03, 0, Math.sin(t * 0.8 + j.pivot[2]) * 0.05);
    if (j.role === 'wheel') add(j, travelled / Math.max(0.05, (j.parts[0] ? sizeOfPart(j.parts[0])[1] : 1) / 2), 0, 0);
    if (j.role === 'spin') add(j, 0, t * TAU * (j.parts[0]?.rate ?? 1.5), 0);
    if (gait) {
      if (j.role === 'leg') add(j, Math.sin(TAU * (t * rate + j.phase)) * swing);
      if (j.role === 'shin') add(j, Math.max(0, Math.cos(TAU * (t * rate + (j.phase ?? (s < 0 ? 0.5 : 0))))) * swing * 1.3);
      if (j.role === 'arm') add(j, -Math.sin(TAU * (t * rate + (s < 0 ? 0.5 : 0))) * swing * 0.8);
      if (j.role === 'forearm') add(j, gait === 'run' ? -1.1 : -0.3);
      if (j.role === 'tail') add(j, Math.sin(TAU * (t * rate * 2 - late)) * 0.1, Math.sin(TAU * (t * rate - late)) * 0.2);
      if (j.role === 'head') add(j, Math.sin(TAU * t * rate * 2) * 0.05);
    }
    if (has('fly') || has('flap') || has('hover')) {
      const beat = Math.sin(TAU * (t * (has('hover') ? 4 : 1.8) - late));
      if (j.role === 'wing') add(j, 0, 0, s * beat * 0.85);
      if (j.role === 'leg') add(j, 0.6);
    }
    if (has('glide') && j.role === 'wing') add(j, 0, 0, s * (0.15 + Math.sin(t * 1.7 - late) * 0.06));
    if (has('swim')) {
      if (j.role === 'tail') add(j, 0, Math.sin(TAU * (t * 1.6 - late * 2)) * 0.45);
      if (j.role === 'body') add(j, 0, Math.sin(TAU * t * 1.6 + 1.2) * 0.1);
      if (j.role === 'fin' || j.role === 'wing' || j.role === 'arm') add(j, Math.sin(TAU * t * 0.9) * 0.3, 0, s * Math.sin(TAU * t * 1.6) * 0.35);
      if (j.role === 'leg') add(j, Math.sin(TAU * (t * 1.6 + j.phase)) * 0.35);
    }
    if (has('wave') && (j.role === 'arm') && s > 0) add(j, 0, 0, 2.5 + Math.sin(t * 9) * 0.25);
    if (has('wave') && j.role === 'forearm' && s > 0) add(j, 0, 0, Math.sin(t * 9) * 0.5);
    if (has('cheer') && (j.role === 'arm' || j.role === 'wing')) add(j, 0, 0, s * (2.6 + Math.sin(t * 8) * 0.2));
    if (has('reach') && j.role === 'arm') add(j, -1.4);
    if (has('work') && j.role === 'arm') add(j, -0.9 + Math.sin(t * 6 + (s < 0 ? Math.PI : 0)) * 0.35);
    if (has('dance')) {
      const b = t * TAU * 1.9;
      if (j.role === 'arm') add(j, Math.sin(b + s) * 0.5, 0, s * (1.2 + Math.sin(b * 0.5) * 0.9));
      if (j.role === 'leg') add(j, Math.max(0, Math.sin(b * 0.5 + (s < 0 ? Math.PI : 0))) * -0.6);
      if (j.role === 'head') add(j, 0, 0, Math.sin(b * 0.5) * 0.25);
      if (j.role === 'tail' || j.role === 'wing') add(j, 0, Math.sin(b) * 0.5, s * Math.sin(b) * 0.3);
    }
    if (has('sit') || has('sleep')) {
      if (j.role === 'leg') add(j, -1.35);
      if (j.role === 'shin') add(j, 1.35);
      if (has('sleep') && (j.role === 'head' || j.role === 'neck')) add(j, 0.45, 0, 0.15);
    }
    if (has('eat') || has('sniff')) { if (j.role === 'head' || j.role === 'neck') add(j, 0.55 + Math.sin(t * 7) * 0.12); if (j.role === 'jaw') add(j, Math.abs(Math.sin(t * 9)) * 0.25); }
    if (has('look-up') && (j.role === 'head' || j.role === 'neck')) add(j, -0.45);
    if (has('look-down') && (j.role === 'head' || j.role === 'neck')) add(j, 0.4);
    if (has('nod') && j.role === 'head') add(j, Math.abs(Math.sin(t * 5)) * 0.3);
    if (has('shake') && j.role === 'head') add(j, 0, Math.sin(t * 9) * 0.45);
    if (has('roar') || has('laugh') || has('surprised')) { if (j.role === 'jaw') add(j, 0.55 + Math.sin(t * 14) * 0.08); if (j.role === 'head') add(j, -0.3 + (has('laugh') ? Math.sin(t * 13) * 0.08 : 0)); }
    if (mouth > 0.02) { if (j.role === 'jaw') add(j, mouth * 0.45); if (j.role === 'head') add(j, mouth * 0.06, 0, Math.sin(t * 2.3) * 0.04); }
  }
  pose.lift = Math.sin(t * 1.9 + own * 6) * size * 0.006;
  if (gait) { pose.lift += Math.abs(Math.sin(TAU * t * rate)) * size * (gait === 'run' ? 0.09 : 0.025); pose.lean = gait === 'run' ? 0.12 : 0.02; }
  if (has('fly') || has('hover') || has('glide')) pose.lift += Math.sin(TAU * t * (has('glide') ? 0.35 : 1.8) + 1.6) * size * 0.08;
  if (has('swim')) { pose.lift += Math.sin(t * 2.1) * size * 0.06; pose.roll = Math.sin(t * 1.3) * 0.05; }
  if (has('jump') || has('hop')) { const beat = (t * (has('hop') ? 2 : 1.1)) % 1, up = Math.max(0, Math.sin(beat * Math.PI)); pose.lift += up * size * (has('hop') ? 0.25 : 0.6); pose.grow = 1 + (up > 0.1 ? up * 0.06 : -0.08 * (1 - up * 10)); }
  if (has('sit') || has('sleep')) pose.lift -= body.legLength * 0.75;
  if (has('dance')) { pose.lift += Math.abs(Math.sin(t * TAU * 0.95)) * size * 0.08; pose.roll = Math.sin(t * TAU * 0.95) * 0.1; }
  if (has('spin')) pose.spun = t * TAU * 0.6;
  if (has('talk') && mouth <= 0.02) for (const j of body.all) if (j.role === 'jaw') add(j, Math.abs(Math.sin(t * 11) * Math.sin(t * 3.7)) * 0.4);
  // Any movement the story needs, written as keys: { t, joint, turn: [degrees], lift }.
  if (keys) {
    const by = {};
    for (const k of keys) (by[k.joint || '*'] || (by[k.joint || '*'] = [])).push(k);
    for (const [name, rows] of Object.entries(by)) {
      rows.sort((a, b) => a.t - b.t);
      const next = rows.find((k) => k.t > t), last = [...rows].reverse().find((k) => k.t <= t) || next;
      const f = next && next !== last ? softStep((t - last.t) / (next.t - last.t || 1)) : 0, to = next || last;
      const turn = lerp3(last.turn || [0, 0, 0], to.turn || [0, 0, 0], f).map((v) => v * RAD);
      if (name === '*') { pose.lift += lerpNum(last.lift || 0, to.lift || 0, f); pose.lean += turn[0]; pose.spun = (pose.spun || 0) + turn[1]; pose.roll += turn[2]; }
      else for (const j of body.all) if (j.name === name || j.role === name) add(j, ...turn);
    }
  }
  return pose;
}

/** A point of a smooth way through several places, 0..1 by length. */
function alongPath(points, share) {
  if (points.length === 1) return { at: points[0], ahead: [0, 0, 1], length: 0 };
  const lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1], p[2] - points[i][2])), total = lengths.reduce((a, b) => a + b, 0) || 1;
  let left = clampTo(share, 0, 1) * total, i = 0;
  while (i < lengths.length - 1 && left > lengths[i]) left -= lengths[i++];
  const f = lengths[i] ? left / lengths[i] : 0, p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(points.length - 1, i + 2)];
  const curve = (k, u) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u * u + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * u * u * u);
  const at = [curve(0, f), curve(1, f), curve(2, f)], near = Math.min(1, f + 0.02), back = Math.max(0, near - 0.04);
  return { at, ahead: [curve(0, near) - curve(0, back), curve(1, near) - curve(1, back), curve(2, near) - curve(2, back)], length: total };
}

/** Where an actor stands at a time inside its shot, which way it faces and how fast it goes. */
function placeOf(actor, t, shotSeconds) {
  const from = actor.from ?? 0, until = actor.until ?? shotSeconds, share = clampTo((t - from) / Math.max(0.001, until - from), 0, 1);
  const points = (actor.path && actor.path.length ? actor.path : [actor.at || [0, 0, 0]]).map((p) => [p[0] || 0, p[1] || 0, p[2] || 0]);
  const eased = actor.ease === false ? share : share < 0.12 ? (share * share) / 0.24 : share > 0.88 ? 1 - ((1 - share) * (1 - share)) / 0.24 : share - 0.06 + 0.06;
  const on = alongPath(points, eased), moving = on.length > 0.01 && t > from && t < until;
  let turn = actor.face !== undefined && typeof actor.face === 'number' ? actor.face * RAD : on.length > 0.01 ? Math.atan2(on.ahead[0], on.ahead[2]) : 0;
  return { at: on.at, turn, speed: moving ? on.length / (until - from) : 0, travelled: on.length * eased, moving };
}

/** How long each shot starts after the film does, and which shot a time falls into. */
function timeOf(shots) {
  let at = 0;
  const rows = shots.map((shot) => { const seconds = shot.seconds > 0 ? shot.seconds : 4, row = { shot, start: at, seconds }; at += seconds; return row; });
  return {
    rows,
    seconds: at,
    at: (time) => { const t = clampTo(time, 0, Math.max(0, at - 1e-6)); let i = rows.length - 1; while (i > 0 && rows[i].start > t) i--; return { ...rows[i], index: i, into: t - rows[i].start }; },
  };
}
export { seeded, seedOf, noise2, rgbOf, shade, patterned, jointsOf, boundsOf, poseOf, placeOf, alongPath, timeOf };
