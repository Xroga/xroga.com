// Xroga showcase for three.js: give it the thing you built and it runs the view, and lets showcase.mjs take the
// finished pictures, clay render, videos and GLB from it. It works for any subject: a weapon, creature, car, room.
//
//   <script type="module">
//     import * as THREE from 'three';
//     import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
//     await import('./showcase.js');
//     xrogaShow(THREE, { renderer, scene, camera, subject, composer, update(seconds) {}, GLTFExporter,
//       effects: [dust, wings], hero: { yaw: 0.35, pitch: 0.12, roll: -0.7, fill: 0.9 },
//       closeups: ['guard', 'grip', 'pommel'] });
//   </script>
//
// subject is a Group whose direct children are its named parts. effects are things around it (sparks, halos,
// loose feathers) that do not count for framing and are left out of the clay render and the GLB. The showcase
// draws the frames itself, so the page needs no animation loop of its own. Drag to turn it.
(function () {
  window.xrogaShow = function (THREE, { renderer, scene, camera, subject, composer, update = () => {}, effects = [], hero = {}, closeups, GLTFExporter }) {
    const V = THREE.Vector3;
    const view = { yaw: 0.35, pitch: 0.12, roll: 0, fill: 0.9, ...hero };
    // Clay is drawn plainly: the page's bloom, lamps and reflections would burn it to a white shape.
    let clayLit = null;
    const draw = () => (composer && !clayLit ? composer.render() : renderer.render(scene, camera));
    const parts = () => subject.children.filter((child) => !effects.includes(child));
    const boxOf = (objects) => objects.reduce((box, object) => box.union(new THREE.Box3().setFromObject(object, true)), new THREE.Box3());

    /** Points on the surfaces, so a tilted or thin thing is framed by what is seen, not by its box. */
    function outline(objects) {
      const points = [], m = new THREE.Matrix4();
      for (const object of objects) object.traverse((mesh) => {
        if (!mesh.isMesh) return;
        const position = mesh.geometry.attributes.position, step = Math.max(1, Math.floor(position.count / (mesh.isInstancedMesh ? 24 : 600)));
        for (let n = 0; n < (mesh.isInstancedMesh ? mesh.count : 1); n++) {
          if (mesh.isInstancedMesh) mesh.getMatrixAt(n, m); else m.identity();
          m.premultiply(mesh.matrixWorld);
          for (let i = 0; i < position.count; i += step) points.push(new V().fromBufferAttribute(position, i).applyMatrix4(m));
        }
      });
      return points;
    }

    /** Aim at a box, or at surface points, from an angle so they fill that share of the picture. */
    function aim(what, { yaw, pitch, roll, fill }) {
      const points = Array.isArray(what) ? what : [what.min.x, what.max.x].flatMap((x) => [what.min.y, what.max.y].flatMap((y) => [what.min.z, what.max.z].map((z) => new V(x, y, z))));
      const centre = new THREE.Box3().setFromPoints(points).getCenter(new V());
      const back = new V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
      const up = new V(Math.sin(roll), Math.cos(roll), 0).projectOnPlane(back).normalize();
      const right = new V().crossVectors(up, back);
      const tall = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * fill, wide = tall * camera.aspect;
      // Centre what is seen, then stand just far enough back.
      let lowX = Infinity, highX = -Infinity, lowY = Infinity, highY = -Infinity;
      for (const point of points) {
        const p = point.clone().sub(centre), x = p.dot(right), y = p.dot(up);
        lowX = Math.min(lowX, x); highX = Math.max(highX, x); lowY = Math.min(lowY, y); highY = Math.max(highY, y);
      }
      centre.addScaledVector(right, (lowX + highX) / 2).addScaledVector(up, (lowY + highY) / 2);
      let distance = 0;
      for (const point of points) {
        const p = point.clone().sub(centre), near = p.dot(back);
        distance = Math.max(distance, near + Math.abs(p.dot(right)) / wide, near + Math.abs(p.dot(up)) / tall);
      }
      camera.up.copy(up);
      camera.position.copy(back).multiplyScalar(distance).add(centre);
      camera.lookAt(centre);
      camera.updateProjectionMatrix();
    }

    let clay;
    const blanks = new Map();
    /** The same cut-out with no colour. */
    function blank(texture) {
      if (!blanks.has(texture)) {
        const from = texture.image, c = Object.assign(document.createElement('canvas'), { width: from.width, height: from.height }), g = c.getContext('2d');
        g.drawImage(from, 0, 0);
        g.globalCompositeOperation = 'source-in';
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, c.width, c.height);
        blanks.set(texture, new THREE.CanvasTexture(c));
      }
      return blanks.get(texture);
    }
    function lightClay(on) {
      if (on === Boolean(clayLit)) return;
      if (on) {
        const lamps = [];
        scene.traverse((object) => { if (object.isLight && object.visible) lamps.push(object); });
        const own = new THREE.Group(), key = new THREE.DirectionalLight('#ffffff', 2.2), back = new THREE.DirectionalLight('#aab4ff', 0.7);
        key.position.set(3, 4, 5);
        back.position.set(-4, 1, -3);
        own.add(new THREE.HemisphereLight('#ffffff', '#30303a', 0.8), key, back);
        clayLit = { lamps, own, background: scene.background, environment: scene.environment, fog: scene.fog, exposure: renderer.toneMappingExposure };
        lamps.forEach((lamp) => (lamp.visible = false));
        scene.add(own);
        Object.assign(scene, { background: new THREE.Color('#26262b'), environment: null, fog: null });
        renderer.toneMappingExposure = 1;
      } else {
        scene.remove(clayLit.own);
        clayLit.lamps.forEach((lamp) => (lamp.visible = true));
        Object.assign(scene, { background: clayLit.background, environment: clayLit.environment, fog: clayLit.fog });
        renderer.toneMappingExposure = clayLit.exposure;
        clayLit = null;
      }
    }

    function setClay(on) {
      lightClay(on);
      effects.forEach((effect) => (effect.visible = !on));
      subject.traverse((object) => {
        if (!object.isMesh) return;
        if (on) {
          object.userData.painted ??= object.material;
          const painted = [object.userData.painted].flat();
          const cut = painted.find((material) => material.alphaTest > 0)?.map ?? null;
          clay ??= new THREE.MeshStandardMaterial({ color: '#b9b9bd', roughness: 0.75, metalness: 0, side: THREE.DoubleSide });
          object.material = cut ? Object.assign(clay.clone(), { map: blank(cut), alphaTest: 0.5 }) : clay;
          object.userData.colour ??= object.instanceColor;
          if (object.isInstancedMesh) object.instanceColor = null;
        } else if (object.userData.painted) {
          object.material = object.userData.painted;
          if (object.isInstancedMesh) object.instanceColor = object.userData.colour ?? null;
        }
      });
    }

    /** One finished picture or video frame. */
    function shot({ kind = 'hero', t = 0 } = {}) {
      setClay(kind === 'clay' || kind === 'clay-front');
      // The glow that suits the whole piece washes the detail out when the camera is close.
      const near = kind === 'closeup' || kind.startsWith('part:');
      for (const pass of composer?.passes ?? []) if (typeof pass.strength === 'number') {
        pass.userStrength ??= pass.strength;
        pass.strength = pass.userStrength * (near ? 0.4 : 1);
      }
      update(t * 6);
      subject.rotation.y = 0;
      const box = boxOf(parts());
      if (kind === 'turntable') {
        subject.rotation.y = t * Math.PI * 2;
        const size = box.getSize(new V()), centre = box.getCenter(new V()), reach = Math.hypot(size.x, size.z);
        aim(new THREE.Box3().setFromCenterAndSize(centre, new V(reach * 0.75, size.y, reach * 0.75)), { yaw: 0, pitch: view.pitch, roll: 0, fill: 0.86 });
      } else if (kind.startsWith('part:')) {
        // One part alone in the frame, to judge its own detail.
        const part = subject.getObjectByName(kind.slice(5));
        if (part) aim(outline([part]), { ...view, roll: 0, fill: 0.85 });
      } else if (kind === 'closeup') {
        // A slow move from detail to detail, easing into each.
        const stops = (closeups ?? parts().map((part) => part.name)).map((name) => subject.getObjectByName(name)).filter(Boolean);
        const list = stops.length ? stops : parts();
        const at = Math.min(t * list.length, list.length - 1e-6), index = Math.floor(at), within = at - index;
        const ease = within * within * (3 - 2 * within);
        const place = (i) => {
          const b = boxOf([list[i]]), size = b.getSize(new V()), whole = box.getSize(new V()).length();
          b.expandByScalar(Math.max(0, whole * 0.09 - size.length() * 0.25));
          aim(b, { yaw: view.yaw + (i % 2 ? -0.5 : 0.45), pitch: 0.22, roll: view.roll * 0.6, fill: 0.95 });
          return [camera.position.clone(), b.getCenter(new V()), camera.up.clone()];
        };
        const a = place(index), b = place(Math.min(index + 1, list.length - 1));
        const move = within < 0.55 ? 0 : (within - 0.55) / 0.45, m = move * move * (3 - 2 * move);
        camera.position.lerpVectors(a[0], b[0], m);
        camera.up.lerpVectors(a[2], b[2], m).normalize();
        const target = a[1].clone().lerp(b[1], m);
        camera.position.sub(target).applyAxisAngle(new V(0, 1, 0), (ease - 0.5) * 0.35).multiplyScalar(1.08 - ease * 0.12).add(target);
        camera.lookAt(target);
      } else {
        const angle = { front: { yaw: 0, pitch: 0, roll: 0 }, side: { yaw: Math.PI / 2, pitch: 0, roll: 0 }, back: { yaw: Math.PI, pitch: 0.1, roll: 0 }, 'clay-front': { yaw: 0, pitch: 0, roll: 0 } }[kind] ?? {};
        aim(outline(parts()), { ...view, ...angle });
      }
      draw();
    }

    /** What a look can miss, counted: parts, triangles, parts that touch nothing, and washed-out or black areas. */
    function report() {
      shot({ kind: 'hero' });
      const small = Object.assign(document.createElement('canvas'), { width: 200, height: 200 });
      const g = small.getContext('2d', { willReadFrequently: true });
      g.drawImage(renderer.domElement, 0, 0, 200, 200);
      const pixels = g.getImageData(0, 0, 200, 200).data;
      let blown = 0;
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > 244 && pixels[i + 1] > 244 && pixels[i + 2] > 244) blown++;
      const problems = [], list = [];
      let triangles = 0;
      for (const part of parts()) {
        let own = 0;
        part.traverse((object) => {
          if (!object.isMesh) return;
          const geometry = object.geometry, count = (geometry.index?.count ?? geometry.attributes.position.count) / 3;
          own += count * (object.isInstancedMesh ? object.count : 1);
          if (geometry.attributes.position.array.some(Number.isNaN)) problems.push(`${part.name || 'a part'} has broken (NaN) points`);
        });
        triangles += own;
        list.push({ name: part.name || '(unnamed)', triangles: Math.round(own) });
        if (!part.name) problems.push('a part has no name');
        if (!own) problems.push(`${part.name || 'a part'} is empty`);
      }
      const slack = boxOf(parts()).getSize(new V()).length() * 0.01;
      for (const part of parts()) {
        const box = boxOf([part]).expandByScalar(slack);
        if (parts().length > 1 && !parts().some((other) => other !== part && box.intersectsBox(boxOf([other])))) problems.push(`${part.name || 'a part'} floats: it touches no other part`);
      }
      const blownPercent = Math.round((blown / 40000) * 1000) / 10;
      if (blownPercent > 3) problems.push(`${blownPercent}% of the hero picture is burnt out to white: lower the bloom, emissive or light strength`);
      return { parts: list, triangles: Math.round(triangles), blownPercent, problems };
    }

    async function glb() {
      if (!GLTFExporter) throw new Error('pass GLTFExporter to xrogaShow for a GLB');
      setClay(false);
      subject.rotation.y = 0;
      effects.forEach((effect) => (effect.visible = false));
      // glTF holds vertex colours between 0 and 1: brighter ones (kept on screen for glow) make the file invalid.
      const bright = [];
      subject.traverse((mesh) => {
        const colour = mesh.geometry?.attributes?.color;
        if (!(colour?.array instanceof Float32Array) || colour.isInterleavedBufferAttribute || bright.some(([g]) => g === mesh.geometry)) return;
        if (!colour.array.some((v) => v > 1 || v < 0)) return;
        bright.push([mesh.geometry, colour]);
        const held = colour.clone();
        held.array.forEach((v, i) => (held.array[i] = Math.min(1, Math.max(0, v))));
        mesh.geometry.setAttribute('color', held);
      });
      const data = await new GLTFExporter().parseAsync(subject, { binary: true, onlyVisible: true });
      bright.forEach(([geometry, colour]) => geometry.setAttribute('color', colour));
      effects.forEach((effect) => (effect.visible = true));
      return new Promise((done) => {
        const reader = new FileReader();
        reader.onload = () => done(reader.result.split(',')[1]);
        reader.readAsDataURL(new Blob([data]));
      });
    }

    let held = false, drag = null, turn = 0;
    const began = performance.now();
    renderer.domElement.addEventListener('pointerdown', (event) => (drag = event.clientX));
    addEventListener('pointerup', () => (drag = null));
    addEventListener('pointermove', (event) => {
      if (drag !== null) { turn += (event.clientX - drag) * 0.008; drag = event.clientX; }
    });
    shot({ kind: 'hero' });
    const home = camera.position.clone(), target = boxOf(parts()).getCenter(new V()), upright = camera.up.clone();
    (function loop() {
      if (held) return;
      const seconds = (performance.now() - began) / 1000;
      update(seconds);
      camera.up.copy(upright);
      camera.position.copy(home).sub(target).applyAxisAngle(upright, turn + Math.sin(seconds * 0.35) * 0.18).add(target);
      camera.lookAt(target);
      draw();
      requestAnimationFrame(loop);
    })();

    window.xrogaShowing = { hold() { held = true; }, shot, report, glb, parts: () => parts().map((part) => part.name).filter(Boolean) };
    return window.xrogaShowing;
  };
})();
