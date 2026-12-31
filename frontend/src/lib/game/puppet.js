/**
 * A jointed 2D character on a plain canvas: bones, feet that plant by inverse kinematics, hair, cape and scarf that
 * swing, a face that looks and speaks. Drawn from shapes, or wearing your own pictures. Xroga's own code; the ideas
 * (bones, two-bone IK, spring physics, mouth shapes) are those of 2D skeletal tools such as Rigby2D.
 *
 * const hero = puppet({ height: 140, skin, hair, shirt, trousers, shoes, hairStyle: 'short'|'long'|'spiky'|'bun'|'none',
 *   build: 'even'|'broad'|'slight'|'child', cape: '#c33' or null, scarf, hold: 'sword'|'staff'|'gun'|null });
 * each frame: hero.update(dt, { action: 'idle'|'walk'|'run'|'jump'|'fall'|'crouch'|'attack'|'hurt'|'wave'|'cheer'|'die',
 *   speed: pixels a second over the ground (the legs keep pace) }); hero.draw(ctx, x, y, { facing: 1 or -1 });
 * x, y is the point between the feet. hero.say(words, seconds), hero.look(1 up .. -1 down), hero.express('happy'|'angry'|
 * 'sad'|'surprised'|'calm'), hero.reach(x, y) points the front hand at a place on the canvas (reach(null) stops),
 * hero.wear({ head: image, torso, upperArm, forearm, thigh, shin }) puts your own art on the bones.
 */
const PUPPET_BUILDS = { even: { wide: 1, head: 1, leg: 1 }, broad: { wide: 1.35, head: 0.96, leg: 0.94 }, slight: { wide: 0.82, head: 1.02, leg: 1.04 }, child: { wide: 0.92, head: 1.34, leg: 0.84 } };

/** Where the middle joint goes so that two bones of these lengths reach from one point toward another. */
function twoBoneJoint(from, to, first, second, bend) {
  const dx = to[0] - from[0], dy = to[1] - from[1], far = Math.min(first + second - 1e-4, Math.max(Math.abs(first - second) + 1e-4, Math.hypot(dx, dy)));
  const base = Math.atan2(dy, dx), turn = Math.acos(Math.max(-1, Math.min(1, (first * first + far * far - second * second) / (2 * first * far)))), angle = base + bend * turn;
  return { joint: [from[0] + Math.cos(angle) * first, from[1] + Math.sin(angle) * first], end: [from[0] + Math.cos(base) * far, from[1] + Math.sin(base) * far] };
}

function puppetShade(colour, by) {
  const long = colour.length === 4, parts = [0, 1, 2].map((i) => parseInt(long ? colour[i + 1].repeat(2) : colour.slice(i * 2 + 1, i * 2 + 3), 16));
  return '#' + parts.map((v) => Math.max(0, Math.min(255, Math.round(by < 0 ? v * (1 + by) : v + (255 - v) * by))).toString(16).padStart(2, '0')).join('');
}

function puppet(options = {}) {
  const o = { height: 140, skin: '#f0b98a', hair: '#4a2c1c', shirt: '#2f6fb0', trousers: '#33405c', shoes: '#2a211c', line: '#1c1622', eyes: '#241a2e', hairStyle: 'short', build: 'even', cape: null, scarf: null, hold: null, ...options };
  const shape = PUPPET_BUILDS[o.build] || PUPPET_BUILDS.even, H = o.height;
  const headR = H * 0.135 * shape.head, legLong = H * 0.44 * shape.leg, thigh = legLong * 0.51, shin = legLong * 0.49, torso = H - legLong - headR * 2.05;
  const upper = H * 0.17, fore = H * 0.16, wide = H * 0.085 * shape.wide, edge = Math.max(1, H * 0.012);
  let time = 0, stride = 0, action = 'idle', since = 0, speed = 0, gaze = 0, mood = 'calm', line = null, target = null, art = {};
  // The loose things: each is a chain of points pulled along behind where it hangs from.
  const chain = (links, length) => ({ length, points: Array.from({ length: links }, () => null) });
  const loose = { cape: o.cape ? chain(5, H * 0.115) : null, scarf: o.scarf ? chain(5, H * 0.075) : null, tail: o.hairStyle === 'long' ? chain(4, H * 0.07) : null };

  /** Every joint for this moment, facing right, from the point between the feet (up is negative). */
  function pose() {
    const t = since, move = action === 'run' ? 'run' : action === 'walk' ? 'walk' : null, air = action === 'jump' || action === 'fall';
    const run = move === 'run', cycle = stride * Math.PI * 2;
    let bob = move ? Math.abs(Math.sin(cycle)) * H * (run ? 0.045 : 0.022) : Math.sin(time * 2.2) * H * 0.006;
    let lean = move ? (run ? 0.24 : 0.07) : 0, drop = 0, shift = 0, fall = 0;
    if (action === 'crouch') { drop = legLong * 0.4; lean = 0.35; }
    if (action === 'hurt') { const k = Math.max(0, 1 - t / 0.5); lean = -0.35 * k; shift = -H * 0.08 * k; }
    if (action === 'attack') { const k = t / 0.45; lean = k < 0.3 ? -0.14 : k < 0.6 ? 0.3 : 0.12; shift = k > 0.3 && k < 0.8 ? H * 0.07 : 0; drop = legLong * 0.08; }
    if (action === 'die') fall = Math.min(1, t / 0.7) ** 2;
    const hip = [shift, -legLong * 0.97 + drop - (move ? bob : 0) + (move ? 0 : bob)];
    const chest = [hip[0] + Math.sin(lean) * torso, hip[1] - Math.cos(lean) * torso];
    const head = [chest[0] + Math.sin(lean) * headR * 0.95, chest[1] - headR * 0.9];
    const feet = [0, 1].map((side) => {
      if (air) return [hip[0] + (side ? -0.16 : 0.2) * legLong, hip[1] + legLong * (action === 'jump' ? (side ? 0.86 : 0.62) : (side ? 0.93 : 0.86))];
      if (!move) return [(side ? -1 : 1) * wide * (action === 'crouch' || action === 'attack' ? 1.5 : 0.75), 0];
      // On the ground for half the stride, going back as fast as the body goes forward; lifted and brought on for the other.
      const phase = (((stride + side * 0.5) % 1) + 1) % 1, reach = legLong * (run ? 0.55 : 0.34);
      if (phase < 0.5) return [reach - (phase / 0.5) * reach * 2, 0];
      const k = (phase - 0.5) / 0.5;
      return [-reach + (k * k * (3 - 2 * k)) * reach * 2, -Math.sin(k * Math.PI) * legLong * (run ? 0.38 : 0.14)];
    });
    const legs = feet.map((foot) => { const made = twoBoneJoint(hip, foot, thigh, shin, -1); return [hip, made.joint, made.end]; });
    const arms = [0, 1].map((side) => {
      const from = [chest[0] - Math.sin(lean) * torso * 0.14, chest[1] + torso * 0.14];
      // Angles from hanging straight down; positive is forward.
      let a = (side ? -1 : 1) * 0.1 + Math.sin(time * 2.2 + side) * 0.03, b = a + 0.22;
      if (move) { a = Math.sin(cycle + (side ? 0 : Math.PI)) * (run ? 0.95 : 0.5); b = a + (run ? 1.5 : 0.35); }
      if (air) { a = side ? -1.1 : 1.5; b = a + 0.6; }
      if (action === 'crouch') { a = side ? 0.3 : 0.7; b = a + 0.9; }
      if (action === 'attack' && !side) { const k = t / 0.45; a = k < 0.3 ? -1.9 - k : k < 0.55 ? -2.2 + (k - 0.3) * 15 : 1.55; b = a + (k < 0.3 ? 1.6 : 0.15); }
      if (action === 'hurt') { a = side ? -1 : -0.6; b = a + 0.8; }
      if (action === 'wave' && !side) { a = 2.5; b = a + 0.45 + Math.sin(t * 9) * 0.45; }
      if (action === 'cheer') { a = (side ? -1 : 1) * (2.6 + Math.sin(t * 8) * 0.15); b = a; }
      let elbow = [from[0] + Math.sin(a) * upper, from[1] + Math.cos(a) * upper], hand = [elbow[0] + Math.sin(b) * fore, elbow[1] + Math.cos(b) * fore];
      if (target && !side) { const made = twoBoneJoint(from, target, upper, fore, 1); elbow = made.joint; hand = made.end; }
      return [from, elbow, hand];
    });
    return { hip, chest, head, lean, legs, arms, fall };
  }

  function update(dt = 1 / 60, state = {}) {
    time += dt; since += dt;
    speed = state.speed ?? (state.action === 'run' ? H * 2.6 : state.action === 'walk' ? H * 0.9 : 0);
    const next = state.action || action;
    if (next !== action) { action = next; since = 0; }
    // One stride covers twice the reach of a foot on the ground, so the feet do not slide.
    if (action === 'walk' || action === 'run') stride += (Math.abs(speed) * dt) / (legLong * (action === 'run' ? 0.55 : 0.34) * 4);
    if (line) { line.t += dt; if (line.t > line.seconds) line = null; }
    const p = pose(), anchors = { cape: [p.chest[0] - wide * 0.5, p.chest[1] + torso * 0.08], scarf: [p.chest[0] - wide * 0.3, p.chest[1]], tail: [p.head[0] - headR * 0.8, p.head[1] - headR * 0.1] };
    // Wind is the body's own going forward, and a little unrest.
    const wind = -Math.abs(speed) / H;
    for (const [name, c] of Object.entries(loose)) {
      if (!c) continue;
      let above = anchors[name];
      c.points = c.points.map((point, i) => {
        const rest = [above[0], above[1] + c.length], at = point || { x: rest[0], y: rest[1], vx: 0, vy: 0 };
        const push = (wind * 5 + Math.sin(time * 3 + i) * 0.35) * H * 1.2;
        at.vx = (at.vx + (push + (rest[0] - at.x) * 30) * dt) * Math.pow(0.04, dt);
        at.vy = (at.vy + (H * 9) * dt) * Math.pow(0.04, dt);
        const x = at.x + at.vx * dt, y = at.y + at.vy * dt, far = Math.hypot(x - above[0], y - above[1]) || 1;
        const next = { x: above[0] + ((x - above[0]) / far) * c.length, y: above[1] + ((y - above[1]) / far) * c.length, vx: at.vx, vy: at.vy };
        above = [next.x, next.y];
        return next;
      });
    }
  }

  /** A rounded bone, wide at one end and narrower at the other, with an outline and a darker back edge. */
  function limb(ctx, from, to, start, end, colour) {
    const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
    const trace = (more) => { ctx.beginPath(); ctx.arc(from[0], from[1], start + more, angle + Math.PI / 2, angle - Math.PI / 2); ctx.arc(to[0], to[1], end + more, angle - Math.PI / 2, angle + Math.PI / 2); ctx.closePath(); };
    trace(edge); ctx.fillStyle = o.line; ctx.fill(); trace(0); ctx.fillStyle = colour; ctx.fill();
    ctx.save(); ctx.clip(); ctx.fillStyle = puppetShade(colour, -0.24); ctx.translate(-start * 0.9, start * 0.25); trace(0); ctx.globalAlpha = 0.45; ctx.fill(); ctx.restore();
  }
  /** Your own picture laid along a bone. */
  function worn(ctx, name, from, to, width) {
    const picture = art[name];
    if (!picture) return false;
    const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
    ctx.save(); ctx.translate(from[0], from[1]); ctx.rotate(Math.atan2(to[1] - from[1], to[0] - from[0]) - Math.PI / 2);
    ctx.drawImage(picture, -width / 2, -width * 0.15, width, long + width * 0.3); ctx.restore();
    return true;
  }
  const ribbon = (ctx, anchor, c, from, to, colour) => {
    if (!c || !c.points[0]) return;
    const all = [anchor, ...c.points.map((q) => [q.x, q.y])], left = [], right = [];
    all.forEach((q, i) => { const before = all[Math.max(0, i - 1)], after = all[Math.min(all.length - 1, i + 1)], l = Math.hypot(after[0] - before[0], after[1] - before[1]) || 1, nx = -(after[1] - before[1]) / l, ny = (after[0] - before[0]) / l, w = from + (to - from) * (i / (all.length - 1)); left.push([q[0] + nx * w, q[1] + ny * w]); right.unshift([q[0] - nx * w, q[1] - ny * w]); });
    ctx.beginPath(); [...left, ...right].forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath();
    ctx.fillStyle = colour; ctx.strokeStyle = o.line; ctx.lineWidth = edge * 1.4; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fill();
  };

  function face(ctx, at) {
    const [x, y] = at, r = headR, blink = (time % 3.7) < 0.12 || action === 'die', hurt = action === 'hurt';
    const speaking = line ? line.shapes[Math.min(line.shapes.length - 1, Math.floor((line.t / line.seconds) * line.shapes.length))] : null;
    for (const [dx, size] of [[0.18, 1], [0.64, 0.82]]) {
      const ex = x + r * dx, ey = y - r * 0.02 - gaze * r * 0.06, big = mood === 'surprised' ? 1.25 : 1;
      if (blink || hurt || mood === 'happy') { ctx.beginPath(); ctx.arc(ex, ey + (mood === 'happy' ? r * 0.06 : 0), r * 0.11 * size, mood === 'happy' ? Math.PI : 0, mood === 'happy' ? 0 : Math.PI); ctx.strokeStyle = o.eyes; ctx.lineWidth = edge * 1.3; ctx.stroke(); }
      else {
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(ex, ey, r * 0.13 * size * big, r * 0.17 * size * big, 0, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = o.line; ctx.lineWidth = edge * 0.7; ctx.stroke();
        ctx.fillStyle = o.eyes; ctx.beginPath(); ctx.arc(ex + r * 0.04, ey - gaze * r * 0.07, r * 0.085 * size, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ex + r * 0.07, ey - r * 0.04 - gaze * r * 0.07, r * 0.028, 0, Math.PI * 2); ctx.fill();
      }
      const tilt = mood === 'angry' ? 0.11 : mood === 'sad' ? -0.1 : 0, up = mood === 'surprised' ? 0.09 : 0;
      ctx.beginPath(); ctx.moveTo(ex - r * 0.14 * size, ey - r * (0.27 + up + tilt)); ctx.lineTo(ex + r * 0.14 * size, ey - r * (0.27 + up - tilt)); ctx.strokeStyle = puppetShade(o.hair, -0.25); ctx.lineWidth = edge * 1.8; ctx.lineCap = 'round'; ctx.stroke();
    }
    const mx = x + r * 0.42, my = y + r * 0.45;
    ctx.strokeStyle = o.line; ctx.fillStyle = '#5a1f2a'; ctx.lineWidth = edge * 1.1; ctx.beginPath();
    const open = speaking ? { A: [0.14, 0.15], E: [0.17, 0.08], I: [0.17, 0.05], O: [0.1, 0.13], U: [0.07, 0.08], FV: [0.13, 0.03], L: [0.12, 0.09] }[speaking] : hurt || mood === 'surprised' || action === 'attack' || action === 'cheer' ? [0.11, 0.12] : null;
    if (open) { ctx.ellipse(mx, my, r * open[0], r * open[1], 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    else { const curve = mood === 'happy' ? 0.14 : mood === 'sad' || mood === 'angry' ? -0.1 : 0.04; ctx.moveTo(mx - r * 0.15, my); ctx.quadraticCurveTo(mx, my + r * curve * 2, mx + r * 0.15, my); ctx.stroke(); }
  }

  function headShape(ctx, at) {
    const [x, y] = at, r = headR, dot = (cx, cy, rad, colour) => { ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.fillStyle = colour; ctx.fill(); ctx.strokeStyle = o.line; ctx.lineWidth = edge * 1.6; ctx.stroke(); };
    if (art.head) { ctx.drawImage(art.head, x - r * 1.15, y - r * 1.15, r * 2.3, r * 2.3); return; }
    if (o.hairStyle === 'bun') dot(x - r * 0.75, y - r * 0.8, r * 0.42, o.hair);
    dot(x, y, r, o.skin);
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip(); ctx.globalAlpha = 0.35; ctx.fillStyle = puppetShade(o.skin, -0.25); ctx.beginPath(); ctx.arc(x - r * 0.75, y + r * 0.25, r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    face(ctx, at);
    if (o.hairStyle !== 'none') {
      ctx.beginPath(); ctx.moveTo(x - r * 1.04, y + r * (o.hairStyle === 'long' ? 0.55 : 0.2));
      if (o.hairStyle === 'spiky') for (const [px, py] of [[-1.45, -0.35], [-1.02, -0.55], [-1.05, -1.32], [-0.45, -1.02], [-0.05, -1.55], [0.3, -1.05], [0.95, -1.3], [0.86, -0.66], [1.28, -0.42]]) ctx.lineTo(x + r * px, y + r * py);
      else ctx.bezierCurveTo(x - r * 1.35, y - r * 1.25, x + r * 0.55, y - r * 1.62, x + r * 1.05, y - r * 0.42);
      ctx.quadraticCurveTo(x + r * 0.45, y - r * 0.72, x - r * 0.08, y - r * 0.55); ctx.quadraticCurveTo(x - r * 0.2, y - r * 0.05, x - r * 0.55, y + r * 0.08); ctx.closePath();
      ctx.fillStyle = o.hair; ctx.strokeStyle = o.line; ctx.lineWidth = edge * 1.6; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x - r * 0.6, y - r * 0.88); ctx.quadraticCurveTo(x, y - r * 1.2, x + r * 0.55, y - r * 0.82); ctx.strokeStyle = puppetShade(o.hair, 0.28); ctx.lineWidth = edge * 2; ctx.lineCap = 'round'; ctx.stroke();
    }
  }

  function held(ctx, arm) {
    if (!o.hold) return;
    const [, elbow, hand] = arm, angle = Math.atan2(hand[1] - elbow[1], hand[0] - elbow[0]);
    ctx.save(); ctx.translate(hand[0], hand[1]); ctx.rotate(angle - (o.hold === 'gun' ? 0 : Math.PI / 2)); ctx.strokeStyle = o.line; ctx.lineWidth = edge;
    const box = (x, y, w, h, colour) => { ctx.fillStyle = colour; ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h); };
    if (o.hold === 'sword') { ctx.beginPath(); ctx.moveTo(-H * 0.022, -H * 0.03); ctx.lineTo(H * 0.022, -H * 0.03); ctx.lineTo(H * 0.012, -H * 0.36); ctx.lineTo(0, -H * 0.41); ctx.lineTo(-H * 0.014, -H * 0.36); ctx.closePath(); ctx.fillStyle = '#dbe4f0'; ctx.fill(); ctx.stroke(); box(-H * 0.055, -H * 0.04, H * 0.11, H * 0.025, '#d8a63a'); box(-H * 0.014, -H * 0.015, H * 0.028, H * 0.075, '#5b3a22'); }
    else if (o.hold === 'staff') { box(-H * 0.014, -H * 0.42, H * 0.028, H * 0.62, '#7a5230'); ctx.beginPath(); ctx.arc(0, -H * 0.45, H * 0.045, 0, Math.PI * 2); ctx.fillStyle = '#7fe7ff'; ctx.shadowColor = '#7fe7ff'; ctx.shadowBlur = H * 0.12; ctx.fill(); }
    else { box(-H * 0.02, -H * 0.035, H * 0.19, H * 0.052, '#454c5c'); box(-H * 0.012, H * 0.012, H * 0.038, H * 0.062, '#31363f'); box(H * 0.15, -H * 0.03, H * 0.06, H * 0.028, '#22262d'); }
    ctx.restore();
  }

  function draw(ctx, x, y, how = {}) {
    const p = pose(), facing = how.facing < 0 ? -1 : 1, back = (c) => puppetShade(c, -0.28);
    ctx.save(); ctx.translate(x, y); ctx.scale(facing * (how.scale || 1), how.scale || 1);
    if (how.shadow !== false) { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(0, 0, wide * 2.4 + p.fall * H * 0.3, H * 0.035, 0, 0, Math.PI * 2); ctx.fill(); }
    if (p.fall) ctx.rotate(-p.fall * Math.PI * 0.49);
    if (action === 'hurt' && Math.floor(since * 14) % 2 === 0 && since < 0.4) ctx.globalAlpha = 0.6;
    const leg = ([hip, knee, foot], colour) => {
      if (!worn(ctx, 'thigh', hip, knee, wide * 1.5)) limb(ctx, hip, knee, wide * 0.66, wide * 0.5, colour);
      if (!worn(ctx, 'shin', knee, foot, wide * 1.2)) limb(ctx, knee, foot, wide * 0.5, wide * 0.36, colour);
      limb(ctx, [foot[0] - wide * 0.15, foot[1] - wide * 0.34], [foot[0] + wide * 0.85, foot[1] - wide * 0.3], wide * 0.4, wide * 0.32, colour === o.trousers ? o.shoes : back(o.shoes));
    };
    const arm = ([from, elbow, hand], shirt, skin) => {
      if (!worn(ctx, 'upperArm', from, elbow, wide * 1.15)) limb(ctx, from, elbow, wide * 0.46, wide * 0.36, shirt);
      if (!worn(ctx, 'forearm', elbow, hand, wide)) limb(ctx, elbow, hand, wide * 0.35, wide * 0.27, skin);
      limb(ctx, hand, [hand[0] + 0.01, hand[1] + 0.01], wide * 0.34, wide * 0.34, skin);
    };
    ribbon(ctx, [p.chest[0] - wide * 0.5, p.chest[1] + torso * 0.08], loose.cape, wide * 0.55, wide * 1.6, o.cape);
    arm(p.arms[1], back(o.shirt), back(o.skin));
    leg(p.legs[1], back(o.trousers));
    ribbon(ctx, [p.head[0] - headR * 0.8, p.head[1] - headR * 0.1], loose.tail, headR * 0.45, headR * 0.12, o.hair);
    leg(p.legs[0], o.trousers);
    if (!worn(ctx, 'torso', p.chest, p.hip, wide * 2.6)) {
      limb(ctx, [p.chest[0], p.chest[1] + wide * 0.55], [p.hip[0], p.hip[1] - wide * 0.2], wide * 1.12, wide * 0.9, o.shirt);
      limb(ctx, [p.hip[0] - wide * 0.3, p.hip[1] - wide * 0.3], [p.hip[0] + wide * 0.35, p.hip[1] - wide * 0.3], wide * 0.5, wide * 0.5, o.trousers);
    }
    ribbon(ctx, [p.chest[0] - wide * 0.3, p.chest[1]], loose.scarf, wide * 0.28, wide * 0.16, o.scarf);
    if (o.scarf) limb(ctx, [p.chest[0] - wide * 0.55, p.chest[1] + wide * 0.1], [p.chest[0] + wide * 0.6, p.chest[1] + wide * 0.1], wide * 0.28, wide * 0.28, o.scarf);
    headShape(ctx, p.head);
    held(ctx, p.arms[0]);
    arm(p.arms[0], o.shirt, o.skin);
    ctx.restore();
    last = { x, y, facing, scale: how.scale || 1, p };
  }

  let last = { x: 0, y: 0, facing: 1, scale: 1, p: null };
  const me = {
    height: H, update, draw,
    say(words = '', seconds = Math.max(0.6, words.length * 0.065)) {
      const shapes = String(words).toLowerCase().match(/th|sh|ch|oo|ee|\p{Letter}| /gu)?.map((c) => (/^(m|b|p| )/.test(c) ? 'rest' : /^(f|v)/.test(c) ? 'FV' : /^(oo|u|w)/.test(c) ? 'U' : c === 'o' ? 'O' : /^(ee|i|y)/.test(c) ? 'I' : c === 'e' ? 'E' : c === 'a' ? 'A' : c === 'l' || c === 'th' ? 'L' : 'E')) || ['A', 'rest', 'O', 'E'];
      line = { shapes, seconds, t: 0 };
    },
    look(up) { gaze = Math.max(-1, Math.min(1, up)); },
    express(next) { mood = next; },
    reach(x, y) { target = x === null || x === undefined ? null : [((x - last.x) * last.facing) / last.scale, (y - last.y) / last.scale]; },
    wear(pictures) { art = { ...art, ...pictures }; },
    /** Where the front hand or the head is on the canvas, for effects and for hit tests. */
    where(part = 'hand') {
      const p = last.p || pose(), at = part === 'head' ? p.head : part === 'hip' ? p.hip : p.arms[0][2];
      return { x: last.x + at[0] * last.facing * last.scale, y: last.y + at[1] * last.scale };
    },
    get action() { return action; }, pose,
  };
  update(0);
  return me;
}

export { puppet, twoBoneJoint };
