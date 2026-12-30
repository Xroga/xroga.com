// Xroga art kit for three.js: the parts that take work to get right, so a piece is not made of flat shapes.
// It sets no design. Load three.js as you like, then: <script src="artkit.js"></script> and const kit = artkit(THREE).
// A classic script, so it works from a file opened by double click.
//
//   kit.sweep(points, shape, {segments, sides, twist})   a form along a curve; shape(t, angle) is its radius there,
//                                                        or [side, up]. Horns, grips, necks, tails, guards, vines.
//   kit.blade(points, {width(t), thickness(t)})          a lofted blade with ridge and bevels; group 0 body, 1 edge
//   kit.paint(size, (g, size) => {...})                  a canvas as a colour texture
//   kit.relief(size, (g, size) => {...}, strength)       draw height in greys (white is high); gives normalMap and
//                                                        roughnessMap: engraving, grain, veins, cracks, filigree
//   kit.feather({base, tip, shaft, rim, barbs})          {map, alphaMap, normalMap} of one real feather
//   kit.fan(count, place(i) => ({at, dir, length, width, bend, color}), textures)   hundreds of feathers in layers
//   kit.scales(mesh, {along, around, size, lift, material})   overlapping plates covering a swept form
//   kit.studio(renderer, scene, {sky, panels})           a dark room with hard bright panels, so metal looks like metal
//   kit.motes(count, radius, color, size)                drifting sparks; call .step(seconds)
//   kit.frame(camera, object, {fill, yaw, pitch, roll})  a close, tilted hero view that fills the picture
(function () {
  window.artkit = function (THREE) {
    const V = THREE.Vector3;
    const curveOf = (points) => (points.isCurve ? points : new THREE.CatmullRomCurve3(points.map((p) => (p.isVector3 ? p : new V(...p)))));

    function sweep(points, shape, { segments = 160, sides = 48, twist = 0, closedEnds = true } = {}) {
      const curve = curveOf(points), frames = curve.computeFrenetFrames(segments, false);
      const position = [], uv = [], index = [];
      for (let i = 0; i <= segments; i++) {
        const t = i / segments, at = curve.getPointAt(t);
        for (let j = 0; j <= sides; j++) {
          const angle = (j / sides) * Math.PI * 2, turned = angle + twist * t;
          const got = shape(t, angle), [a, b] = Array.isArray(got) ? got : [got, got];
          const p = at.clone().addScaledVector(frames.normals[i], Math.cos(turned) * a).addScaledVector(frames.binormals[i], Math.sin(turned) * b);
          position.push(p.x, p.y, p.z);
          uv.push(j / sides, t);
        }
      }
      for (let i = 0; i < segments; i++) for (let j = 0; j < sides; j++) {
        const a = i * (sides + 1) + j, b = a + sides + 1;
        index.push(a, a + 1, b, a + 1, b + 1, b);
      }
      if (closedEnds) for (const [row, flip] of [[0, true], [segments, false]]) {
        const centre = position.length / 3, at = curve.getPointAt(row / segments);
        position.push(at.x, at.y, at.z);
        uv.push(0.5, row / segments);
        for (let j = 0; j < sides; j++) {
          const a = row * (sides + 1) + j;
          index.push(...(flip ? [centre, a + 1, a] : [centre, a, a + 1]));
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geometry.setIndex(index);
      geometry.computeVertexNormals();
      return geometry;
    }

    function blade(points, { width = (t) => 0.3 * (1 - t ** 3), thickness = (t) => 0.06 * (1 - t), segments = 200, facing = new V(0, 0, 1) } = {}) {
      const curve = curveOf(points), position = [], uv = [], body = [], edge = [];
      // Across the blade: edge, bevel, flat, ridge, flat, bevel, edge, and back on the other face.
      const across = [-1, -0.82, -0.35, 0, 0.35, 0.82, 1], rise = [0, 0.55, 0.6, 1, 0.6, 0.55, 0];
      const ring = [...across.map((x, k) => [x, rise[k]]), ...across.map((x, k) => [x, -rise[k]]).slice(1, -1).reverse()];
      const n = ring.length;
      for (let i = 0; i <= segments; i++) {
        const t = i / segments, at = curve.getPointAt(t), along = curve.getTangentAt(t);
        const side = new V().crossVectors(along, facing).normalize(), up = new V().crossVectors(side, along).normalize();
        const w = Math.max(width(t), 1e-4), h = Math.max(thickness(t), 1e-4);
        for (const [x, y] of ring) {
          const p = at.clone().addScaledVector(side, x * w).addScaledVector(up, y * h);
          position.push(p.x, p.y, p.z);
          uv.push((x + 1) / 2, t);
        }
      }
      for (let i = 0; i < segments; i++) for (let j = 0; j < n; j++) {
        const a = i * n + j, b = i * n + ((j + 1) % n), c = a + n, d = b + n;
        (Math.abs(ring[j][0]) === 1 || Math.abs(ring[(j + 1) % n][0]) === 1 ? edge : body).push(a, c, b, b, c, d);
      }
      let geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geometry.setIndex([...body, ...edge]);
      geometry.addGroup(0, body.length, 0);
      geometry.addGroup(body.length, edge.length, 1);
      // Flat faces keep the ridge and bevels crisp.
      geometry = geometry.toNonIndexed();
      geometry.computeVertexNormals();
      return geometry;
    }

    const canvas = (size) => Object.assign(document.createElement('canvas'), { width: size, height: size });
    const texture = (from, colour) => {
      const made = new THREE.CanvasTexture(from);
      made.wrapS = made.wrapT = THREE.RepeatWrapping;
      made.anisotropy = 8;
      if (colour) made.colorSpace = THREE.SRGBColorSpace;
      return made;
    };

    function paint(size, draw) {
      const c = canvas(size);
      draw(c.getContext('2d'), size);
      return texture(c, true);
    }

    function relief(size, draw, strength = 2) {
      const c = canvas(size), g = c.getContext('2d');
      g.fillStyle = '#808080';
      g.fillRect(0, 0, size, size);
      draw(g, size);
      const height = g.getImageData(0, 0, size, size).data;
      const normal = canvas(size), rough = canvas(size), n = normal.getContext('2d').createImageData(size, size), r = rough.getContext('2d').createImageData(size, size);
      const at = (x, y) => height[(((y + size) % size) * size + ((x + size) % size)) * 4] / 255;
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const dx = (at(x - 1, y) - at(x + 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength, len = Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
        n.data.set([(dx / len) * 127 + 128, (dy / len) * 127 + 128, (1 / len) * 127 + 128, 255], i);
        const worn = 150 - (at(x, y) - 0.5) * 220 + (Math.random() - 0.5) * 30;
        r.data.set([worn, worn, worn, 255], i);
      }
      normal.getContext('2d').putImageData(n, 0, 0);
      rough.getContext('2d').putImageData(r, 0, 0);
      return { normalMap: texture(normal), roughnessMap: texture(rough) };
    }

    function feather({ base = '#3a0a4a', tip = '#ff3d8b', shaft = '#ffd27a', rim = '#ffd9ec', barbs = 90, size = 512 } = {}) {
      const outline = (g, s) => {
        g.beginPath();
        g.moveTo(s / 2, s);
        g.bezierCurveTo(s * 0.02, s * 0.8, s * 0.08, s * 0.2, s / 2, 0);
        g.bezierCurveTo(s * 0.92, s * 0.2, s * 0.98, s * 0.8, s / 2, s);
        g.closePath();
      };
      const vanes = (g, s, style, width) => {
        g.strokeStyle = style;
        g.lineWidth = width;
        for (let i = 0; i < barbs; i++) {
          const y = s * (0.06 + (0.9 * i) / barbs);
          for (const way of [-1, 1]) {
            g.beginPath();
            g.moveTo(s / 2, y + s * 0.06);
            g.quadraticCurveTo(s / 2 + way * s * 0.22, y + s * 0.02, s / 2 + way * s * 0.5, y - s * 0.09);
            g.stroke();
          }
        }
      };
      const stem = (g, s, style) => {
        g.strokeStyle = style;
        g.lineCap = 'round';
        g.lineWidth = s * 0.022;
        g.beginPath();
        g.moveTo(s / 2, s);
        g.lineTo(s / 2, s * 0.06);
        g.stroke();
      };
      const map = paint(size, (g, s) => {
        const fade = g.createLinearGradient(0, s, 0, 0);
        fade.addColorStop(0, base);
        fade.addColorStop(1, tip);
        g.fillStyle = fade;
        g.fillRect(0, 0, s, s);
        vanes(g, s, 'rgba(0,0,0,0.35)', 2);
        outline(g, s);
        g.strokeStyle = rim;
        g.lineWidth = s * 0.03;
        g.stroke();
        stem(g, s, shaft);
      });
      const alphaMap = paint(size, (g, s) => {
        g.fillStyle = '#000';
        g.fillRect(0, 0, s, s);
        outline(g, s);
        g.fillStyle = '#fff';
        g.fill();
        // Splits between barbs, so the edge is not a smooth leaf.
        g.strokeStyle = '#000';
        g.lineWidth = 3;
        for (let i = 0; i < 26; i++) {
          const y = s * (0.12 + Math.random() * 0.8), way = i % 2 ? 1 : -1;
          g.beginPath();
          g.moveTo(s / 2 + way * s * 0.5, y - s * 0.1);
          g.quadraticCurveTo(s / 2 + way * s * 0.3, y - s * 0.02, s / 2 + way * s * (0.1 + Math.random() * 0.2), y);
          g.stroke();
        }
        stem(g, s, '#fff');
      });
      alphaMap.colorSpace = THREE.NoColorSpace;
      const { normalMap } = relief(size, (g, s) => { vanes(g, s, '#d0d0d0', 3); stem(g, s, '#fff'); }, 3);
      return { map, alphaMap, normalMap };
    }

    /** A feather or leaf lying along +y from its root, one unit long, curving out of its plane by `bend`. */
    function quill(bend = 0.18, cup = 0.08) {
      const geometry = new THREE.PlaneGeometry(1, 1, 6, 16);
      geometry.translate(0, 0.5, 0);
      const p = geometry.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, p.getY(i) ** 2 * bend - p.getX(i) ** 2 * cup * 4);
      geometry.computeVertexNormals();
      return geometry;
    }

    function fan(count, place, textures, { bend = 0.18, material } = {}) {
      const surface = material ?? new THREE.MeshPhysicalMaterial({ ...textures, side: THREE.DoubleSide, alphaTest: 0.5, roughness: 0.45, metalness: 0.15, sheen: 0.6, sheenColor: new THREE.Color('#ff9ad1') });
      const mesh = new THREE.InstancedMesh(quill(bend), surface, count);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), white = new THREE.Color('#fff');
      for (let i = 0; i < count; i++) {
        const { at, dir, length = 1, width = length * 0.28, color, roll = 0 } = place(i);
        const along = new V(...(dir.isVector3 ? dir.toArray() : dir)).normalize();
        q.setFromUnitVectors(new V(0, 1, 0), along).multiply(new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), roll));
        m.compose(at.isVector3 ? at : new V(...at), q, new V(width, length, length));
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, color ? new THREE.Color(color) : white);
      }
      return mesh;
    }

    function scales(target, { along = 22, around = 14, size = 0.09, lift = 0.35, material } = {}) {
      // For a mesh made by sweep(): its vertices are rows along the form.
      const { position, normal, uv } = target.geometry.attributes;
      const plate = new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2);
      plate.scale(1, 0.34, 1.25);
      const mesh = new THREE.InstancedMesh(plate, material ?? target.material, along * around);
      let sides = 0;
      while (sides + 1 < uv.count && uv.getY(sides + 1) === uv.getY(0)) sides++;
      const rows = Math.floor((position.count - 2) / (sides + 1)) - 1;
      const m = new THREE.Matrix4();
      let k = 0;
      for (let i = 0; i < along; i++) for (let j = 0; j < around; j++) {
        const row = Math.round((i / Math.max(along - 1, 1)) * rows), col = Math.round((((j + (i % 2) / 2) / around) % 1) * sides), v = row * (sides + 1) + col;
        const out = new V().fromBufferAttribute(normal, v), next = Math.min(row + 1, rows) * (sides + 1) + col, prev = Math.max(row - 1, 0) * (sides + 1) + col;
        const flow = new V().fromBufferAttribute(position, next).sub(new V().fromBufferAttribute(position, prev)).normalize();
        const right = new V().crossVectors(out, flow).normalize(), forward = new V().crossVectors(right, out);
        m.makeBasis(right, out, forward).multiply(new THREE.Matrix4().makeRotationAxis(new V(1, 0, 0), -lift));
        m.scale(new V(size, size, size)).setPosition(new V().fromBufferAttribute(position, v));
        mesh.setMatrixAt(k++, m);
      }
      return mesh;
    }

    function studio(renderer, scene, { sky = '#1a0626', panels = [['#fff1d6', 6, [4, 5, 3]], ['#ff4fa0', 4, [-5, 1, -2]], ['#7a5cff', 3, [3, -3, -4]], ['#ffffff', 2, [-3, 4, 4]]] } = {}) {
      const room = new THREE.Scene();
      room.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.MeshBasicMaterial({ color: sky, side: THREE.BackSide })));
      for (const [colour, strength, at] of panels) {
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(4, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(strength), side: THREE.DoubleSide }));
        panel.position.set(...at).setLength(9);
        panel.lookAt(0, 0, 0);
        room.add(panel);
        const light = new THREE.DirectionalLight(colour, strength / 3);
        light.position.set(...at);
        scene.add(light);
      }
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(room, 0.02).texture;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      return scene.environment;
    }

    function motes(count = 600, radius = 4, color = '#ffc56b', size = 0.05) {
      const at = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) new V().randomDirection().multiplyScalar(radius * Math.cbrt(Math.random())).toArray(at, i * 3);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
      const dot = paint(64, (g) => {
        const glow = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        glow.addColorStop(0, '#fff');
        glow.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = glow;
        g.fillRect(0, 0, 64, 64);
      });
      const points = new THREE.Points(geometry, new THREE.PointsMaterial({ map: dot, color: new THREE.Color(color).multiplyScalar(2), size, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      points.step = (seconds) => {
        points.rotation.y = seconds * 0.05;
        points.position.y = Math.sin(seconds * 0.4) * 0.08;
      };
      return points;
    }

    function frame(camera, object, { fill = 0.95, yaw = 0.35, pitch = 0.12, roll = -0.7 } = {}) {
      const box = new THREE.Box3().setFromObject(object), centre = box.getCenter(new V()), size = box.getSize(new V());
      const reach = Math.max(size.x, size.y, size.z) / 2;
      const distance = reach / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / fill;
      camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(distance).add(centre);
      camera.up.set(Math.sin(roll), Math.cos(roll), 0);
      camera.lookAt(centre);
    }

    return { sweep, blade, paint, relief, feather, quill, fan, scales, studio, motes, frame };
  };
})();
