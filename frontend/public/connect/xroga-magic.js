(() => {
// Written by Xroga. It is part of this app and needs nothing from Xroga to run.
/**
 * Effects rewritten in plain JavaScript from the source of Magic UI (MIT License, Copyright (c) Magic UI,
 * https://github.com/magicuidesign/magicui), so any page uses them without React or a build. The dotted globe and the
 * warp grid are Xroga's own drawings of the same ideas. Each takes an element, gives dispose(), and stays still for a
 * person who asked for less motion.
 */

const stillMagic = () => Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
const pick = (target) => (typeof target === 'string' ? document.querySelector(target) : target);
const hold = (el) => { if (getComputedStyle(el).position === 'static') el.style.position = 'relative'; };
const frames = (draw) => {
  let id = 0, on = true;
  const step = (now) => { if (!on) return; draw(now / 1000); if (!stillMagic()) id = requestAnimationFrame(step); };
  id = requestAnimationFrame(step);
  return () => { on = false; cancelAnimationFrame(id); };
};
const layer = (el, tag = 'div', css = '') => { const node = document.createElement(tag); node.setAttribute('aria-hidden', 'true'); node.style.cssText = `position:absolute;inset:0;pointer-events:none;overflow:hidden;${css}`; hold(el); el.prepend(node); return node; };

/** One word melting into the next: morphText('#word', ['Design', 'Build', 'Ship'], { morph: 1.5, rest: 0.5 }). */
function morphText(target, words, { morph = 1.5, rest = 0.5 } = {}) {
  const el = pick(target), was = el.innerHTML, a = document.createElement('span'), b = document.createElement('span'), goo = `xroga-goo-${Math.random().toString(36).slice(2, 7)}`;
  el.textContent = ''; el.setAttribute('aria-label', words.join(', '));
  const box = document.createElement('span'); box.style.cssText = `display:inline-grid;filter:url(#${goo}) blur(.6px)`;
  for (const s of [a, b]) { s.setAttribute('aria-hidden', 'true'); s.style.cssText = 'grid-area:1/1;text-align:center'; box.append(s); }
  el.insertAdjacentHTML('beforeend', `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="${goo}"><feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 255 -140"/></filter></svg>`);
  el.append(box);
  const show = (s, text, part) => { s.textContent = text; s.style.filter = `blur(${Math.min(8 / Math.max(part, 0.01) - 8, 100)}px)`; s.style.opacity = String(part ** 0.4); };
  let start = 0;
  a.textContent = words[0];
  const stop = stillMagic() ? () => {} : frames((now) => {
    start = start || now;
    const whole = rest + morph, t = now - start, i = Math.floor(t / whole), part = Math.max(0, Math.min(1, ((t % whole) - rest) / morph));
    show(a, words[i % words.length], 1 - part); show(b, words[(i + 1) % words.length], part);
  });
  return { dispose() { stop(); el.innerHTML = was; el.removeAttribute('aria-label'); } };
}

/** Letters that shuffle into place when the words come into view or are pointed at: scramble('h2'). */
function scramble(target, { seconds = 0.8, letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' } = {}) {
  const el = pick(target), text = el.textContent; let stop = () => {};
  el.setAttribute('aria-label', text);
  const run = () => {
    if (stillMagic()) return; stop(); let start = 0;
    stop = frames((now) => {
      start = start || now; const t = Math.min(1, (now - start) / seconds);
      el.textContent = [...text].map((c, i) => (c === ' ' || i < t * text.length ? c : letters[Math.floor(Math.random() * letters.length)])).join('');
      if (t >= 1) stop();
    });
  };
  const watch = new IntersectionObserver((seen) => { if (seen[0].isIntersecting) run(); }); watch.observe(el);
  el.addEventListener('pointerenter', run);
  return { run, dispose() { stop(); watch.disconnect(); el.removeEventListener('pointerenter', run); el.textContent = text; el.removeAttribute('aria-label'); } };
}

/** Falling streaks behind content: meteors(header, { many: 20, angle: 215, colour }). */
function meteors(target, { many = 18, angle = 215, colour = '#9aa4b8' } = {}) {
  const box = layer(pick(target), 'div', 'z-index:0');
  for (let i = 0; i < many; i += 1) {
    const dot = document.createElement('span'), tail = document.createElement('span');
    dot.style.cssText = `position:absolute;top:-5%;left:${Math.random() * 100}%;width:2px;height:2px;border-radius:50%;background:${colour}`;
    tail.style.cssText = `position:absolute;top:0;left:0;width:60px;height:1px;background:linear-gradient(90deg,${colour},transparent)`;
    dot.append(tail); box.append(dot);
    if (!stillMagic()) dot.animate([{ transform: `rotate(${-angle}deg) translateX(0)`, opacity: 1 }, { opacity: 1, offset: 0.7 }, { transform: `rotate(${-angle}deg) translateX(-700px)`, opacity: 0 }], { duration: 2000 + Math.random() * 8000, delay: Math.random() * 3000, iterations: Infinity });
    else dot.remove();
  }
  return { dispose() { box.remove(); } };
}

/** Things circling a centre on drawn rings: orbit(box, ['.a', '.b'], { radius: 140, seconds: 20, reverse, ring: true }). */
function orbit(target, items, { radius = 140, seconds = 20, reverse = false, ring = true } = {}) {
  const box = pick(target), list = items.map(pick); hold(box);
  const path = ring ? layer(box, 'div', `inset:auto;left:50%;top:50%;width:${radius * 2}px;height:${radius * 2}px;margin:-${radius}px 0 0 -${radius}px;border-radius:50%;border:1px solid rgba(128,128,128,.25)`) : null;
  const was = list.map((el) => el.getAttribute('style'));
  list.forEach((el) => { el.style.position = 'absolute'; el.style.left = '50%'; el.style.top = '50%'; el.style.margin = '0'; });
  const stop = frames((now) => list.forEach((el, i) => {
    const a = (i / list.length) * Math.PI * 2 + (stillMagic() ? 0 : (now / seconds) * Math.PI * 2 * (reverse ? -1 : 1));
    el.style.transform = `translate(-50%,-50%) translate(${Math.sin(a) * radius}px, ${-Math.cos(a) * radius}px)`;
  }));
  return { dispose() { stop(); path?.remove(); list.forEach((el, i) => { if (was[i] === null) el.removeAttribute('style'); else el.setAttribute('style', was[i]); }); } };
}

/** A magnifying glass that follows the pointer over a picture or anything else: lens('.photo', { zoom: 1.6, size: 170 }). */
function lens(target, { zoom = 1.6, size = 170 } = {}) {
  const el = pick(target); let glass = null;
  const off = () => { glass?.remove(); glass = null; };
  const move = (e) => {
    const b = el.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    if (!glass) {
      const copy = document.createElement('div'); copy.style.cssText = 'position:absolute;inset:0'; copy.append(...[...el.children].filter((c) => c !== glass).map((c) => c.cloneNode(true)));
      glass = layer(el, 'div', 'z-index:5'); el.append(glass); glass.append(copy); el.style.overflow = 'hidden';
    }
    glass.style.clipPath = `circle(${size / 2}px at ${x}px ${y}px)`;
    Object.assign(glass.firstChild.style, { transformOrigin: `${x}px ${y}px`, transform: `scale(${zoom})` });
  };
  el.addEventListener('pointermove', move); el.addEventListener('pointerleave', off);
  return { dispose() { off(); el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', off); } };
}

/* Points spread evenly over a ball, turned and laid flat: what the globe and the cloud of names are both drawn from. */
const ball = (many) => Array.from({ length: many }, (_, i) => { const y = 1 - (i + 0.5) * (2 / many), r = Math.sqrt(1 - y * y), a = i * Math.PI * (3 - Math.sqrt(5)); return [Math.cos(a) * r, y, Math.sin(a) * r]; });
const spun = ([x, y, z], turn, tilt) => { const cx = x * Math.cos(turn) + z * Math.sin(turn), cz = z * Math.cos(turn) - x * Math.sin(turn); return [cx, y * Math.cos(tilt) - cz * Math.sin(tilt), y * Math.sin(tilt) + cz * Math.cos(tilt)]; };
function spinner(el, draw) {
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d');
  canvas.style.cssText = 'width:100%;height:100%;display:block;cursor:grab;touch-action:pan-y'; el.append(canvas);
  let turn = 0, from = null, speed = 0.004;
  const down = (e) => { from = e.clientX; canvas.setPointerCapture(e.pointerId); }, up = () => { from = null; };
  const move = (e) => { if (from !== null) { speed = (e.clientX - from) * 0.002; turn += speed; from = e.clientX; } };
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointermove', move);
  const stop = frames((now) => {
    const ratio = Math.min(2, globalThis.devicePixelRatio || 1), w = (canvas.width = Math.max(1, el.clientWidth * ratio)), h = (canvas.height = Math.max(1, el.clientHeight * ratio));
    if (from === null && !stillMagic()) { speed += (0.004 - speed) * 0.02; turn += speed; }
    g.clearRect(0, 0, w, h); draw(g, turn, w / 2, h / 2, Math.min(w, h) * 0.42, ratio, now);
  });
  return { canvas, dispose() { stop(); canvas.remove(); } };
}

/** A turning globe of dots with places marked: globe(box, { markers: [{ lat: 24.86, lon: 67.0, name }], colour, mark }). */
function globe(target, { markers = [], colour = '150,170,210', mark = '#ff7a45' } = {}) {
  const dots = ball(1400);
  return spinner(pick(target), (g, turn, cx, cy, r, ratio) => {
    for (const p of dots) { const [x, y, z] = spun(p, turn, 0.3); g.fillStyle = `rgba(${colour},${z > 0 ? 0.25 + z * 0.65 : 0.08})`; g.fillRect(cx + x * r, cy - y * r, 1.6 * ratio, 1.6 * ratio); }
    for (const m of markers) {
      const lat = (m.lat * Math.PI) / 180, lon = (m.lon * Math.PI) / 180;
      const [x, y, z] = spun([Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)], turn, 0.3);
      if (z <= 0) continue;
      g.fillStyle = mark; g.beginPath(); g.arc(cx + x * r, cy - y * r, 3.5 * ratio, 0, 7); g.fill();
      if (m.name) { g.fillStyle = `rgb(${colour})`; g.font = `${12 * ratio}px system-ui`; g.fillText(m.name, cx + x * r + 7 * ratio, cy - y * r + 4 * ratio); }
    }
  });
}

/** Names or pictures turning on a ball: cloud(box, ['React', 'Python', { src: 'logo.png' }], { colour }). */
function cloud(target, items, { colour = '#d9e0ee' } = {}) {
  const spots = ball(items.length), pictures = items.map((item) => (item?.src ? Object.assign(new Image(), { src: item.src }) : null));
  const el = pick(target); el.setAttribute('aria-label', items.filter((i) => typeof i === 'string').join(', '));
  return spinner(el, (g, turn, cx, cy, r, ratio) => {
    spots.map((p, i) => [spun(p, turn, -0.25), i]).sort((a, b) => a[0][2] - b[0][2]).forEach(([[x, y, z], i]) => {
      const near = (z + 2) / 3; g.globalAlpha = 0.3 + 0.7 * ((z + 1) / 2);
      if (pictures[i]) { const s = 36 * ratio * near; if (pictures[i].complete) g.drawImage(pictures[i], cx + x * r - s / 2, cy - y * r - s / 2, s, s); }
      else { g.fillStyle = colour; g.font = `600 ${17 * ratio * near}px system-ui`; g.textAlign = 'center'; g.fillText(items[i], cx + x * r, cy - y * r); }
    });
    g.globalAlpha = 1;
  });
}

/** A grid running to the horizon with light beams travelling along it: warpGrid(section, { colour, beam }). */
function warpGrid(target, { colour = 'rgba(128,140,170,.35)', beam = '#7c9cff', cell = 56 } = {}) {
  const box = layer(pick(target), 'div', 'z-index:0;perspective:220px');
  for (const [edge, turn] of [['top', 'rotateX(-78deg)'], ['bottom', 'rotateX(78deg)']]) {
    const plane = document.createElement('div');
    plane.style.cssText = `position:absolute;${edge}:0;left:-50%;width:200%;height:60%;transform-origin:50% ${edge === 'top' ? '0' : '100%'};transform:${turn};background-image:linear-gradient(${colour} 1px,transparent 1px),linear-gradient(90deg,${colour} 1px,transparent 1px);background-size:${cell}px ${cell}px`;
    for (let i = 0; i < 4; i += 1) {
      const light = document.createElement('span');
      light.style.cssText = `position:absolute;left:${(6 + i * 7 + Math.floor(Math.random() * 4)) * cell}px;top:0;width:2px;height:120px;background:linear-gradient(transparent,${beam},transparent)`;
      plane.append(light);
      if (!stillMagic()) light.animate([{ transform: 'translateY(400px)' }, { transform: 'translateY(-140px)' }], { duration: 2600 + Math.random() * 2600, delay: Math.random() * 2000, iterations: Infinity });
    }
    box.append(plane);
  }
  return { dispose() { box.remove(); } };
}
window.xrogaMagic = { cloud, globe, lens, meteors, morphText, orbit, scramble, warpGrid };
})();
