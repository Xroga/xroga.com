(() => {
// Written by Xroga. It is part of this app and needs nothing from Xroga to run.
/**
 * Moving parts of an interface: Xroga's own code, plain JavaScript, no download. Liquid shapes, lit cards, working tabs,
 * a scroll that tells a story. Each takes an element and gives dispose(), keeps words readable and controls usable, and
 * stays still for a person who asked for less motion.
 */

const stillPlease = () => Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
const listOf = (target) => (typeof target === 'string' ? Array.from(document.querySelectorAll(target)) : target?.length !== undefined ? Array.from(target) : target ? [target] : []);
const oneOf = (target) => listOf(target)[0];
function styleOnce(id, css) {
  if (!document.getElementById(id)) { const sheet = document.createElement('style'); sheet.id = id; sheet.textContent = css; document.head.append(sheet); }
}
const placed = (el) => { if (getComputedStyle(el).position === 'static') el.style.position = 'relative'; };
const done = (offs) => ({ dispose() { offs.splice(0).forEach((off) => off()); } });

/** Soft shapes that flow and merge behind content: liquid(element, { colours, count: 5, speed: 1, follow: true }). One shape comes to the pointer. */
function liquid(element, { colours = ['#7c5cff', '#19c3b1', '#ff6b8a'], count = 5, speed = 1, follow = true, opacity = 0.75 } = {}) {
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d'), probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = colours.map((c) => { probe.fillStyle = c; probe.fillRect(0, 0, 1, 1); return probe.getImageData(0, 0, 1, 1).data.slice(0, 3); });
  canvas.setAttribute('aria-hidden', 'true'); canvas.style.cssText = `position:absolute;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none;opacity:${opacity}`;
  placed(element); element.style.isolation = 'isolate'; element.prepend(canvas);
  const drops = Array.from({ length: count }, (_, i) => ({ a: i * 2.4, b: i * 1.7, r: 0.15 + (i % 3) * 0.045, c: rgb[i % rgb.length], x: 0, y: 0, s: 0 }));
  let mx = -1, my = -1, id = 0, seen = true, image = null;
  const move = (e) => { const b = element.getBoundingClientRect(); mx = (e.clientX - b.left) / b.width; my = (e.clientY - b.top) / b.height; };
  if (follow) element.addEventListener('pointermove', move);
  const draw = (now = 0) => {
    const w = Math.max(1, Math.round(element.clientWidth / 5)), h = Math.max(1, Math.round(element.clientHeight / 5)), t = (now / 1000) * speed, unit = Math.min(w, h);
    if (!image || canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; image = g.createImageData(w, h); }
    drops.forEach((d, i) => {
      d.x = w * (0.5 + 0.36 * Math.sin(t * 0.21 + d.a) * Math.cos(t * 0.13 + d.b)); d.y = h * (0.5 + 0.34 * Math.cos(t * 0.17 + d.b));
      if (i === 0 && mx >= 0) { d.x = w * mx; d.y = h * my; }
      d.s = (unit * d.r * (1 + 0.12 * Math.sin(t + d.a))) ** 2;
    });
    // Each shape pulls with its size over distance: where the pulls add up to one there is liquid, so shapes join smoothly.
    const data = image.data;
    for (let y = 0, i = 0; y < h; y += 1) for (let x = 0; x < w; x += 1, i += 4) {
      let field = 0, red = 0, green = 0, blue = 0, total = 0;
      for (const d of drops) { const pull = d.s / ((x - d.x) ** 2 + (y - d.y) ** 2 + 1), mix = pull * pull; field += pull; total += mix; red += d.c[0] * mix; green += d.c[1] * mix; blue += d.c[2] * mix; }
      data[i] = red / total; data[i + 1] = green / total; data[i + 2] = blue / total;
      data[i + 3] = Math.min(1, Math.max(0, (field - 0.82) * 3.2)) * 255;
    }
    g.putImageData(image, 0, 0);
    if (now) id = 0;
    if (seen && !stillPlease() && !id) id = requestAnimationFrame(draw);
  };
  const watch = new IntersectionObserver((found) => { seen = found.some((one) => one.isIntersecting); if (seen && !id) draw(performance.now()); });
  watch.observe(element); draw();
  return { canvas, draw, dispose() { seen = false; cancelAnimationFrame(id); watch.disconnect(); element.removeEventListener('pointermove', move); canvas.remove(); } };
}

/** A water ring where a thing is pressed: ripple('button, .card'). */
function ripple(target, { colour = 'currentColor' } = {}) {
  const offs = listOf(target).map((el) => {
    placed(el); el.style.overflow = 'hidden';
    const press = (e) => {
      if (stillPlease()) return;
      const b = el.getBoundingClientRect(), size = Math.max(b.width, b.height) * 2.2, dot = document.createElement('span');
      dot.setAttribute('aria-hidden', 'true'); dot.style.cssText = `position:absolute;pointer-events:none;border-radius:50%;background:${colour};width:${size}px;height:${size}px;left:${(e.clientX || b.left + b.width / 2) - b.left - size / 2}px;top:${(e.clientY || b.top + b.height / 2) - b.top - size / 2}px`;
      el.append(dot); dot.animate([{ transform: 'scale(0)', opacity: 0.35 }, { transform: 'scale(1)', opacity: 0 }], { duration: 650, easing: 'ease-out' }).onfinish = () => dot.remove();
    };
    el.addEventListener('pointerdown', press);
    return () => el.removeEventListener('pointerdown', press);
  });
  return done(offs);
}

/** Cards lit where the pointer is, with their neighbours' edges catching the light: spotlight('.card', { colour }). */
function spotlight(target, { colour = 'rgba(140,120,255,.28)' } = {}) {
  styleOnce('xroga-spot', '.xroga-spot{background-image:radial-gradient(420px circle at var(--mx,-999px) var(--my,-999px),var(--spot),transparent 45%)!important}');
  const list = listOf(target);
  const move = (e) => { for (const el of list) { const b = el.getBoundingClientRect(); el.style.setProperty('--mx', `${e.clientX - b.left}px`); el.style.setProperty('--my', `${e.clientY - b.top}px`); } };
  list.forEach((el) => { el.classList.add('xroga-spot'); el.style.setProperty('--spot', colour); });
  addEventListener('pointermove', move, { passive: true });
  return done([() => { removeEventListener('pointermove', move); list.forEach((el) => el.classList.remove('xroga-spot')); }]);
}

/** A light that travels round an edge: borderBeam('.plan', { colour, seconds: 6 }). */
function borderBeam(target, { colour = '#8b7bff', seconds = 6, width = 2 } = {}) {
  styleOnce('xroga-beam', `@property --xbeam{syntax:'<angle>';inherits:false;initial-value:0deg}.xroga-beam::after{content:'';position:absolute;inset:0;border-radius:inherit;padding:var(--bw);background:conic-gradient(from var(--xbeam),transparent 0 72%,var(--bc) 88%,transparent);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;animation:xroga-beam var(--bt) linear infinite;pointer-events:none}@keyframes xroga-beam{to{--xbeam:360deg}}@media (prefers-reduced-motion:reduce){.xroga-beam::after{animation:none}}`);
  const list = listOf(target);
  list.forEach((el) => { placed(el); el.style.setProperty('--bc', colour); el.style.setProperty('--bt', `${seconds}s`); el.style.setProperty('--bw', `${width}px`); el.classList.add('xroga-beam'); });
  return done([() => list.forEach((el) => el.classList.remove('xroga-beam'))]);
}

/** A sheen that passes over words or a button: shine('h1', { colour: '#fff', base: '#9aa', seconds: 3 }). Text stays real text. */
function shine(target, { base = 'currentColor', colour = '#ffffff', seconds = 3.5 } = {}) {
  styleOnce('xroga-shine-words', '@keyframes xroga-words{from{background-position:200% 0}to{background-position:-100% 0}}@media (prefers-reduced-motion:reduce){.xroga-words{animation:none!important}}');
  const offs = listOf(target).map((el) => {
    const was = el.getAttribute('style'), own = base === 'currentColor' ? getComputedStyle(el).color : base;
    el.classList.add('xroga-words'); Object.assign(el.style, { backgroundImage: `linear-gradient(100deg, ${own} 40%, ${colour} 50%, ${own} 60%)`, backgroundSize: '300% 100%', webkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent', animation: `xroga-words ${seconds}s linear infinite` });
    return () => { el.classList.remove('xroga-words'); if (was === null) el.removeAttribute('style'); else el.setAttribute('style', was); };
  });
  return done(offs);
}

/**
 * Tabs that work: tabs(nav, { onChange(name), address: true }). Markup: nav holds buttons with data-tab="name"; panels
 * are elements with data-panel="name". A line slides to the chosen one, arrow keys move, the address keeps it, and the
 * panel comes in. Gives { show(name), current }.
 */
function tabs(nav, { onChange, address = true, root = document, colour = 'currentColor' } = {}) {
  const bar = oneOf(nav), buttons = Array.from(bar.querySelectorAll('[data-tab]')), line = document.createElement('span');
  const panels = Array.from(root.querySelectorAll('[data-panel]'));
  bar.setAttribute('role', 'tablist'); placed(bar); line.setAttribute('aria-hidden', 'true');
  line.style.cssText = `position:absolute;bottom:0;left:0;height:2px;background:${colour};transition:${stillPlease() ? 'none' : 'transform .3s cubic-bezier(.3,.8,.2,1),width .3s'}`;
  bar.append(line);
  const me = { current: '', show(name, from = 'code') {
    const at = buttons.find((b) => b.dataset.tab === name) || buttons[0]; if (!at) return;
    const changed = me.current !== at.dataset.tab; me.current = at.dataset.tab;
    for (const b of buttons) { const on = b === at; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }
    for (const p of panels) {
      const on = p.dataset.panel === me.current; p.setAttribute('role', 'tabpanel'); p.hidden = !on;
      if (on && changed && from !== 'start' && !stillPlease()) p.animate?.([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.7,.2,1)' });
    }
    line.style.width = `${at.offsetWidth}px`; line.style.transform = `translateX(${at.offsetLeft}px)`;
    if (address && from !== 'start' && from !== 'address') history.pushState(null, '', `#${me.current}`);
    if (changed) onChange?.(me.current);
  } };
  const click = (e) => { const b = e.target.closest('[data-tab]'); if (b) { e.preventDefault(); me.show(b.dataset.tab, 'press'); } };
  const keys = (e) => { const i = buttons.indexOf(document.activeElement), step = { ArrowRight: 1, ArrowLeft: -1, Home: -i, End: buttons.length - 1 - i }[e.key]; if (i < 0 || step === undefined) return; e.preventDefault(); const next = buttons[(i + step + buttons.length) % buttons.length]; next.focus(); me.show(next.dataset.tab, 'press'); };
  const back = () => me.show(location.hash.slice(1), 'address'), size = () => me.show(me.current, 'start');
  bar.addEventListener('click', click); bar.addEventListener('keydown', keys); addEventListener('resize', size);
  if (address) addEventListener('popstate', back);
  me.show((address && location.hash.slice(1)) || buttons.find((b) => b.getAttribute('aria-selected') === 'true')?.dataset.tab || buttons[0]?.dataset.tab, 'start');
  me.dispose = () => { bar.removeEventListener('click', click); bar.removeEventListener('keydown', keys); removeEventListener('resize', size); removeEventListener('popstate', back); line.remove(); panels.forEach((p) => { p.hidden = false; }); };
  return me;
}

/** A dock whose items grow toward the pointer: dock(bar, { grow: 0.6 }). */
function dock(target, { grow = 0.55, reach = 110 } = {}) {
  const bar = oneOf(target), items = Array.from(bar.children);
  const set = (x) => items.forEach((el) => { const b = el.getBoundingClientRect(), near = x === null || stillPlease() ? 0 : Math.max(0, 1 - Math.abs(x - b.left - b.width / 2) / reach); el.style.transition = 'transform .12s'; el.style.transformOrigin = 'bottom'; el.style.transform = near ? `scale(${1 + grow * near * near})` : ''; });
  const move = (e) => set(e.clientX), leave = () => set(null);
  bar.addEventListener('pointermove', move); bar.addEventListener('pointerleave', leave);
  return done([() => { bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerleave', leave); set(null); }]);
}

/** Lines that connect two things with a light running along them, for how-it-works pictures: connect(box, [[a, b]], { colour }). */
function connect(target, pairs, { colour = '#8b7bff', seconds = 2.4, curve = 0.25 } = {}) {
  const box = oneOf(target), NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  placed(box); svg.setAttribute('aria-hidden', 'true'); svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible';
  box.prepend(svg);
  const draw = () => {
    svg.textContent = '';
    const home = box.getBoundingClientRect();
    for (const [from, to] of pairs) {
      const a = oneOf(from)?.getBoundingClientRect(), b = oneOf(to)?.getBoundingClientRect(); if (!a || !b) continue;
      const x1 = a.left + a.width / 2 - home.left, y1 = a.top + a.height / 2 - home.top, x2 = b.left + b.width / 2 - home.left, y2 = b.top + b.height / 2 - home.top;
      const d = `M${x1} ${y1} Q ${(x1 + x2) / 2} ${(y1 + y2) / 2 - Math.abs(x2 - x1) * curve} ${x2} ${y2}`;
      for (const [width, alpha, dash] of [[1.5, 0.25, ''], [2.5, 1, '18 82']]) {
        const path = document.createElementNS(NS, 'path'); path.setAttribute('d', d); path.setAttribute('fill', 'none'); path.setAttribute('stroke', colour); path.setAttribute('stroke-width', width); path.setAttribute('stroke-opacity', alpha); path.setAttribute('stroke-linecap', 'round');
        svg.append(path);
        if (dash) { path.setAttribute('pathLength', '100'); path.setAttribute('stroke-dasharray', dash); if (!stillPlease()) path.animate([{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }], { duration: seconds * 1000, iterations: Infinity }); }
      }
    }
  };
  const watch = new ResizeObserver(draw); watch.observe(box); draw();
  return { draw, dispose() { watch.disconnect(); svg.remove(); } };
}

/** A burst of paper pieces, for something won or finished: confetti({ x: 0.5, y: 0.6, many: 140 }). */
function confetti({ x = 0.5, y = 0.6, many = 130, colours = ['#ff5c7a', '#ffd166', '#4ecdc4', '#7c5cff', '#ffffff'] } = {}) {
  if (stillPlease()) return { dispose() {} };
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d');
  canvas.setAttribute('aria-hidden', 'true'); canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483646';
  canvas.width = innerWidth; canvas.height = innerHeight; document.body.append(canvas);
  const bits = Array.from({ length: many }, (_, i) => { const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, v = 7 + Math.random() * 11; return { x: x * innerWidth, y: y * innerHeight, vx: Math.cos(a) * v, vy: Math.sin(a) * v, turn: Math.random() * 7, spin: (Math.random() - 0.5) * 0.5, c: colours[i % colours.length] }; });
  let id = 0, age = 0;
  const step = () => {
    g.clearRect(0, 0, canvas.width, canvas.height); age += 1;
    for (const b of bits) { b.vx *= 0.985; b.vy = b.vy * 0.985 + 0.28; b.x += b.vx; b.y += b.vy; b.turn += b.spin; g.save(); g.translate(b.x, b.y); g.rotate(b.turn); g.fillStyle = b.c; g.globalAlpha = Math.max(0, 1 - age / 170); g.fillRect(-4, -2.5, 8, 5 * Math.abs(Math.cos(b.turn * 1.7)) + 1); g.restore(); }
    if (age < 170) id = requestAnimationFrame(step); else canvas.remove();
  };
  id = requestAnimationFrame(step);
  return done([() => { cancelAnimationFrame(id); canvas.remove(); }]);
}

/**
 * A story told by scrolling: scrollStory(section, (progress, step, inStep) => ..., { steps: 4, long: 4 }). The section's
 * first child stays on screen while the page scrolls through long screen heights; progress goes 0 to 1. With a three.js
 * film, draw movie.seek(progress * movie.long) and it plays forwards and back under the finger.
 */
function scrollStory(target, draw, { steps = 1, long = Math.max(2, steps), smooth = 0.12 } = {}) {
  const section = oneOf(target), stage = section.firstElementChild;
  const was = { section: section.getAttribute('style'), stage: stage.getAttribute('style') };
  section.style.height = `${long * 100}vh`; Object.assign(stage.style, { position: 'sticky', top: '0', height: '100vh', overflow: 'hidden' });
  let at = -1, id = 0;
  const want = () => { const b = section.getBoundingClientRect(), far = b.height - innerHeight; return far > 0 ? Math.min(1, Math.max(0, -b.top / far)) : 0; };
  const step = () => {
    const goal = want();
    at = at < 0 || stillPlease() ? goal : at + (goal - at) * smooth;
    if (Math.abs(goal - at) < 0.0005) at = goal;
    const n = Math.min(steps - 1, Math.floor(at * steps));
    draw(at, n, Math.min(1, at * steps - n));
    id = at === goal ? 0 : requestAnimationFrame(step);
  };
  const soon = () => { if (!id) id = requestAnimationFrame(step); };
  addEventListener('scroll', soon, { passive: true }); addEventListener('resize', soon); step();
  return done([() => { removeEventListener('scroll', soon); removeEventListener('resize', soon); cancelAnimationFrame(id); for (const [el, style] of [[section, was.section], [stage, was.stage]]) { if (style === null) el.removeAttribute('style'); else el.setAttribute('style', style); } }]);
}
window.xrogaParts = { borderBeam, confetti, connect, dock, liquid, ripple, scrollStory, shine, spotlight, tabs };
})();
