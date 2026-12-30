(() => {
// Written by Xroga. It is part of this app and needs nothing from Xroga to run.
/**
 * Effects of an expensive website: Xroga's own code, plain JavaScript and WebGL, no download. Each takes an element and
 * gives dispose(). Each leaves the words readable and the page usable without it, rests out of sight, and stays still for
 * a person who asked for less motion.
 */

const calmSite = () => Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
const finePointer = () => globalThis.matchMedia?.('(pointer: fine)').matches !== false;
const eachOf = (target, root = document) => (typeof target === 'string' ? Array.from(root.querySelectorAll(target)) : target?.length !== undefined ? Array.from(target) : target ? [target] : []);
/** run(seconds) each picture only while the element is on screen and the page is shown. */
function whileSeen(element, run) {
  let id = 0, seen = false, last = 0, time = 0;
  const step = (now) => { time += Math.min(0.05, last ? (now - last) / 1000 : 0); last = now; if (run(time) === false) { id = 0; return; } id = requestAnimationFrame(step); };
  const set = () => { const on = seen && !document.hidden; if (on && !id) { last = 0; id = requestAnimationFrame(step); } else if (!on && id) { cancelAnimationFrame(id); id = 0; } };
  const watcher = new IntersectionObserver((found) => { seen = found.some((one) => one.isIntersecting); set(); });
  watcher.observe(element); document.addEventListener('visibilitychange', set);
  return () => { watcher.disconnect(); document.removeEventListener('visibilitychange', set); if (id) cancelAnimationFrame(id); id = 0; };
}

const SHADES = {
  aurora: 'float n = fbm(p * 1.4 + vec2(t * 0.05, -t * 0.03)); float band = fbm(vec2(p.x * 1.2 + n * 2.0 - t * 0.07, p.y * 3.0)); vec3 c = mix(a, b, smoothstep(0.25, 0.75, n)); c = mix(c, d, smoothstep(0.45, 0.85, band) * (1.0 - at.y * 0.4));',
  mesh: 'vec2 q = p + 0.35 * vec2(fbm(p + t * 0.08), fbm(p - t * 0.06)); float x = smoothstep(-0.7, 0.8, q.x + 0.3 * sin(t * 0.2)); float y = smoothstep(-0.5, 0.6, q.y + 0.3 * cos(t * 0.17)); vec3 c = mix(mix(a, b, x), d, y * 0.75);',
  waves: 'vec3 c = a; for (int i = 0; i < 5; i++) { float k = float(i); float line = p.y + 0.35 - k * 0.14 + 0.09 * sin(p.x * (2.0 + k * 0.6) + t * (0.4 + k * 0.12) + k) + 0.06 * fbm(p * 2.0 + k + t * 0.05); c = mix(c, mix(b, d, k / 4.0), smoothstep(0.02, -0.02, line) * 0.55); }',
  stars: 'vec3 c = mix(a, b, at.y * 0.6 + 0.2 * fbm(p * 1.5 + t * 0.02)); for (int i = 1; i <= 3; i++) { float k = float(i); vec2 g = p * (12.0 * k) + vec2(t * 0.15 * k, 0.0); vec2 cell = floor(g), f = fract(g) - 0.5; float r = hash(cell + k * 7.0); c += d * step(0.93, r) * smoothstep(0.12, 0.0, length(f)) * (0.6 + 0.4 * sin(t * 2.0 + r * 40.0)); }',
};

/**
 * A moving painted background behind an element's content: backdrop(hero, { style: 'aurora', 'mesh', 'waves' or 'stars',
 * colours: ['#05060f', '#3b2a8c', '#19c3b1'], speed: 1, grain: 0.04, follow: true }). Without WebGL, or with less motion,
 * the colours stand still.
 */
function backdrop(element, { style = 'aurora', colours = ['#05060f', '#2c2a7a', '#17b6a8'], speed = 1, grain = 0.035, follow = true, detail = 0.6 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true'); canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none';
  if (getComputedStyle(element).position === 'static') element.style.position = 'relative';
  element.style.isolation = 'isolate';
  element.style.backgroundImage = `linear-gradient(135deg, ${colours.join(', ')})`;
  const gl = canvas.getContext('webgl', { antialias: false, powerPreference: 'low-power' });
  if (!gl) return { live: false, dispose() { element.style.backgroundImage = ''; } };
  const source = `precision mediump float; uniform vec2 size, mouse; uniform float t; uniform vec3 a, b, d;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, w = 0.5; for (int i = 0; i < 4; i++) { s += w * noise(p); p = p * 2.03 + 11.7; w *= 0.5; } return s; }
void main() { vec2 at = gl_FragCoord.xy / size; vec2 p = (gl_FragCoord.xy - 0.5 * size) / size.y + mouse * 0.12; ${SHADES[style] || SHADES.aurora} c += (hash(gl_FragCoord.xy + fract(t)) - 0.5) * ${Number(grain).toFixed(3)}; gl_FragColor = vec4(c, 1.0); }`;
  const program = gl.createProgram();
  for (const [kind, code] of [[gl.VERTEX_SHADER, 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }'], [gl.FRAGMENT_SHADER, source]]) { const shader = gl.createShader(kind); gl.shaderSource(shader, code); gl.compileShader(shader); gl.attachShader(program, shader); }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return { live: false, dispose() { element.style.backgroundImage = ''; } };
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const place = gl.getAttribLocation(program, 'p'); gl.enableVertexAttribArray(place); gl.vertexAttribPointer(place, 2, gl.FLOAT, false, 0, 0);
  const u = Object.fromEntries(['size', 'mouse', 't', 'a', 'b', 'd'].map((n) => [n, gl.getUniformLocation(program, n)]));
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  ['a', 'b', 'd'].forEach((n, i) => gl.uniform3fv(u[n], rgb(colours[Math.min(i, colours.length - 1)])));
  element.prepend(canvas);
  let mx = 0, my = 0, tx = 0, ty = 0;
  const move = (e) => { const box = element.getBoundingClientRect(); tx = (e.clientX - box.left) / box.width - 0.5; ty = 0.5 - (e.clientY - box.top) / box.height; };
  if (follow) element.addEventListener('pointermove', move);
  const draw = (time) => {
    // Fewer points than the screen has: a soft picture costs a third and looks the same.
    const ratio = Math.min(1.5, devicePixelRatio || 1) * detail, w = Math.max(1, Math.round(element.clientWidth * ratio)), h = Math.max(1, Math.round(element.clientHeight * ratio));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    mx += (tx - mx) * 0.05; my += (ty - my) * 0.05;
    gl.uniform2f(u.size, w, h); gl.uniform2f(u.mouse, mx, my); gl.uniform1f(u.t, time * speed); gl.drawArrays(gl.TRIANGLES, 0, 3);
    return !calmSite();
  };
  const stop = whileSeen(element, draw);
  return { live: true, canvas, draw, dispose() { stop(); element.removeEventListener('pointermove', move); canvas.remove(); element.style.backgroundImage = ''; gl.getExtension('WEBGL_lose_context')?.loseContext(); } };
}

/** Buttons and links that lean toward a near pointer and spring back: magnetic('.btn', { pull: 0.35 }). Mouse only. */
function magnetic(target, { pull = 0.3 } = {}) {
  const offs = [];
  if (finePointer() && !calmSite()) for (const el of eachOf(target)) {
    const move = (e) => { const b = el.getBoundingClientRect(); el.style.transition = 'transform .12s ease-out'; el.style.transform = `translate(${(e.clientX - b.left - b.width / 2) * pull}px, ${(e.clientY - b.top - b.height / 2) * pull}px)`; };
    const leave = () => { el.style.transition = 'transform .5s cubic-bezier(.2,1.8,.4,1)'; el.style.transform = ''; };
    el.addEventListener('pointermove', move); el.addEventListener('pointerleave', leave);
    offs.push(() => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); el.style.transform = el.style.transition = ''; });
  }
  return { dispose() { offs.forEach((off) => off()); } };
}

/** Cards that turn toward the pointer with a moving shine: tilt('.card', { most: 10, shine: true }). Mouse only. */
function tilt(target, { most = 9, shine = true } = {}) {
  const offs = [];
  if (finePointer() && !calmSite()) for (const el of eachOf(target)) {
    const light = document.createElement('span'); light.setAttribute('aria-hidden', 'true'); light.style.cssText = 'position:absolute;inset:0;pointer-events:none;border-radius:inherit;opacity:0;transition:opacity .3s';
    if (shine) { if (getComputedStyle(el).position === 'static') el.style.position = 'relative'; el.append(light); }
    const move = (e) => { const b = el.getBoundingClientRect(), x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height; el.style.transition = 'transform .1s'; el.style.transform = `perspective(900px) rotateX(${(0.5 - y) * most}deg) rotateY(${(x - 0.5) * most}deg)`; light.style.opacity = '1'; light.style.background = `radial-gradient(circle at ${x * 100}% ${y * 100}%, rgba(255,255,255,.22), transparent 55%)`; };
    const leave = () => { el.style.transition = 'transform .6s ease'; el.style.transform = ''; light.style.opacity = '0'; };
    el.addEventListener('pointermove', move); el.addEventListener('pointerleave', leave);
    offs.push(() => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); el.style.transform = el.style.transition = ''; light.remove(); });
  }
  return { dispose() { offs.forEach((off) => off()); } };
}

/** Things that come in as they are reached: reveal('.shot', { from: 'up', 'left', 'zoom' or 'wipe', gap: 90 ms }). Without scripts they are simply there. */
function reveal(target, { from = 'up', gap = 90, time = 800 } = {}) {
  const list = eachOf(target);
  if (calmSite()) return { dispose() {} };
  const hidden = { up: { opacity: 0, transform: 'translateY(42px)' }, left: { opacity: 0, transform: 'translateX(-48px)' }, zoom: { opacity: 0, transform: 'scale(.9)' }, wipe: { clipPath: 'inset(0 100% 0 0)' } }[from] || { opacity: 0 };
  const shown = { up: { opacity: 1, transform: 'none' }, left: { opacity: 1, transform: 'none' }, zoom: { opacity: 1, transform: 'none' }, wipe: { clipPath: 'inset(0 0% 0 0)' } }[from] || { opacity: 1 };
  const clear = (el) => { for (const name of Object.keys(hidden)) el.style[name] = ''; };
  list.forEach((el) => Object.assign(el.style, hidden));
  let waiting = 0, last = 0;
  const watcher = new IntersectionObserver((found) => {
    for (const one of found) if (one.isIntersecting) {
      const el = one.target, now = performance.now(); waiting = now - last > 200 ? 0 : waiting + 1; last = now; watcher.unobserve(el);
      el.animate([hidden, shown], { duration: time, delay: waiting * gap, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' }); clear(el);
    }
  }, { threshold: 0.15 });
  list.forEach((el) => watcher.observe(el));
  return { dispose() { watcher.disconnect(); list.forEach(clear); } };
}

/** A line of logos or words that runs on without end: marquee(strip, { speed: 60 px a second, gap: 48 }). Stops under the pointer. */
function marquee(element, { speed = 50, gap = 48, back = false } = {}) {
  const track = document.createElement('div'), items = Array.from(element.childNodes);
  track.style.cssText = `display:flex;width:max-content;gap:${gap}px;align-items:center`;
  track.append(...items);
  const copies = items.map((n) => n.cloneNode(true));
  for (const copy of copies) if (copy.setAttribute) { copy.setAttribute('aria-hidden', 'true'); copy.inert = true; }
  track.append(...copies); element.append(track); element.style.overflow = 'hidden';
  let motion;
  if (!calmSite()) {
    const half = (track.scrollWidth + gap) / 2;
    motion = track.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-half}px)` }], { duration: (half / speed) * 1000, iterations: Infinity, direction: back ? 'reverse' : 'normal' });
  } else element.style.overflowX = 'auto';
  const pause = () => motion?.pause(), play = () => motion?.play();
  element.addEventListener('pointerenter', pause); element.addEventListener('pointerleave', play); element.addEventListener('focusin', pause); element.addEventListener('focusout', play);
  return { dispose() { motion?.cancel(); copies.forEach((c) => c.remove()); element.append(...items); track.remove(); element.removeEventListener('pointerenter', pause); element.removeEventListener('pointerleave', play); element.removeEventListener('focusin', pause); element.removeEventListener('focusout', play); } };
}

/** Numbers that count up when reached: count('[data-count]'), the number read from data-count or the text. The words around it stay. */
function count(target, { time = 1400 } = {}) {
  const offs = eachOf(target).map((el) => {
    const written = el.textContent, match = /-?[\d,]*\.?\d+/.exec(written), goal = Number(el.dataset?.count ?? match?.[0].replace(/,/g, ''));
    if (!match || !Number.isFinite(goal) || calmSite()) return () => {};
    const places = (match[0].split('.')[1] || '').length, grouped = match[0].includes(','), show = (v) => written.replace(match[0], v.toLocaleString('en-US', { minimumFractionDigits: places, maximumFractionDigits: places, useGrouping: grouped }));
    let id = 0, start = 0;
    const step = (now) => { start = start || now; const t = Math.min(1, (now - start) / time); el.textContent = t < 1 ? show(goal * (1 - (1 - t) ** 3)) : written; if (t < 1) id = requestAnimationFrame(step); };
    const watcher = new IntersectionObserver((found) => { if (found.some((one) => one.isIntersecting)) { watcher.disconnect(); id = requestAnimationFrame(step); } }, { threshold: 0.6 });
    watcher.observe(el);
    return () => { watcher.disconnect(); cancelAnimationFrame(id); el.textContent = written; };
  });
  return { dispose() { offs.forEach((off) => off()); } };
}

/**
 * A row that moves sideways as the page scrolls down: sideways(section, track). The section is made tall enough, its
 * content stays in view, and the track slides. With less motion it is an ordinary row that scrolls sideways.
 */
function sideways(section, track) {
  if (calmSite()) { track.style.overflowX = 'auto'; return { dispose() { track.style.overflowX = ''; } }; }
  const stick = track.parentElement;
  Object.assign(stick.style, { position: 'sticky', top: '0', height: '100vh', overflow: 'hidden', display: 'flex', alignItems: 'center' });
  Object.assign(track.style, { display: 'flex', width: 'max-content', willChange: 'transform' });
  let far = 0, frame = 0;
  const move = () => { frame = 0; const box = section.getBoundingClientRect(), t = far ? Math.min(1, Math.max(0, -box.top / far)) : 0; track.style.transform = `translate3d(${-t * far}px,0,0)`; };
  const size = () => { far = Math.max(0, track.scrollWidth - stick.clientWidth); section.style.height = `${far + innerHeight}px`; move(); };
  const soon = () => { if (!frame) frame = requestAnimationFrame(move); };
  // Keys: what is focused is brought into view by moving the page, not the row.
  const focus = (e) => { stick.scrollLeft = 0; const at = e.target.offsetLeft; if (far) scrollTo({ top: section.getBoundingClientRect().top + scrollY + Math.min(far, Math.max(0, at - stick.clientWidth / 3)) }); };
  const watch = new ResizeObserver(size); watch.observe(track);
  addEventListener('scroll', soon, { passive: true }); addEventListener('resize', size); track.addEventListener('focusin', focus); size();
  return { dispose() { watch.disconnect(); removeEventListener('scroll', soon); removeEventListener('resize', size); track.removeEventListener('focusin', focus); cancelAnimationFrame(frame); section.style.height = track.style.transform = ''; } };
}

/**
 * A cloud of points that forms words or a shape and scatters from the pointer: particleText(box, ['HELLO', 'WORLD'],
 * { colour: '#fff', every: 3 seconds, size: 2 }). The words are also in the element's label for those who cannot see them.
 */
function particleText(element, texts, { colour = '#ffffff', every = 3.2, size = 2.2, gap = 5, font = '800 1px system-ui, sans-serif' } = {}) {
  const list = [].concat(texts), canvas = document.createElement('canvas'), g = canvas.getContext('2d');
  canvas.setAttribute('aria-hidden', 'true'); canvas.style.cssText = 'display:block;width:100%;height:100%';
  element.setAttribute('role', 'img'); element.setAttribute('aria-label', list.join(', ')); element.append(canvas);
  let points = [], which = -1, wide = 0, high = 0, mx = -1e4, my = -1e4;
  const aim = (index) => {
    const off = document.createElement('canvas'); off.width = wide; off.height = high;
    const o = off.getContext('2d'); let px = Math.floor(high * 0.6);
    for (;;) { o.font = font.replace('1px', `${px}px`); if (px <= 12 || o.measureText(list[index]).width <= wide * 0.92) break; px = Math.floor(px * 0.9); }
    o.textAlign = 'center'; o.textBaseline = 'middle'; o.fillText(list[index], wide / 2, high / 2);
    const data = o.getImageData(0, 0, wide, high).data, goals = [], step = Math.max(gap, Math.ceil(Math.sqrt((wide * high) / 40000)));
    for (let y = 0; y < high; y += step) for (let x = 0; x < wide; x += step) if (data[(y * wide + x) * 4 + 3] > 128) goals.push([x, y]);
    while (points.length < goals.length) points.push({ x: Math.random() * wide, y: Math.random() * high, vx: 0, vy: 0 });
    points.length = goals.length;
    points.forEach((p, i) => { p.gx = goals[i][0]; p.gy = goals[i][1]; });
  };
  const resize = () => { wide = canvas.width = Math.max(1, element.clientWidth); high = canvas.height = Math.max(1, element.clientHeight); which = -1; };
  const move = (e) => { const b = canvas.getBoundingClientRect(); mx = e.clientX - b.left; my = e.clientY - b.top; };
  const away = () => { mx = my = -1e4; };
  const draw = (time) => {
    const now = Math.floor(time / every) % list.length;
    if (now !== which) { which = now; aim(now); if (calmSite()) points.forEach((p) => { p.x = p.gx; p.y = p.gy; }); }
    g.clearRect(0, 0, wide, high); g.fillStyle = colour;
    for (const p of points) {
      p.vx += (p.gx - p.x) * 0.02; p.vy += (p.gy - p.y) * 0.02;
      const dx = p.x - mx, dy = p.y - my, d2 = dx * dx + dy * dy;
      if (d2 < 4900) { const f = (1 - d2 / 4900) * 3, d = Math.sqrt(d2) || 1; p.vx += (dx / d) * f; p.vy += (dy / d) * f; }
      p.vx *= 0.86; p.vy *= 0.86; p.x += p.vx; p.y += p.vy; g.fillRect(p.x, p.y, size, size);
    }
    return !calmSite();
  };
  const watch = new ResizeObserver(resize); watch.observe(element); resize();
  element.addEventListener('pointermove', move); element.addEventListener('pointerleave', away);
  const stop = whileSeen(element, draw);
  return { draw, get points() { return points.length; }, dispose() { stop(); watch.disconnect(); element.removeEventListener('pointermove', move); element.removeEventListener('pointerleave', away); canvas.remove(); } };
}

/** Changes the page with a soft cross-over where the browser can: turnPage(() => { render the next view }, { style: 'fade', 'slide' or 'zoom' }). */
function turnPage(change, { style = 'fade', time = 420 } = {}) {
  if (!document.startViewTransition || calmSite()) { change(); return Promise.resolve(); }
  let sheet = document.getElementById('xroga-turn');
  if (!sheet) { sheet = document.createElement('style'); sheet.id = 'xroga-turn'; document.head.append(sheet); }
  const moves = { fade: ['', ''], slide: ['to { transform: translateX(-7%); opacity: 0 }', 'from { transform: translateX(7%); opacity: 0 }'], zoom: ['to { transform: scale(1.06); opacity: 0 }', 'from { transform: scale(.95); opacity: 0 }'] }[style] || ['', ''];
  sheet.textContent = `::view-transition-old(root),::view-transition-new(root){animation-duration:${time}ms}` + (moves[0] ? `@keyframes xroga-out{${moves[0]}}@keyframes xroga-in{${moves[1]}}::view-transition-old(root){animation-name:xroga-out}::view-transition-new(root){animation-name:xroga-in}` : '');
  return document.startViewTransition(change).finished;
}

/**
 * A finished feel for any app with screens (invoices, dashboards, shops, tools), in one call at start:
 * polish({ accent: '#2563eb', base: true }). Buttons answer the press, fields and rows light up, dialogs and cards come in
 * softly, and a number marked data-tick="total" glides to its new value even after the screen is drawn again. Anything
 * added later with data-enter comes in too. base also gives fields, buttons, tables and .card a clean look that the app's
 * own styles override. Nothing moves in print or for a person who asked for less motion.
 */
function polish({ accent = '#2563eb', base = true, enter = '.card, [data-enter], [data-reveal]', tick = 600 } = {}) {
  const sheet = document.createElement('style');
  sheet.textContent = `@layer xroga {
:where(button, [role=button], input, select, textarea, a) { transition: background-color .18s, border-color .18s, box-shadow .18s, color .18s, transform .12s; }
:where(button, [role=button]):not(:disabled):active { transform: scale(.97); }
:where(button, [role=button], input, select, textarea, a, [tabindex]):focus-visible { outline: 2px solid ${accent}; outline-offset: 2px; }
:where(tbody tr, [data-row]) { transition: background-color .15s; }
:where(tbody tr, [data-row]):hover { background: color-mix(in srgb, ${accent} 7%, transparent); }
:where(dialog[open]) { animation: xroga-pop .24s cubic-bezier(.2,.8,.2,1); }
:where([data-loading]) { color: transparent !important; border-radius: 6px; background: linear-gradient(90deg, rgba(128,128,128,.14) 30%, rgba(128,128,128,.28) 50%, rgba(128,128,128,.14) 70%) 0 0 / 300% 100%; animation: xroga-shine 1.3s linear infinite; }
${base ? `:where(input:not([type=checkbox], [type=radio], [type=range], [type=color], [type=file]), select, textarea) { padding: .55em .75em; border: 1px solid rgba(128,128,128,.35); border-radius: 8px; font: inherit; background: Field; color: FieldText; }
:where(button) { padding: .55em 1.1em; border: 1px solid rgba(128,128,128,.35); border-radius: 8px; font: inherit; font-weight: 600; cursor: pointer; }
:where(button[type=submit], button.primary) { background: ${accent}; border-color: ${accent}; color: #fff; }
:where(button:disabled) { opacity: .55; cursor: default; }
:where(table) { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; }
:where(th) { text-align: left; font-size: .78em; letter-spacing: .06em; text-transform: uppercase; opacity: .7; }
:where(th, td) { padding: .6em .75em; border-bottom: 1px solid rgba(128,128,128,.22); }
:where(.card) { padding: 1.25rem; border: 1px solid rgba(128,128,128,.18); border-radius: 14px; box-shadow: 0 1px 2px rgba(0,0,0,.06), 0 8px 24px rgba(0,0,0,.06); }` : ''}
@keyframes xroga-pop { from { opacity: 0; transform: translateY(10px) scale(.98); } }
@keyframes xroga-shine { to { background-position: -300% 0; } }
@media print { :where(*) { animation: none !important; transition: none !important; } }
@media (prefers-reduced-motion: reduce) { :where(*) { animation: none !important; transition: none !important; } }
}`;
  document.head.prepend(sheet);
  const still = calmSite(), last = new Map(), running = new Map(), shown = new WeakSet();
  const number = (text) => /-?\d[\d,]*(\.\d+)?/.exec(text || '');
  const glide = (el) => {
    const key = el.dataset.tick || el.id, text = el.textContent, mine = running.get(el);
    if (mine && mine.wrote === text) return;
    const match = number(text); if (!key || !match) return;
    const goal = Number(match[0].replace(/,/g, '')), from = last.get(key);
    last.set(key, goal);
    if (mine) cancelAnimationFrame(mine.id);
    running.delete(el);
    if (still || from === undefined || from === goal) return;
    const places = (match[1] || '.').length - 1, grouped = match[0].includes(','), state = { id: 0, wrote: '' };
    let start = 0;
    const step = (now) => {
      start = start || now; const t = Math.min(1, (now - start) / tick), value = from + (goal - from) * (1 - (1 - t) ** 3);
      // The last picture is the app's own words, to the letter.
      state.wrote = t < 1 ? text.replace(match[0], value.toLocaleString('en-US', { minimumFractionDigits: places, maximumFractionDigits: places, useGrouping: grouped })) : text;
      el.textContent = state.wrote;
      if (t < 1) state.id = requestAnimationFrame(step); else running.delete(el);
    };
    running.set(el, state); state.id = requestAnimationFrame(step);
  };
  const come = (list) => list.forEach((el, i) => {
    if (shown.has(el) || still || !el.animate) return;
    shown.add(el); el.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: Math.min(i, 8) * 55, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' });
  });
  const within = (node, selector) => [...(node.matches?.(selector) ? [node] : []), ...(node.querySelectorAll?.(selector) || [])];
  come(within(document.body, enter)); within(document.body, '[data-tick]').forEach(glide);
  // A screen drawn again must not flash: only what is marked data-enter comes in a second time.
  const watch = new MutationObserver((changes) => {
    const fresh = [], ticks = new Set();
    for (const change of changes) {
      const host = change.target.nodeType === 1 ? change.target : change.target.parentElement, near = host?.closest('[data-tick]');
      if (near) ticks.add(near);
      for (const node of change.addedNodes) if (node.nodeType === 1) { fresh.push(...within(node, '[data-enter]')); within(node, '[data-tick]').forEach((el) => ticks.add(el)); }
    }
    come(fresh); ticks.forEach(glide);
  });
  watch.observe(document.body, { childList: true, subtree: true, characterData: true });
  return { dispose() { watch.disconnect(); running.forEach((state) => cancelAnimationFrame(state.id)); sheet.remove(); } };
}
window.xrogaSite = { polish, backdrop, count, magnetic, marquee, particleText, reveal, sideways, tilt, turnPage };
})();
