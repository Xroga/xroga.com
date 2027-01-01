/**
 * The scenes of a showpiece website: Xroga's own code, plain JavaScript; only the car stage fetches three.js. Each takes
 * an element, keeps its words readable without it, stays still for a person who asked for less motion and gives dispose().
 */

const stillScene = () => Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
const oneOf = (target) => (typeof target === 'string' ? document.querySelector(target) : target);
const clamp01 = (value) => Math.min(1, Math.max(0, value));
const easeOut = (value) => 1 - Math.pow(1 - value, 3);

function sceneStyle() {
  if (document.getElementById('xroga-scenes-style')) return;
  const style = document.createElement('style');
  style.id = 'xroga-scenes-style';
  style.textContent = '.xs-word{display:inline-block;overflow:hidden;vertical-align:top;padding-bottom:.08em;margin-bottom:-.08em}.xs-word>span{display:inline-block;transform:translateY(108%);transition:transform .9s cubic-bezier(.16,1,.3,1)}.xs-in .xs-word>span{transform:none}'
    + '.xs-giant{position:absolute;left:50%;top:50%;translate:-50% -50%;white-space:nowrap;font-weight:900;line-height:.8;letter-spacing:-.04em;pointer-events:none;user-select:none;z-index:0;text-transform:uppercase}'
    + '.xs-cover{position:absolute;inset:0;width:100%;height:100%;z-index:5;cursor:pointer;touch-action:pan-y}'
    + '.xs-pin{position:sticky;top:0;height:100vh;height:100svh;overflow:hidden;display:grid;align-content:center;gap:clamp(16px,4vh,48px);padding:0 clamp(20px,6vw,96px);box-sizing:border-box}'
    + '.xs-year{font-size:clamp(90px,24vw,320px);font-weight:900;line-height:.85;letter-spacing:-.05em;font-variant-numeric:tabular-nums}'
    + '.xs-chapter{grid-area:1/1;max-width:36rem;opacity:0;transform:translateY(40px);transition:opacity .6s,transform .8s cubic-bezier(.16,1,.3,1);pointer-events:none}.xs-chapter.xs-on{opacity:1;transform:none;pointer-events:auto}.xs-chapter img{max-width:100%;border-radius:12px}'
    + '.xs-rail{display:flex;gap:6px}.xs-rail button{flex:1;min-height:44px;background:none;border:0;border-top:2px solid currentColor;opacity:.3;color:inherit;font:inherit;cursor:pointer;text-align:left;padding:8px 0}.xs-rail button[aria-current="true"]{opacity:1}'
    + '.xs-stage canvas{display:block;width:100%;height:100%;touch-action:pan-y;cursor:grab}';
  document.head.append(style);
}

/** onProgress(0 to 1) as a tall section passes through the screen: the base of any scroll film. */
function scrollScene(section, onProgress) {
  const box = oneOf(section);
  if (!box) return { dispose() {} };
  let id = 0;
  const measure = () => {
    id = 0;
    const rect = box.getBoundingClientRect(), span = rect.height - innerHeight;
    onProgress(clamp01(span > 0 ? -rect.top / span : (innerHeight - rect.top) / (innerHeight + rect.height)));
  };
  const ask = () => { if (!id) id = requestAnimationFrame(measure); };
  addEventListener('scroll', ask, { passive: true, capture: true });
  addEventListener('resize', ask);
  measure();
  return { dispose() { removeEventListener('scroll', ask, { capture: true }); removeEventListener('resize', ask); cancelAnimationFrame(id); } };
}

/** Headlines whose words rise out of a mask, one after another, when they come into view. */
function riseWords(target, { gap = 70 } = {}) {
  sceneStyle();
  const all = typeof target === 'string' ? Array.from(document.querySelectorAll(target)) : [target].filter(Boolean);
  if (stillScene()) return { dispose() {} };
  const watcher = new IntersectionObserver((found) => found.forEach((one) => { if (one.isIntersecting) { one.target.classList.add('xs-in'); watcher.unobserve(one.target); } }), { threshold: 0.2 });
  for (const element of all) {
    let index = 0;
    const split = (node) => {
      for (const child of Array.from(node.childNodes)) {
        if (child.nodeType === 1 && child.tagName !== 'BR') split(child);
        if (child.nodeType !== 3 || !child.textContent.trim()) continue;
        const parts = child.textContent.split(/(\s+)/).filter(Boolean).map((part) => {
          if (!part.trim()) return document.createTextNode(part);
          const outer = document.createElement('span'), inner = document.createElement('span');
          outer.className = 'xs-word'; inner.textContent = part; inner.style.transitionDelay = `${index++ * gap}ms`; outer.append(inner);
          return outer;
        });
        child.replaceWith(...parts);
      }
    };
    split(element);
    watcher.observe(element);
  }
  return { dispose() { watcher.disconnect(); all.forEach((element) => element.classList.add('xs-in')); } };
}

/** One huge word behind a section's subject, fitted to its width, drifting as the page scrolls. */
function giantWord(section, word, { colour = 'currentColor', opacity = 0.14, drift = 14 } = {}) {
  sceneStyle();
  const box = oneOf(section);
  if (!box) return { dispose() {} };
  if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
  box.style.overflow = 'clip'; box.style.isolation = 'isolate';
  const big = document.createElement('div');
  big.className = 'xs-giant'; big.setAttribute('aria-hidden', 'true'); big.textContent = word;
  Object.assign(big.style, { color: colour, opacity: String(opacity), zIndex: '-1' });
  box.prepend(big);
  const fit = () => { big.style.fontSize = '100px'; big.style.fontSize = `${(100 * box.clientWidth * 0.98) / Math.max(1, big.scrollWidth)}px`; };
  fit();
  document.fonts?.ready.then(fit);
  addEventListener('resize', fit);
  const scene = stillScene() ? null : scrollScene(box, (at) => { big.style.transform = `translate3d(${(0.5 - at) * drift}%, ${(at - 0.5) * 30}%, 0)`; });
  return { dispose() { scene?.dispose(); removeEventListener('resize', fit); big.remove(); } };
}

/** A silk cover over a product that is pulled away: on arrival after a moment, or at once on a press. */
function unveil(target, { colour = '#8c0f1c', delay = 900, time = 2200 } = {}) {
  sceneStyle();
  const box = oneOf(target);
  if (!box || stillScene()) return { dispose() {}, lift() {} };
  if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
  const canvas = document.createElement('canvas'), pen = canvas.getContext('2d');
  canvas.className = 'xs-cover'; canvas.setAttribute('aria-hidden', 'true');
  box.append(canvas);
  const rgb = /^#?([0-9a-f]{6})$/i.exec(colour)?.[1] ?? '8c0f1c';
  const base = [0, 2, 4].map((at) => parseInt(rgb.slice(at, at + 2), 16));
  let id = 0, started = 0, waiting = 0, gone = false;
  const draw = (progress, now) => {
    const width = box.clientWidth, height = box.clientHeight, scale = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) { canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale); }
    pen.setTransform(scale, 0, 0, scale, 0, 0); pen.clearRect(0, 0, width, height);
    const strips = Math.ceil(width / 3);
    for (let i = 0; i <= strips; i += 1) {
      const u = i / strips, pull = easeOut(clamp01(progress * 1.5 - Math.abs(u - 0.62) * 0.7));
      const fold = Math.sin(u * 34 + Math.sin(u * 9) * 2.2 + pull * 6) * 0.6 + Math.sin(u * 71 + 1.3) * 0.25;
      const light = 0.78 + fold * 0.34 + Math.pow(Math.max(0, fold), 3) * 0.7;
      const edge = height * (1.02 - pull * 1.14) + Math.sin(u * 19 + now / 420) * 9 * (1 - pull) + fold * 14;
      pen.fillStyle = `rgb(${base.map((part) => Math.min(255, Math.round(part * light))).join(',')})`;
      pen.fillRect(u * width - 2, -2, width / strips + 2.5, Math.max(0, edge) + 2);
    }
  };
  const step = (now) => {
    const progress = started ? clamp01((now - started) / time) : 0;
    draw(progress, now);
    if (progress >= 1) { gone = true; canvas.remove(); return; }
    id = requestAnimationFrame(step);
  };
  const lift = () => { if (!started) started = performance.now(); };
  canvas.addEventListener('click', lift);
  const watcher = new IntersectionObserver((found) => { if (found.some((one) => one.isIntersecting)) { watcher.disconnect(); waiting = setTimeout(lift, delay); } }, { threshold: 0.35 });
  watcher.observe(box);
  draw(0, 0);
  id = requestAnimationFrame(step);
  return { lift, get lifted() { return gone; }, dispose() { watcher.disconnect(); clearTimeout(waiting); cancelAnimationFrame(id); canvas.remove(); } };
}

/**
 * A pinned history that the scroll drives: a huge year that counts to each chapter's, its words and picture, and a rail
 * that jumps. items: [{ year, title, text, image, alt }]. The section is made as tall as its chapters need.
 */
function scrollTimeline(section, items, { onChange } = {}) {
  sceneStyle();
  const box = oneOf(section);
  if (!box || !items?.length) return { dispose() {} };
  const make = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };
  const pin = make('div', 'xs-pin'), year = make('div', 'xs-year', String(items[0].year)), stack = make('div'), rail = make('div', 'xs-rail');
  stack.style.display = 'grid';
  const chapters = items.map((item) => {
    const chapter = make('article', 'xs-chapter');
    chapter.append(make('h3', '', item.title), make('p', '', item.text ?? ''));
    if (item.image) { const picture = make('img'); picture.src = item.image; picture.alt = item.alt ?? item.title; chapter.append(picture); }
    stack.append(chapter);
    return chapter;
  });
  const marks = items.map((item, index) => {
    const mark = make('button', '', String(item.year));
    mark.type = 'button';
    mark.addEventListener('click', () => scrollTo({ top: scrollY + box.getBoundingClientRect().top + ((box.offsetHeight - innerHeight) * (index + 0.5)) / items.length, behavior: stillScene() ? 'auto' : 'smooth' }));
    rail.append(mark);
    return mark;
  });
  pin.append(year, stack, rail);
  box.replaceChildren(pin);
  box.style.height = `${items.length * 85 + 40}vh`;
  let now = -1, shown = Number(items[0].year), counting = 0;
  const show = (index) => {
    if (index === now) return;
    now = index;
    chapters.forEach((chapter, at) => { chapter.classList.toggle('xs-on', at === index); chapter.inert = at !== index; });
    marks.forEach((mark, at) => mark.setAttribute('aria-current', String(at === index)));
    const to = Number(items[index].year), from = shown, began = performance.now();
    cancelAnimationFrame(counting);
    if (stillScene() || !Number.isFinite(to - from)) { shown = to; year.textContent = String(items[index].year); }
    else {
      const run = (time) => { const at = easeOut(clamp01((time - began) / 700)); shown = Math.round(from + (to - from) * at); year.textContent = String(shown); if (at < 1) counting = requestAnimationFrame(run); };
      counting = requestAnimationFrame(run);
    }
    onChange?.(index, items[index]);
  };
  const scene = scrollScene(box, (at) => show(Math.min(items.length - 1, Math.floor(at * items.length))));
  return { show, dispose() { scene.dispose(); cancelAnimationFrame(counting); } };
}

const CARS = 'https://threejs.org/examples/models/gltf/';

/** A finely modelled concept car (Khronos sample, CC BY 4.0): real wheels, brake discs, tread, glass and cabin. */
const CONCEPT = 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/CarConcept/glTF-Binary/CarConcept.glb';

/**
 * A studio-lit 3D car that looks photographed: lacquered paint, reflections, a soft shadow, a slow turn and drag to
 * look around. Returns at once: paint(colour), view('front', 'side', 'rear', 'wheel', 'top'), turnTo(0 to 1),
 * roll(speed) turns the wheels while the car travels (0 stops them), ready.
 * The default car is the Khronos CarConcept sample (CC BY 4.0): credit it on the page. Your own GLB goes in model.
 */
function carStage(target, { model = CONCEPT, colour = '#b3001b', background = null, spin = 0.12 } = {}) {
  sceneStyle();
  const box = oneOf(target);
  if (!box) return { paint() {}, view() {}, turnTo() {}, roll() {}, dispose() {}, ready: Promise.resolve(false) };
  box.classList.add('xs-stage');
  if (box.clientHeight < 200) box.style.height = 'min(72vh, 640px)';
  const VIEWS = { front: [0.55, 0.2, 1], side: [1.5, 0.12, 0], rear: [-0.7, 0.28, -0.9], wheel: [0.85, 0.02, 0.55], top: [0.01, 1.3, 0.4] };
  // The default car's nose points down -z (seen live: "Front" showed the tail lights); a glTF model of one's own faces +z.
  if (model === `${CARS}ferrari.glb`) for (const view of Object.values(VIEWS)) view[2] = -view[2];
  let paintNow = colour, wanted = 'front', turn = null, live = true, stop = () => {};
  let apply = () => {};
  let rolling = 0;
  const ready = (async () => {
    const [THREE, { GLTFLoader }, { DRACOLoader }, { RoomEnvironment }, { OrbitControls }] = await Promise.all([
      import(/* webpackIgnore: true */ 'https://cdn.jsdelivr.net/npm/three@0.170.0/+esm'), import(/* webpackIgnore: true */ 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/GLTFLoader.js/+esm'), import(/* webpackIgnore: true */ 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/DRACOLoader.js/+esm'),
      import(/* webpackIgnore: true */ 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/environments/RoomEnvironment.js/+esm'), import(/* webpackIgnore: true */ 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/controls/OrbitControls.js/+esm')]);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, 1, 0.1, 100);
    if (background) scene.background = new THREE.Color(background);
    const prefilter = new THREE.PMREMGenerator(renderer);
    scene.environment = prefilter.fromScene(new RoomEnvironment(), 0.04).texture;
    // A photographed studio then takes its place: its real soft boxes are what make paint and chrome read as metal.
    import('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/RGBELoader.js/+esm')
      .then(({ RGBELoader }) => new RGBELoader().loadAsync('https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/studio_small_09_1k.hdr'))
      .then((studio) => { if (!live) return; studio.mapping = THREE.EquirectangularReflectionMapping; scene.environment = prefilter.fromEquirectangular(studio).texture; scene.environmentRotation.y = 2.4; scene.environmentIntensity = 0.75; studio.dispose(); })
      .catch(() => {});
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(4, 7, 3); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 8;
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
    const rim = new THREE.DirectionalLight(0x9ec5ff, 1.6);
    rim.position.set(-5, 3, -4);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 64), new THREE.ShadowMaterial({ opacity: 0.38 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
    scene.add(key, rim, floor);
    const draco = new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
    const car = (await new GLTFLoader().setDRACOLoader(draco).loadAsync(model)).scene;
    if (!live) return false;
    const lacquer = new THREE.MeshPhysicalMaterial({ color: paintNow, metalness: 0.72, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.03 });
    const bounds = new THREE.Box3().setFromObject(car), size = bounds.getSize(new THREE.Vector3()), middle = bounds.getCenter(new THREE.Vector3());
    const scale = 4.6 / Math.max(size.x, size.z);
    car.scale.setScalar(scale);
    car.position.set(-middle.x * scale, -bounds.min.y * scale, -middle.z * scale);
    let body = car.getObjectByName('body');
    car.traverse((part) => { if (part.isMesh) { part.castShadow = true; if (!body && /body|paint|carpaint/i.test(`${part.name} ${part.material?.name}`)) body = part; } });
    // A body made of several panels is painted in all of them; a second accent paint is left as it was made.
    const painted = [];
    car.traverse((part) => { if (part.isMesh && /^paint [12]|body ?paint|carpaint/i.test(part.material?.name ?? '')) painted.push(part); });
    if (painted.length) body = painted[0]; else if (body?.isMesh) painted.push(body);
    for (const panel of painted) panel.material = lacquer;
    // The car that comes with the library has flat placeholder materials: give each surface what it is made of (colour,
    // metal, roughness), so tyres are rubber, wheels are metal and the cabin is dark, and put its shadow under it.
    const SURFACES = { Tires: [0x0c0c0d, 0, 0.88], Carbon_Fiber: [0x15161a, 0.5, 0.4], Carpet: [0x101011, 0, 1], Leather: [0x1d1a18, 0, 0.62], Leather_red: [0x3d1216, 0, 0.55], Interior_dark: [0x17181a, 0.1, 0.7], Interior_light: [0x35363a, 0.1, 0.65], plastic_gray: [0x232427, 0, 0.55], metal_gray: [0x8f939b, 1, 0.3], metal_chrome: [0xe8eaee, 1, 0.08] };
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x0b1014, metalness: 0.25, roughness: 0, transparent: true, opacity: 0.66, clearcoat: 1 });
    const pane = car.getObjectByName('glass');
    if (pane?.isMesh) pane.material = glass;
    car.traverse((part) => {
      const surface = part.isMesh && !painted.includes(part) && part !== pane && SURFACES[part.material?.name];
      if (!surface) return;
      const [tone, metalness, roughness] = surface;
      part.material = part.material.clone();
      part.material.color.set(tone); Object.assign(part.material, { metalness, roughness });
    });
    if (model === `${CARS}ferrari.glb`) {
      const contact = new THREE.Mesh(new THREE.PlaneGeometry(0.655 * 4, 1.3 * 4), new THREE.MeshBasicMaterial({ map: new THREE.TextureLoader().load(`${CARS}ferrari_ao.png`), blending: THREE.MultiplyBlending, toneMapped: false, transparent: true, premultipliedAlpha: true }));
      contact.rotation.x = -Math.PI / 2; contact.renderOrder = 2;
      car.add(contact);
    }
    const wheels = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr', 'WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR'].map((name) => car.getObjectByName(name)).filter(Boolean);
    const holder = new THREE.Group();
    holder.add(car); scene.add(holder);
    // The car seen again in the floor under it, faintly, as on a showroom's polished floor.
    const mirrored = car.clone(true), faint = new Map();
    mirrored.traverse((part) => {
      if (!part.isMesh) return;
      part.castShadow = false;
      if (!faint.has(part.material)) faint.set(part.material, Object.assign(part.material.clone(), { transparent: true, opacity: 0.11, depthWrite: true }));
      part.material = faint.get(part.material);
    });
    mirrored.scale.y *= -1; mirrored.position.y *= -1;
    holder.add(mirrored);
    box.append(renderer.domElement);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableZoom = false; controls.enablePan = false; controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2 - 0.02; controls.target.set(0, 0.6, 0);
    const goal = new THREE.Vector3();
    let moving = true, away = 10;
    const aim = () => goal.set(...(VIEWS[wanted] ?? VIEWS.front)).normalize().multiplyScalar(wanted === 'wheel' ? away * 0.62 : away).add(controls.target);
    const fit = () => {
      const width = box.clientWidth || 1, height = box.clientHeight || 1;
      renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix();
      // A narrow screen stands further back, so the whole car stays in the picture.
      away = 10 * Math.max(1, 1.45 / camera.aspect);
      aim(); moving = true;
    };
    fit();
    camera.position.copy(goal).multiplyScalar(1.6);
    const sized = new ResizeObserver(fit);
    sized.observe(box);
    controls.addEventListener('start', () => { moving = false; });
    let seen = true, last = performance.now();
    const watcher = new IntersectionObserver((found) => { seen = found.some((one) => one.isIntersecting); });
    watcher.observe(box);
    renderer.setAnimationLoop((time) => {
      const step = Math.min(0.05, (time - last) / 1000); last = time;
      if (!seen || document.hidden) return;
      if (moving) { camera.position.lerp(goal, 1 - Math.exp(-step * 3)); if (camera.position.distanceTo(goal) < 0.02) moving = false; }
      if (turn !== null) holder.rotation.y += (turn * Math.PI * 2 - holder.rotation.y) * (1 - Math.exp(-step * 6));
      else if (!stillScene()) holder.rotation.y += step * spin;
      if (rolling && !stillScene()) for (const wheel of wheels) wheel.rotation.x -= step * rolling;
      controls.update();
      renderer.render(scene, camera);
    });
    apply = () => { lacquer.color.set(paintNow); aim(); moving = true; };
    stop = () => { renderer.setAnimationLoop(null); sized.disconnect(); watcher.disconnect(); controls.dispose(); draco.dispose(); renderer.dispose(); renderer.domElement.remove(); };
    return true;
  })().catch(() => {
    if (live && !box.querySelector('[role="status"]')) { const note = document.createElement('p'); note.setAttribute('role', 'status'); note.textContent = 'The 3D view could not load here.'; box.append(note); }
    return false;
  });
  return {
    ready,
    paint(next) { paintNow = next; apply(); },
    view(name) { wanted = name; apply(); },
    turnTo(at) { turn = at; },
    roll(speed = 0) { rolling = speed; },
    dispose() { live = false; stop(); },
  };
}

const PHOTOS = "https://api.openverse.org/v1/images/?license_type=commercial&mature=false&size=large&q=";
// Wikimedia Commons: large, real, freely licensed photographs with no key. Two doors, as one may be closed to a network.
const ARCHIVES = ["https://api.wikimedia.org/core/v1/commons/search/page", "https://commons.wikimedia.org/w/rest.php/v1/search/page"];
const JUDGED = "incategory:Quality_images|Featured_pictures_on_Wikimedia_Commons|Valued_images";
const readJson = (url) => fetch(url, { signal: AbortSignal.timeout(9000) }).then((answer) => (answer.ok ? answer.json() : null)).catch(() => null);

async function archivePages(words) {
  for (const door of ARCHIVES) {
    const answer = await readJson(`${door}?limit=40&q=${encodeURIComponent(words)}`);
    if (answer?.pages) return answer.pages;
  }
  return [];
}

/** Photographs from the archive, those its judges picked first. */
async function fromArchive(query, count, wide) {
  const fits = (one) => one.thumbnail && (!wide || one.thumbnail.width > one.thumbnail.height);
  // Words about the picture itself are not what is in it, and would send the search elsewhere.
  const words = String(query).trim().split(/\s+/), subject = words.filter((word) => !/^(studio|photo|photos|photograph|photography|product|shot|image|picture|professional|premium|luxury|cinematic|high|quality|resolution|hd|4k|background|website|hero)$/i.test(word));
  const asked = subject.length ? subject : words;
  // Every word must match there, so a long description is shortened until something does.
  const tries = [...new Set([asked.join(" "), asked.slice(0, 2).join(" "), asked.slice(-2).join(" "), asked[asked.length - 1]])];
  let found = [];
  for (const said of tries) {
    found = (await archivePages(`${said} filetype:bitmap filew:>2000 ${JUDGED}`)).filter(fits);
    if (found.length < count) found = [...found, ...(await archivePages(`${said} filetype:bitmap filew:>2000`)).filter((one) => fits(one) && !found.some((had) => had.title === one.title))];
    if (found.length) break;
  }
  if (!found.length) return [];
  // A picture named after the very thing comes first; a describing word alone ("leather", "sports") is not the thing.
  const thing = asked[asked.length - 1].toLowerCase().replace(/[^\p{L}\p{N}]/gu, "").replace(/s$/, "");
  const named = (one) => Number(one.title.toLowerCase().split(/[^\p{L}\p{N}]+/u).some((word) => word === thing || word === `${thing}s`));
  found.sort((a, b) => named(b) - named(a));
  // Who made each one and under what licence, which showing it requires. The pictures are used even when this cannot be read.
  const told = await readJson(`https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&prop=imageinfo&iiprop=extmetadata&iiextmetadatafilter=LicenseShortName|Artist&titles=${encodeURIComponent(found.slice(0, 20).map((one) => one.title).join("|"))}`);
  const about = new Map(Object.values(told?.query?.pages ?? {}).map((page) => [page.title, page.imageinfo?.[0]?.extmetadata]));
  return found.map((one) => {
    const address = one.thumbnail.url.replace(/^\/\//, "https://").split("?")[0];
    const sized = (width) => address.replace(/\d+px-(?=[^/]*$)/, `${width}px-`);
    const meta = about.get(one.title);
    const artist = String(meta?.Artist?.value ?? "").replace(/<[^>]*>/g, "").trim().slice(0, 80);
    return { url: sized(1920), small: sized(960), page: `https://commons.wikimedia.org/wiki/${encodeURIComponent(one.title.replace(/ /g, "_"))}`, credit: `${artist || "Wikimedia Commons"}, ${meta?.LicenseShortName?.value ?? "licence on its file page"}` };
  });
}

/** Real, free-to-use photographs for a few words: [{ url, small, credit, page }]. Kept in this browser; [] when none can be had. */
async function findPhotos(query, { count = 6, wide = true } = {}) {
  const key = `xs-photos2:${query}:${wide}`;
  try { const kept = JSON.parse(localStorage.getItem(key) ?? "null"); if (kept?.length) return kept.slice(0, count); } catch { /* storage may be closed */ }
  try {
    let found = await fromArchive(query, count, wide);
    if (!found.length) {
      // Openverse answers only a few searches a day without an account, so it is the last resort.
      const answer = await readJson(`${PHOTOS}${encodeURIComponent(query)}${wide ? "&aspect_ratio=wide" : ""}&page_size=20`);
      found = (answer?.results ?? []).filter((one) => one.url && one.width >= 900).map((one) => ({ url: one.url, small: one.thumbnail ?? one.url, page: one.foreign_landing_url ?? one.url, credit: `${one.creator || "Unknown"}, ${String(one.license).toUpperCase()}` }));
    }
    try { if (found.length) localStorage.setItem(key, JSON.stringify(found.slice(0, 20))); } catch { /* full or closed */ }
    return found.slice(0, count);
  } catch { return []; }
}

/** A large photograph is never a dead rectangle: the camera eases in on it and it leans a little toward the pointer. */
function alive(box, picture) {
  if (stillScene() || !picture.animate || box.clientWidth < 480 || box.clientHeight < 300) return;
  picture.animate([{ transform: "scale(1.03)" }, { transform: "scale(1.13) translate(-1.6%, -1.1%)" }], { duration: 16000, iterations: Infinity, direction: "alternate", easing: "ease-in-out" });
  picture.style.transition = "translate .9s cubic-bezier(.2,.7,.2,1)";
  box.addEventListener("pointermove", (event) => {
    const at = box.getBoundingClientRect();
    picture.style.translate = `${((event.clientX - at.left) / at.width - 0.5) * -14}px ${((event.clientY - at.top) / at.height - 0.5) * -10}px`;
  });
  box.addEventListener("pointerleave", () => { picture.style.translate = "0px 0px"; });
}

/** Puts a real photograph in a box (its own size decides the crop). The box is never left empty: it holds a lit surface until, and unless, a picture loads. */
async function photo(target, query, { pick = 0, alt = query, moving = true } = {}) {
  const box = oneOf(target);
  if (!box) return null;
  if (getComputedStyle(box).position === "static") box.style.position = "relative";
  if (box.clientHeight < 40) box.style.minHeight = "46vh";
  box.style.overflow = "hidden";
  box.style.background = `radial-gradient(120% 90% at ${30 + ((pick * 23) % 50)}% 25%, rgba(255,255,255,.16), transparent 55%), linear-gradient(${150 + pick * 35}deg, #2a2a30, #0c0c0f 70%)`;
  const found = await findPhotos(query, { count: pick + 6 });
  for (const one of [...found.slice(pick), ...found.slice(0, pick)]) {
    for (const url of [one.url, one.small]) {
      const picture = new Image();
      picture.alt = alt; picture.decoding = "async";
      const ok = await new Promise((done) => { picture.onload = () => done(true); picture.onerror = () => done(false); picture.src = url; });
      if (!ok) continue;
      Object.assign(picture.style, { position: "absolute", inset: "0", width: "100%", height: "100%", objectFit: "cover" });
      picture.title = `Photo: ${one.credit}`;
      box.prepend(picture);
      if (moving) alive(box, picture);
      return one;
    }
  }
  return null;
}

/** Tiles that drift in from around a headline and gather behind it as the section is scrolled. tiles: elements, often filled with photo(). */
function gather(section, tiles) {
  const box = oneOf(section), all = typeof tiles === "string" ? Array.from(box?.querySelectorAll(tiles) ?? []) : Array.from(tiles ?? []);
  if (!box || !all.length || stillScene()) return { dispose() {} };
  return scrollScene(box, (at) => all.forEach((tile, i) => {
    const angle = (i / all.length) * Math.PI * 2 + 0.6, apart = 1 - easeOut(clamp01(at * 1.8));
    tile.style.transform = `translate3d(${Math.cos(angle) * apart * 42}vw, ${Math.sin(angle) * apart * 38}vh, 0) scale(${0.8 + 0.3 * (1 - apart) + (i % 3) * 0.04})`;
    tile.style.opacity = String(0.35 + 0.65 * (1 - apart * 0.6));
  }));
}

/** A picture box that is wiped open and settles from a slow zoom as it passes through the screen. */
function wipeIn(target, { from = "left" } = {}) {
  const all = typeof target === "string" ? Array.from(document.querySelectorAll(target)) : [target].filter(Boolean);
  if (stillScene()) return { dispose() {} };
  const scenes = all.map((box) => scrollScene(box, (at) => {
    const open = easeOut(clamp01(at * 2.6)), shut = `${(1 - open) * 100}%`;
    box.style.clipPath = from === "right" ? `inset(0 0 0 ${shut})` : from === "up" ? `inset(${shut} 0 0 0)` : `inset(0 ${shut} 0 0)`;
    const picture = box.querySelector("img");
    if (picture) picture.style.transform = `scale(${1.25 - 0.25 * clamp01(at * 1.4)})`;
  }));
  return { dispose() { scenes.forEach((scene) => scene.dispose()); } };
}

export { scrollScene, riseWords, giantWord, unveil, scrollTimeline, carStage, findPhotos, photo, gather, wipeIn };
