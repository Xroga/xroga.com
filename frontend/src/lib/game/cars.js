/**
 * Road vehicles shaped from their side and roof lines: smooth bodies with wheel arches, a glazed cabin with seats and a
 * driver inside, proper wheels and lights. Parts of one material are joined into one shape, so a street full of them is
 * cheap to draw, and every car of a kind shares its shapes. Faces +z; the ground is y 0.
 */

/* deck: the top of the lower body. roof: the cabin's outline, back to front. pillars: where the glass is interrupted. */
const CARS = {
  sedan: { long: 4.7, wide: 1.86, wheel: 0.34, axles: [1.42, -1.38], sill: 0.24, deck: [[-2.35, 0.82], [-2.2, 1.0], [-1.45, 1.03], [0.95, 0.99], [1.75, 0.88], [2.2, 0.76], [2.35, 0.6]], roof: [[-1.62, 1.03], [-0.95, 1.45], [-0.2, 1.52], [0.35, 1.47], [1.2, 0.99]], pillars: [-0.98, -0.1, 0.55] },
  hatch: { long: 4.1, wide: 1.8, wheel: 0.33, axles: [1.3, -1.25], sill: 0.24, deck: [[-2.05, 0.92], [-1.9, 1.02], [0.75, 0.98], [1.6, 0.86], [2.05, 0.66]], roof: [[-1.95, 1.02], [-1.7, 1.48], [-0.5, 1.56], [0.2, 1.5], [1.05, 0.98]], pillars: [-1.5, -0.45, 0.45] },
  sport: { long: 4.5, wide: 1.94, wheel: 0.36, axles: [1.4, -1.35], sill: 0.18, deck: [[-2.25, 0.66], [-2.1, 0.92], [-1.3, 0.94], [0.8, 0.8], [1.7, 0.68], [2.25, 0.46]], roof: [[-1.45, 0.93], [-0.55, 1.22], [0.05, 1.24], [1.05, 0.8]], pillars: [-0.55] },
  suv: { long: 4.75, wide: 1.98, wheel: 0.39, axles: [1.45, -1.42], sill: 0.34, deck: [[-2.37, 1.0], [-2.2, 1.15], [0.95, 1.13], [1.9, 1.02], [2.37, 0.8]], roof: [[-2.3, 1.15], [-2.12, 1.82], [-0.3, 1.9], [0.45, 1.83], [1.25, 1.13]], pillars: [-1.55, -0.5, 0.5], rails: true },
  van: { long: 5.0, wide: 2.0, wheel: 0.37, axles: [1.65, -1.55], sill: 0.3, deck: [[-2.5, 1.05], [-2.45, 1.2], [1.55, 1.18], [2.3, 0.98], [2.5, 0.7]], roof: [[-2.48, 1.2], [-2.4, 2.2], [0.9, 2.26], [1.4, 2.08], [2.05, 1.17]], pillars: [-1.5, -0.2, 0.9], solidTo: 0.55 },
  pickup: { long: 5.25, wide: 1.98, wheel: 0.41, axles: [1.7, -1.6], sill: 0.4, deck: [[-2.62, 0.82], [-2.55, 0.9], [-0.62, 0.9], [-0.55, 1.14], [1.3, 1.14], [2.3, 1.02], [2.62, 0.82]], roof: [[-0.55, 1.15], [-0.45, 1.86], [0.65, 1.88], [1.5, 1.14]], pillars: [0.28], bed: [-2.55, -0.62] },
  bus: { long: 10.4, wide: 2.5, wheel: 0.5, axles: [3.5, -3.1], sill: 0.36, deck: [[-5.2, 1.2], [-5.15, 1.35], [5.1, 1.35], [5.2, 1.1]], roof: [[-5.15, 1.35], [-5.05, 2.95], [4.6, 3.0], [5.0, 2.75], [5.12, 1.35]], pillars: [-3.8, -2.4, -1, 0.4, 1.8, 3.2], seats: [-4, -2.8, -1.6, -0.4, 0.8, 2, 4.3] },
};

const along = (line, z) => {
  if (z <= line[0][0]) return line[0][1];
  for (let i = 1; i < line.length; i += 1) if (z <= line[i][0]) { const [a, u] = line[i - 1], [b, v] = line[i]; return u + (v - u) * ((z - a) / (b - a || 1)); }
  return line[line.length - 1][1];
};

/* Joins rings of points (the right half, bottom centre to top centre, mirrored here) into one closed skin. */
function loft(THREE, stations, ring, pick) {
  const rings = stations.map((z) => { const half = ring(z); return [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])].map(([x, y]) => [x, y, z]); });
  const n = rings[0].length, halfN = (n + 2) / 2, position = rings.flat(2), lists = [[], []];
  for (let s = 0; s < rings.length - 1; s += 1) for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n, a = s * n + i, b = s * n + j, c = a + n, d = b + n;
    const part = i < halfN - 1 ? i : n - 1 - i;
    lists[pick(part, (stations[s] + stations[s + 1]) / 2)].push(a, b, d, a, d, c);
  }
  // The two ends are closed with a fan.
  for (const [s, flip] of [[0, true], [rings.length - 1, false]]) for (let i = 1; i < n - 1; i += 1) lists[0].push(s * n, s * n + (flip ? i + 1 : i), s * n + (flip ? i : i + 1));
  const whole = new THREE.BufferGeometry();
  whole.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  whole.setIndex([...lists[0], ...lists[1]]);
  whole.computeVertexNormals();
  const normal = whole.attributes.normal.array;
  return lists.map((list) => {
    const p = [], q = [];
    for (const k of list) { p.push(position[k * 3], position[k * 3 + 1], position[k * 3 + 2]); q.push(normal[k * 3], normal[k * 3 + 1], normal[k * 3 + 2]); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(q, 3));
    return g;
  });
}

/* Collects shapes by the material they wear and gives one shape per material. */
function partsByMaterial(THREE) {
  const buckets = new Map();
  const place = new THREE.Object3D();
  return {
    add(name, geometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
      const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
      place.position.set(x, y, z); place.rotation.set(rx, ry, rz); place.updateMatrix(); g.applyMatrix4(place.matrix);
      if (!buckets.has(name)) buckets.set(name, [[], []]);
      const [p, q] = buckets.get(name);
      for (const v of g.attributes.position.array) p.push(v);
      for (const v of g.attributes.normal.array) q.push(v);
    },
    done() {
      return [...buckets].map(([name, [p, q]]) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(q, 3));
        return [name, g];
      });
    },
  };
}

function carBody(THREE, shape) {
  const { long, wide, wheel, axles, sill, deck, roof, pillars } = shape;
  const half = long / 2, arch = wheel + 0.07;
  const top = (z) => along(deck, z);
  const spread = (z) => (wide / 2) * (1 - (Math.abs(z) / half) ** 6 * 0.2);
  const bottom = (z) => {
    let y = sill + Math.max(0, Math.abs(z) - half + 0.35) * 0.5;
    for (const a of axles) if (Math.abs(z - a) < arch) y = Math.max(y, wheel + Math.sqrt(arch * arch - (z - a) ** 2));
    return Math.min(y, top(z) - 0.1);
  };
  const out = partsByMaterial(THREE);
  const zs = new Set();
  for (let i = 0; i <= 72; i += 1) zs.add(+(-half + (long * i) / 72).toFixed(3));
  for (const a of axles) for (let i = 0; i <= 12; i += 1) zs.add(+(a - arch * Math.cos((Math.PI * i) / 12)).toFixed(3));
  const [skin] = loft(THREE, [...zs].sort((a, b) => a - b), (z) => {
    const w = spread(z), b = bottom(z), t = top(z), h = t - b;
    return [[0, b], [w * 0.82, b], [w * 0.975, b + h * 0.12], [w, b + h * 0.48], [w * 0.985, b + h * 0.8], [w * 0.92, t - 0.015], [w * 0.62, t + 0.015], [0, t + 0.03]];
  }, () => 0);
  out.add('paint', skin);

  const from = roof[0][0], to = roof[roof.length - 1][0], high = Math.max(...roof.map(([, y]) => y));
  const cab = new Set([from, to]);
  for (let i = 1; i < 40; i += 1) cab.add(+(from + ((to - from) * i) / 40).toFixed(3));
  for (const [z] of roof) cab.add(z);
  for (const z of pillars) { cab.add(z - 0.05); cab.add(z + 0.05); }
  const [pillarsSkin, glazing] = loft(THREE, [...cab].sort((a, b) => a - b), (z) => {
    const r = along(roof, z), base = Math.min(top(z) - 0.02, r - 0.01), wb = spread(z) * 0.93, wr = wb * 0.8, m = r - base;
    return [[wb, base], [wb * 0.98, base + m * 0.06], [wr * 1.03, base + m * 0.9], [wr * 0.9, r - m * 0.02], [wr * 0.55, r + 0.02], [0, r + 0.035]];
  }, (part, z) => {
    const flat = along(roof, z) > high - 0.12;
    if (part === 0 || (part >= 2 && flat)) return 0;
    if (shape.solidTo !== undefined && z < shape.solidTo) return 0;
    return pillars.some((at) => Math.abs(z - at) < 0.05) ? 0 : 1;
  });
  out.add('paint', pillarsSkin); out.add('glass', glazing);

  const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
  const nose = top(half - 0.12), back = top(-half + 0.12), belt = (z) => top(z) + 0.02;
  for (const x of [-1, 1]) {
    const w = (z) => spread(z) * x;
    out.add('trim', box(0.36, 0.15, 0.1), x * (wide / 2 - 0.34), nose - 0.14, half - 0.04);
    out.add('head', box(0.3, 0.09, 0.05), x * (wide / 2 - 0.34), nose - 0.13, half + 0.02);
    out.add('amber', box(0.1, 0.05, 0.05), x * (wide / 2 - 0.15), nose - 0.2, half - 0.02);
    out.add('tail', box(0.42, 0.11, 0.07), x * (wide / 2 - 0.34), back - 0.14, -half + 0.02);
    out.add('paint', box(0.2, 0.13, 0.22), x * (wide / 2 + 0.09), belt(to - 0.25) + 0.1, to - 0.28);
    out.add('trim', box(0.1, 0.03, 0.04), x * (wide / 2 - 0.01), belt(to - 0.25) + 0.06, to - 0.28);
    // Window trim, door seams, handles and sill.
    for (let z = from + 0.2; z < to - 0.15; z += 0.2) out.add('chrome', box(0.012, 0.02, 0.21), w(z) * 0.935, belt(z), z);
    for (const z of [to - 0.2, ...pillars.slice(-2)]) out.add('trim', box(0.012, Math.max(0.2, top(z) - sill - 0.22), 0.014), w(z) * 0.998, (top(z) + sill + 0.1) / 2, z);
    for (const z of pillars.slice(-2)) out.add('chrome', box(0.02, 0.035, 0.16), w(z) * 1.003, top(z) - 0.14, z + 0.22);
    out.add('trim', box(0.06, 0.12, axles[0] - axles[1] - arch * 2), x * (wide / 2 - 0.05), sill + 0.05, (axles[0] + axles[1]) / 2);
    for (const a of axles) out.add('trim', new THREE.TorusGeometry(arch, 0.028, 6, 20, Math.PI), w(a) * 0.99, wheel, a, 0, Math.PI / 2, 0);
    out.add('chrome', new THREE.CylinderGeometry(0.065, 0.065, 0.14, 12), x * 0.55, sill + 0.08, -half + 0.05, Math.PI / 2, 0, 0);
  }
  for (let i = 0; i < 4; i += 1) out.add('chrome', box(wide * 0.34, 0.014, 0.03), 0, nose - 0.24 + i * 0.045, half + 0.005);
  out.add('trim', box(wide * 0.38, 0.2, 0.05), 0, nose - 0.17, half - 0.03);
  out.add('trim', box(wide * 0.78, 0.14, 0.12), 0, sill + 0.15, half - 0.06);
  out.add('trim', box(wide * 0.78, 0.18, 0.12), 0, sill + 0.17, -half + 0.06);
  out.add('plate', box(0.52, 0.13, 0.02), 0, sill + 0.2, half + 0.005);
  out.add('plate', box(0.52, 0.13, 0.02), 0, back - 0.3, -half - 0.01);
  out.add('tail', box(wide * 0.4, 0.028, 0.03), 0, back - 0.09, -half - 0.005);
  for (const x of [-0.35, 0.2]) out.add('trim', box(0.5, 0.012, 0.025), x, top(to) + 0.07, to - 0.1, 0.5, 0, 0.12);
  if (shape.rails) for (const x of [-1, 1]) out.add('chrome', box(0.05, 0.04, 1.35), x * (wide / 2 - 0.34), along(roof, -0.95) + 0.035, -0.95);
  if (shape.bed) {
    const [a, b] = shape.bed, mid = (a + b) / 2;
    for (const x of [-1, 1]) out.add('paint', box(0.09, 0.3, b - a), x * (spread(mid) - 0.08), top(mid) + 0.14, mid);
    out.add('paint', box(wide - 0.2, 0.3, 0.08), 0, top(mid) + 0.14, a + 0.03);
    out.add('trim', box(wide - 0.3, 0.02, b - a - 0.1), 0, top(mid) + 0.04, mid);
  }
  // Inside, behind the glass: seats, a dashboard, a wheel and whoever is driving (on the left, facing +z).
  const seatZ = shape.seats || [from + (to - from) * 0.28, from + (to - from) * 0.56];
  const driverZ = seatZ[seatZ.length - 1], side = wide * 0.23;
  const sits = top(driverZ) - 0.05, room = Math.max(0.28, along(roof, driverZ) - sits);
  for (const z of seatZ) for (const x of [-side, side]) {
    out.add('seat', box(0.44, room * 0.7, 0.13), x, top(z) + room * 0.25, z - 0.14, -0.14, 0, 0);
    out.add('seat', box(0.22, 0.16, 0.1), x, top(z) + room * 0.68, z - 0.2);
  }
  out.add('shirt', new THREE.CapsuleGeometry(0.15, room * 0.3, 3, 10), side, sits + room * 0.28, driverZ);
  out.add('skin', new THREE.SphereGeometry(0.1, 14, 10), side, sits + room * 0.68, driverZ + 0.02);
  out.add('hair', new THREE.SphereGeometry(0.108, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), side, sits + room * 0.69, driverZ);
  out.add('trim', box(wide * 0.8, 0.12, 0.28), 0, top(to - 0.3) + 0.02, to - 0.32);
  out.add('trim', new THREE.TorusGeometry(0.15, 0.022, 6, 18), side, sits + room * 0.2, driverZ + 0.34, -0.45, 0, 0);
  return out.done();
}

function roadWheel(THREE, radius) {
  const out = partsByMaterial(THREE), r = radius, wide = Math.max(0.22, r * 0.62);
  const turned = (points, round = 32) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), round).rotateZ(-Math.PI / 2);
  out.add('rubber', turned([[r * 0.68, -wide / 2], [r * 0.9, -wide / 2 - 0.012], [r * 0.985, -wide * 0.34], [r, -wide * 0.2], [r, wide * 0.2], [r * 0.985, wide * 0.34], [r * 0.9, wide / 2 + 0.012], [r * 0.68, wide / 2]]));
  // The rim is the same on both sides, so one shape serves every corner.
  out.add('alloy', turned([[r * 0.68, -wide / 2], [r * 0.72, -wide * 0.52], [r * 0.64, -wide * 0.4], [r * 0.62, wide * 0.4], [r * 0.72, wide * 0.52], [r * 0.68, wide / 2]]));
  for (const x of [-1, 1]) {
    out.add('alloy', new THREE.CylinderGeometry(r * 0.17, r * 0.19, 0.05, 16), x * wide * 0.43, 0, 0, 0, 0, Math.PI / 2);
    for (let i = 0; i < 10; i += 1) {
      const a = (i * Math.PI) / 5 + (i % 2 ? 0.1 : -0.1);
      out.add('alloy', new THREE.BoxGeometry(0.035, r * 0.5, r * 0.085), x * wide * 0.4, Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4, a, 0, 0);
    }
  }
  out.add('trim', new THREE.CylinderGeometry(r * 0.5, r * 0.5, wide * 0.3, 24), 0, 0, 0, 0, 0, Math.PI / 2);
  return out.done();
}

const builtCars = new WeakMap();

/**
 * A vehicle of a kind in CARS, in any colour; taxi: true adds the roof sign. userData: wheels, fronts, body, paint,
 * tail (brake light material), long, wide, roll(distance, steer, lean).
 */
function makeVehicle(THREE, { colour = '#d62828', kind = 'sport', taxi = false, shirt = '#3b4a6b' } = {}) {
  const shape = CARS[kind] || CARS.sedan;
  let cache = builtCars.get(THREE);
  if (!cache) builtCars.set(THREE, (cache = new Map()));
  if (!cache.has(shape)) cache.set(shape, { body: carBody(THREE, shape), wheel: roadWheel(THREE, shape.wheel) });
  const made = cache.get(shape);
  const matte = (c, roughness = 0.75, metalness = 0) => new THREE.MeshStandardMaterial({ color: c, roughness, metalness });
  const lit = (c, glow, strength) => new THREE.MeshStandardMaterial({ color: c, emissive: glow, emissiveIntensity: strength, roughness: 0.2 });
  const paint = new THREE.MeshPhysicalMaterial({ color: taxi ? '#f2b705' : colour, roughness: 0.26, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.07 });
  const tail = lit('#3a0506', '#ff1e1e', 1.6);
  const wears = {
    paint, tail,
    glass: new THREE.MeshPhysicalMaterial({ color: '#1b2a33', roughness: 0.03, metalness: 0.7, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide }),
    trim: matte('#0d0f12', 0.7), rubber: matte('#111214', 0.92), seat: matte('#24262b', 0.9), plate: matte('#e8e8e0', 0.5),
    chrome: matte('#c9ced6', 0.2, 1), alloy: matte('#aab0ba', 0.3, 0.9), head: lit('#ffffff', '#fff3d6', 2.2), amber: lit('#5a3200', '#ff9d1e', 0.7),
    shirt: matte(shirt, 0.85), skin: matte('#c99572', 0.7), hair: matte('#241a14', 0.8),
  };
  const car = new THREE.Group(), body = new THREE.Group(); car.add(body);
  for (const [name, geometry] of made.body) {
    const mesh = new THREE.Mesh(geometry, wears[name]);
    mesh.castShadow = name === 'paint';
    body.add(mesh);
  }
  if (taxi) {
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.17, 0.24), lit('#fff6c8', '#ffd84a', 1.2));
    sign.position.set(0, Math.max(...shape.roof.map(([, y]) => y)) + 0.14, -0.1); body.add(sign);
  }
  const wheels = [], fronts = [];
  for (const z of shape.axles) for (const x of [-1, 1]) {
    const turn = new THREE.Group(), roll = new THREE.Group();
    turn.position.set(x * (shape.wide / 2 - 0.16), shape.wheel, z); turn.add(roll); car.add(turn);
    for (const [name, geometry] of made.wheel) { const mesh = new THREE.Mesh(geometry, wears[name]); mesh.castShadow = name === 'rubber'; roll.add(mesh); }
    wheels.push(roll); if (z > 0) fronts.push(turn);
  }
  car.userData = {
    wheels, fronts, body, paint, tail, long: shape.long, wide: shape.wide,
    roll(distance, steer = 0, lean = 0) { for (const w of wheels) w.rotation.x += distance / shape.wheel; for (const f of fronts) f.rotation.y = steer; body.rotation.z = lean; },
  };
  return car;
}

export { CARS, makeVehicle };
