/**
 * Depth for the city's building fronts, drawn in code: window frames and sills that stand proud of the wall where the
 * painted windows are, balconies with railings, doorways under canopies and cloth awnings, and brick laid over a wall.
 */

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

export { frontages };
