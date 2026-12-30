(() => {
// Written by Xroga. It is part of this app and needs nothing from Xroga to run.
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

/**
 * Acting: what a face and a body show of a feeling, turning to look at someone, and where a hand holds a thing. Added
 * on top of a pose, so any creature with the right joints can do it. Xroga's own code.
 */
const feelAt = (body, pose, mood, t, mouth) => {
  const turn = (j, x = 0, y = 0, z = 0) => { const at = pose.turns[j.name] || (pose.turns[j.name] = [0, 0, 0]); at[0] += x; at[1] += y; at[2] += z; };
  const raise = pose.raise || (pose.raise = {}), open = pose.open || (pose.open = {});
  const unit = body.height;
  for (const j of body.all) {
    const s = j.side || 1;
    if (j.role === 'mouth') open[j.name] = 1 + mouth * 1.8 + (mood === 'surprised' || mood === 'scared' ? 1.2 : mood === 'happy' ? 0.4 : mood === 'sad' ? -0.3 : 0);
    if (!mood || mood === 'calm') continue;
    if (j.role === 'brow') {
      if (mood === 'angry') { turn(j, 0, 0, 0.42 * s); raise[j.name] = -unit * 0.012; }
      if (mood === 'sad' || mood === 'scared') turn(j, 0, 0, -0.38 * s);
      if (mood === 'surprised' || mood === 'scared') raise[j.name] = unit * 0.025;
      if (mood === 'happy') raise[j.name] = unit * 0.01;
    }
    if (mood === 'sad') { if (j.role === 'head') turn(j, 0.28); if (j.role === 'tail') turn(j, 0.6); if (j.role === 'ear') turn(j, 0.2, 0, 0.5 * s); }
    if (mood === 'angry') { if (j.role === 'head') turn(j, 0.12, Math.sin(t * 17) * 0.02); if (j.role === 'ear') turn(j, -0.3); }
    if (mood === 'happy') { if (j.role === 'head') turn(j, -0.06, 0, Math.sin(t * 3) * 0.09); if (j.role === 'tail') turn(j, -0.15, Math.sin(t * 11) * 0.4); }
    if (mood === 'surprised') { if (j.role === 'head') turn(j, -0.14); if (j.role === 'ear') turn(j, -0.25); }
    if (mood === 'scared') { if (j.role === 'head') turn(j, 0.16, Math.sin(t * 31) * 0.05); if (j.role === 'tail') turn(j, 0.9); if (j.role === 'arm') turn(j, -0.7, 0, -0.3 * s); }
  }
  if (mood === 'happy') pose.lift += Math.abs(Math.sin(t * 5.5)) * unit * 0.012;
  if (mood === 'scared') pose.roll += Math.sin(t * 29) * 0.012;
  if (mood === 'sad') pose.lean += 0.05;
  return pose;
};

/** Turns head (and a little the eyes) toward a point: `yaw` across and `pitch` up, both relative to the body. */
function gaze(body, pose, yaw, pitch) {
  const heads = body.all.filter((j) => j.role === 'head' || j.role === 'neck');
  const share = 1 / Math.max(1, heads.length);
  for (const j of heads) {
    const at = pose.turns[j.name] || (pose.turns[j.name] = [0, 0, 0]);
    at[0] += Math.max(-0.6, Math.min(0.6, -pitch)) * share;
    at[1] += Math.max(-1.2, Math.min(1.2, yaw)) * share;
  }
  return pose;
}

/** The free end of a limb, in the model's own measures: where a hand would hold something. */
function tipOf(joint) {
  const part = joint.parts[joint.parts.length - 1];
  const lower = joint.joints.find((child) => child.role === 'forearm' || child.role === 'shin');
  if (lower) return tipOf(lower);
  if (!part) return joint.pivot;
  if (part.points) { const last = part.points[part.points.length - 1], at = part.at || [0, 0, 0]; return [last[0] + (at[0] || 0), last[1] + (at[1] || 0), (last[2] || 0) + (at[2] || 0)]; }
  const at = part.at || [0, 0, 0];
  return [at[0] || 0, at[1] || 0, at[2] || 0];
}

/** The joint a thing is held by: its name, or a kind ('arm' takes the right one). */
function handOf(body, name = 'arm') {
  return body.all.find((j) => j.name === name) || body.all.find((j) => j.role === name && j.side > 0) || body.all.find((j) => j.role === name) || body.all.find((j) => j.role === 'jaw') || body.root;
}

/**
 * Bodies and things in three dimensions, built from parts. Soft parts melt into one skin that bends at its joints, hard
 * parts stay crisp. Xroga's own code; three.js is handed in by the app.
 */

/** How far a point is outside a part (negative inside). Turned parts are measured in their own directions. */
function farFrom(part) {
  const at = part.at || [0, 0, 0], turn = (part.turn || [0, 0, 0]).map((v) => (-v * Math.PI) / 180);
  const back = (x, y, z) => {
    let px = x - at[0], py = y - at[1], pz = z - at[2], a, b;
    if (turn[2]) { a = Math.cos(turn[2]); b = Math.sin(turn[2]); [px, py] = [px * a - py * b, px * b + py * a]; }
    if (turn[1]) { a = Math.cos(turn[1]); b = Math.sin(turn[1]); [px, pz] = [px * a + pz * b, -px * b + pz * a]; }
    if (turn[0]) { a = Math.cos(turn[0]); b = Math.sin(turn[0]); [py, pz] = [py * a - pz * b, py * b + pz * a]; }
    return [px, py, pz];
  };
  if (part.points && part.shape === 'pillow') {
    // A flat pattern blown up like a cushion: thin at its outline, full depth further in (garments, leaves, wings, sofas).
    const pts = part.points, half = (part.depth ?? 0.12) / 2, puff = part.puff ?? half * 2.5;
    return (x, y, z) => {
      const p = back(x, y, z);
      let near = Infinity, inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const a = pts[i], b = pts[j], ex = b[0] - a[0], ey = b[1] - a[1], h = Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / (ex * ex + ey * ey || 1)));
        near = Math.min(near, Math.hypot(p[0] - a[0] - ex * h, p[1] - a[1] - ey * h));
        if (a[1] > p[1] !== b[1] > p[1] && p[0] < a[0] + (ex * (p[1] - a[1])) / ey) inside = !inside;
      }
      return inside ? Math.abs(p[2]) - half * Math.sqrt(Math.min(1, near / puff)) : Math.hypot(near, p[2]);
    };
  }
  if (part.points && (!part.shape || part.shape === 'tube')) {
    const radii = [].concat(part.radius ?? 0.1), pts = part.points.map((p) => [(p[0] || 0) + at[0], (p[1] || 0) + at[1], (p[2] || 0) + at[2]]);
    const r = (i) => { if (radii.length === 1) return radii[0]; const s = (i / (pts.length - 1)) * (radii.length - 1), k = Math.min(radii.length - 2, Math.floor(s)); return radii[k] + (radii[k + 1] - radii[k]) * (s - k); };
    return (x, y, z) => {
      let best = Infinity;
      for (let i = 0; i < Math.max(1, pts.length - 1); i++) {
        const a = pts[i], b = pts[i + 1] || a, abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
        const h = Math.max(0, Math.min(1, ((x - a[0]) * abx + (y - a[1]) * aby + (z - a[2]) * abz) / (abx * abx + aby * aby + abz * abz || 1)));
        best = Math.min(best, Math.hypot(x - a[0] - abx * h, y - a[1] - aby * h, z - a[2] - abz * h) - (r(i) + (r(i + 1 < pts.length ? i + 1 : i) - r(i)) * h));
      }
      return best;
    };
  }
  const box = boundsOf({ ...part, at: [0, 0, 0] }), hx = (box[0][1] - box[0][0]) / 2 || 0.01, hy = (box[1][1] - box[1][0]) / 2 || 0.01, hz = (box[2][1] - box[2][0]) / 2 || 0.01;
  if (part.shape === 'box') {
    const round = Math.min(part.round ?? 0.2 * Math.min(hx, hy, hz), Math.min(hx, hy, hz));
    return (x, y, z) => { const p = back(x, y, z), qx = Math.abs(p[0]) - hx + round, qy = Math.abs(p[1]) - hy + round, qz = Math.abs(p[2]) - hz + round; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - round; };
  }
  if (part.shape === 'cylinder' || part.shape === 'cone') {
    return (x, y, z) => { const p = back(x, y, z), share = part.shape === 'cone' ? Math.max(0, Math.min(1, 0.5 - p[1] / (2 * hy))) : 1, side = Math.hypot(p[0], (p[2] * hx) / hz) - hx * share, top = Math.abs(p[1]) - hy; return Math.min(Math.max(side, top), 0) + Math.hypot(Math.max(side, 0), Math.max(top, 0)); };
  }
  return (x, y, z) => { const p = back(x, y, z), k0 = Math.hypot(p[0] / hx, p[1] / hy, p[2] / hz), k1 = Math.hypot(p[0] / (hx * hx), p[1] / (hy * hy), p[2] / (hz * hz)); return k1 ? (k0 * (k0 - 1)) / k1 : -Math.min(hx, hy, hz); };
}

const melt = (a, b, k) => { if (k <= 0) return Math.min(a, b); const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / k)); return b + (a - b) * h - k * h * (1 - h); };

/**
 * The surface around several parts, melted together (surface nets on a grid): positions, triangles, and for every point
 * the part it is nearest to.
 */
function skinOf(fields, box, cells, blend) {
  const size = box.map((b) => b[1] - b[0] + blend * 2), step = Math.max(...size) / cells;
  const n = size.map((s) => Math.ceil(s / step) + 2), lo = box.map((b) => b[0] - blend - step);
  const values = new Float32Array(n[0] * n[1] * n[2]), index = (i, j, k) => i + n[0] * (j + n[1] * k);
  // Each part is only measured near its own box, so many parts cost little.
  const reach = fields.map((f) => f.box.map((b, a) => [Math.max(0, Math.floor((b[0] - blend - step * 2 - lo[a]) / step)), Math.min(n[a] - 1, Math.ceil((b[1] + blend + step * 2 - lo[a]) / step))]));
  values.fill(step * 3);
  fields.forEach((f, m) => {
    const r = reach[m];
    for (let k = r[2][0]; k <= r[2][1]; k++) for (let j = r[1][0]; j <= r[1][1]; j++) for (let i = r[0][0]; i <= r[0][1]; i++) {
      const at = index(i, j, k);
      values[at] = melt(values[at], f.far(lo[0] + i * step, lo[1] + j * step, lo[2] + k * step), blend);
    }
  });
  const positions = [], cellPoint = new Int32Array(n[0] * n[1] * n[2]).fill(-1), corner = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], v = new Array(8);
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    let inside = 0;
    for (let c = 0; c < 8; c++) { v[c] = values[index(i + corner[c][0], j + corner[c][1], k + corner[c][2])]; if (v[c] < 0) inside++; }
    if (!inside || inside === 8) continue;
    let x = 0, y = 0, z = 0, many = 0;
    for (const [a, b] of edges) {
      if (v[a] < 0 === v[b] < 0) continue;
      const t = v[a] / (v[a] - v[b]);
      x += corner[a][0] + (corner[b][0] - corner[a][0]) * t; y += corner[a][1] + (corner[b][1] - corner[a][1]) * t; z += corner[a][2] + (corner[b][2] - corner[a][2]) * t; many++;
    }
    cellPoint[index(i, j, k)] = positions.length / 3;
    positions.push(lo[0] + (i + x / many) * step, lo[1] + (j + y / many) * step, lo[2] + (k + z / many) * step);
  }
  const triangles = [];
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const here = values[index(i, j, k)] < 0;
    for (let axis = 0; axis < 3; axis++) {
      const next = [i, j, k]; next[axis]++;
      if (here === values[index(...next)] < 0) continue;
      const u = (axis + 1) % 3, w = (axis + 2) % 3, at = (du, dw) => { const c = [i, j, k]; c[u] -= du; c[w] -= dw; return cellPoint[index(...c)]; };
      const q = [at(1, 1), at(0, 1), at(0, 0), at(1, 0)];
      if (q.some((p) => p < 0)) continue;
      if (here) triangles.push(q[0], q[1], q[2], q[0], q[2], q[3]); else triangles.push(q[0], q[2], q[1], q[0], q[3], q[2]);
    }
  }
  return { positions, triangles };
}

const FINISH = { matte: { roughness: 0.92, metalness: 0 }, soft: { roughness: 0.75, metalness: 0 }, gloss: { roughness: 0.25, metalness: 0.05 }, metal: { roughness: 0.3, metalness: 0.95 }, glass: { roughness: 0.05, metalness: 0, transparent: true, opacity: 0.35 }, glow: { roughness: 0.5, metalness: 0 } };

function materialOf(THREE, part, extra) {
  const finish = FINISH[part.finish] || FINISH.soft;
  const material = new THREE.MeshStandardMaterial({ color: part.color || '#b9b9b9', ...finish, side: part.shape === 'extrude' || part.shape === 'plane' ? THREE.DoubleSide : THREE.FrontSide, ...extra });
  if (part.finish === 'glow') { material.emissive = new THREE.Color(part.color || '#ffd27a'); material.emissiveIntensity = part.glow ?? 1.4; }
  if (part.opacity !== undefined) { material.transparent = true; material.opacity = part.opacity; }
  return material;
}

/** One crisp part as its own mesh. */
function meshOf(THREE, part) {
  const s = sizeFrom(part);
  let geometry, own = true;
  if (part.points && part.shape === 'lathe') geometry = new THREE.LatheGeometry(part.points.map((p) => new THREE.Vector2(Math.max(0.0001, p[0]), p[1])), 48);
  else if (part.points && part.shape === 'extrude') {
    const shape = new THREE.Shape(part.points.map((p) => new THREE.Vector2(p[0], p[1]))), depth = part.depth ?? 0.1, bevel = Math.min(part.round ?? depth * 0.2, depth * 0.45);
    geometry = new THREE.ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 24 }); geometry.translate(0, 0, -(depth - bevel * 2) / 2);
  } else if (part.points) {
    const fields = [{ far: farFrom(part), box: boundsOf(part) }], made = skinOf(fields, fields[0].box, part.shape === 'pillow' ? 110 : 56, 0);
    geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(made.positions, 3)); geometry.setIndex(made.triangles); geometry.computeVertexNormals(); own = false;
  } else if (part.shape === 'box') geometry = roundBox(THREE, s, part.round ?? 0.12 * Math.min(...s));
  else if (part.shape === 'cylinder') geometry = new THREE.CylinderGeometry(s[0] / 2, s[0] / 2, s[1], 40);
  else if (part.shape === 'cone') geometry = new THREE.ConeGeometry(s[0] / 2, s[1], 40);
  else if (part.shape === 'ring') geometry = new THREE.TorusGeometry(s[0] / 2, part.thick ?? s[0] * 0.08, 18, 56);
  else if (part.shape === 'plane') geometry = new THREE.PlaneGeometry(s[0], s[1]);
  else { geometry = new THREE.SphereGeometry(0.5, 36, 24); geometry.scale(s[0], s[1], s[2]); }
  const colours = part.pattern && geometry.attributes.position;
  if (colours) paintPoints(THREE, geometry, (x, y, z) => patterned(part.color || '#b9b9b9', part.pattern, x, y, z));
  const mesh = new THREE.Mesh(geometry, materialOf(THREE, part, colours ? { vertexColors: true, color: '#ffffff' } : {}));
  if (own) { mesh.position.set(...(part.at || [0, 0, 0])); mesh.rotation.set(...(part.turn || [0, 0, 0]).map((v) => (v * Math.PI) / 180)); }
  if (part.name) mesh.name = part.name;
  mesh.castShadow = part.finish !== 'glass' && part.finish !== 'glow'; mesh.receiveShadow = true;
  return mesh;
}
function sizeFrom(part) { const b = boundsOf({ ...part, at: [0, 0, 0] }); return b.map((r) => r[1] - r[0]); }
function paintPoints(THREE, geometry, colourAt) {
  const p = geometry.attributes.position, colours = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { const rgb = colourAt(p.getX(i), p.getY(i), p.getZ(i)); c.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace); colours[i * 3] = c.r; colours[i * 3 + 1] = c.g; colours[i * 3 + 2] = c.b; }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
}
function roundBox(THREE, [w, h, d], radius) {
  const r = Math.min(radius, w / 2, h / 2, d / 2);
  const geometry = new THREE.BoxGeometry(w, h, d, 6, 6, 6), p = geometry.attributes.position, v = new THREE.Vector3(), inner = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    inner.set(Math.max(-w / 2 + r, Math.min(w / 2 - r, v.x)), Math.max(-h / 2 + r, Math.min(h / 2 - r, v.y)), Math.max(-d / 2 + r, Math.min(d / 2 - r, v.z)));
    v.sub(inner).normalize().multiplyScalar(r).add(inner);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

const SOFT = ['ball', 'tube', 'box', 'cylinder', 'cone', undefined];

/**
 * A head, limb or tail described a little apart from what carries it gets a neck to it, so a creature is one piece and
 * stays one when it moves.
 */
function joinUp(body, soft) {
  const index = new Map(body.all.map((j, i) => [j, i]));
  const middle = (box) => box.map((b) => (b[0] + b[1]) / 2), least = (box) => Math.min(...box.map((b) => b[1] - b[0])) / 2;
  for (const holder of body.all) for (const child of holder.joints) {
    const own = soft.filter((s) => s.joint === index.get(child)), carried = soft.filter((s) => s.joint === index.get(holder) || (holder.role === 'root' && body.all[s.joint].role === 'body'));
    if (!own.length || !carried.length) continue;
    const from = child.role === 'head' || child.role === 'neck' ? middle(own[0].box) : child.pivot, radius = least(own[0].box) * (child.role === 'head' ? 0.6 : 0.8);
    const near = carried.reduce((best, s) => (Math.hypot(...middle(s.box).map((v, a) => v - from[a])) < Math.hypot(...middle(best.box).map((v, a) => v - from[a])) ? s : best));
    const to = middle(near.box);
    let gap = false;
    for (let k = 0; k <= 20 && !gap; k++) { const p = from.map((v, a) => v + (to[a] - v) * (k / 20)); gap = Math.min(...[...own, ...carried].map((s) => s.far(...p))) > -radius * 0.45; }
    if (!gap) continue;
    const link = { points: [from, to], radius: [radius, radius * 1.15], color: (child.role === 'head' || child.role === 'neck' ? near : own[0]).part.color };
    soft.push({ part: link, joint: index.get(child), far: farFrom(link), box: boundsOf(link) });
  }
}

/**
 * A model as a three.js object that can be posed: { object, body, pose(pose), height }. With `skin` (the usual choice for
 * a creature or person) its soft parts become one surface that bends; `hard: true` on a part keeps it crisp.
 */
function makeSolid(THREE, model, { detail } = {}) {
  const body = jointsOf(model), skin = model.skin ?? body.all.some((j) => j.role === 'leg' || j.role === 'wing' || j.role === 'tail' || j.role === 'fin');
  const object = new THREE.Group(), inner = new THREE.Group();
  object.add(inner);
  const bones = body.all.map(() => new THREE.Bone()), at = new Map(body.all.map((j, i) => [j, i]));
  const soft = [];
  body.all.forEach((joint, i) => {
    const bone = bones[i];
    bone.name = joint.name;
    for (const child of joint.joints) { const b = bones[at.get(child)]; b.position.set(child.pivot[0] - joint.pivot[0], child.pivot[1] - joint.pivot[1], child.pivot[2] - joint.pivot[2]); bone.add(b); }
    for (const part of joint.parts) {
      if (skin && !part.hard && SOFT.includes(part.shape) && part.finish !== 'glow' && part.finish !== 'glass' && part.finish !== 'metal' && joint.role !== 'eye' && joint.role !== 'wheel' && joint.role !== 'mouth' && joint.role !== 'brow') { soft.push({ part, joint: i, far: farFrom(part), box: boundsOf(part) }); continue; }
      const mesh = meshOf(THREE, part);
      mesh.position.x -= joint.pivot[0]; mesh.position.y -= joint.pivot[1]; mesh.position.z -= joint.pivot[2];
      bone.add(mesh);
    }
  });
  bones[0].position.set(0, 0, 0);
  inner.add(bones[0]);
  if (soft.length) {
    joinUp(body, soft);
    const box = [0, 1, 2].map((a) => [Math.min(...soft.map((s) => s.box[a][0])), Math.max(...soft.map((s) => s.box[a][1]))]);
    const blend = model.blend ?? body.height * 0.035, made = skinOf(soft, box, detail || model.detail || 84, blend);
    const count = made.positions.length / 3, colours = new Float32Array(count * 3), skins = new Uint16Array(count * 4), weights = new Float32Array(count * 4), colour = new THREE.Color();
    const near = Math.max(blend * 0.8, body.height * 0.02);
    for (let i = 0; i < count; i++) {
      const x = made.positions[i * 3], y = made.positions[i * 3 + 1], z = made.positions[i * 3 + 2];
      const d = soft.map((s) => s.far(x, y, z)), best = Math.min(...d);
      let r = 0, g = 0, b = 0, sum = 0;
      const pull = new Map();
      d.forEach((dist, m) => {
        const w = Math.exp(-(dist - best) / (near * 0.45));
        if (w < 0.02) return;
        const part = soft[m].part, rgb = patterned(part.color || '#b9b9b9', part.pattern || model.pattern, x, y, z), sharp = Math.pow(w, 4);
        r += rgb[0] * sharp; g += rgb[1] * sharp; b += rgb[2] * sharp; sum += sharp;
        pull.set(soft[m].joint, (pull.get(soft[m].joint) || 0) + w);
      });
      colour.setRGB(r / sum, g / sum, b / sum, THREE.SRGBColorSpace);
      colours[i * 3] = colour.r; colours[i * 3 + 1] = colour.g; colours[i * 3 + 2] = colour.b;
      const most = [...pull].sort((a, b) => b[1] - a[1]).slice(0, 4), total = most.reduce((a, [, w]) => a + w, 0);
      most.forEach(([joint, w], k) => { skins[i * 4 + k] = joint; weights[i * 4 + k] = w / total; });
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(made.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skins, 4));
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
    geometry.setIndex(made.triangles);
    geometry.computeVertexNormals();
    const mesh = new THREE.SkinnedMesh(geometry, materialOf(THREE, { finish: model.finish || 'soft' }, { color: '#ffffff', vertexColors: true }));
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    inner.add(mesh);
    object.updateMatrixWorld(true);
    // The skin was measured in the model's own measures; bones remember where they stood when it was.
    mesh.bind(new THREE.Skeleton(bones));
  }
  const homes = bones.map((b) => b.position.y);
  // Where a thing is held: in the hand, following it through every movement.
  const hold = (thing, joint, offset = [0, 0, 0]) => { const i = body.all.indexOf(joint), tip = tipOf(joint); thing.position.set(tip[0] - joint.pivot[0] + offset[0], tip[1] - joint.pivot[1] + offset[1], tip[2] - joint.pivot[2] + offset[2]); bones[i].add(thing); };
  const pose = (p) => {
    body.all.forEach((joint, i) => {
      const t = p.turns[joint.name];
      bones[i].rotation.set(t ? t[0] : 0, t ? t[1] : 0, t ? t[2] : 0);
      if (joint.role === 'eye') bones[i].scale.y = joint.shut ? 0.12 : 1;
      if (joint.role === 'mouth') bones[i].scale.y = Math.max(0.2, p.open?.[joint.name] ?? 1);
      if (joint.role === 'brow') bones[i].position.y = homes[i] + (p.raise?.[joint.name] || 0);
    });
    inner.position.y = p.lift;
    inner.rotation.set(p.lean, p.spun || 0, p.roll);
    inner.scale.set(2 - p.grow, p.grow, 2 - p.grow);
  };
  return { object, body, pose, hold, bones, inner, height: body.height };
}

/**
 * The same bodies drawn flat: a cartoon or motion-graphics hand. Measures are in the model's own units with y upward, a
 * character looks to the right, and a mirrored part gets a darker twin on the far side. Xroga's own code.
 */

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

/**
 * The sound of a film, computed sample by sample on the person's device: composed music, effects, the surroundings, and
 * voices laid over them. Nothing is downloaded and the same film always sounds the same. Xroga's own code.
 */

const RATE = 44100;
const hertz = (midi) => 440 * 2 ** ((midi - 69) / 12);

const MOODS = {
  calm: { tempo: 72, root: 60, scale: [0, 2, 4, 7, 9], chords: [0, 9, 5, 7], lead: 'flute', density: 0.45, drums: 0 },
  happy: { tempo: 112, root: 60, scale: [0, 2, 4, 5, 7, 9, 11], chords: [0, 5, 9, 7], lead: 'pluck', density: 0.75, drums: 1 },
  wonder: { tempo: 80, root: 62, scale: [0, 2, 4, 6, 7, 9, 11], chords: [0, 2, 9, 7], lead: 'bell', density: 0.5, drums: 0 },
  adventure: { tempo: 120, root: 57, scale: [0, 2, 3, 5, 7, 8, 10], chords: [0, 8, 3, 10], lead: 'brass', density: 0.7, drums: 2 },
  tense: { tempo: 96, root: 52, scale: [0, 1, 3, 5, 7, 8, 11], chords: [0, 1, 0, 8], lead: 'pluck', density: 0.35, drums: 1 },
  sad: { tempo: 66, root: 57, scale: [0, 2, 3, 5, 7, 8, 10], chords: [0, 5, 8, 7], lead: 'flute', density: 0.35, drums: 0 },
  energy: { tempo: 128, root: 57, scale: [0, 3, 5, 7, 10], chords: [0, 0, 8, 10], lead: 'synth', density: 0.8, drums: 3 },
  dreamy: { tempo: 70, root: 65, scale: [0, 2, 4, 7, 11], chords: [0, 9, 2, 7], lead: 'bell', density: 0.4, drums: 0 },
};

/** The notes of a piece: bass, chords, a tune that returns, and drums. `key`, `tempo`, `scale`, `chords` may be given. */
function composeScore(music, seconds) {
  const m = { ...(MOODS[music.mood] || MOODS.calm), ...music };
  const random = seeded(seedOf(music.seed ?? music.mood ?? 'calm')), beat = 60 / m.tempo, bar = beat * 4, notes = [];
  const tune = (i, octave) => m.root + m.scale[((i % m.scale.length) + m.scale.length) % m.scale.length] + 12 * (Math.floor(i / m.scale.length) + octave);
  // Two short phrases, answered and repeated, so it is heard as a melody and not as chance.
  const phrase = () => { let step = Math.floor(random() * 3); return Array.from({ length: 8 }, (_, i) => { step += Math.round((random() - 0.5) * 4); step = Math.max(-2, Math.min(9, step)); return random() < m.density || i === 0 ? step : null; }); };
  const phrases = [phrase(), phrase()];
  for (let b = 0; b * bar < seconds; b++) {
    const start = b * bar, chord = m.root + m.chords[b % m.chords.length], minor = m.scale.includes((m.chords[b % m.chords.length] + 3) % 12) && !m.scale.includes((m.chords[b % m.chords.length] + 4) % 12);
    for (const third of [0, minor ? 3 : 4, 7]) notes.push({ t: start, d: bar * 0.98, n: chord + third, inst: 'pad', v: 0.11 });
    for (let k = 0; k < (m.drums > 1 ? 8 : 4); k++) notes.push({ t: start + (k * bar) / (m.drums > 1 ? 8 : 4), d: (bar / (m.drums > 1 ? 8 : 4)) * 0.9, n: chord - 24 + (k % 4 === 2 ? 7 : 0), inst: 'bass', v: 0.2 });
    phrases[(b >> 1) % 2].forEach((step, i) => { if (step !== null) notes.push({ t: start + (i * bar) / 8, d: (bar / 8) * (m.lead === 'flute' || m.lead === 'brass' ? 1.6 : 2.4), n: tune(step + (b % 4 === 3 && i > 5 ? -step : 0), 1), inst: m.lead, v: 0.16 }); });
    if (m.drums) for (let k = 0; k < 8; k++) {
      const t = start + (k * bar) / 8;
      if (k % 4 === 0 || (m.drums === 3 && k % 2 === 0)) notes.push({ t, d: 0.25, n: 36, inst: 'kick', v: 0.5 });
      if (k % 4 === 2 && m.drums > 1) notes.push({ t, d: 0.2, n: 38, inst: 'snare', v: 0.24 });
      if (m.drums > 1 || k % 2) notes.push({ t, d: 0.05, n: 42, inst: 'hat', v: 0.08 });
    }
  }
  return notes.filter((note) => note.t < seconds);
}

const INSTRUMENTS = {
  pad: { wave: [1, 0.3, 0.12], attack: 0.35, release: 0.5, fall: 0 },
  bass: { wave: [1, 0.45, 0.15], attack: 0.01, release: 0.06, fall: 2.2 },
  flute: { wave: [1, 0.12, 0.05], attack: 0.08, release: 0.15, fall: 0.3, shake: 0.006 },
  pluck: { wave: [1, 0.5, 0.33, 0.2], attack: 0.004, release: 0.08, fall: 6 },
  bell: { wave: [1, 0, 0.6, 0, 0.25, 0.1], attack: 0.003, release: 0.4, fall: 2.6 },
  brass: { wave: [1, 0.75, 0.5, 0.3, 0.2], attack: 0.05, release: 0.12, fall: 0.6, shake: 0.004 },
  synth: { wave: [1, 0, 0.33, 0, 0.2, 0, 0.14], attack: 0.005, release: 0.05, fall: 2 },
};

function addTone(left, right, note, gain = 1) {
  const from = Math.floor(note.t * RATE);
  if (note.inst === 'kick' || note.inst === 'snare' || note.inst === 'hat') {
    const random = seeded(Math.floor(note.t * 1000) + note.n), long = Math.floor(note.d * RATE);
    let last = 0;
    for (let i = 0; i < long && from + i < left.length; i++) {
      const s = i / RATE, noise = random() * 2 - 1;
      let v = 0;
      if (note.inst === 'kick') v = Math.sin(2 * Math.PI * (48 * s + (90 / 28) * (1 - Math.exp(-28 * s)))) * Math.exp(-14 * s);
      else if (note.inst === 'snare') v = (noise * 0.7 + Math.sin(2 * Math.PI * 185 * s) * 0.4) * Math.exp(-22 * s);
      else v = (noise - last) * 0.6 * Math.exp(-70 * s);
      last = noise;
      left[from + i] += v * note.v * gain; right[from + i] += v * note.v * gain;
    }
    return;
  }
  const i0 = INSTRUMENTS[note.inst] || INSTRUMENTS.pluck, f = hertz(note.n), long = Math.floor((note.d + i0.release) * RATE);
  const side = note.inst === 'pad' ? ((note.n % 12) / 12 - 0.5) * 0.7 : note.inst === 'bass' ? 0 : Math.sin(note.n) * 0.3;
  const weight = i0.wave.reduce((a, b) => a + b, 0);
  for (let i = 0; i < long && from + i < left.length; i++) {
    const s = i / RATE, level = Math.min(1, s / i0.attack) * Math.exp(-i0.fall * s) * (s > note.d ? Math.max(0, 1 - (s - note.d) / i0.release) : 1);
    const phase = 2 * Math.PI * f * s + (i0.shake ? Math.sin(2 * Math.PI * 5.2 * s) * i0.shake * f * Math.min(1, s * 3) / 5.2 : 0);
    let v = 0;
    for (let h = 0; h < i0.wave.length; h++) if (i0.wave[h] && f * (h + 1) < RATE / 2) v += i0.wave[h] * Math.sin(phase * (h + 1));
    v = (v / weight) * level * note.v * gain;
    left[from + i] += v * (1 - side); right[from + i] += v * (1 + side);
  }
}

/** One effect: seconds long, and its value at a moment. Noise is filtered by `soft` (0 bright .. 1 dull). */
const EFFECTS = {
  whoosh: { d: 0.8, soft: 0.85, at: (s, n) => n * Math.sin(Math.PI * Math.min(1, s / 0.8)) ** 2 * 1.6 },
  pop: { d: 0.15, at: (s) => Math.sin(2 * Math.PI * (380 * s + 1800 * s * s)) * Math.exp(-30 * s) },
  click: { d: 0.05, at: (s, n) => n * Math.exp(-160 * s) },
  thud: { d: 0.4, soft: 0.95, at: (s, n) => (Math.sin(2 * Math.PI * 70 * s) + n * 2) * Math.exp(-12 * s) },
  step: { d: 0.12, soft: 0.9, at: (s, n) => n * Math.exp(-40 * s) * 1.6 },
  splash: { d: 1.1, soft: 0.6, at: (s, n) => n * Math.min(1, s * 30) * Math.exp(-4 * s) * 1.4 },
  bell: { d: 1.6, at: (s) => (Math.sin(2 * Math.PI * 880 * s) + 0.5 * Math.sin(2 * Math.PI * 2430 * s)) * Math.exp(-3 * s) * 0.6 },
  chirp: { d: 0.5, at: (s) => Math.sin(2 * Math.PI * (2600 * s + 90 * Math.sin(2 * Math.PI * 11 * s) / 11)) * Math.max(0, Math.sin(Math.PI * (s % 0.17) / 0.11)) * (s % 0.17 < 0.11 ? 0.5 : 0) },
  magic: { d: 1.4, at: (s) => Math.sin(2 * Math.PI * hertz(72 + [0, 4, 7, 11, 12, 16][Math.floor(s * 9) % 6]) * s) * Math.exp(-2.2 * s) * 0.7 },
  roar: { d: 1.4, soft: 0.93, at: (s, n) => (n * 3 + Math.sign(Math.sin(2 * Math.PI * (85 * s - 14 * s * s))) * 0.25) * Math.sin(Math.PI * s / 1.4) * (0.75 + 0.25 * Math.sin(2 * Math.PI * 28 * s)) },
  engine: { d: 2, soft: 0.8, at: (s, n) => (Math.sin(2 * Math.PI * 55 * s) + Math.sin(2 * Math.PI * 112 * s) * 0.6 + n) * 0.45 * Math.min(1, s * 4, (2 - s) * 4) },
  thunder: { d: 3, soft: 0.975, at: (s, n) => n * 6 * Math.min(1, s * 12) * Math.exp(-1.1 * s) },
  laugh: { d: 0.9, at: (s) => Math.sin(2 * Math.PI * (320 * s + 3 * Math.sin(2 * Math.PI * 6 * s))) * Math.max(0, Math.sin(2 * Math.PI * 5.5 * s)) * (1 - s / 0.9) * 0.6 },
  success: { d: 0.9, at: (s) => Math.sin(2 * Math.PI * hertz([72, 76, 79, 84][Math.min(3, Math.floor(s * 8))]) * s) * Math.exp(-2.5 * s) * 0.7 },
};

function addEffect(left, right, name, at, gain = 0.5) {
  const effect = EFFECTS[name] || EFFECTS.pop, random = seeded(seedOf(name + at)), from = Math.floor(at * RATE);
  let held = 0;
  for (let i = 0; i < effect.d * RATE && from + i < left.length; i++) {
    held += (random() * 2 - 1 - held) * (1 - (effect.soft ?? 0));
    const v = effect.at(i / RATE, held) * gain;
    if (from + i >= 0) { left[from + i] += v; right[from + i] += v; }
  }
}

/** The surroundings of a place, for a stretch of the film: wind, sea, rain, forest, night, city, fire, space, water. */
function addAmbience(left, right, kind, start, seconds, gain = 0.18) {
  const random = seeded(seedOf(kind + start)), from = Math.floor(start * RATE), long = Math.floor(seconds * RATE);
  const soft = { rain: 0.45, sea: 0.93, wind: 0.985, forest: 0.98, night: 0.99, city: 0.975, fire: 0.96, space: 0.995, water: 0.8 }[kind] ?? 0.98;
  let a = 0, b = 0;
  for (let i = 0; i < long && from + i < left.length; i++) {
    const s = i / RATE, edge = Math.min(1, s * 2, (seconds - s) * 2);
    a += (random() * 2 - 1 - a) * (1 - soft); b += (random() * 2 - 1 - b) * (1 - soft);
    const swell = kind === 'sea' ? 0.35 + 0.65 * Math.max(0, Math.sin((s * Math.PI * 2) / 7)) : kind === 'wind' ? 0.6 + 0.4 * Math.sin(s * 0.9) * Math.sin(s * 0.37) : 1;
    const lift = Math.min(9, 0.6 / Math.sqrt(1 - soft));
    let l = a * lift * swell, r = b * lift * swell;
    if (kind === 'night') { const c = Math.sin(2 * Math.PI * 4300 * s) * (Math.sin(2 * Math.PI * 14 * s) > 0.2 && s % 0.9 < 0.35 ? 0.25 : 0); l += c; r += c * 0.6; }
    if (kind === 'fire' && random() < 0.0005) { l += (random() - 0.5) * 5; r += (random() - 0.5) * 5; }
    if (kind === 'space') { const hum = Math.sin(2 * Math.PI * 58 * s) * 0.25 + Math.sin(2 * Math.PI * 87 * s) * 0.12; l += hum; r += hum; }
    left[from + i] += l * gain * edge; right[from + i] += r * gain * edge;
  }
  if (kind === 'forest') for (let t = start + 0.6; t < start + seconds - 0.6; t += 1.1 + random() * 2.4) addEffect(left, right, 'chirp', t, 0.06 + random() * 0.08);
}

/** A voice recording laid into the mix at a time; `samples` is one channel at `rate`. */
function addVoice(left, right, samples, rate, at, gain = 1) {
  const from = Math.floor(at * RATE), long = Math.floor((samples.length / rate) * RATE);
  for (let i = 0; i < long && from + i < left.length; i++) {
    const x = (i * rate) / RATE, k = Math.floor(x), v = (samples[k] + ((samples[k + 1] ?? samples[k]) - samples[k]) * (x - k)) * gain;
    left[from + i] += v; right[from + i] += v;
  }
}
/** How loud a recording is, thirty times a second, 0..1: what moves a mouth. */
function loudnessOf(samples, rate, each = 30) {
  const span = Math.max(1, Math.floor(rate / each)), out = [];
  for (let i = 0; i < samples.length; i += span) { let sum = 0, n = 0; for (let k = i; k < Math.min(samples.length, i + span); k++) { sum += samples[k] * samples[k]; n++; } out.push(Math.sqrt(sum / n)); }
  const top = Math.max(0.02, ...out);
  return out.map((v) => Math.min(1, v / top));
}

/**
 * The whole sound track. Music steps back under voices; the end fades; peaks are rounded and not cut.
 * { seconds, music, ambience: [{kind, at, seconds}], effects: [{name, at}], voices: [{samples, rate, at}] }
 */
function mixSound({ seconds, music, ambience = [], effects = [], voices = [] }) {
  const long = Math.max(1, Math.ceil(seconds * RATE)), left = new Float32Array(long), right = new Float32Array(long);
  if (music && music.mood !== 'none') {
    for (const note of composeScore(music, seconds)) addTone(left, right, note, (music.volume ?? 0.6));
    for (const voice of voices) {
      const from = Math.floor((voice.at - 0.25) * RATE), to = Math.floor((voice.at + voice.samples.length / voice.rate + 0.35) * RATE);
      for (let i = Math.max(0, from); i < Math.min(long, to); i++) { const edge = Math.min(1, (i - from) / (0.25 * RATE), (to - i) / (0.35 * RATE)), k = 1 - 0.68 * edge; left[i] *= k; right[i] *= k; }
    }
  }
  for (const a of ambience) addAmbience(left, right, a.kind, a.at, a.seconds, a.volume);
  for (const e of effects) addEffect(left, right, e.name, e.at, e.volume);
  for (const v of voices) addVoice(left, right, v.samples, v.rate, v.at, v.volume ?? 1);
  for (const side of [left, right]) for (let i = 0; i < long; i++) {
    const end = Math.min(1, i / (0.05 * RATE), (long - i) / (1.2 * RATE)), v = side[i] * end;
    side[i] = Math.abs(v) < 0.7 ? v : Math.sign(v) * (0.7 + 0.29 * Math.tanh((Math.abs(v) - 0.7) / 0.29));
  }
  return { left, right, rate: RATE };
}

/**
 * Motion graphics over a shot: words that arrive, shapes, lines that draw themselves, counters, charts, pictures and
 * name bars. Places are shares of the frame (0..1, from the top left), sizes are shares of its shorter side, so one film
 * fits wide, tall and square. Everything depends on the moment alone. Xroga's own code.
 */
const gClamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const CURVES = {
  smooth: (t) => t * t * (3 - 2 * t),
  out: (t) => 1 - (1 - t) ** 3,
  back: (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
  elastic: (t) => (t === 0 || t === 1 ? t : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
  linear: (t) => t,
};

/** How a piece stands at a time of its shot: seen at all, how far it has arrived and how far it has left. */
function stageOf(item, into, seconds) {
  const at = item.at ?? 0, until = item.until ?? seconds, take = item.take ?? 0.7;
  if (into < at || into > until) return null;
  const arrived = gClamp((into - at) / take), leaving = item.out === false || until >= seconds ? 0 : gClamp((into - (until - 0.4)) / 0.4);
  return { arrived, leaving, age: into - at, eased: CURVES[item.ease || (item.in === 'pop' ? 'back' : 'out')](arrived) };
}

/** A property that changes over the shot: a number, or [[time, value], ...]. */
function valueAt(value, into, otherwise) {
  if (value === undefined) return otherwise;
  if (!Array.isArray(value) || !Array.isArray(value[0])) return value;
  const next = value.findIndex(([t]) => t > into);
  if (next === 0) return value[0][1];
  if (next < 0) return value[value.length - 1][1];
  const [t0, a] = value[next - 1], [t1, b] = value[next], k = CURVES.smooth(gClamp((into - t0) / (t1 - t0 || 1)));
  return Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * k) : a + (b - a) * k;
}

const PALETTE = ['#5b8cff', '#ff7a59', '#2fc6a0', '#f4c542', '#b57bff', '#ff5d8f'];

/** A number as it is read, with its separators: 12,480 or 3.5M. */
function sayNumber(value, item) {
  const decimals = item.decimals ?? 0;
  if (item.short && Math.abs(value) >= 1000) { const step = Math.abs(value) >= 1e9 ? [1e9, 'B'] : Math.abs(value) >= 1e6 ? [1e6, 'M'] : [1e3, 'K']; return (item.before || '') + (value / step[0]).toFixed(1).replace(/\.0$/, '') + step[1] + (item.after || ''); }
  return (item.before || '') + value.toLocaleString(item.locale || 'en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + (item.after || '');
}

function roundedBox(c, x, y, w, h, r) {
  c.beginPath();
  c.roundRect(x, y, w, h, Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2)));
}

/** Words that arrive by 'fade' | 'rise' | 'pop' | 'type' | 'words' | 'letters' | 'wipe'. */
function drawWords(c, item, stage, x, y, size, font) {
  const text = String(item.text ?? ''), way = item.in || 'rise', weight = item.weight || 700;
  c.font = `${weight} ${size}px ${item.font || font}`;
  c.textBaseline = 'middle';
  c.direction = /[֐-ࣿ]/.test(text) ? 'rtl' : 'ltr';
  const align = item.align || 'center', rows = [];
  for (const paragraph of text.split('\n')) {
    let row = '';
    for (const word of paragraph.split(' ')) { const next = row ? row + ' ' + word : word; if (row && c.measureText(next).width > (item.width ?? 0.86) * c.canvas.width) { rows.push(row); row = word; } else row = next; }
    rows.push(row);
  }
  const paint = () => (item.gradient ? (() => { const g = c.createLinearGradient(x - size * 4, y, x + size * 4, y + size); item.gradient.forEach((colour, i) => g.addColorStop(i / Math.max(1, item.gradient.length - 1), colour)); return g; })() : item.color || '#ffffff');
  const show = (piece, px, py) => {
    if (item.outline !== false) { c.lineJoin = 'round'; c.lineWidth = size * 0.14; c.strokeStyle = item.outline || 'rgba(8,8,20,0.45)'; c.strokeText(piece, px, py); }
    c.fillStyle = paint(); c.fillText(piece, px, py);
  };
  const typed = way === 'type' ? Math.round(text.length * gClamp(stage.age / Math.max(0.2, item.take ?? text.length / 24))) : Infinity;
  let used = 0, piece = 0;
  rows.forEach((row, r) => {
    const py = y + (r - (rows.length - 1) / 2) * size * 1.22, wide = c.measureText(row).width, left = align === 'left' ? x : align === 'right' ? x - wide : x - wide / 2;
    c.textAlign = 'left';
    if (way === 'words' || way === 'letters') {
      const parts = way === 'words' ? row.split(/(?<= )/) : Array.from(new Intl.Segmenter().segment(row), (s) => s.segment);
      let px = left;
      for (const part of parts) {
        const k = CURVES.back(gClamp((stage.age - piece * (item.stagger ?? (way === 'words' ? 0.16 : 0.035))) / 0.45)), base = c.globalAlpha;
        c.globalAlpha = base * gClamp(k);
        show(part, px, py + (1 - k) * size * 0.7);
        c.globalAlpha = base;
        px += c.measureText(part).width; piece++;
      }
    } else if (way === 'type') {
      show(row.slice(0, Math.max(0, typed - used)), left, py);
      used += row.length + 1;
    } else if (way === 'wipe') {
      c.save(); c.beginPath(); c.rect(left - size, py - size, (wide + size * 2) * stage.eased, size * 2); c.clip(); show(row, left, py); c.restore();
    } else show(row, left, py);
  });
}

const DRAWN = {
  text(c, item, stage, box) { drawWords(c, item, stage, box.x, box.y, box.size(item.size ?? 0.07), box.font); },
  box(c, item, stage, box) {
    const w = (item.width ?? 0.4) * box.width, h = (item.height ?? 0.2) * box.height;
    roundedBox(c, box.x - w / 2, box.y - h / 2, w, h, box.size(item.round ?? 0.02));
    if (item.color !== 'none') { c.fillStyle = item.color || 'rgba(12,14,28,0.72)'; c.fill(); }
    if (item.border) { c.lineWidth = box.size(item.thick ?? 0.005); c.strokeStyle = item.border; c.stroke(); }
  },
  circle(c, item, stage, box) {
    c.beginPath(); c.arc(box.x, box.y, box.size(item.size ?? 0.1) / 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (item.in === 'draw' ? stage.eased : 1));
    if (item.color !== 'none' && item.in !== 'draw') { c.fillStyle = item.color || '#5b8cff'; c.fill(); }
    if (item.border || item.in === 'draw') { c.lineWidth = box.size(item.thick ?? 0.008); c.lineCap = 'round'; c.strokeStyle = item.border || item.color || '#5b8cff'; c.stroke(); }
  },
  line(c, item, stage, box) {
    const points = (item.points || []).map(([px, py]) => [px * box.width, py * box.height]);
    if (points.length < 2) return;
    const lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
    let left = lengths.reduce((a, b) => a + b, 0) * stage.eased, tip = points[0], from = points[0];
    c.lineWidth = box.size(item.thick ?? 0.008); c.lineCap = c.lineJoin = 'round'; c.strokeStyle = item.color || '#ffffff';
    c.beginPath(); c.moveTo(...points[0]);
    for (let i = 0; i < lengths.length && left > 0; i++) { const k = Math.min(1, left / (lengths[i] || 1)); from = points[i]; tip = [points[i][0] + (points[i + 1][0] - points[i][0]) * k, points[i][1] + (points[i + 1][1] - points[i][1]) * k]; c.lineTo(...tip); left -= lengths[i]; }
    c.stroke();
    if (item.arrow && stage.arrived > 0.05) { const a = Math.atan2(tip[1] - from[1], tip[0] - from[0]), s = box.size(item.thick ?? 0.008) * 3.2; c.beginPath(); c.moveTo(tip[0] - Math.cos(a - 0.5) * s, tip[1] - Math.sin(a - 0.5) * s); c.lineTo(...tip); c.lineTo(tip[0] - Math.cos(a + 0.5) * s, tip[1] - Math.sin(a + 0.5) * s); c.stroke(); }
  },
  path(c, item, stage, box) {
    // An SVG path drawn in a square of the given size, 0..100 across: icons, logos, symbols.
    const side = box.size(item.size ?? 0.2);
    c.translate(box.x - side / 2, box.y - side / 2); c.scale(side / (item.view ?? 100), side / (item.view ?? 100));
    const shape = new Path2D(item.d || '');
    if (item.in === 'draw') { c.setLineDash([2000]); c.lineDashOffset = 2000 * (1 - stage.eased); c.lineWidth = item.thick ?? 3; c.strokeStyle = item.color || '#ffffff'; c.stroke(shape); if (stage.arrived >= 1 && item.fill) { c.fillStyle = item.fill; c.fill(shape); } }
    else { c.fillStyle = item.color || '#ffffff'; c.fill(shape); }
  },
  number(c, item, stage, box) {
    const k = CURVES.out(gClamp(stage.age / (item.take ?? 1.6))), from = item.from ?? 0, value = from + ((item.value ?? 0) - from) * k;
    const size = box.size(item.size ?? 0.16);
    drawWords(c, { ...item, text: sayNumber(value, item), in: 'fade' }, stage, box.x, box.y, size, box.font);
    if (item.label) drawWords(c, { text: item.label, in: 'fade', color: item.labelColor || item.color, weight: 500, font: item.font }, stage, box.x, box.y + size * 0.85, size * 0.3, box.font);
  },
  chart(c, item, stage, box) {
    const data = (item.data || []).map((d, i) => (typeof d === 'number' ? { value: d, label: '' } : d)).map((d, i) => ({ ...d, color: d.color || (item.colors || PALETTE)[i % (item.colors || PALETTE).length] }));
    if (!data.length) return;
    const w = (item.width ?? 0.7) * box.width, h = (item.height ?? 0.5) * box.height, left = box.x - w / 2, top = box.y - h / 2, size = box.size(item.size ?? 0.032), ink = item.color || '#ffffff';
    c.font = `600 ${size}px ${item.font || box.font}`; c.textBaseline = 'middle';
    const grow = (i) => CURVES.out(gClamp((stage.age - i * (item.stagger ?? 0.12)) / (item.take ?? 1)));
    if (item.kind === 'pie' || item.kind === 'ring') {
      const total = data.reduce((sum, d) => sum + Math.max(0, d.value), 0) || 1, r = Math.min(h, w) / 2, whole = CURVES.smooth(gClamp(stage.age / (item.take ?? 1.4))) * Math.PI * 2;
      let turned = 0;
      for (const d of data) {
        const a = (Math.max(0, d.value) / total) * Math.PI * 2, from = -Math.PI / 2 + Math.min(turned, whole), to = -Math.PI / 2 + Math.min(turned + a, whole);
        turned += a;
        if (to <= from) continue;
        c.beginPath(); c.arc(box.x, box.y, r, from, to); if (item.kind === 'ring') c.arc(box.x, box.y, r * 0.6, to, from, true); else c.lineTo(box.x, box.y); c.closePath(); c.fillStyle = d.color; c.fill();
        const middle = (from + to) / 2;
        if (d.label && whole >= turned) { c.fillStyle = ink; c.textAlign = Math.cos(middle) < 0 ? 'right' : 'left'; c.fillText(`${d.label} ${Math.round((d.value / total) * 100)}%`, box.x + Math.cos(middle) * r * 1.1, box.y + Math.sin(middle) * r * 1.1); }
      }
      return;
    }
    const top2 = item.max ?? Math.max(...data.map((d) => d.value), 0), low = Math.min(0, item.min ?? 0, ...data.map((d) => d.value)), span = top2 - low || 1, base = top + h - size * 1.6, tall = h - size * 3.2;
    const yOf = (v) => base - ((v - low) / span) * tall;
    const solid = c.globalAlpha;
    c.globalAlpha = solid * 0.35; c.strokeStyle = ink; c.lineWidth = size * 0.08; c.beginPath(); c.moveTo(left, yOf(0)); c.lineTo(left + w, yOf(0)); c.stroke();
    c.globalAlpha = solid;
    c.textAlign = 'center';
    if (item.kind === 'line') {
      const xOf = (i) => left + (w * (i + 0.5)) / data.length, share = CURVES.smooth(gClamp(stage.age / (item.take ?? 1.8))) * (data.length - 1);
      c.strokeStyle = data[0].color; c.lineWidth = size * 0.22; c.lineJoin = c.lineCap = 'round'; c.beginPath();
      for (let i = 0; i < data.length; i++) {
        if (i > share + 1) break;
        const k = Math.min(1, share - i + 1), px = i ? xOf(i - 1) + (xOf(i) - xOf(i - 1)) * k : xOf(0), py = i ? yOf(data[i - 1].value) + (yOf(data[i].value) - yOf(data[i - 1].value)) * k : yOf(data[0].value);
        if (i) c.lineTo(px, py); else c.moveTo(px, py);
      }
      c.stroke();
      data.forEach((d, i) => { if (i > share) return; c.fillStyle = data[0].color; c.beginPath(); c.arc(xOf(i), yOf(d.value), size * 0.28, 0, Math.PI * 2); c.fill(); c.fillStyle = ink; c.fillText(sayNumber(d.value, item), xOf(i), yOf(d.value) - size); c.fillText(d.label, xOf(i), base + size); });
      return;
    }
    const slot = w / data.length, wide = slot * 0.66;
    data.forEach((d, i) => {
      const k = grow(i), x = left + slot * i + (slot - wide) / 2, y = yOf(d.value * k);
      roundedBox(c, x, Math.min(y, yOf(0)), wide, Math.abs(yOf(0) - y), size * 0.4); c.fillStyle = d.color; c.fill();
      c.fillStyle = ink;
      if (k > 0.05) c.fillText(sayNumber(d.value * k, item), x + wide / 2, y - size * 0.8);
      c.fillText(d.label, x + wide / 2, base + size, slot * 0.96);
    });
  },
  lower(c, item, stage, box) {
    // The bar with a name and what the person or thing is, low on one side.
    const size = box.size(item.size ?? 0.05), x = (item.x ?? 0.06) * box.width, y = (item.y ?? 0.8) * box.height, font = item.font || box.font;
    c.font = `700 ${size}px ${font}`; const first = c.measureText(item.text || '').width;
    c.font = `500 ${size * 0.6}px ${font}`; const wide = Math.max(first, c.measureText(item.sub || '').width) + size * 1.2, tall = size * (item.sub ? 2.2 : 1.6);
    c.save(); c.beginPath(); c.rect(x, y - size, wide * stage.eased, tall + size); c.clip();
    c.fillStyle = item.background || 'rgba(12,14,28,0.78)'; roundedBox(c, x, y - size * 0.8, wide, tall, size * 0.2); c.fill();
    c.fillStyle = item.accent || '#5b8cff'; c.fillRect(x, y - size * 0.8, size * 0.18, tall);
    c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = item.color || '#ffffff';
    c.font = `700 ${size}px ${font}`; c.fillText(item.text || '', x + size * 0.6, y);
    if (item.sub) { c.globalAlpha *= 0.8; c.font = `500 ${size * 0.6}px ${font}`; c.fillText(item.sub, x + size * 0.6, y + size * 0.85); }
    c.restore();
  },
  picture(c, item, stage, box, pictures) {
    const image = pictures.get(item.src);
    if (!image) return;
    const w = (item.width ?? 0.4) * box.width, h = w * (image.height / image.width);
    roundedBox(c, box.x - w / 2, box.y - h / 2, w, h, box.size(item.round ?? 0.02)); c.clip();
    c.drawImage(image, box.x - w / 2, box.y - h / 2, w, h);
  },
  burst(c, item, stage, box) {
    const many = item.many ?? 80, reach = box.size(item.size ?? 0.5), colours = item.colors || PALETTE;
    for (let i = 0; i < many; i++) {
      const a = (i * 2.399963) % (Math.PI * 2), v = 0.35 + ((i * 0.618034) % 1) * 0.65, t = stage.age / (item.take ?? 1.6);
      if (t > 1) return;
      const out = CURVES.out(t) * reach * v, x = box.x + Math.cos(a) * out, y = box.y + Math.sin(a) * out + t * t * reach * 0.5, s = box.size(0.014) * (1 - t * 0.6);
      c.save(); c.translate(x, y); c.rotate(a + t * 9 * (i % 2 ? 1 : -1)); c.fillStyle = colours[i % colours.length]; c.globalAlpha *= 1 - t * t; c.fillRect(-s / 2, -s, s, s * 2); c.restore();
    }
  },
};

/** Draws a shot's `graphics` at a time of the shot onto the frame. `pictures` holds the loaded images by address. */
function drawGraphics(c, items, into, seconds, width, height, { font = 'system-ui, "Segoe UI", Arial, sans-serif', pictures = new Map() } = {}) {
  for (const item of items || []) {
    const draw = DRAWN[item.type];
    const stage = stageOf(item, into, seconds);
    if (!draw || !stage) continue;
    const short = Math.min(width, height);
    const [px, py] = valueAt(item.path, into, [item.x ?? 0.5, item.y ?? 0.5]), box = { width, height, font, x: px * width, y: py * height, size: (share) => share * short };
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    const way = item.in || (item.type === 'text' ? 'rise' : 'fade');
    let alpha = valueAt(item.opacity, into, 1) * (1 - stage.leaving), grow = valueAt(item.scale, into, 1);
    if (!['words', 'letters', 'type', 'draw', 'wipe'].includes(way)) alpha *= gClamp(stage.arrived * (way === 'none' ? 1e9 : 2));
    const shift = { rise: [0, 0.06], drop: [0, -0.06], left: [-0.25, 0], right: [0.25, 0] }[way];
    if (shift) c.translate(shift[0] * (1 - stage.eased) * width, shift[1] * (1 - stage.eased) * height);
    if (way === 'pop' || way === 'zoom') grow *= way === 'zoom' ? 0.4 + 0.6 * stage.eased : stage.eased;
    c.globalAlpha = gClamp(alpha);
    c.translate(box.x, box.y); c.rotate((valueAt(item.turn, into, 0) * Math.PI) / 180); c.scale(Math.max(0, grow), Math.max(0, grow)); c.translate(-box.x, -box.y);
    draw(c, item, stage, box, pictures);
    c.restore();
  }
}

/**
 * The finish of a film, laid over each drawn frame: light that glows, a colour grade, darker corners, grain and cinema
 * bars. Xroga's own code.
 */
const GRADES = {
  warm: ['rgba(255,150,60,0.16)', 'soft-light'],
  cold: ['rgba(70,130,255,0.18)', 'soft-light'],
  teal: ['rgba(0,160,170,0.16)', 'soft-light'],
  golden: ['rgba(255,196,80,0.22)', 'overlay'],
  dusk: ['rgba(120,70,200,0.18)', 'soft-light'],
  grey: ['#808080', 'saturation'],
  old: ['rgba(150,100,40,0.55)', 'color'],
};

/** A .cube colour table as film and grading programs write it: { size, table }. */
function readCube(text) {
  const size = Number(/^\s*LUT_3D_SIZE\s+(\d+)/m.exec(text)?.[1]);
  const rows = String(text).split(/\r?\n/).filter((line) => /^\s*-?[\d.]/.test(line)).map((line) => line.trim().split(/\s+/).map(Number));
  return size > 1 && rows.length >= size ** 3 ? { size, table: Float32Array.from(rows.slice(0, size ** 3).flat()) } : null;
}

/**
 * A grade made for this film, the way a colourist sets it: { lift, gamma, gain } (a number or [r, g, b]; 0, 1 and 1 leave
 * the picture as it is), contrast, saturation, temperature (-1 cold to 1 warm), and cube, the text of a .cube colour
 * table. The pixels are changed in place.
 */
function gradePixels(data, grade) {
  const three = (value, or) => (Array.isArray(value) ? value : [value ?? or, value ?? or, value ?? or]);
  const lift = three(grade.lift, 0), gamma = three(grade.gamma, 1), gain = three(grade.gain, 1), contrast = grade.contrast ?? 1, warm = grade.temperature || 0;
  const tables = [0, 1, 2].map((k) => Uint8ClampedArray.from({ length: 256 }, (_, i) => {
    let v = (i / 255) * gain[k] * (1 + warm * 0.12 * (1 - k)) + lift[k] * (1 - i / 255);
    v = Math.max(0, v) ** (1 / Math.max(0.05, gamma[k]));
    return ((v - 0.5) * contrast + 0.5) * 255;
  }));
  const saturation = grade.saturation ?? 1, cube = grade.cube ? (grade.read ||= readCube(grade.cube)) : null;
  for (let i = 0; i < data.length; i += 4) {
    let r = tables[0][data[i]], g = tables[1][data[i + 1]], b = tables[2][data[i + 2]];
    if (saturation !== 1) { const grey = r * 0.2126 + g * 0.7152 + b * 0.0722; r = grey + (r - grey) * saturation; g = grey + (g - grey) * saturation; b = grey + (b - grey) * saturation; }
    if (cube) {
      const n = cube.size - 1, at = (v) => Math.round((Math.min(255, Math.max(0, v)) / 255) * n), o = (at(r) + at(g) * cube.size + at(b) * cube.size * cube.size) * 3;
      r = cube.table[o] * 255; g = cube.table[o + 1] * 255; b = cube.table[o + 2] * 255;
    }
    data[i] = r; data[i + 1] = g; data[i + 2] = b;
  }
  return data;
}

/** look: { glow: 0..1, grade: 'warm'|... or a grade of this film's own (see gradePixels), vignette: 0..1, grain: 0..1, bars: true } on the film or on one shot. */
function finishFrame(c, look, time, spare) {
  const { width, height } = c.canvas;
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  if (look.glow > 0) {
    // The picture, small and only its bright parts, laid back over itself as light.
    const small = spare.glow || (spare.glow = Object.assign(document.createElement('canvas'), { width: Math.ceil(width / 6), height: Math.ceil(height / 6) })), s = small.getContext('2d');
    s.globalCompositeOperation = 'source-over'; s.filter = 'blur(3px) brightness(0.82) contrast(2.2)'; s.drawImage(c.canvas, 0, 0, small.width, small.height); s.filter = 'none';
    c.globalCompositeOperation = 'screen'; c.globalAlpha = Math.min(1, look.glow); c.drawImage(small, 0, 0, width, height);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }
  if (look.grade && typeof look.grade === 'object') { const picture = c.getImageData(0, 0, width, height); gradePixels(picture.data, look.grade); c.putImageData(picture, 0, 0); }
  const grade = GRADES[look.grade];
  if (grade) { c.fillStyle = grade[0]; c.globalCompositeOperation = grade[1]; c.fillRect(0, 0, width, height); c.globalCompositeOperation = 'source-over'; }
  const dark = look.vignette ?? 0.25;
  if (dark > 0) { const g = c.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.35, width / 2, height / 2, Math.hypot(width, height) * 0.6); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${Math.min(1, dark)})`); c.fillStyle = g; c.fillRect(0, 0, width, height); }
  if (look.grain > 0) {
    const tile = spare.grain || (spare.grain = (() => { const t = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }), g = t.getContext('2d'), data = g.createImageData(256, 256); let n = 12345; for (let i = 0; i < data.data.length; i += 4) { n = (Math.imul(n, 1103515245) + 12345) | 0; const v = (n >>> 16) & 255; data.data[i] = data.data[i + 1] = data.data[i + 2] = v; data.data[i + 3] = 255; } g.putImageData(data, 0, 0); return t; })());
    const frame = Math.floor(time * 24);
    c.globalAlpha = look.grain * 0.18; c.globalCompositeOperation = 'overlay';
    for (let x = -((frame * 97) % 256); x < width; x += 256) for (let y = -((frame * 61) % 256); y < height; y += 256) c.drawImage(tile, x, y);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }
  if (look.bars) { const bar = Math.max(0, (height - width / 2.39) / 2); c.fillStyle = '#000000'; c.fillRect(0, 0, width, bar); c.fillRect(0, height - bar, width, bar); }
  c.restore();
}

/**
 * One frame with the blur of movement: several moments of the shutter drawn and averaged. `draw(t)` draws onto the
 * canvas of `c`; used only while saving, where time is not short.
 */
function blurred(c, draw, time, each, samples, spare) {
  if (samples < 2) { draw(time); return; }
  const sheet = spare.blur || (spare.blur = Object.assign(document.createElement('canvas'), { width: c.canvas.width, height: c.canvas.height })), s = sheet.getContext('2d', { alpha: false });
  for (let k = 0; k < samples; k++) {
    draw(time + (k / samples) * each * 0.5);
    s.globalAlpha = 1 / (k + 1);
    s.drawImage(c.canvas, 0, 0);
  }
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(sheet, 0, 0); c.restore();
}
/**
 * Takes a plain backdrop (green or blue screen) out of picture pixels, in place: keyOut(picture.data, { key: '#00d040' }).
 * near is how close to the key colour is fully gone, soft how far the edge fades; the key's glow on the subject's edge
 * is taken off too.
 */
function keyOut(data, { key = '#00d040', near = 0.16, soft = 0.12 } = {}) {
  const c = [1, 3, 5].map((at) => parseInt(key.slice(at, at + 2), 16));
  // Compared by colour and not by brightness, so a shaded fold of the screen goes as well.
  const colour = (r, g, b) => [-0.169 * r - 0.331 * g + 0.5 * b, 0.5 * r - 0.419 * g - 0.081 * b];
  const [ku, kv] = colour(...c), main = c.indexOf(Math.max(...c));
  for (let i = 0; i < data.length; i += 4) {
    const [u, v] = colour(data[i], data[i + 1], data[i + 2]), far = Math.hypot(u - ku, v - kv) / 255;
    const keep = Math.min(1, Math.max(0, (far - near) / Math.max(0.001, soft)));
    data[i + 3] *= keep;
    if (keep < 1 || far < near + soft * 2) { const others = Math.max(data[i + ((main + 1) % 3)], data[i + ((main + 2) % 3)]); if (data[i + main] > others) data[i + main] = others; }
  }
  return data;
}

/**
 * A recorded line made to sound different: lower or higher at the same pace, a machine, a telephone, a hall. These are
 * changed voices, not anyone else's voice. Xroga's own code.
 */
/** The same pace at another pitch: short overlapping pieces, each read faster or slower than it was written. */
function shiftPitch(samples, rate, ratio) {
  const piece = Math.max(64, Math.round(rate * 0.045)), hop = piece >> 1, out = new Float32Array(samples.length);
  for (let start = -hop; start < samples.length; start += hop) {
    for (let i = 0; i < piece; i++) {
      const to = start + i, from = start + hop + (i - hop) * ratio, k = Math.floor(from);
      if (to < 0 || to >= out.length || k < 0 || k + 1 >= samples.length) continue;
      out[to] += (samples[k] + (samples[k + 1] - samples[k]) * (from - k)) * Math.sin((Math.PI * (i + 0.5)) / piece) ** 2;
    }
  }
  return out;
}

/** Keeps only what lies between two pitches, as a small loudspeaker does. */
function between(samples, rate, low, high) {
  const up = Math.exp((-2 * Math.PI * low) / rate), down = 1 - Math.exp((-2 * Math.PI * high) / rate), out = new Float32Array(samples.length);
  let was = 0, kept = 0, soft = 0, softer = 0;
  for (let i = 0; i < samples.length; i++) {
    kept = up * (kept + samples[i] - was); was = samples[i];
    soft += down * (kept - soft); softer += down * (soft - softer);
    out[i] = softer;
  }
  return out;
}

function repeats(samples, rate, each, fade, times) {
  const gap = Math.round(rate * each), out = new Float32Array(samples.length + gap * times);
  out.set(samples);
  for (let n = 1; n <= times; n++) for (let i = 0; i < samples.length; i++) out[i + gap * n] += samples[i] * fade ** n;
  return out;
}

const VOICES = {
  deep: (s, rate) => shiftPitch(s, rate, 0.76),
  high: (s, rate) => shiftPitch(s, rate, 1.32),
  child: (s, rate) => shiftPitch(s, rate, 1.55),
  giant: (s, rate) => repeats(shiftPitch(s, rate, 0.6), rate, 0.09, 0.35, 2),
  robot: (s, rate) => s.map((v, i) => v * (0.25 + 0.75 * Math.sin((2 * Math.PI * 55 * i) / rate)) * 1.4),
  telephone: (s, rate) => between(s, rate, 450, 2800).map((v) => Math.max(-0.7, Math.min(0.7, v * 2.2))),
  radio: (s, rate) => between(s, rate, 300, 3800).map((v, i) => Math.tanh(v * 3) * 0.6 + Math.sin(i * 12.9898) * Math.sin(i * 4.1414) * 0.012),
  echo: (s, rate) => repeats(s, rate, 0.28, 0.45, 3),
  hall: (s, rate) => repeats(repeats(s, rate, 0.043, 0.55, 4), rate, 0.071, 0.4, 4),
};

/** A line as it should sound; an unknown or missing name leaves it as recorded. */
function changeVoice(sample, name) {
  const change = VOICES[name];
  return sample && change ? { samples: change(sample.samples, sample.rate), rate: sample.rate } : sample;
}

/**
 * The changes from one shot to the next, and the words of a film as a subtitle file. Xroga's own code.
 */
const softly = (t) => t * t * (3 - 2 * t);

/** Each draws what is left of the shot before over the new one; `k` runs 0..1. */
const JOINS = {
  fade(c, old, k, w, h) { c.globalAlpha = 1 - k; c.drawImage(old, 0, 0, w, h); },
  wipe(c, old, k, w, h) { const x = w * softly(k); c.drawImage(old, x, 0, w - x, h, x, 0, w - x, h); },
  'wipe-up'(c, old, k, w, h) { const left = h * (1 - softly(k)); if (left >= 1) c.drawImage(old, 0, 0, w, left, 0, 0, w, left); },
  slide(c, old, k, w, h) { c.drawImage(old, -w * softly(k), 0, w, h); },
  drop(c, old, k, w, h) { c.drawImage(old, 0, h * softly(k), w, h); },
  push(c, old, k, w, h) {
    const x = w * softly(k), next = c.canvas;
    c.drawImage(next, 0, 0, w - x, h, x, 0, w - x, h);
    c.drawImage(old, x, 0, w - x, h, 0, 0, w - x, h);
  },
  zoom(c, old, k, w, h) { const grow = 1 + softly(k) * 0.6; c.globalAlpha = 1 - k; c.drawImage(old, (w - w * grow) / 2, (h - h * grow) / 2, w * grow, h * grow); },
  circle(c, old, k, w, h) { c.beginPath(); c.rect(0, 0, w, h); c.arc(w / 2, h / 2, softly(k) * Math.hypot(w, h) * 0.55, 0, Math.PI * 2, true); c.clip('evenodd'); c.drawImage(old, 0, 0, w, h); },
  blinds(c, old, k, w, h) { const tall = h / 9, left = tall * (1 - softly(k)); if (left < 1) return; for (let i = 0; i < 9; i++) c.drawImage(old, 0, i * tall, w, left, 0, i * tall, w, left); },
  clock(c, old, k, w, h) { c.beginPath(); c.moveTo(w / 2, h / 2); c.arc(w / 2, h / 2, Math.hypot(w, h), -Math.PI / 2 + softly(k) * Math.PI * 2, Math.PI * 1.5); c.clip(); c.drawImage(old, 0, 0, w, h); },
};

function joinShots(c, old, cut, k, width, height) {
  const join = JOINS[cut];
  if (!join || k >= 1) return;
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  join(c, old, k, width, height);
  c.restore();
}

/** Every spoken line with its place in the whole film, as SRT or WebVTT. */
function subtitlesOf(rows, format = 'srt') {
  const vtt = format === 'vtt', stamp = (s) => { const ms = Math.round(s * 1000), two = (v, n = 2) => String(v).padStart(n, '0'); return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)}${vtt ? '.' : ','}${two(ms % 1000, 3)}`; };
  const lines = rows.flatMap(({ shot, start }) => shot.lines?.filter((line) => line.text).map((line) => ({ from: start + line.at, to: start + line.at + line.seconds, text: String(line.text).replace(/\n{2,}/g, '\n') })) || []).sort((a, b) => a.from - b.from);
  return (vtt ? 'WEBVTT\n\n' : '') + lines.map((line, i) => `${vtt ? '' : `${i + 1}\n`}${stamp(line.from)} --> ${stamp(line.to)}\n${line.text}\n`).join('\n');
}

/**
 * A designed thing as something to take elsewhere: movements baked into the 3D file for a game engine, a solid for a 3D
 * printer, and a sheet of drawn frames for a 2D game. Xroga's own code.
 */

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

/**
 * An original animated film from a description: a cast, places, shots, voices and music, played in the page and saved as
 * a video file, and the same bodies shown as a product to turn around. Every frame is drawn for its own moment, so a slow
 * device only takes longer. Xroga's own code; the app hands in three.js (3D) and mediabunny (saving).
 */

const LIGHT = {
  day: { sky: ['#4f9be8', '#d8eefc'], sun: '#fff3df', power: 2.6, angle: [4, 9, 6], fill: ['#cfe6ff', '#7a6a4a', 1.1] },
  dawn: { sky: ['#53629e', '#ffc7a3'], sun: '#ffc9a0', power: 2.0, angle: [-9, 2.5, 4], fill: ['#b9c4ff', '#6a5048', 0.9] },
  sunset: { sky: ['#3b3a7a', '#ff9a56'], sun: '#ff9d4d', power: 2.8, angle: [9, 2.4, 3], fill: ['#c3b4ff', '#8a5a48', 1.5] },
  night: { sky: ['#050a1f', '#1c2b55'], sun: '#a9c2ff', power: 1.1, angle: [-5, 8, 3], fill: ['#6f86c9', '#232a40', 1.4], near: 0.7, stars: true },
  overcast: { sky: ['#8593a3', '#c9d1d8'], sun: '#e8eef5', power: 1.2, angle: [2, 9, 4], fill: ['#dfe6ee', '#6c6a66', 1.6] },
  studio: { sky: ['#e9eaee', '#bfc2ca'], sun: '#ffffff', power: 2.0, angle: [5, 8, 7], fill: ['#ffffff', '#9a9aa4', 1.4] },
  cave: { sky: ['#07070b', '#171019'], sun: '#ffb26b', power: 1.6, angle: [1, 3, 2], fill: ['#6a5280', '#2a1c22', 1.2] },
};
const WEATHER = {
  rain: { many: 1400, fall: 11, drift: 1, colour: '#cfe4ff', size: 0.035, long: 7 },
  snow: { many: 900, fall: 0.9, drift: 0.5, colour: '#ffffff', size: 0.06 },
  leaves: { many: 160, fall: 0.6, drift: 1.1, colour: '#d98a32', size: 0.12 },
  petals: { many: 220, fall: 0.45, drift: 0.9, colour: '#ffc4d8', size: 0.09 },
  sparks: { many: 200, fall: -1.4, drift: 0.4, colour: '#ffb347', size: 0.05 },
  bubbles: { many: 220, fall: -0.7, drift: 0.2, colour: '#d6f4ff', size: 0.07 },
  fireflies: { many: 90, fall: 0.02, drift: 0.8, colour: '#e9ff7a', size: 0.08, blink: true },
  dust: { many: 300, fall: 0.05, drift: 0.3, colour: '#f3e2c0', size: 0.03 },
  stars: { many: 700, fall: 0, drift: 0, colour: '#ffffff', size: 0.08, blink: true },
};
const fail = (message) => { throw new Error(message); };
const sheet = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const ease = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a.map((v, i) => v + ((b[i] ?? v) - v) * t);

/** A line of words lasts this long when no recording says otherwise. */
const readFor = (text) => String(text).trim().split(/\s+/).length / 2.5 + 0.7;

/** What a set may hold, filled in. */
function setOf(film, name) {
  const set = (typeof name === 'object' ? name : film.sets?.[name]) || {};
  const light = LIGHT[set.light] || LIGHT.day;
  return { ...set, light, sky: typeof set.sky === 'string' ? [set.sky, set.sky] : set.sky || light.sky };
}
const castOf = (film, who) => (typeof who === 'object' ? who : film.cast?.[who]) || fail(`The film has no "${who}" in its cast.`);

/** Words that are wrong in a film before it is drawn: unknown names, shots with nothing to see. */
function checkFilm(film) {
  const problems = [];
  if (!film.shots?.length) problems.push('The film has no shots.');
  (film.shots || []).forEach((shot, i) => {
    const where = `Shot ${i + 1}`;
    if (typeof shot.set === 'string' && !film.sets?.[shot.set]) problems.push(`${where} uses the set "${shot.set}", which is not in sets.`);
    for (const actor of shot.actors || []) if (typeof actor.who === 'string' && !film.cast?.[actor.who]) problems.push(`${where} has "${actor.who}", who is not in the cast.`);
    for (const line of [].concat(shot.say || [])) if (!line.text && !line.audio) problems.push(`${where} has a line with neither text nor audio.`);
    if (!shot.actors?.length && !shot.title && !shot.set && !shot.graphics?.length) problems.push(`${where} has nothing to see: give it a set, actors, graphics or a title.`);
    for (const actor of shot.actors || []) for (const thing of actor.holds ? [].concat(actor.holds) : []) if (typeof (thing.what ?? thing) === 'string' && !film.cast?.[thing.what ?? thing]) problems.push(`${where}: "${actor.who}" holds "${thing.what ?? thing}", which is not in the cast.`);
  });
  for (const [name, model] of Object.entries(film.cast || {})) if (!(model.parts || []).length) problems.push(`"${name}" in the cast has no parts.`);
  return problems;
}

/** The loudness of the line being said by someone at a time of a shot, for the mouth. */
function mouthAt(lines, who, into) {
  for (const line of lines) {
    if (line.who !== who || into < line.at || into > line.at + line.seconds) continue;
    const k = into - line.at;
    return line.loud ? line.loud[Math.floor(k * 30)] || 0 : Math.abs(Math.sin(k * 11) * Math.sin(k * 4.3 + 1)) * 0.9;
  }
  return 0;
}

// ---- Three dimensions ----

function worldOf(THREE, film, set, width, height) {
  const scene = new THREE.Scene(), moving = [];
  const sky = sheet(4, 512), c = sky.getContext('2d'), g = c.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, set.sky[0]); g.addColorStop(0.75, set.sky[1]); c.fillStyle = g; c.fillRect(0, 0, 4, 512);
  const back = new THREE.CanvasTexture(sky); back.colorSpace = THREE.SRGBColorSpace; scene.background = back;
  if (set.fog !== false) scene.fog = new THREE.Fog(set.sky[1], set.fog?.near ?? 18, set.fog?.far ?? 90);
  const sun = new THREE.DirectionalLight(set.light.sun, set.light.power);
  sun.position.set(...set.light.angle);
  sun.castShadow = set.shadows !== false;
  sun.shadow.mapSize.set(2048, 2048);
  const reach = set.reach ?? 14;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: 80 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  sun.position.multiplyScalar(3);
  scene.add(sun, sun.target, new THREE.HemisphereLight(set.light.fill[0], set.light.fill[1], set.light.fill[2]));
  // A soft light from where the camera stands, so whoever faces away from the sun is still seen.
  const fill = new THREE.DirectionalLight('#fff1e4', set.light.near ?? 0.9);
  scene.add(fill, fill.target);
  for (const lamp of set.lamps || []) { const point = new THREE.PointLight(lamp.color || '#ffcf8a', lamp.power ?? 8, lamp.reach ?? 20); point.position.set(...lamp.at); scene.add(point); }

  const ground = set.ground === false || set.ground === undefined && set.space ? null : { color: '#6f9a4a', size: 140, bumps: 0, flat: 5, ...set.ground };
  const groundAt = (x, z) => {
    if (!ground || !ground.bumps) return 0;
    const far = Math.max(0, Math.min(1, (Math.hypot(x, z) - ground.flat) / (ground.flat + 4)));
    return (noise2(x * 0.09 + 11, z * 0.09 + 5) - 0.45) * ground.bumps * 2.4 * far + (noise2(x * 0.5, z * 0.5) - 0.5) * ground.bumps * 0.12 * far;
  };
  if (ground) {
    const geometry = new THREE.PlaneGeometry(ground.size, ground.size, 200, 200);
    geometry.rotateX(-Math.PI / 2);
    const p = geometry.attributes.position, colours = new Float32Array(p.count * 3), one = rgbOf(ground.color), two = rgbOf(ground.color2 || shade(ground.color, -0.22)), colour = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, groundAt(x, z));
      const t = noise2(x * 0.22, z * 0.22) * 0.75 + noise2(x * 1.7, z * 1.7) * 0.25, rgb = mix(one, two, t);
      colour.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
      colours.set([colour.r, colour.g, colour.b], i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    geometry.computeVertexNormals();
    const floor = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
    floor.receiveShadow = true; scene.add(floor);
  }
  if (set.water) {
    const water = { level: 0.05, color: '#2f86b8', size: 140, waves: 0.12, ...set.water };
    const geometry = new THREE.PlaneGeometry(water.size, water.size, 160, 160);
    geometry.rotateX(-Math.PI / 2);
    const surface = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: water.color, roughness: 0.12, metalness: 0.35, transparent: true, opacity: water.opacity ?? 0.86 }));
    surface.position.y = water.level; surface.receiveShadow = true; scene.add(surface);
    const p = geometry.attributes.position;
    moving.push((t) => {
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, (Math.sin(x * 0.8 + t * 1.6) + Math.sin(z * 1.1 + t * 1.1) + Math.sin((x + z) * 0.37 - t * 0.9)) * water.waves * 0.33); }
      p.needsUpdate = true; geometry.computeVertexNormals();
    });
  }
  // Things standing about: each model is built once and copied.
  const built = new Map();
  for (const thing of set.things || []) {
    const model = thing.use ? castOf(film, thing.use) : thing;
    if (!built.has(model)) built.set(model, makeSolid(THREE, model, { detail: model.detail || 56 }));
    const solid = built.get(model), random = seeded(seedOf(thing.seed ?? JSON.stringify(thing.scatter || thing.at || 0)));
    const places = thing.scatter
      ? Array.from({ length: thing.scatter.count || 12 }, () => { const inner = thing.scatter.inner ?? 4, outer = thing.scatter.radius ?? 22, far = Math.sqrt(random() * (outer * outer - inner * inner) + inner * inner), a = random() * Math.PI * 2, around = thing.scatter.around || [0, 0, 0]; return [around[0] + Math.sin(a) * far, null, around[2] + Math.cos(a) * far, random() * 360]; })
      : [[...(thing.at || [0, 0, 0]), thing.turn || 0]];
    for (const [x, y, z, turn] of places) {
      const copy = solid.object.clone(true), scale = Array.isArray(thing.scale) ? thing.scale[0] + random() * (thing.scale[1] - thing.scale[0]) : thing.scale || 1;
      copy.position.set(x, (y ?? 0) + (thing.float ? 0 : groundAt(x, z)) - (thing.float ? 0 : solid.body.bounds[1][0] * scale), z);
      copy.rotation.y = (turn * Math.PI) / 180; copy.scale.setScalar(scale); scene.add(copy);
      if (thing.sway) { const late = random() * 6; moving.push((t) => { copy.rotation.z = Math.sin(t * 1.2 + late) * 0.035 * (thing.sway === true ? 1 : thing.sway); }); }
    }
  }
  for (const kind of [].concat(set.weather || [], set.light.stars ? 'stars' : [])) {
    const look = WEATHER[kind];
    if (!look) continue;
    const random = seeded(seedOf(kind)), many = look.many, wide = kind === 'stars' ? 160 : 30, tall = kind === 'stars' ? 60 : 14, seeds = Array.from({ length: many }, () => [random(), random(), random(), random()]);
    const geometry = look.long ? new THREE.BufferGeometry() : new THREE.BufferGeometry(), points = new Float32Array(many * (look.long ? 6 : 3));
    geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
    const dot = sheet(32, 32), d = dot.getContext('2d'), soft = d.createRadialGradient(16, 16, 1, 16, 16, 15);
    soft.addColorStop(0, '#ffffff'); soft.addColorStop(1, 'rgba(255,255,255,0)'); d.fillStyle = soft; d.fillRect(0, 0, 32, 32);
    const material = look.long ? new THREE.LineBasicMaterial({ color: look.colour, transparent: true, opacity: 0.45 }) : new THREE.PointsMaterial({ color: look.colour, size: look.size * (kind === 'stars' ? 6 : 2), map: new THREE.CanvasTexture(dot), transparent: true, depthWrite: false, fog: kind !== 'stars' });
    const cloud = look.long ? new THREE.LineSegments(geometry, material) : new THREE.Points(geometry, material);
    cloud.frustumCulled = false; scene.add(cloud);
    moving.push((t) => {
      for (let i = 0; i < many; i++) {
        const [a, b, e, f] = seeds[i];
        const x = (a - 0.5) * wide + Math.sin(t * (0.3 + f) + f * 20) * look.drift, z = kind === 'stars' ? -40 - e * 60 : (e - 0.5) * wide;
        const y = kind === 'stars' ? 4 + b * tall : (((b * tall - t * look.fall * (0.7 + f * 0.6)) % tall) + tall) % tall;
        if (look.long) points.set([x, y, z, x + 0.04, y + look.size * look.long, z], i * 6); else points.set([x, y, z], i * 3);
      }
      geometry.attributes.position.needsUpdate = true;
      if (look.blink) material.opacity = 0.7 + 0.3 * Math.sin(t * 2.3);
    });
  }
  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 500);
  return { scene, camera, moving, groundAt, floats: !ground || Boolean(set.water && set.water.level > 0.5), sun, fill };
}

/** Where the camera is and looks at a moment: given by the shot, or framing whoever is in it. */
function cameraAt(shot, into, seconds, places, THREE, camera) {
  const c = shot.camera || {}, t = c.ease === false ? into / seconds : ease(Math.min(1, into / seconds));
  const point = (v) => (typeof v === 'string' ? places.get(v)?.middle : v);
  let target, from;
  const everyone = [...places.values()];
  const centre = everyone.length ? everyone.reduce((a, p) => mix(a, p.middle, 1 / (everyone.indexOf(p) + 1)), everyone[0].middle) : [0, 1, 0];
  const size = everyone.length ? Math.max(...everyone.map((p) => p.height + Math.hypot(p.middle[0] - centre[0], p.middle[2] - centre[2]) * 2)) : 4;
  const look = point(c.look) || centre, lookTo = point(c.lookTo) || look;
  target = mix(look, lookTo, t);
  if (c.orbit) {
    const o = c.orbit, around = point(o.around) || centre, a = ((o.from ?? -40) + ((o.to ?? 40) - (o.from ?? -40)) * t) * (Math.PI / 180), r = o.radius ?? size * 2.2;
    from = [around[0] + Math.sin(a) * r, around[1] + (o.height ?? size * 0.3), around[2] + Math.cos(a) * r];
    target = c.look ? target : around;
  } else if (c.follow && places.get(c.follow)) {
    const who = places.get(c.follow), off = c.offset || [who.height * 1.6, who.height * 0.7, who.height * 2.4];
    target = point(c.look) || who.middle;
    from = [who.middle[0] + off[0], who.middle[1] + off[1], who.middle[2] + off[2]];
  } else if (c.from) {
    from = mix(point(c.from) || c.from, point(c.to) || c.to || c.from, t);
  } else {
    const away = Math.max(2.5, size * (2.1 - 0.3 * t));
    from = [target[0] + away * 0.45, target[1] + away * 0.22, target[2] + away];
  }
  if (c.shake) from = [from[0] + (noise2(into * 7, 1) - 0.5) * c.shake, from[1] + (noise2(into * 7, 9) - 0.5) * c.shake, from[2]];
  camera.position.set(...from);
  camera.fov = (c.fov ?? 40) + ((c.fovTo ?? c.fov ?? 40) - (c.fov ?? 40)) * t;
  camera.updateProjectionMatrix();
  camera.lookAt(new THREE.Vector3(...target));
  if (c.roll) camera.rotateZ((c.roll * Math.PI) / 180);
}

// ---- Two dimensions ----

function drawBackdrop(c, film, set, view, width, height, t) {
  const g = c.createLinearGradient(0, 0, 0, height);
  g.addColorStop(0, set.sky[0]); g.addColorStop(1, set.sky[1]); c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = g; c.fillRect(0, 0, width, height);
  const scale = width / view.width, toScreen = (x, y, depth = 1) => new DOMMatrix().translate(width / 2, height / 2).scale(scale, -scale).translate(-view.at[0] * depth, -view.at[1] * (0.6 + 0.4 * depth)).translate(x, y);
  if (set.light.stars) { const r = seeded(7); for (let i = 0; i < 240; i++) { c.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(t * 1.3 + i)); c.fillStyle = '#ffffff'; c.fillRect(r() * width, r() * height * 0.7, 1 + r() * 2, 1 + r() * 2); } c.globalAlpha = 1; }
  if (set.sun !== false && !set.space) { const at = set.sun?.at || [0.78, 0.22], radius = (set.sun?.size ?? 0.06) * width, glow = c.createRadialGradient(at[0] * width, at[1] * height, radius * 0.4, at[0] * width, at[1] * height, radius * 3); glow.addColorStop(0, set.sun?.color || (set.light.stars ? '#eef2ff' : '#fff1b8')); glow.addColorStop(0.3, set.sun?.color || (set.light.stars ? '#dfe6ff' : '#ffe28a')); glow.addColorStop(0.34, 'rgba(255,230,160,0.25)'); glow.addColorStop(1, 'rgba(255,230,160,0)'); c.fillStyle = glow; c.fillRect(0, 0, width, height); }
  if (set.clouds) { const r = seeded(31); c.fillStyle = set.cloudColor || 'rgba(255,255,255,0.82)'; for (let i = 0; i < (set.clouds === true ? 6 : set.clouds); i++) { const x = (((r() * 1.4 + t * 0.006 * (0.5 + r())) % 1.4) - 0.2) * width, y = r() * height * 0.38, w = width * (0.05 + r() * 0.08); c.beginPath(); for (let k = -2; k <= 2; k++) { const rr = w * (0.55 - Math.abs(k) * 0.12); c.moveTo(x + k * w * 0.45 + rr, y); c.arc(x + k * w * 0.45, y - (k % 2 ? rr * 0.15 : rr * 0.35), rr, 0, Math.PI * 2); } c.fill(); } }
  const layers = set.hills === false ? [] : set.hills || (set.ground === false ? [] : [{ color: shade(set.ground?.color || '#6f9a4a', 0.38), height: 0.28, depth: 0.25 }, { color: shade(set.ground?.color || '#6f9a4a', 0.16), height: 0.18, depth: 0.55 }]);
  const unit = view.width / 16, floor = set.ground?.level ?? 0;
  layers.forEach((hill, i) => {
    const depth = hill.depth ?? 0.4, m = toScreen(0, floor, depth), span = view.width * 2 + Math.abs(view.at[0]) * 2, left = view.at[0] * depth - span / 2;
    c.setTransform(m); c.beginPath(); c.moveTo(left, -view.width);
    for (let x = left; x <= left + span; x += unit / 4) c.lineTo(x, (hill.height ?? 0.2) * view.width * 0.5 * (hill.shape === 'city' ? 0.3 + Math.floor(noise2(Math.floor(x / unit) * 3.1 + i, 1) * 5) / 5 : 0.35 + noise2(x / (unit * 2.4) + i * 9, i) * 0.9));
    c.lineTo(left + span, -view.width); c.closePath(); c.fillStyle = hill.color; c.fill();
  });
  if (set.ground !== false && !set.space) {
    const m = toScreen(0, floor), far = view.width * 3 + Math.abs(view.at[0]);
    c.setTransform(m); c.fillStyle = set.ground?.color || '#6f9a4a'; c.fillRect(view.at[0] - far, -view.width, far * 2, view.width);
    c.fillStyle = set.ground?.color2 || shade(set.ground?.color || '#6f9a4a', -0.2); const r = seeded(5);
    for (let i = 0; i < 90; i++) { const x = (r() - 0.5) * far, y = -r() * view.width * 0.25; c.beginPath(); c.ellipse(x, y, unit * (0.1 + r() * 0.25), unit * 0.05, 0, 0, Math.PI * 2); c.fill(); }
  }
  c.setTransform(1, 0, 0, 1, 0, 0);
}
function drawWeather(c, set, width, height, t) {
  for (const kind of [].concat(set.weather || [])) {
    const look = WEATHER[kind];
    if (!look || kind === 'stars') continue;
    const random = seeded(seedOf(kind)), many = Math.round(look.many * 0.35), unit = height / 100;
    c.fillStyle = c.strokeStyle = look.colour;
    for (let i = 0; i < many; i++) {
      const a = random(), b = random(), e = random(), x = (((a * width + Math.sin(t * (0.3 + e) + e * 20) * look.drift * unit * 6) % width) + width) % width, y = (((b * height + t * look.fall * unit * 11 * (0.7 + e * 0.6)) % height) + height) % height;
      c.globalAlpha = look.blink ? 0.35 + 0.65 * Math.abs(Math.sin(t * 2 + i)) : 0.8;
      if (look.long) { c.lineWidth = unit * 0.14; c.beginPath(); c.moveTo(x, y); c.lineTo(x - unit * 0.25, y + unit * 2.4); c.stroke(); }
      else { c.beginPath(); c.arc(x, y, unit * look.size * (4 + e * 5), 0, Math.PI * 2); c.fill(); }
    }
    c.globalAlpha = 1;
  }
}

// ---- Words on the picture ----

function writeOver(c, shot, lines, into, seconds, width, height, look) {
  c.setTransform(1, 0, 0, 1, 0, 0);
  const font = look.font || 'system-ui, "Segoe UI", Arial, sans-serif';
  const wrap = (text, size, most) => { c.font = `700 ${size}px ${font}`; const words = String(text).split(/\s+/), rows = ['']; for (const word of words) { const next = rows[rows.length - 1] ? rows[rows.length - 1] + ' ' + word : word; if (c.measureText(next).width > most && rows[rows.length - 1]) rows.push(word); else rows[rows.length - 1] = next; } return rows; };
  const put = (rows, size, y, colour) => rows.forEach((row, i) => { c.font = `700 ${size}px ${font}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = /[֐-ࣿ]/.test(row) ? 'rtl' : 'ltr'; c.lineJoin = 'round'; c.lineWidth = size * 0.2; c.strokeStyle = 'rgba(8,8,20,0.6)'; c.strokeText(row, width / 2, y + i * size * 1.2); c.fillStyle = colour; c.fillText(row, width / 2, y + i * size * 1.2); });
  const short = Math.min(width, height);
  if (shot.title) {
    const title = typeof shot.title === 'string' ? { text: shot.title } : shot.title, appear = ease(Math.max(0, Math.min(1, into / 0.8, (seconds - into) / 0.5)));
    const size = short * (title.size || 0.11), rows = wrap(title.text, size, width * 0.86), y = height * (title.place === 'bottom' ? 0.72 : title.place === 'top' ? 0.18 : 0.46) - (rows.length - 1) * size * 0.6;
    c.globalAlpha = appear; put(rows, size, y + (1 - appear) * size * 0.5, title.color || '#ffffff');
    if (title.sub) put(wrap(title.sub, size * 0.42, width * 0.8), size * 0.42, y + rows.length * size * 1.2 + size * 0.1, title.color || '#ffffff');
    c.globalAlpha = 1;
  }
  const said = shot.captions === false ? null : lines.find((line) => line.text && into >= line.at && into <= line.at + line.seconds);
  const text = said ? said.text : typeof shot.caption === 'string' ? shot.caption : '';
  if (text) { const size = short * 0.045, rows = wrap(text, size, width * 0.84); put(rows, size, height * 0.91 - (rows.length - 1) * size * 1.2, '#ffffff'); }
}

// ---- The film ----

/**
 * makeFilm({ stage, THREE, mediabunny, width, height, fps, style: '3d'|'2d', cast, sets, shots, music, autoplay })
 * Returns { canvas, ready, seconds, play(), pause(), seek(t), frame(t), save(name), check() }.
 */
function makeFilm(film) {
  const width = film.width || 1280, height = film.height || 720, fps = film.fps || 30, flat = film.style === '2d' || !film.THREE, THREE = film.THREE;
  if (!flat && !THREE.SkinnedMesh) fail('Give makeFilm the three.js module as THREE.');
  const canvas = sheet(width, height), c = canvas.getContext('2d', { alpha: false }), problems = checkFilm(film);
  if (problems.length) fail(problems.join(' '));
  let renderer = null, rows = film.shots, plan = null, sound = null, previous = null;
  const worlds = new Map(), solids = new Map(), flats = new Map(), pictures = new Map(), spare = {};
  if (!flat) {
    renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height, false);
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = film.exposure ?? 1.05;
  }
  const worldFor = (shot) => { const key = shot.set ?? '·'; if (!worlds.has(key)) worlds.set(key, worldOf(THREE, film, setOf(film, shot.set), width, height)); return worlds.get(key); };
  const bodyFor = (i, k, who) => {
    const key = i + ':' + k, map = flat ? flats : solids;
    if (map.has(key)) return map.get(key);
    const model = castOf(film, who), made = flat ? flatBody(model) : makeSolid(THREE, model);
    map.set(key, made);
    return made;
  };

  const ready = (async () => {
    // Voices first: how long they take sets how long their shots are.
    const Context = window.AudioContext || window.webkitAudioContext, context = Context ? new Context() : null, heard = new Map();
    const load = async (src) => {
      if (!heard.has(src)) heard.set(src, (async () => { try { const data = await (await fetch(src)).arrayBuffer(), buffer = await context.decodeAudioData(data); return { samples: buffer.getChannelData(0), rate: buffer.sampleRate }; } catch { return null; } })());
      return heard.get(src);
    };
    const addresses = new Set(film.shots.flatMap((shot) => (shot.graphics || []).filter((g) => g.type === 'picture' && g.src).map((g) => g.src)));
    await Promise.all([...addresses].map((src) => new Promise((done) => { const image = new Image(); image.crossOrigin = 'anonymous'; image.onload = () => { pictures.set(src, image); done(); }; image.onerror = done; image.src = src; })));
    if (document.fonts?.ready) await document.fonts.ready;
    rows = await Promise.all(film.shots.map(async (shot) => {
      let at = 0.4;
      const lines = [];
      for (const line of [].concat(shot.say || [])) {
        const sample = changeVoice(line.audio && context ? await load(line.audio) : null, line.voice), seconds = sample ? sample.samples.length / sample.rate : readFor(line.text || '');
        const starts = line.at ?? at;
        lines.push({ ...line, at: starts, seconds, sample, loud: sample ? loudnessOf(sample.samples, sample.rate) : null });
        at = starts + seconds + 0.35;
      }
      return { ...shot, lines, seconds: Math.max(shot.seconds || 0, lines.length ? Math.max(...lines.map((l) => l.at + l.seconds)) + 0.5 : 0) || 4 };
    }));
    plan = timeOf(rows);
    const voices = [], effects = [], ambience = [];
    plan.rows.forEach(({ shot, start, seconds }) => {
      const set = setOf(film, shot.set);
      for (const line of shot.lines) if (line.sample) voices.push({ ...line.sample, at: start + line.at, volume: line.volume });
      for (const s of [].concat(shot.sounds || [])) effects.push({ name: s.name || s, at: start + (s.at || 0), volume: s.volume });
      for (const kind of [].concat(shot.ambience ?? set.ambience ?? [])) { const last = ambience[ambience.length - 1]; if (last && last.kind === kind && Math.abs(last.at + last.seconds - start) < 0.01) last.seconds += seconds; else ambience.push({ kind, at: start, seconds }); }
    });
    sound = { context, ...mixSound({ seconds: plan.seconds, music: film.music === false ? null : film.music || { mood: 'calm' }, ambience, effects, voices }) };
    api.seconds = plan.seconds;
    draw(0);
    return api;
  })();

  function drawShot(row, into, time) {
    const { shot, index, seconds } = row, set = setOf(film, shot.set), places = new Map();
    const actors = (shot.actors || []).map((actor, k) => {
      const made = bodyFor(index, k, actor.who), body = flat ? made : made.body, at = placeOf(actor, into, seconds), scale = actor.scale || 1;
      const doing = [].concat(actor.do || (at.speed > body.height * 1.6 ? 'run' : at.speed > 0.05 ? 'walk' : 'idle'));
      // A later action of the same actor: then: [{ at: seconds, do: 'sit' }].
      let now = doing, mood = actor.mood;
      for (const next of actor.then || []) if (into >= next.at) { if (next.do) now = [].concat(next.do); if (next.mood) mood = next.mood; }
      const moving = now.filter((word) => (word !== 'walk' && word !== 'run') || at.moving);
      const name = actor.name || (typeof actor.who === 'string' ? actor.who : 'actor' + k);
      const mouth = mouthAt(shot.lines, name, into);
      const pose = feelAt(body, poseOf(body, moving.length ? moving : ['idle'], time, { speed: at.speed / scale, travelled: at.travelled / scale, mouth, seed: seedOf(name), energy: actor.energy, keys: actor.keys }), mood, time, mouth);
      return { actor, made, body, at, pose, scale, name, k };
    });
    for (const a of actors) {
      if (!a.actor.lookAt) continue;
      const other = typeof a.actor.lookAt === 'string' ? actors.find((b) => b.name === a.actor.lookAt) : null;
      const to = other ? [other.at.at[0], other.at.at[1] + other.body.height * other.scale * 0.8, other.at.at[2]] : a.actor.lookAt;
      if (!Array.isArray(to)) continue;
      const dx = to[0] - a.at.at[0], dz = (to[2] || 0) - a.at.at[2], up = to[1] - a.at.at[1] - a.body.height * a.scale * 0.8;
      let yaw = 0;
      if (flat) a.toward = dx < 0 ? -1 : 1;
      else { yaw = Math.atan2(dx, dz) - (a.actor.face === 'camera' ? 0 : a.at.turn); yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw)); }
      gaze(a.body, a.pose, yaw, Math.atan2(up, Math.hypot(dx, flat ? 0 : dz) || 1));
    }
    const carried = (a) => [].concat(a.actor.holds || []).map((thing) => ({ name: thing.what ?? thing, joint: handOf(a.body, thing.by), offset: thing.offset, size: thing.scale || 1 }));
    if (flat) {
      const cam = shot.camera || {}, t = ease(Math.min(1, into / seconds));
      const spot = (a) => [a.at.at[0], a.at.at[1] + (a.body.height * a.scale) / 2];
      const followed = actors.find((a) => a.name === cam.follow), everyone = actors.length ? actors.map(spot) : [[0, 2]];
      const middle = followed ? spot(followed) : [everyone.reduce((s, p) => s + p[0], 0) / everyone.length, everyone.reduce((s, p) => s + p[1], 0) / everyone.length];
      const spread = actors.length ? Math.max(...actors.map((a) => Math.max(a.body.height * a.scale * 3.2, Math.abs(spot(a)[0] - middle[0]) * 2.6))) : 16;
      const from = cam.at || middle, to = cam.to || from, view = { at: [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t], width: (cam.width || spread) + ((cam.widthTo || (cam.width || spread) * (cam.width ? 1 : 0.9)) - (cam.width || spread)) * t };
      drawBackdrop(c, film, set, view, width, height, time);
      const scale = width / view.width, place = () => c.setTransform(new DOMMatrix().translate(width / 2, height / 2).scale(scale, -scale).translate(-view.at[0], -view.at[1]));
      const floor = set.ground?.level ?? 0;
      for (const [n, thing] of (set.things || []).entries()) {
        const model = thing.use ? castOf(film, thing.use) : thing, key = 'thing' + n + (thing.use || '');
        if (!flats.has(key)) flats.set(key, flatBody(model));
        const body = flats.get(key), random = seeded(seedOf(key)), size = Array.isArray(thing.scale) ? thing.scale[0] : thing.scale || 1;
        const spots = thing.scatter ? Array.from({ length: thing.scatter.count || 8 }, () => [(random() - 0.5) * 2 * (thing.scatter.radius ?? 20), floor, Array.isArray(thing.scale) ? thing.scale[0] + random() * (thing.scale[1] - thing.scale[0]) : size]) : [[thing.at?.[0] || 0, thing.at?.[1] ?? floor, size]];
        for (const [x, y, s] of spots) { place(); drawFlat(c, body, poseOf(body, thing.sway ? 'idle' : 'idle', time + x, {}), { x, y: y - (thing.float ? 0 : body.bounds[1][0] * s), scale: s, look: film.look }); }
      }
      for (const a of actors) {
        place();
        const x = a.at.at[0], y = a.at.at[1] + floor - (a.actor.float ? 0 : a.body.bounds[1][0] * a.scale);
        if (!a.actor.float && set.ground !== false && !set.space) { c.fillStyle = 'rgba(0,0,0,0.18)'; c.beginPath(); c.ellipse(x, floor, ((a.body.bounds[0][1] - a.body.bounds[0][0]) * a.scale) / 2.4, a.body.height * a.scale * 0.05, 0, 0, Math.PI * 2); c.fill(); }
        const facing = a.actor.face === 'left' ? -1 : a.actor.face === 'right' ? 1 : a.toward ?? (Math.sin(a.at.turn) < -0.05 ? -1 : 1);
        const held = carried(a).map((thing) => { const key = 'held' + thing.name; if (!flats.has(key)) flats.set(key, flatBody(castOf(film, thing.name))); return { ...thing, body: flats.get(key) }; });
        drawFlat(c, a.body, a.pose, { x, y, scale: a.scale, facing, look: film.look, held });
        places.set(a.name, { middle: spot(a), height: a.body.height * a.scale });
      }
      drawWeather(c, set, width, height, time);
    } else {
      const world = worldFor(shot);
      for (const run of world.moving) run(time);
      for (const [key, solid] of solids) solid.object.visible = key.startsWith(index + ':');
      for (const a of actors) {
        const object = a.made.object;
        if (object.parent !== world.scene) world.scene.add(object);
        const floats = a.actor.float ?? (world.floats || [].concat(a.actor.do || []).some((w) => w === 'fly' || w === 'swim' || w === 'hover' || w === 'glide'));
        const y = a.at.at[1] + (floats ? 0 : world.groundAt(a.at.at[0], a.at.at[2]) - a.body.bounds[1][0] * a.scale);
        object.position.set(a.at.at[0], y, a.at.at[2]);
        object.rotation.y = a.actor.face === 'camera' ? 0 : a.at.turn;
        object.scale.setScalar(a.scale);
        a.made.pose(a.pose);
        for (const [n, thing] of carried(a).entries()) {
          const key = `${index}:${a.k}:held${n}`;
          if (!solids.has(key)) { const prop = makeSolid(THREE, castOf(film, thing.name)); prop.object.scale.setScalar(thing.size); a.made.hold(prop.object, thing.joint, thing.offset); solids.set(key, prop); }
        }
        places.set(a.name, { middle: [a.at.at[0], y + ((a.body.bounds[1][0] + a.body.bounds[1][1]) / 2) * a.scale, a.at.at[2]], height: a.body.height * a.scale });
      }
      cameraAt(shot, into, seconds, places, THREE, world.camera);
      world.fill.position.copy(world.camera.position).y += 2;
      renderer.render(world.scene, world.camera);
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.drawImage(renderer.domElement, 0, 0, width, height);
    }
    finishFrame(c, { ...film.look, ...shot.look }, time, spare);
    drawGraphics(c, shot.graphics, into, seconds, width, height, { font: film.look?.font, pictures });
    writeOver(c, shot, shot.lines, into, seconds, width, height, film.look || {});
  }

  function draw(time) {
    if (!plan) return canvas;
    const row = plan.at(time), cut = row.shot.cut || (row.index ? 'cut' : 'black'), long = Math.min(0.7, row.seconds / 3);
    if (JOINS[cut] && row.index && row.into < long) {
      const before = plan.rows[row.index - 1];
      drawShot({ ...before, index: row.index - 1 }, before.seconds - 0.001, time);
      previous = previous || sheet(width, height);
      previous.getContext('2d').drawImage(canvas, 0, 0);
      drawShot(row, row.into, time);
      joinShots(c, previous, cut, row.into / long, canvas.width, canvas.height);
      return canvas;
    }
    drawShot(row, row.into, time);
    const dark = Math.max(cut === 'black' ? 1 - row.into / long : 0, plan.seconds - time < 0.8 ? 1 - (plan.seconds - time) / 0.8 : 0);
    if (dark > 0 && film.fade !== false && !(time === 0)) { c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = `rgba(0,0,0,${Math.min(1, dark)})`; c.fillRect(0, 0, width, height); }
    return canvas;
  }

  // ---- Playing ----
  let time = 0, playing = false, ticking = 0, source = null, began = 0, controls = null;
  const stopSound = () => { if (source) { try { source.stop(); } catch { /* already over */ } source = null; } };
  const buffer = () => { const b = sound.context.createBuffer(2, sound.left.length, sound.rate); b.copyToChannel(sound.left, 0); b.copyToChannel(sound.right, 1); return b; };
  let held = null;
  function pause() { playing = false; cancelAnimationFrame(ticking); stopSound(); controls?.show(); }
  async function play() {
    await ready;
    if (playing) return;
    if (time >= plan.seconds - 0.05) time = 0;
    playing = true;
    let clock = () => (performance.now() - began) / 1000;
    if (sound.context) {
      await sound.context.resume().catch(() => {});
      if (sound.context.state === 'running') {
        source = sound.context.createBufferSource(); source.buffer = held || (held = buffer()); source.connect(sound.context.destination); source.start(0, time);
        const start = sound.context.currentTime - time;
        clock = () => sound.context.currentTime - start;
      }
    }
    began = performance.now() - time * 1000;
    const step = () => {
      if (!playing) return;
      time = Math.min(plan.seconds, clock());
      draw(time); controls?.show();
      if (time >= plan.seconds) return pause();
      ticking = requestAnimationFrame(step);
    };
    controls?.show();
    ticking = requestAnimationFrame(step);
  }
  function seek(to) { const was = playing; pause(); time = Math.max(0, Math.min(plan ? plan.seconds : 0, to)); draw(time); controls?.show(); if (was) play(); }

  // ---- Saving ----
  async function save(name = 'film.mp4', { onShare, signal, download = true } = {}) {
    await ready;
    pause();
    const media = film.mediabunny, stop = () => { if (signal?.aborted) throw new DOMException('Stopped.', 'AbortError'); };
    let blob;
    if (media && typeof VideoEncoder !== 'undefined') {
      const videoCodec = (await media.getFirstEncodableVideoCodec(['avc', 'vp9', 'av1'], { width, height })) || fail('This browser cannot write video.');
      const mp4 = videoCodec === 'avc';
      const audioCodec = await media.getFirstEncodableAudioCodec(mp4 ? ['aac', 'opus'] : ['opus'], { numberOfChannels: 2, sampleRate: sound.rate });
      const output = new media.Output({ format: mp4 ? new media.Mp4OutputFormat({ fastStart: 'in-memory' }) : new media.WebMOutputFormat(), target: new media.BufferTarget() });
      const video = new media.CanvasSource(canvas, { codec: videoCodec, bitrate: Math.round(width * height * fps * 0.11) });
      output.addVideoTrack(video, { frameRate: fps });
      const audio = audioCodec && sound.context ? new media.AudioBufferSource({ codec: audioCodec, bitrate: 160_000 }) : null;
      if (audio) output.addAudioTrack(audio);
      await output.start();
      const writing = audio ? audio.add(held || (held = buffer())) : null;
      const frames = Math.max(1, Math.round(plan.seconds * fps)), samples = film.motionBlur === false ? 1 : film.motionBlur || 3, finer = film.sharp === false ? 1 : 1.5;
      if (renderer) renderer.setSize(Math.round(width * finer), Math.round(height * finer), false);
      for (let i = 0; i < frames; i++) {
        stop();
        blurred(c, draw, i / fps, 1 / fps, samples, spare);
        await video.add(i / fps, 1 / fps);
        if (i % 15 === 0) { onShare?.(i / frames); controls?.saving(i / frames); await new Promise((done) => setTimeout(done)); }
      }
      if (renderer) renderer.setSize(width, height, false);
      await writing;
      await output.finalize();
      blob = new Blob([output.target.buffer], { type: mp4 ? 'video/mp4' : 'video/webm' });
    } else {
      // Without an encoder the film is recorded while it plays.
      const stream = canvas.captureStream(fps), out = sound.context?.createMediaStreamDestination();
      if (out) out.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
      const recorder = new MediaRecorder(stream), pieces = [];
      recorder.ondataavailable = (e) => pieces.push(e.data);
      const done = new Promise((finish) => { recorder.onstop = finish; });
      time = 0; recorder.start(); await play();
      if (source && out) source.connect(out);
      while (playing) { stop(); onShare?.(time / plan.seconds); controls?.saving(time / plan.seconds); await new Promise((r) => setTimeout(r, 200)); }
      recorder.stop(); await done;
      blob = new Blob(pieces, { type: recorder.mimeType });
    }
    const filename = blob.type.includes('mp4') ? name.replace(/\.\w+$/, '') + '.mp4' : name.replace(/\.\w+$/, '') + '.webm';
    if (download) { const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: filename }); document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(link.href), 60_000); }
    controls?.saving();
    seek(time);
    return { blob, name: filename, seconds: plan.seconds };
  }

  /** What a viewer would not see: someone outside the picture for a whole shot. */
  async function check() {
    await ready;
    const found = [];
    if (!flat) for (const row of plan.rows) {
      const names = new Map();
      for (const share of [0.15, 0.5, 0.85]) {
        const into = row.seconds * share;
        drawShot({ ...row, index: plan.rows.indexOf(row) }, into, row.start + into);
        const camera = worldFor(row.shot).camera;
        camera.updateMatrixWorld();
        (row.shot.actors || []).forEach((actor, k) => {
          const solid = solids.get(plan.rows.indexOf(row) + ':' + k), name = actor.name || actor.who;
          const p = new THREE.Vector3(0, (solid.body.bounds[1][0] + solid.body.bounds[1][1]) / 2, 0).applyMatrix4(solid.object.matrixWorld).project(camera);
          names.set(name, names.get(name) || (Math.abs(p.x) < 1.05 && Math.abs(p.y) < 1.05 && p.z < 1));
        });
      }
      for (const [name, seen] of names) if (!seen) found.push(`Shot ${plan.rows.indexOf(row) + 1}: "${name}" is never inside the picture. Move the camera or the path.`);
    }
    draw(time);
    return found;
  }

  /** The spoken lines as a subtitle file, 'srt' or 'vtt'. */
  const captions = async (format = 'srt') => { await ready; return subtitlesOf(plan.rows, format); };
  /** One moment as a picture, for a poster or a thumbnail. */
  const picture = async (at = 0, type = 'image/png') => { await ready; pause(); draw(at); const made = await new Promise((done) => canvas.toBlob(done, type, 0.92)); draw(time); return made; };

  const api = { canvas, ready, seconds: 0, play, pause, seek, save, check, captions, picture, frame: (t) => draw(t), get time() { return time; }, get playing() { return playing; } };
  if (film.stage) controls = playerIn(film.stage, api, film);
  ready.then(() => { controls?.show(); if (film.autoplay && !matchMedia('(prefers-reduced-motion: reduce)').matches) play(); }, (error) => controls?.failed(error));
  return api;
}

const clockText = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function playerIn(stage, api, film) {
  const box = document.createElement('div'), bar = document.createElement('div'), button = document.createElement('button'), line = document.createElement('input'), clock = document.createElement('span'), save = document.createElement('button');
  box.style.cssText = 'display:flex;flex-direction:column;gap:8px;width:100%;max-width:100%';
  api.canvas.style.cssText = `width:100%;height:auto;max-height:80vh;object-fit:contain;border-radius:12px;background:#000;aspect-ratio:${api.canvas.width}/${api.canvas.height}`;
  bar.style.cssText = 'display:flex;align-items:center;gap:10px;flex-wrap:wrap;font:14px system-ui,sans-serif';
  const plain = 'min-height:40px;padding:0 16px;border-radius:999px;border:1px solid currentColor;background:transparent;color:inherit;font:inherit;cursor:pointer';
  button.type = save.type = 'button'; button.style.cssText = save.style.cssText = plain;
  button.textContent = 'Play'; save.textContent = 'Save video';
  Object.assign(line, { type: 'range', min: 0, max: 1000, value: 0 }); line.setAttribute('aria-label', 'Time in the film'); line.style.cssText = 'flex:1;min-width:120px';
  clock.textContent = 'Getting the film ready…';
  button.onclick = () => (api.playing ? api.pause() : api.play());
  api.canvas.onclick = button.onclick;
  line.oninput = () => api.seek((line.value / 1000) * api.seconds);
  save.onclick = async () => {
    save.disabled = button.disabled = true;
    try { await api.save(film.name || 'film.mp4'); clock.textContent = 'Saved'; } catch (error) { clock.textContent = error.message || 'The film could not be saved.'; }
    save.disabled = button.disabled = false; save.textContent = 'Save video';
  };
  bar.append(button, line, clock, save); box.append(api.canvas, bar); stage.append(box);
  return {
    show: () => { button.textContent = api.playing ? 'Pause' : 'Play'; line.value = api.seconds ? Math.round((api.time / api.seconds) * 1000) : 0; clock.textContent = `${clockText(api.time)} / ${clockText(api.seconds)}`; },
    saving: (share) => { save.textContent = share === undefined ? 'Save video' : `Saving ${Math.round(share * 100)}%`; },
    failed: (error) => { clock.textContent = error.message || 'The film could not be made.'; },
  };
}

// ---- One thing to look at from all sides: a product, a character, a building ----

/**
 * showObject({ stage, THREE, model, background, light, turn, variants: { name: { partName: '#colour' } } })
 * Drag to turn, wheel or pinch to come closer. Returns { use(variant), explode(share), picture(), glb(GLTFExporter, { motions }), stl({ height }), pose(words) }.
 */
function showObject({ stage, THREE, model, light = 'studio', turn = true, variants, hotspots, ground = true, width = 1200, height = 900 }) {
  const look = LIGHT[light] || LIGHT.studio, set = { light: look, sky: look.sky, fog: false, reach: 4, ground: false };
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(width, height, false); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  let now = model, solid, chosen = null, doing = 'idle', apart = 0;
  const world = worldOf(THREE, {}, set, width, height);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(20, 48), new THREE.ShadowMaterial({ opacity: 0.22 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  if (ground) world.scene.add(floor);
  const rebuild = () => {
    if (solid) { world.scene.remove(solid.object); solid.object.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }
    solid = makeSolid(THREE, now);
    floor.position.y = solid.body.bounds[1][0] - 0.001;
    world.scene.add(solid.object);
  };
  rebuild();
  const size = solid.body.height, middle = new THREE.Vector3(0, (solid.body.bounds[1][0] + solid.body.bounds[1][1]) / 2, 0);
  const widest = Math.max(size, ...solid.body.bounds.map((b) => b[1] - b[0]));
  let around = 0.5, up = 0.25, far = widest * 1.9, held = null, last = 0, running = true;
  const element = renderer.domElement;
  element.style.cssText = 'width:100%;height:auto;touch-action:none;cursor:grab;border-radius:12px';
  element.tabIndex = 0; element.setAttribute('role', 'img'); element.setAttribute('aria-label', 'The object. Drag, or use the arrow keys, to turn it.');
  const pointers = new Map();
  element.onpointerdown = (e) => { element.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); held = true; };
  element.onpointermove = (e) => {
    const was = pointers.get(e.pointerId);
    if (!was) return;
    if (pointers.size === 2) { const [a, b] = [...pointers.values()], before = Math.hypot(a[0] - b[0], a[1] - b[1]); pointers.set(e.pointerId, [e.clientX, e.clientY]); const [x, y] = [...pointers.values()]; far = Math.max(widest * 0.8, Math.min(widest * 8, far * (before / (Math.hypot(x[0] - y[0], x[1] - y[1]) || before)))); return; }
    around -= (e.clientX - was[0]) * 0.008; up = Math.max(-0.3, Math.min(1.45, up + (e.clientY - was[1]) * 0.006)); pointers.set(e.pointerId, [e.clientX, e.clientY]);
  };
  element.onpointerup = element.onpointercancel = (e) => { pointers.delete(e.pointerId); held = pointers.size ? true : null; };
  element.onwheel = (e) => { e.preventDefault(); far = Math.max(widest * 0.8, Math.min(widest * 8, far * (e.deltaY > 0 ? 1.1 : 0.9))); };
  element.onkeydown = (e) => { const step = { ArrowLeft: [0.15, 0], ArrowRight: [-0.15, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key]; if (step) { e.preventDefault(); around += step[0]; up += step[1]; } };
  const pinned = hotspots?.length ? pinSpots(THREE, element, model, hotspots) : null;
  stage?.append(pinned?.holder || element);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const draw = (now2) => {
    const step = last ? Math.min(0.1, (now2 - last) / 1000) : 0;
    last = now2;
    if (turn && !held && !calm) around += step * 0.35;
    solid.pose(poseOf(solid.body, doing, now2 / 1000, {}));
    if (apart) solid.object.children[0].children[0].traverse((o) => { if (o.isBone) { o.userData.home = o.userData.home || o.position.clone(); o.position.copy(o.userData.home).multiplyScalar(1 + apart); } else if (o.isMesh && !o.isSkinnedMesh) { o.userData.home = o.userData.home || o.position.clone(); o.position.copy(o.userData.home).multiplyScalar(1 + apart); } });
    world.camera.position.set(Math.sin(around) * Math.cos(up) * far, middle.y + Math.sin(up) * far, Math.cos(around) * Math.cos(up) * far);
    world.camera.lookAt(middle);
    world.fill.position.copy(world.camera.position).y += 2;
    renderer.render(world.scene, world.camera);
    pinned?.follow(world.camera, solid.object);
  };
  const loop = (at) => { if (!running) return; draw(at); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  const paint = (parts, colours) => (parts || []).map((p) => ({ ...p, color: colours[p.name] ?? p.color, children: p.children && paint(p.children, colours) }));
  return {
    canvas: element,
    use(name) { chosen = variants?.[name] || (typeof name === 'object' ? name : null); now = chosen ? { ...model, parts: paint(model.parts, chosen) } : model; rebuild(); return chosen; },
    explode(share) { apart = share; if (!share) rebuild(); },
    pose(words) { doing = words; },
    picture: () => new Promise((done) => { draw(performance.now()); element.toBlob(done, 'image/png'); }),
    glb: (GLTFExporter, { motions = [], seconds, fps } = {}) => new Promise((done, error) => {
      const animations = motions.length ? bakeClips(THREE, solid, motions, { seconds, fps }) : [];
      new GLTFExporter().parse(solid.object, (data) => done(new Blob([data], { type: 'model/gltf-binary' })), error, { binary: true, animations });
    }),
    stl({ height: tall = 100 } = {}) { solid.pose(poseOf(solid.body, 'idle', 0, {})); return writeSTL(trianglesOf(THREE, solid.object), tall); },
    stop() { running = false; renderer.dispose(); pinned?.holder.remove(); element.remove(); },
  };
}
window.xrogaFilm = { makeFilm, showObject, checkFilm, makeSprites, keyOut };
})();
