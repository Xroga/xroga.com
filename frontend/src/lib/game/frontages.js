/**
 * Depth for the city's building fronts, drawn in code: window frames and sills that stand proud of the wall where the
 * painted windows are, balconies with railings, doorways under canopies and cloth awnings, and brick laid over a wall.
 */

/* Twelve kinds of business, each its own window: name, fascia colour, light inside and what stands in it. */
const BUSINESSES = [
  ['CAFE', '#4a2c1f', '#ffd9a0', 'tables'], ['APPAREL', '#1d1d22', '#f4f1ea', 'figures'], ['BAKERY', '#8a5a24', '#ffe2ae', 'shelves'], ['BOOKS', '#1f3d34', '#ffe9c2', 'spines'],
  ['MARKET', '#2f5a2b', '#eef7e6', 'crates'], ['PHARMACY', '#0f6b52', '#e8fbff', 'racks'], ['CLOSED', '#3b3f45', '#20242a', 'shutter'], ['LOBBY', '#2b2a33', '#d9c9a8', 'desk'],
  ['RAMEN', '#8e2320', '#ffcf8e', 'counter'], ['DIGITAL', '#14213d', '#bfe2ff', 'screens'], ['BARBER', '#23304a', '#fdf3e3', 'chairs'], ['FLORIST', '#6a2f55', '#fbe9f1', 'flowers'],
];

/** The ground floor of a street as three pictures of four shop bays each, all twelve businesses different. */
function shopPictures(make, random) {
  return [0, 1, 2].map((set) => make(1024, 384, (g, w, h) => {
    g.fillStyle = '#35333a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i += 1) {
      const [name, fascia, inside, kind] = BUSINESSES[set * 4 + i], x = i * 256;
      const box = (colour, bx, by, bw, bh) => { g.fillStyle = colour; g.fillRect(x + bx, by, bw, bh); };
      const dot = (colour, bx, by, r) => { g.fillStyle = colour; g.beginPath(); g.arc(x + bx, by, r, 0, Math.PI * 2); g.fill(); };
      // Stone piers between shops, the fascia with its name, then the window.
      box('#8b857b', 0, 0, 12, h); box('#6f6a62', 10, 0, 2, h);
      box(fascia, 16, 44, 236, 56); box('rgba(255,255,255,.18)', 16, 44, 236, 3); box('rgba(0,0,0,.4)', 16, 98, 236, 5);
      g.fillStyle = '#f4efe2'; g.font = '700 30px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, x + 134, 73);
      const light = g.createLinearGradient(0, 108, 0, h); light.addColorStop(0, inside); light.addColorStop(0.55, inside); light.addColorStop(1, '#2a211b');
      g.fillStyle = light; g.fillRect(x + 20, 108, 164, 246); g.fillRect(x + 196, 108, 52, 262);
      box('rgba(60,40,25,.35)', 20, 290, 164, 64);
      if (kind === 'tables') for (const t of [52, 112, 160]) { box('#5a3a26', t - 22, 268, 44, 6); box('#3a2718', t - 3, 274, 6, 56); dot('#2b1d14', t - 26, 250, 11); box('#2b1d14', t - 36, 262, 20, 50); dot('#e8dcc4', t + 8, 262, 5); }
      if (kind === 'figures') for (const t of [56, 104, 152]) { const c = ['#b8434e', '#2f5d8c', '#d8b45a'][(t / 48 | 0) % 3]; dot('#d9b79a', t, 182, 12); box(c, t - 18, 196, 36, 68); box('#2c2c33', t - 14, 264, 11, 70); box('#2c2c33', t + 3, 264, 11, 70); }
      if (kind === 'shelves' || kind === 'racks') for (let row = 160; row < 320; row += 42) { box('#8d6a45', 26, row + 26, 152, 5); for (let k = 30; k < 170; k += 16) { if (kind === 'shelves') dot(['#c98a3c', '#a9682a', '#dcae63'][k % 3], k + 6, row + 16 + random() * 4, 8); else box(['#e9eef2', '#7fc0e8', '#8ed0a0', '#f2c0c6'][(k + row) % 4], k, row + 2 + random() * 8, 11, 24); } }
      if (kind === 'spines') for (let row = 130; row < 320; row += 46) { box('#4d3424', 26, row + 36, 152, 6); for (let k = 28; k < 172; k += 8) { const t = 22 + random() * 14; box('hsl(' + Math.floor(random() * 360) + ' 35% ' + (28 + random() * 30) + '%)', k, row + 36 - t, 6, t); } }
      if (kind === 'crates') for (let row = 0; row < 3; row += 1) for (let k = 0; k < 3; k += 1) { const bx = 28 + k * 52, by = 224 + row * 38; box('#8a6436', bx, by, 46, 30); for (let n = 0; n < 9; n += 1) dot(['#d8452e', '#e8a126', '#6da12c', '#9c3d8a'][(row + k + set) % 4], bx + 6 + (n % 5) * 9, by - 1 - (n / 5 | 0) * 7, 6); }
      if (kind === 'shutter') { box('#6c7076', 20, 108, 164, 246); for (let y = 112; y < 354; y += 11) { box('rgba(0,0,0,.35)', 20, y, 164, 3); box('rgba(255,255,255,.1)', 20, y + 3, 164, 2); } g.save(); g.translate(x + 100, 240); g.rotate(-0.12); g.fillStyle = '#d0562f'; g.font = 'italic 700 38px sans-serif'; g.fillText('zk9', 0, 0); g.restore(); }
      if (kind === 'desk') { box('#3d2f22', 42, 258, 118, 72); box('#c9a86a', 42, 254, 118, 8); dot('#3b3430', 96, 228, 14); box('#3b3430', 78, 240, 36, 16); dot('rgba(255,240,200,.9)', 56, 146, 16); dot('rgba(255,240,200,.9)', 146, 146, 16); box('#3f6b3a', 150, 270, 26, 60); }
      if (kind === 'counter') { for (let k = 0; k < 5; k += 1) box(k % 2 ? '#a92a22' : '#f1e6d2', 24 + k * 32, 108, 30, 52); box('#5a3420', 24, 270, 156, 16); for (const t of [48, 100, 152]) { box('#2a1b12', t - 4, 300, 8, 40); box('#8a2a20', t - 14, 294, 28, 8); dot('#f3ead8', t, 262, 9); } }
      if (kind === 'screens') for (let row = 0; row < 3; row += 1) for (let k = 0; k < 3; k += 1) { const bx = 30 + k * 50, by = 140 + row * 62; box('#12161c', bx, by, 42, 30); box('hsl(' + (190 + random() * 140) + ' 70% 58%)', bx + 3, by + 3, 36, 24); box('#444', bx + 18, by + 30, 6, 8); }
      if (kind === 'chairs') { for (const t of [62, 138]) { box('#cfd8de', t - 30, 140, 60, 86); box('#7a1f24', t - 22, 244, 44, 50); box('#7a1f24', t - 30, 282, 60, 14); box('#8f969c', t - 4, 296, 8, 40); } for (let y = 112; y < 250; y += 16) box(y % 32 ? '#c8333a' : '#2d5fa8', 196, y, 10, 14); }
      if (kind === 'flowers') for (let k = 0; k < 6; k += 1) { const bx = 40 + (k % 3) * 56, by = 232 + (k / 3 | 0) * 64; box('#6b7178', bx - 14, by + 16, 28, 34); for (let n = 0; n < 16; n += 1) dot(n < 6 ? '#3f7a35' : ['#e8486a', '#f2b33c', '#b85ad1', '#ffffff'][(k + set) % 4], bx - 18 + random() * 36, by - 20 + random() * 36, 6); }
      // Window bars, the door with its handle, and one soft slant of reflection.
      box('#17161a', 100, 108, 5, 246); box('#17161a', 20, 164, 164, 4); box('#17161a', 218, 108, 4, 262); box('#d5c08a', 206, 232, 5, 44);
      g.strokeStyle = '#17161a'; g.lineWidth = 6; g.strokeRect(x + 20, 108, 164, 246); g.strokeRect(x + 196, 108, 52, 262);
      g.fillStyle = 'rgba(255,255,255,.09)'; g.beginPath(); g.moveTo(x + 26, 350); g.lineTo(x + 96, 112); g.lineTo(x + 128, 112); g.lineTo(x + 58, 350); g.fill();
    }
    box0(g, w, h);
  }));
}
const box0 = (g, w, h) => { g.fillStyle = '#55525a'; g.fillRect(0, h - 14, w, 14); g.fillStyle = '#7d786f'; g.fillRect(0, 0, w, 34); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 34, w, 6); };

/* Several boxes [wide, high, deep, x, y, z, tipX] joined into one shape, so each kind is drawn in one call. */
function joined(THREE, boxes) {
  const position = [], normal = [];
  for (const [w, h, d, x = 0, y = 0, z = 0, tip = 0] of boxes) {
    const g = new THREE.BoxGeometry(w, h, d).rotateX(tip).translate(x, y, z).toNonIndexed();
    position.push(...g.attributes.position.array); normal.push(...g.attributes.normal.array); g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return out;
}

/** cols: how many windows the wall picture has across its 14 metres, on floors 3.5 metres high. */
function frontages(THREE, { random, night }) {
  const windows = [], balconies = [], doors = [], awnings = [];
  // Each face of a block: where it starts, which way it runs, how long it is and which way it looks.
  const faces = ({ x0, z0, x1, z1 }) => ({
    south: [x0, z1, 1, 0, x1 - x0, 0], north: [x1, z0, -1, 0, x1 - x0, Math.PI],
    east: [x1, z1, 0, -1, z1 - z0, Math.PI / 2], west: [x0, z0, 0, 1, z1 - z0, -Math.PI / 2],
  });
  return {
    windows({ from, to, cols, style, ...block }) {
      const bay = 14 / cols, balcony = style < 2 || style === 3;
      for (const [x, z, dx, dz, long, turn] of Object.values(faces(block))) {
        for (let col = 0; (col + 0.86) * bay <= long; col += 1) {
          const u = (col + 0.5) * bay;
          for (let floor = 0; from + (floor + 1) * 3.5 <= to + 0.1; floor += 1) {
            const y = from + floor * 3.5 + 1.715;
            windows.push({ x: x + dx * u, y, z: z + dz * u, turn, w: bay * 0.72, h: 2.17 });
            if (balcony && floor > 0 && floor < 4 && col % 3 === 1) balconies.push({ x: x + dx * u, y: y - 1.15, z: z + dz * u, turn, w: bay * 0.95 });
          }
        }
      }
    },
    doors({ north, west, ...block }) {
      const all = faces(block);
      for (const name of [north ? 'north' : 'south', west ? 'west' : 'east']) {
        const [x, z, dx, dz, long, turn] = all[name];
        const at = long * (0.3 + random() * 0.4);
        doors.push({ x: x + dx * at, z: z + dz * at, turn });
        for (let u = 2.5; u < long - 2; u += 4.2) if (Math.abs(u - at) > 2.4 && random() < 0.55) awnings.push({ x: x + dx * u, z: z + dz * u, turn, colour: ['#7d2630', '#1f4f45', '#243a63', '#7a5a1e', '#2b2b2f'][Math.floor(random() * 5)] });
      }
    },
    build() {
      const group = new THREE.Group(), thing = new THREE.Object3D();
      const many = (geometry, material, list, place) => {
        const mesh = new THREE.InstancedMesh(geometry, material, list.length);
        list.forEach((item, i) => { thing.scale.set(1, 1, 1); place(thing, item, i, mesh); thing.updateMatrix(); mesh.setMatrixAt(i, thing.matrix); });
        mesh.receiveShadow = true; group.add(mesh);
        return mesh;
      };
      const stone = new THREE.MeshStandardMaterial({ color: '#a9a49a', roughness: 0.75 }), iron = new THREE.MeshStandardMaterial({ color: '#1b1d21', roughness: 0.45, metalness: 0.8 });
      // One window's surround, drawn one metre square and stretched to its pane.
      const surround = joined(THREE, [[1.14, 0.07, 0.2, 0, 0.535, 0.1], [1.22, 0.06, 0.34, 0, -0.53, 0.17], [0.05, 1, 0.14, -0.525, 0, 0.07], [0.05, 1, 0.14, 0.525, 0, 0.07], [0.022, 1, 0.07, 0, 0, 0.035], [1, 0.022, 0.07, 0, 0.18, 0.035]]);
      many(surround, stone, windows, (t, w) => { t.position.set(w.x, w.y, w.z); t.rotation.set(0, w.turn, 0); t.scale.set(w.w, w.h, 1); });
      const slab = joined(THREE, [[1, 0.14, 1.05, 0, 0, 0.52]]);
      const rail = joined(THREE, [[1, 0.06, 0.05, 0, 1.05, 1.02], [1, 0.04, 0.04, 0, 0.14, 1.02], [0.05, 1, 0.05, -0.49, 0.55, 1.02], [0.05, 1, 0.05, 0.49, 0.55, 1.02], ...Array.from({ length: 9 }, (_, i) => [0.015, 0.92, 0.015, -0.4 + i * 0.1, 0.58, 1.02]), [0.04, 0.05, 1, -0.49, 1.05, 0.52], [0.04, 0.05, 1, 0.49, 1.05, 0.52]]);
      for (const [geometry, material] of [[slab, stone], [rail, iron]]) many(geometry, material, balconies, (t, b) => { t.position.set(b.x, b.y, b.z); t.rotation.set(0, b.turn, 0); t.scale.set(b.w, 1, 1); });
      const door = joined(THREE, [[1.6, 2.9, 0.1, 0, 1.45, 0.66]]), frame = joined(THREE, [[2, 0.2, 0.3, 0, 3.05, 0.68], [0.18, 3, 0.3, -0.9, 1.5, 0.68], [0.18, 3, 0.3, 0.9, 1.5, 0.68], [2.8, 0.12, 1.4, 0, 3.45, 1.2], [2.6, 0.12, 0.6, 0, 0.06, 0.9]]);
      many(door, new THREE.MeshStandardMaterial({ color: '#2a1d17', roughness: 0.4, metalness: 0.3, emissive: night ? '#3a2410' : '#000000' }), doors, (t, d) => { t.position.set(d.x, 0.22, d.z); t.rotation.set(0, d.turn, 0); });
      many(frame, stone, doors, (t, d) => { t.position.set(d.x, 0.22, d.z); t.rotation.set(0, d.turn, 0); });
      const cloth = joined(THREE, [[3.4, 0.07, 1.3, 0, 3.35, 1.1, 0.32], [3.4, 0.28, 0.05, 0, 3.02, 1.72]]);
      const tint = new THREE.Color();
      many(cloth, new THREE.MeshStandardMaterial({ roughness: 0.85 }), awnings, (t, a, i, mesh) => { t.position.set(a.x, 0.22, a.z); t.rotation.set(0, a.turn, 0); mesh.setColorAt(i, tint.set(a.colour)); });
      return group;
    },
    /* Lays a picture of brick over a painted wall, leaving its windows, and updates the texture. */
    brick(map, style, image) {
      const c = map.image, g = c.getContext('2d'), size = c.width, floor = size / 4, bay = size / style.cols;
      g.save(); g.beginPath(); g.rect(0, 0, size, size);
      for (let row = 0; row < 4; row += 1) for (let col = 0; col < style.cols; col += 1) g.rect(col * bay + bay * 0.14 - 4, row * floor + floor * 0.2 - 4, bay * 0.72 + 8, floor * 0.62 + 8);
      g.clip('evenodd'); g.globalCompositeOperation = 'source-over';
      const tile = size / 6;
      for (let y = 0; y < size; y += tile) for (let x = 0; x < size; x += tile) g.drawImage(image, x, y, tile, tile);
      g.restore(); map.needsUpdate = true;
    },
  };
}

export { frontages, shopPictures };
