/**
 * A crowd of jointed figures for the middle and far distance: knees and elbows that bend as they walk, hands, shoes,
 * hair, skirts and bags, no two dressed alike. Every part is one instanced shape, so hundreds cost a few draws.
 * A figure is 1.75 m tall, stands on y and faces +z.
 */

const LOOKS = {
  coat: ['#1f2a44', '#6b1e23', '#2f4f3e', '#c9c2b4', '#111216', '#4a5d7e', '#8a6a3f', '#d7d9de', '#7b2d5b', '#2d6a73', '#b5472f', '#54585f'],
  legs: ['#1c2436', '#2b3448', '#3d3a36', '#121317', '#6b6356', '#4d5b73'],
  skin: ['#f1c9a5', '#e0ac7e', '#c68a5c', '#a56b46', '#7d5238', '#5c3b28'],
  hair: ['#14100d', '#2b1d12', '#5a3a1e', '#8a5a2b', '#b98d4f', '#6e6a66', '#7a1f12'],
  shoe: ['#0f0f11', '#2a1d16', '#e4e2dc', '#3a3d45'],
  bag: ['#14161a', '#5b3b26', '#1f3a5f', '#6e2b2b'],
};

/* One walker's joints, posed again for each figure: the positions of the parts come out of it. */
function figureRig(THREE) {
  const node = (parent, x = 0, y = 0, z = 0) => { const n = new THREE.Object3D(); n.position.set(x, y, z); parent?.add(n); return n; };
  const root = node(null), hips = node(root, 0, 0.93, 0), chest = node(hips, 0, 0.06, 0), head = node(chest, 0, 0.6, 0);
  const sides = [-1, 1].map((d) => {
    const hip = node(hips, d * 0.095, -0.02, 0), knee = node(hip, 0, -0.43, 0), foot = node(knee, 0, -0.43, 0);
    const shoulder = node(chest, d * 0.215, 0.46, 0), elbow = node(shoulder, 0, -0.29, 0), hand = node(elbow, 0, -0.27, 0);
    return { hip, knee, foot, shoulder, elbow, hand };
  });
  return { root, hips, chest, head, sides };
}

/**
 * count figures. seed picks their clothes. Gives back { group, pose(i, { x, y, z, turn, speed, size, phase }, seconds),
 * done() }: pose each figure (size 0 hides it), then done() once a frame.
 */
function figureCrowd(THREE, count, { seed = 1 } = {}) {
  let state = (seed * 7919) % 2147483647 || 1;
  const next = () => (state = (state * 48271) % 2147483647) / 2147483647;
  const pick = (list) => list[Math.floor(next() * list.length)];
  const looks = Array.from({ length: count }, () => ({
    coat: pick(LOOKS.coat), legs: pick(LOOKS.legs), skin: pick(LOOKS.skin), hair: pick(LOOKS.hair), shoe: pick(LOOKS.shoe), bag: pick(LOOKS.bag),
    long: next() < 0.42, skirt: next() < 0.18, sleeves: next() < 0.75, carries: next() < 0.3, build: 0.9 + next() * 0.24,
  }));
  const turned = (points, round = 12) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), round);
  const limb = (top, middle, bottom, length) => turned([[0, -length - 0.02], [bottom, -length], [middle, -length * 0.45], [top, -0.03], [top * 0.7, 0.025], [0, 0.04]], 9);
  const group = new THREE.Group(), material = new THREE.MeshStandardMaterial({ roughness: 0.82 });
  const parts = [];
  const part = (geometry, colour, joint, { side = 0, scale = () => 1 } = {}) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    looks.forEach((look, i) => mesh.setColorAt(i, new THREE.Color(colour(look))));
    mesh.frustumCulled = false; mesh.castShadow = true; group.add(mesh);
    parts.push({ mesh, joint, side, scale });
  };
  part(turned([[0, -0.11], [0.13, -0.09], [0.155, 0], [0.135, 0.09], [0, 0.11]]).scale(1.05, 1, 0.72), (l) => l.legs, 'hips');
  part(turned([[0, -0.02], [0.13, 0], [0.122, 0.12], [0.155, 0.3], [0.185, 0.42], [0.17, 0.49], [0.07, 0.54], [0, 0.55]], 14).scale(1.05, 1, 0.66), (l) => l.coat, 'chest');
  part(new THREE.CylinderGeometry(0.047, 0.055, 0.12, 9).translate(0, -0.04, 0), (l) => l.skin, 'head');
  part(new THREE.SphereGeometry(0.108, 16, 12).scale(0.92, 1.14, 1).translate(0, 0.11, 0.008), (l) => l.skin, 'head');
  part(new THREE.ConeGeometry(0.018, 0.045, 6).rotateX(Math.PI / 2).translate(0, 0.1, 0.11), (l) => l.skin, 'head');
  for (const x of [-0.033, 0.033]) part(new THREE.SphereGeometry(0.012, 6, 6).translate(x, 0.128, 0.1), () => '#1b1412', 'head');
  part(new THREE.SphereGeometry(0.116, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(0.95, 1.12, 1.03).rotateX(-0.42).translate(0, 0.122, -0.004), (l) => l.hair, 'head');
  part(turned([[0, -0.13], [0.085, -0.11], [0.112, 0.02], [0.09, 0.14], [0, 0.17]], 12).scale(1.05, 1, 0.55).translate(0, 0.05, -0.06), (l) => l.hair, 'head', { scale: (l) => (l.long ? 1 : 0) });
  part(turned([[0.19, -0.42], [0.175, -0.25], [0.15, -0.02], [0.13, 0.08]], 14).scale(1, 1, 0.78), (l) => l.coat, 'hips', { scale: (l) => (l.skirt ? 1 : 0) });
  part(turned([[0, -0.19], [0.1, -0.16], [0.13, 0], [0.11, 0.15], [0, 0.17]], 10).scale(1.05, 1, 0.55).translate(0, 0.27, -0.17), (l) => l.bag, 'chest', { scale: (l) => (l.carries ? 1 : 0) });
  for (const side of [0, 1]) {
    part(limb(0.085, 0.072, 0.055, 0.43), (l) => (l.skirt ? l.skin : l.legs), 'hip', { side });
    part(limb(0.058, 0.056, 0.038, 0.43), (l) => (l.skirt ? l.skin : l.legs), 'knee', { side });
    part(new THREE.CapsuleGeometry(0.048, 0.14, 3, 9).rotateX(Math.PI / 2).scale(1, 0.75, 1).translate(0, -0.035, 0.055), (l) => l.shoe, 'foot', { side });
    part(limb(0.062, 0.05, 0.04, 0.29), (l) => l.coat, 'shoulder', { side });
    part(limb(0.043, 0.038, 0.027, 0.27), (l) => (l.sleeves ? l.coat : l.skin), 'elbow', { side });
    part(new THREE.SphereGeometry(0.038, 8, 8).scale(0.6, 1.35, 1).translate(0, -0.045, 0), (l) => l.skin, 'hand', { side });
  }
  const rig = figureRig(THREE), shown = new THREE.Matrix4(), size3 = new THREE.Matrix4();
  return {
    group,
    pose(i, { x, y = 0, z, turn = 0, speed = 0, size = 1, phase = 0 }, seconds) {
      const look = looks[i], walking = Math.min(1, speed / 0.6), swing = Math.min(1.25, 0.6 + speed * 0.28) * walking;
      const p = seconds * speed * 4.3 + phase;
      rig.root.position.set(x, y, z); rig.root.rotation.y = turn; rig.root.scale.set(size * look.build, size, size * look.build);
      rig.hips.position.y = 0.93 + Math.abs(Math.cos(p)) * 0.025 * walking;
      rig.chest.rotation.set(0.04 + speed * 0.015, Math.sin(p) * 0.06 * walking, 0);
      rig.head.rotation.y = Math.sin(phase * 3 + seconds * 0.4) * 0.35;
      rig.sides.forEach((s, j) => {
        const q = p + j * Math.PI;
        s.hip.rotation.x = -Math.sin(q) * 0.46 * swing;
        s.knee.rotation.x = Math.max(0, Math.cos(q)) * 0.95 * swing;
        s.foot.rotation.x = -s.knee.rotation.x * 0.35;
        s.shoulder.rotation.set(Math.sin(q) * 0.38 * swing, 0, (j ? 1 : -1) * 0.07);
        s.elbow.rotation.x = -0.16 - Math.max(0, -Math.sin(q)) * 0.45 * walking;
      });
      rig.root.updateMatrixWorld(true);
      for (const one of parts) {
        const joint = one.joint in rig ? rig[one.joint] : rig.sides[one.side][one.joint];
        const k = size ? one.scale(look) : 0;
        shown.copy(joint.matrixWorld);
        if (!k) shown.multiply(size3.makeScale(0, 0, 0));
        one.mesh.setMatrixAt(i, shown);
      }
    },
    done() { for (const one of parts) one.mesh.instanceMatrix.needsUpdate = true; },
  };
}

export { figureCrowd };
