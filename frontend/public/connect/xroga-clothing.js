(() => {
// Written by Xroga. It is part of this app and needs nothing from Xroga to run.
/**
 * Clothing that hangs like cloth: pieces cut to body measurements, draped on a figure by simulation, with the fit of a
 * size shown and the flat pattern drawn. Any garment is a set of measurements; the names are only starting points.
 * Lengths are in metres inside, centimetres wherever a person writes or reads them. Xroga's own code.
 */
const BODIES = {
  woman: { height: 166, chest: 90, waist: 72, hips: 98, shoulders: 37 },
  man: { height: 177, chest: 100, waist: 86, hips: 98, shoulders: 44 },
  child: { height: 122, chest: 62, waist: 56, hips: 66, shoulders: 29 },
};

/** ease: cm looser than the body; length: where it ends; sleeves: 0 none to 1 wrist; flare: how much wider at the hem. */
const CUTS = {
  tshirt: { top: 'hips', ease: 8, sleeves: 0.3 }, longsleeve: { top: 'hips', ease: 8, sleeves: 1 }, tank: { top: 'hips', ease: 4, sleeves: 0, neck: 'scoop' },
  shirt: { top: 'hips', ease: 12, sleeves: 1, open: true, neck: 'v' }, sweater: { top: 'hips', ease: 14, sleeves: 1 }, hoodie: { top: 'hips', ease: 18, sleeves: 1, hood: true },
  jacket: { top: 'hips', ease: 16, sleeves: 1, open: true }, coat: { top: 'knee', ease: 20, sleeves: 1, open: true, flare: 0.2 }, vest: { top: 'waist', ease: 6, sleeves: 0, open: true, neck: 'v' },
  dress: { top: 'knee', ease: 4, sleeves: 0.25, flare: 0.8 }, gown: { top: 'ankle', ease: 3, sleeves: 0, flare: 1.3, neck: 'strapless' },
  kurta: { top: 'knee', ease: 10, sleeves: 1, flare: 0.15 }, abaya: { top: 'ankle', ease: 24, sleeves: 1, flare: 0.45, sleeveEase: 16 },
  kimono: { top: 'calf', ease: 22, sleeves: 0.85, open: true, flare: 0.1, neck: 'v', sleeveEase: 30 }, cape: { cape: 'knee' }, poncho: { top: 'hips', ease: 70, sleeves: 0, flare: 0.3 },
  skirt: { bottom: 'skirt', length: 'knee', flare: 0.6, ease: 2 }, trousers: { bottom: 'legs', length: 'ankle', ease: 8 }, shorts: { bottom: 'legs', length: 'thigh', ease: 8 },
  jumpsuit: { top: 'hips', ease: 8, sleeves: 0, bottom: 'legs', length: 'ankle' },
};

/** weight pulls it down, stiff holds its folds open, shine and seeThrough are how it looks. */
const FABRICS = {
  cotton: { weight: 1, stiff: 0.35, rough: 0.9 }, linen: { weight: 0.9, stiff: 0.5, rough: 0.95 }, silk: { weight: 0.7, stiff: 0.06, rough: 0.28 },
  chiffon: { weight: 0.4, stiff: 0.04, rough: 0.5, seeThrough: 0.45 }, denim: { weight: 1.4, stiff: 0.75, rough: 0.85 }, wool: { weight: 1.3, stiff: 0.5, rough: 1 },
  leather: { weight: 1.6, stiff: 0.9, rough: 0.4 }, satin: { weight: 0.9, stiff: 0.12, rough: 0.2 }, velvet: { weight: 1.2, stiff: 0.3, rough: 1 },
};

const SIZE_STEPS = { XS: -2, S: -1, M: 0, L: 1, XL: 2, XXL: 3, XXXL: 4 };
/** The height of each place as a part of the whole height. */
const LEVEL = { neck: 0.845, shoulder: 0.81, chest: 0.72, underbust: 0.69, waist: 0.62, hips: 0.52, crotch: 0.47, thigh: 0.39, knee: 0.28, calf: 0.18, ankle: 0.055, floor: 0.01 };

/** Half the width of an ellipse with this way round, when its depth is `deep` times its width. */
const halfWidth = (round, deep) => round / (Math.PI * (3 * (1 + deep) - Math.sqrt((3 + deep) * (1 + 3 * deep))));
const roundOf = (a, b) => Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));

function measuresOf(body) {
  const base = BODIES[typeof body === 'string' ? body : body?.like] || BODIES.woman, own = typeof body === 'object' ? body : {};
  const out = {};
  for (const key of Object.keys(base)) out[key] = Number(own?.[key]) > 0 ? Number(own[key]) : base[key];
  return out;
}

/** The body as ellipses at a few heights; in between they are blended. */
function figureOf(body) {
  const m = measuresOf(body), H = m.height / 100, girth = (cm) => cm / 100;
  const at = (level, a, deep) => ({ y: LEVEL[level] * H, a, b: a * deep });
  const rows = [
    at('neck', H * 0.034, 0.9), at('shoulder', m.shoulders / 200, 0.5), at('chest', halfWidth(girth(m.chest), 0.72), 0.72),
    at('waist', halfWidth(girth(m.waist), 0.72), 0.72), at('hips', halfWidth(girth(m.hips), 0.7), 0.7), at('crotch', halfWidth(girth(m.hips) * 0.9, 0.66), 0.66),
  ];
  const torso = (y) => {
    if (y >= rows[0].y) return rows[0];
    for (let i = 1; i < rows.length; i++) if (y >= rows[i].y) { const t = (y - rows[i].y) / (rows[i - 1].y - rows[i].y); return { y, a: rows[i].a + (rows[i - 1].a - rows[i].a) * t, b: rows[i].b + (rows[i - 1].b - rows[i].b) * t }; }
    return rows[rows.length - 1];
  };
  const hipHalf = rows[4].a;
  const arm = (side) => ({ from: [side * m.shoulders / 200, LEVEL.shoulder * H - 0.02, 0], to: [side * (m.shoulders / 200 + H * 0.14), LEVEL.shoulder * H - 0.02 - H * 0.31, 0], r0: H * 0.031, r1: H * 0.017 });
  const leg = (side) => ({ from: [side * hipHalf * 0.5, LEVEL.crotch * H + 0.03, 0], to: [side * hipHalf * 0.62, LEVEL.ankle * H, 0], r0: hipHalf * 0.5, r1: H * 0.022 });
  return { m, H, torso, arms: [arm(-1), arm(1)], legs: [leg(-1), leg(1)], crotch: LEVEL.crotch * H };
}

function cutOf(ask) {
  const preset = CUTS[ask?.kind] || (ask?.top || ask?.bottom || ask?.cape ? {} : CUTS.tshirt);
  return { ...preset, ...ask };
}

const heightOf = (where, H, fallback) => (typeof where === 'number' ? Math.max(LEVEL.floor * H, LEVEL.shoulder * H - where / 100) : (LEVEL[where] ?? LEVEL[fallback]) * H);

/**
 * The pieces of a garment as rings of points from top to bottom. A piece is a tube (closed) or a sheet (open at one
 * seam). Pure numbers: nothing is drawn here.
 */
function planClothing(ask) {
  const cut = cutOf(ask || {}), fig = figureOf(cut.body), size = SIZE_STEPS[String(cut.size || '').toUpperCase()];
  // A size is cut for the standard body, not for the wearer: that is what makes a fit tight or loose.
  const cutFor = size === undefined ? fig : figureOf({ ...BODIES[typeof cut.body === 'string' ? cut.body : cut.body?.like] || BODIES.woman, height: fig.m.height });
  const grow = (size || 0) * 0.045, ease = (Number.isFinite(cut.ease) ? cut.ease : 8) / 100, flare = Math.max(0, Math.min(2, Number(cut.flare) || 0));
  const H = fig.H, pieces = [];
  const tube = (name, around, rows, open, ring, pinned) => {
    const rings = [];
    for (let j = 0; j <= rows; j++) {
      const { y, a, b, x = 0, z = 0, axis } = ring(j / rows), points = [];
      for (let i = 0; i <= around; i++) {
        // The seam of an open piece is at the middle of the front.
        const turn = (i / around) * Math.PI * 2 + Math.PI / 2 + (open ? 0.03 : 0), spread = open ? 1 - 0.06 / (Math.PI * 2) : 1;
        const angle = open ? Math.PI / 2 + 0.03 + (turn - Math.PI / 2 - 0.03) * spread : turn;
        const c = Math.cos(angle), s = Math.sin(angle);
        points.push(axis ? [x + c * a * axis[0], y + c * a * axis[1], z + s * b] : [x + c * a, y, z + s * b]);
      }
      rings.push(points);
    }
    pieces.push({ name, rings, closed: !open, pinned });
    return pieces[pieces.length - 1];
  };
  const loose = (y, more) => { const body = cutFor.torso(y), round = roundOf(body.a, body.b) + more, deep = body.b / body.a; const a = halfWidth(round, deep); return { a, b: a * deep }; };

  if (cut.top) {
    const neck = cut.neck || 'round';
    const top = neck === 'strapless' ? LEVEL.chest * H + 0.03 : neck === 'scoop' ? LEVEL.shoulder * H - 0.015 : LEVEL.shoulder * H + 0.012;
    const hem = Math.min(top - 0.12, heightOf(cut.top, H, 'hips'));
    const hipY = LEVEL.hips * H, rows = Math.max(14, Math.min(46, Math.round((top - hem) / 0.028)));
    tube('Body', 56, rows, Boolean(cut.open), (t) => {
      const y = top + (hem - top) * t;
      // Above the shoulders it follows the neck; below the hips it keeps their width and flares.
      if (y > LEVEL.shoulder * H - 0.005) { const s = fig.torso(LEVEL.shoulder * H); const narrow = neck === 'boat' ? 0.92 : neck === 'high' ? 0.45 : neck === 'v' ? 0.62 : 0.68; return { y, a: s.a * narrow + 0.012, b: s.b + 0.012 }; }
      const fitted = loose(Math.max(y, hipY), ease + grow);
      const held = y < LEVEL.chest * H && y > hipY && ease > 0.1 ? loose(LEVEL.chest * H, ease + grow) : fitted;
      const out = y < LEVEL.waist * H ? 1 + flare * ((LEVEL.waist * H - y) / Math.max(0.1, LEVEL.waist * H - hem)) : 1;
      return { y, a: Math.max(fitted.a, held.a) * out, b: Math.max(fitted.b, held.b) * out };
    }, neck === 'strapless' ? 1 : Math.max(1, Math.round((top - (LEVEL.shoulder * H - 0.03)) / ((top - hem) / rows)) + 1));
    // What is held in place cannot be pushed out by the body later, so it starts outside it.
    const bodyPiece = pieces[pieces.length - 1];
    for (const ring of bodyPiece.rings.slice(0, bodyPiece.pinned)) for (const point of ring) {
      const own = fig.torso(point[1]), a = own.a + 0.012, b = own.b + 0.012, q = (point[0] / a) ** 2 + (point[2] / b) ** 2;
      if (q < 1 && q > 1e-6) { point[0] /= Math.sqrt(q); point[2] /= Math.sqrt(q); }
    }
    const sleeves = Math.max(0, Math.min(1.05, Number(cut.sleeves) || 0));
    if (sleeves > 0) for (const arm of fig.arms) {
      const side = Math.sign(arm.to[0]), extra = (Number.isFinite(cut.sleeveEase) ? cut.sleeveEase : Math.max(4, ease * 60)) / 100;
      const dx = arm.to[0] - arm.from[0], dy = arm.to[1] - arm.from[1], long = Math.hypot(dx, dy), axis = [-dy / long, dx / long];
      tube(side < 0 ? 'SleeveLeft' : 'SleeveRight', 24, Math.max(6, Math.round(sleeves * long / 0.03)), false, (t) => {
        const at = t * (sleeves + 0.035) - 0.035, r = arm.r0 + (arm.r1 - arm.r0) * Math.max(0, at) + (roundOfCircle(extra) * (0.45 + 0.55 * Math.max(0, at)) + 0.012) * (at < 0 ? 1 + at * 6 : 1);
        return { x: arm.from[0] + dx * at, y: arm.from[1] + dy * at, z: 0, a: r, b: r, axis };
      }, 2);
    }
    if (cut.hood) tube('Hood', 32, 7, true, (t) => ({ y: LEVEL.shoulder * H + 0.02 - 0.19 * t, z: -0.06 - 0.09 * Math.sin(t * Math.PI * 0.9), a: 0.05 + 0.09 * Math.sin(Math.min(1, t * 1.15) * Math.PI), b: 0.05 + 0.07 * Math.sin(t * Math.PI) }), 8);
  }
  if (cut.cape) {
    const top = LEVEL.shoulder * H + 0.015, hem = heightOf(cut.cape === true ? 'knee' : cut.cape, H, 'knee');
    const rows = Math.max(16, Math.round((top - hem) / 0.035)), across = 34, rings = [];
    for (let j = 0; j <= rows; j++) {
      const t = j / rows, y = top + (hem - top) * t, half = fig.m.shoulders / 200 + 0.03 + t * (0.2 + flare * 0.25), points = [];
      for (let i = 0; i <= across; i++) { const u = i / across * 2 - 1; points.push([u * half, y, -(fig.torso(Math.max(y, LEVEL.chest * H)).b + 0.035) + u * u * 0.06]); }
      rings.push(points);
    }
    pieces.push({ name: 'Cape', rings, closed: false, pinned: 1 });
  }
  if (cut.bottom) {
    const waist = LEVEL.waist * H - 0.02, crotch = fig.crotch;
    if (cut.bottom === 'skirt') {
      const hem = Math.min(waist - 0.12, heightOf(cut.length, H, 'knee'));
      tube('Skirt', 64, Math.max(12, Math.round((waist - hem) / 0.028)), false, (t) => {
        const y = waist + (hem - waist) * t, fitted = loose(Math.max(y, LEVEL.hips * H), ease + grow), top = loose(y > crotch ? y : LEVEL.hips * H, ease + grow), base = y > LEVEL.hips * H ? top : fitted;
        const out = 1 + flare * t; return { y, a: base.a * out, b: base.b * out };
      }, 1);
    } else {
      const hem = Math.min(crotch - 0.1, heightOf(cut.length, H, 'ankle'));
      tube('Hips', 56, 9, false, (t) => { const y = waist + (crotch + 0.01 - waist) * t; return { y, ...loose(y, ease * 0.5 + grow) }; }, 1);
      for (const leg of fig.legs) {
        const side = Math.sign(leg.to[0]), top = crotch + 0.075;
        tube(side < 0 ? 'LegLeft' : 'LegRight', 28, Math.max(8, Math.round((top - hem) / 0.032)), false, (t) => {
          const y = top + (hem - top) * t, down = Math.max(0, Math.min(1, (leg.from[1] - y) / (leg.from[1] - leg.to[1])));
          const r = leg.r0 + (leg.r1 - leg.r0) * down + roundOfCircle(ease + grow) * 0.8 + 0.006 + flare * 0.1 * t * t;
          return { x: leg.from[0] + (leg.to[0] - leg.from[0]) * down, y, a: r, b: r };
        }, 1);
      }
    }
  }
  return { cut, figure: fig, cutFor, pieces };
}
/** How much farther from the middle a circle is when its way round grows by `more`. */
function roundOfCircle(more) { return more / (Math.PI * 2); }

/** The threads of a piece: between neighbours, across the corners, and two apart for stiffness. */
function clothOf(piece, fabric) {
  const rows = piece.rings.length, per = piece.rings[0].length, n = rows * per;
  const at = new Float32Array(n * 3), was = new Float32Array(n * 3), held = new Uint8Array(n), links = [];
  piece.rings.forEach((ring, j) => ring.forEach((p, i) => { const k = (j * per + i) * 3; at[k] = was[k] = p[0]; at[k + 1] = was[k + 1] = p[1]; at[k + 2] = was[k + 2] = p[2]; if (j < piece.pinned) held[j * per + i] = 1; }));
  const link = (a, b, k) => links.push([a, b, Math.hypot(at[a * 3] - at[b * 3], at[a * 3 + 1] - at[b * 3 + 1], at[a * 3 + 2] - at[b * 3 + 2]), k]);
  const id = (j, i) => j * per + (piece.closed ? i % (per - 1) : i);
  const wide = piece.closed ? per - 1 : per;
  for (let j = 0; j < rows; j++) for (let i = 0; i < wide; i++) {
    const more = piece.closed || i + 1 < per;
    if (more) link(id(j, i), id(j, i + 1), 0.9);
    if (j + 1 < rows) link(id(j, i), id(j + 1, i), 0.95);
    if (j + 1 < rows && more) { link(id(j, i), id(j + 1, i + 1), 0.4); link(id(j, i + 1), id(j + 1, i), 0.4); }
    if (j + 2 < rows) link(id(j, i), id(j + 2, i), fabric.stiff * 0.5);
    if (piece.closed || i + 2 < per) link(id(j, i), id(j, i + 2), fabric.stiff * 0.35);
  }
  return { at, was, held, links, rows, per, closed: piece.closed, name: piece.name };
}

/** Keeps one point outside the figure. */
function outside(at, k, fig, kind) {
  const x = at[k], y = at[k + 1], z = at[k + 2];
  if (y < 0.005) at[k + 1] = 0.005;
  if (kind === 'sleeve') {
    for (const arm of fig.arms) pushFrom(at, k, arm);
    return;
  }
  if (y >= fig.crotch && y <= fig.H * LEVEL.neck) {
    const body = fig.torso(y), a = body.a + 0.011, b = body.b + 0.011, q = (x * x) / (a * a) + (z * z) / (b * b);
    if (q < 1 && q > 1e-6) { const s = 1 / Math.sqrt(q); at[k] = x * s; at[k + 2] = z * s; }
  } else if (y < fig.crotch) for (const leg of fig.legs) pushFrom(at, k, leg);
}
function pushFrom(at, k, limb) {
  const [ax, ay, az] = limb.from, [bx, by, bz] = limb.to, dx = bx - ax, dy = by - ay, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((at[k] - ax) * dx + (at[k + 1] - ay) * dy + (at[k + 2] - az) * dz) / (dx * dx + dy * dy + dz * dz)));
  const x = at[k] - ax - dx * t, y = at[k + 1] - ay - dy * t, z = at[k + 2] - az - dz * t, far = Math.hypot(x, y, z), r = limb.r0 + (limb.r1 - limb.r0) * t + 0.005;
  if (far < r && far > 1e-6) { const s = (r - far) / far; at[k] += x * s; at[k + 1] += y * s; at[k + 2] += z * s; }
}

/** One sixtieth of a second: gravity and wind, then the threads pull back and the figure pushes out. */
function stepCloth(cloth, fig, fabric, wind = [0, 0], passes = 8) {
  const { at, was, held, links, name } = cloth, fall = -9.8 / 3600 * Math.sqrt(fabric.weight), kind = name.startsWith('Sleeve') ? 'sleeve' : 'body';
  for (let i = 0; i < held.length; i++) {
    if (held[i]) continue;
    const k = i * 3;
    for (let c = 0; c < 3; c++) {
      const now = at[k + c], push = c === 1 ? fall : (wind[c === 0 ? 0 : 1] || 0) / 3600 / fabric.weight;
      at[k + c] = now + (now - was[k + c]) * 0.94 + push * 0.6;
      was[k + c] = now;
    }
  }
  for (let pass = 0; pass < passes; pass++) {
    for (const [a, b, rest, strength] of links) {
      const i = a * 3, j = b * 3, dx = at[j] - at[i], dy = at[j + 1] - at[i + 1], dz = at[j + 2] - at[i + 2], far = Math.hypot(dx, dy, dz) || 1e-6;
      const free = (held[a] ? 0 : 1) + (held[b] ? 0 : 1);
      if (!free) continue;
      // A thread that is shorter than cut bends away rather than pushing hard.
      const pull = ((far - rest) / far) * (far > rest ? strength : strength * fabric.stiff) / free;
      if (!held[a]) { at[i] += dx * pull; at[i + 1] += dy * pull; at[i + 2] += dz * pull; }
      if (!held[b]) { at[j] -= dx * pull; at[j + 1] -= dy * pull; at[j + 2] -= dz * pull; }
    }
    if (pass % 2 || pass === passes - 1) for (let i = 0; i < held.length; i++) if (!held[i]) outside(at, i * 3, fig, kind);
  }
  // The two edges of a closed piece are the same threads.
  if (cloth.closed) for (let j = 0; j < cloth.rows; j++) { const first = j * cloth.per * 3, last = (j * cloth.per + cloth.per - 1) * 3; at[last] = at[first]; at[last + 1] = at[first + 1]; at[last + 2] = at[first + 2]; }
}

/** How much room the cut leaves at chest, waist and hips, in cm, and which size leaves the room it was drawn for. */
function fitOf(ask) {
  const plan = planClothing(ask), { figure, cutFor, cut } = plan, ease = Number.isFinite(cut.ease) ? cut.ease : 8, H = figure.H;
  const covers = cut.top ? ['chest', 'waist', 'hips'] : cut.bottom ? ['waist', 'hips'] : [];
  const roomFor = (size) => covers.map((where) => {
    const y = LEVEL[where] * H, standard = size === undefined ? figure : cutFor, own = figure.torso(y), made = standard.torso(y);
    const room = roundOf(made.a, made.b) * 100 + ease * (where === 'waist' && cut.bottom && !cut.top ? 0.5 : 1) + (size || 0) * 4.5 - roundOf(own.a, own.b) * 100;
    return { where, room: Math.round(room * 10) / 10, feel: room < -1 ? 'too tight' : room < ease * 0.4 ? 'close' : room < ease + 9 ? 'as designed' : 'loose' };
  });
  const size = SIZE_STEPS[String(cut.size || '').toUpperCase()];
  let best;
  if (covers.length) {
    const sized = planClothing({ ...ask, size: 'M' }).cutFor;
    for (const [label, step] of Object.entries(SIZE_STEPS)) {
      const rooms = covers.map((where) => { const y = LEVEL[where] * H, own = figure.torso(y), made = sized.torso(y); return roundOf(made.a, made.b) * 100 + ease + step * 4.5 - roundOf(own.a, own.b) * 100; });
      const off = Math.max(...rooms.map((room) => Math.abs(room - ease))) + (Math.min(...rooms) < -1 ? 100 : 0);
      if (!best || off < best.off) best = { label, off };
    }
  }
  return { size: cut.size ? String(cut.size).toUpperCase() : 'made to measure', places: roomFor(size), suggested: best?.label };
}

/** The flat pieces to cut, front and back, as an SVG drawn in centimetres with a 1.5 cm seam allowance. */
function patternOf(ask) {
  const { pieces } = planClothing(ask), shapes = [];
  for (const piece of pieces) {
    const per = piece.rings[0].length;
    const quarter = Math.round((per - 1) / 4), whole = piece.name === 'Cape' || piece.name === 'Hood' || piece.name.startsWith('Sleeve') || piece.name.startsWith('Leg');
    if (piece.name === 'SleeveRight' || piece.name === 'LegRight') continue;
    // A body tube starts at the middle of the front: the back is the half between the two sides.
    for (const face of whole ? [''] : [' front', ' back']) {
      const widths = [], downs = [0];
      piece.rings.forEach((ring, j) => {
        let all = 0, back = 0;
        for (let i = 0; i < per - 1; i++) { const step = Math.hypot(ring[i + 1][0] - ring[i][0], ring[i + 1][1] - ring[i][1], ring[i + 1][2] - ring[i][2]); all += step; if (i >= quarter && i < per - 1 - quarter) back += step; }
        // An open garment has two fronts.
        widths.push((face === ' back' ? back : face === ' front' ? (all - back) / (piece.closed ? 1 : 2) : all) * 100);
        if (j) { const column = whole ? 0 : quarter, above = piece.rings[j - 1][column], here = ring[column]; downs.push(downs[j - 1] + Math.hypot(here[0] - above[0], here[1] - above[1], here[2] - above[2]) * 100); }
      });
      const name = piece.name.replace('SleeveLeft', 'Sleeve').replace('LegLeft', 'Leg'), count = piece.name === 'SleeveLeft' || piece.name === 'LegLeft' || (face === ' front' && !piece.closed) ? 2 : 1;
      shapes.push({ name: name + face, count, widths, downs, width: Math.max(...widths), height: downs[downs.length - 1] });
    }
  }
  let x = 3, y = 6, rowHigh = 0, right = 0;
  const drawn = shapes.map((shape) => {
    if (x + shape.width + 3 > 200 && x > 3) { x = 3; y += rowHigh + 10; rowHigh = 0; }
    const middle = x + shape.width / 2, edge = (side) => shape.widths.map((wide, j) => `${(middle + side * wide / 2).toFixed(1)},${(y + shape.downs[j]).toFixed(1)}`);
    const outline = [...edge(-1), ...edge(1).reverse()].join(' ');
    const out = `<polygon points="${outline}" fill="none" stroke="#999" stroke-width="3" stroke-linejoin="round"/><polygon points="${outline}" fill="#fff" stroke="#000" stroke-width="0.3"/>`
      + `<text x="${middle.toFixed(1)}" y="${(y + shape.height / 2).toFixed(1)}" font-size="2.6" text-anchor="middle">${shape.name} × ${shape.count}</text>`
      + `<text x="${middle.toFixed(1)}" y="${(y + shape.height / 2 + 3.5).toFixed(1)}" font-size="2.2" text-anchor="middle">${Math.round(shape.width)} × ${Math.round(shape.height)} cm</text>`;
    right = Math.max(right, x + shape.width + 3); x += shape.width + 8; rowHigh = Math.max(rowHigh, shape.height);
    return out;
  });
  const wide = Math.ceil(right), tall = Math.ceil(y + rowHigh + 4);
  const area = shapes.reduce((sum, s) => sum + s.count * s.width * s.height, 0);
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${wide}cm" height="${tall}cm" viewBox="0 0 ${wide} ${tall}" font-family="sans-serif"><text x="3" y="3" font-size="2.4">Black line: sew here. Grey: 1.5 cm allowance. Make a trial piece in cheap cloth first.</text>${drawn.join('')}</svg>`,
    pieces: shapes.map(({ name, count, width, height }) => ({ name, count, width: Math.round(width), height: Math.round(height) })),
    /** Metres of cloth 150 cm wide, with room for laying out. */ metres: Math.ceil((area * 1.25) / 150 / 10) / 10,
  };
}

/** The figure to drape on. */
function mannequin(THREE, fig, colour) {
  const group = new THREE.Group(), skin = new THREE.MeshStandardMaterial({ color: colour || '#d9d4cd', roughness: 0.7 });
  const around = 40, spots = [], index = [], levels = 30, top = LEVEL.neck * fig.H;
  for (let j = 0; j <= levels; j++) { const y = top + (fig.crotch - top) * (j / levels), body = fig.torso(y); for (let i = 0; i <= around; i++) { const t = (i / around) * Math.PI * 2; spots.push(Math.cos(t) * body.a, y, Math.sin(t) * body.b); } }
  for (let j = 0; j < levels; j++) for (let i = 0; i < around; i++) { const a = j * (around + 1) + i, b = a + around + 1; index.push(a, a + 1, b, a + 1, b + 1, b); }
  const trunk = new THREE.BufferGeometry(); trunk.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3)); trunk.setIndex(index); trunk.computeVertexNormals();
  group.add(new THREE.Mesh(trunk, skin));
  const ball = (x, y, z, r, tall = 1) => { const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 18), skin); mesh.position.set(x, y, z); mesh.scale.y = tall; group.add(mesh); };
  ball(0, fig.H * 0.93, 0, fig.H * 0.062, 1.15);
  for (const limb of [...fig.arms, ...fig.legs]) {
    const from = new THREE.Vector3(...limb.from), to = new THREE.Vector3(...limb.to), way = to.clone().sub(from);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(limb.r1, limb.r0, way.length(), 20), skin);
    mesh.position.copy(from).add(to).multiplyScalar(0.5); mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize()); group.add(mesh);
    ball(...limb.from, limb.r0); ball(...limb.to, limb.r1 * 1.25);
  }
  group.traverse((part) => { if (part.isMesh) part.castShadow = part.receiveShadow = true; });
  return group;
}

/**
 * makeClothing(THREE, { kind, body, size, colour, fabric, texture, figure: true, ... })
 * group: add it to a scene (floor at y = 0, facing +z). Call step() every frame while anything should move; settle()
 * lets it hang at once. wind(x, z) blows; set(changes) recuts; fit() and pattern() answer about this cut.
 */
function makeClothing(THREE, ask = {}) {
  const group = new THREE.Group();
  let now = { ...ask }, sheets = [], fig, fabric, blow = [0, 0];
  const clear = () => { while (group.children.length) { const child = group.children.pop(); child.traverse?.((part) => { part.geometry?.dispose(); part.material?.dispose?.(); }); } };
  const build = () => {
    clear();
    const plan = planClothing(now);
    fig = plan.figure; fabric = FABRICS[now.fabric] || FABRICS.cotton;
    const material = new THREE.MeshStandardMaterial({ color: now.colour || (now.texture ? '#ffffff' : '#2f6f9f'), map: now.texture || null, roughness: fabric.rough, side: THREE.DoubleSide, transparent: Boolean(fabric.seeThrough), opacity: 1 - (fabric.seeThrough || 0) });
    if (now.figure !== false) group.add(mannequin(THREE, fig, now.skin));
    sheets = plan.pieces.map((piece) => {
      const cloth = clothOf(piece, fabric), geometry = new THREE.BufferGeometry(), uv = [], index = [];
      for (let j = 0; j < cloth.rows; j++) for (let i = 0; i < cloth.per; i++) uv.push(i / (cloth.per - 1), 1 - j / (cloth.rows - 1));
      for (let j = 0; j < cloth.rows - 1; j++) for (let i = 0; i < cloth.per - 1; i++) { const a = j * cloth.per + i, b = a + cloth.per; index.push(a, a + 1, b, a + 1, b + 1, b); }
      geometry.setAttribute('position', new THREE.BufferAttribute(cloth.at, 3)); geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geometry.setIndex(index); geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry, material); mesh.name = piece.name; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; group.add(mesh);
      return { cloth, geometry };
    });
  };
  const step = (passes) => {
    for (const { cloth, geometry } of sheets) { stepCloth(cloth, fig, fabric, blow, passes); geometry.attributes.position.needsUpdate = true; geometry.computeVertexNormals(); }
  };
  build();
  return {
    group, step: () => step(),
    settle(seconds = 2) { for (let i = 0; i < seconds * 60; i++) step(6); },
    wind(x = 0, z = 0) { blow = [x, z]; },
    set(changes) { now = { ...now, ...changes }; build(); },
    fit: () => fitOf(now),
    pattern: () => patternOf(now),
  };
}
window.xrogaClothing = { makeClothing, fitOf, patternOf };
})();
