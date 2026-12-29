/**
 * The film graphics at work on an ordinary page: a chart that grows into place when it is first seen and a figure that
 * counts up, in the page's own colour and typeface. On paper, and for people who ask for less movement, both stand
 * finished at once. Xroga's own code.
 */
import { drawGraphics, sayNumber } from './graphics.js';

const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Runs `frame(seconds)` from the moment the element is first seen until `long` seconds have passed. */
function whenSeen(element, long, frame) {
  let id = 0, done = false;
  const finish = () => { done = true; cancelAnimationFrame(id); frame(long); };
  const run = () => {
    let start;
    const step = (now) => { start ??= now; const t = (now - start) / 1000; frame(Math.min(t, long)); if (t < long) id = requestAnimationFrame(step); else done = true; };
    id = requestAnimationFrame(step);
  };
  let seen = null;
  if (still() || typeof IntersectionObserver !== 'function') finish();
  else {
    frame(0);
    seen = new IntersectionObserver((rows) => { if (rows.some((row) => row.isIntersecting)) { seen.disconnect(); if (!done) run(); } }, { threshold: 0.2 });
    seen.observe(element);
  }
  addEventListener('beforeprint', finish);
  return { finish, again() { seen?.disconnect(); cancelAnimationFrame(id); done = false; if (still()) finish(); else run(); }, stop() { seen?.disconnect(); cancelAnimationFrame(id); removeEventListener('beforeprint', finish); }, get done() { return done; } };
}

/** The decimal places the values are written with, at most two; money with cents always shows both. */
const placesOf = (values, { before = '', after = '' } = {}) => { const p = Math.min(2, Math.max(0, ...values.map((v) => (String(v).split('.')[1] || '').length))); return p && /\p{Sc}/u.test(before + after) ? 2 : p; };

/**
 * A figure that counts up in `element`: countUp(el, 12480, { before: '$', decimals: 2, short: true, locale: 'de-DE' }).
 * The element ends with exactly the written value. Call it again with a new value to count on from the last one.
 */
function countUp(element, value, options = {}) {
  const from = options.from ?? element.xrogaValue ?? 0, long = options.seconds ?? 1.4, item = { decimals: placesOf([value], options), ...options };
  element.xrogaRunning?.stop();
  element.xrogaValue = value;
  element.style.fontVariantNumeric = 'tabular-nums';
  element.xrogaRunning = whenSeen(element, long, (t) => { element.textContent = sayNumber(from + (value - from) * (1 - (1 - Math.min(1, t / long)) ** 3), item); });
  return element.xrogaRunning;
}

/**
 * A chart in `target`: showChart(el, { kind: 'bar'|'line'|'pie'|'ring', data: [{ label, value }], height: 320,
 * before, after, short, colors, label }). It follows the element's width, and a screen reader hears every value.
 * Returns update(data), replay() and stop().
 */
function showChart(target, options = {}) {
  const canvas = document.createElement('canvas'), c = canvas.getContext('2d');
  let item, running;
  const tall = options.height ?? 300;
  canvas.style.cssText = `display:block;width:100%;height:${tall}px`;
  canvas.setAttribute('role', 'img');
  target.append(canvas);
  let at = 0;
  const paint = (t) => {
    at = t;
    const look = getComputedStyle(target), width = Math.max(200, canvas.clientWidth || target.clientWidth || 600), fine = Math.min(3, (globalThis.devicePixelRatio || 1));
    if (canvas.width !== Math.round(width * fine)) { canvas.width = Math.round(width * fine); canvas.height = Math.round(tall * fine); }
    const short = Math.min(canvas.width, canvas.height), round = item.kind === 'pie' || item.kind === 'ring';
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, canvas.width, canvas.height);
    drawGraphics(c, [{ ...item, type: 'chart', in: 'none', color: options.color || look.color, size: (13 * fine) / short, width: round ? 0.56 : 0.96, height: round ? 0.78 : 0.94, x: 0.5, y: 0.5 }], t, 1e6, canvas.width, canvas.height, { font: look.fontFamily });
  };
  const show = (data) => {
    const rows = (data || []).map((d) => (typeof d === 'number' ? { value: d, label: '' } : d));
    item = { decimals: placesOf(rows.map((d) => d.value), options), ...options, data: rows };
    canvas.setAttribute('aria-label', `${options.label ? options.label + ': ' : ''}${rows.map((d) => `${d.label} ${sayNumber(d.value, item)}`.trim()).join(', ')}`);
    running?.stop();
    running = whenSeen(canvas, (item.take ?? 1.2) + rows.length * (item.stagger ?? 0.12) + 0.6, paint);
  };
  show(options.data);
  const sized = typeof ResizeObserver === 'function' ? new ResizeObserver(() => paint(at)) : null;
  sized?.observe(canvas);
  // A theme switched by the page or the device repaints in the new text colour.
  const repaint = () => paint(at), themed = typeof MutationObserver === 'function' ? new MutationObserver(repaint) : null;
  for (const node of [document.documentElement, document.body]) if (node) themed?.observe(node, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
  const scheme = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
  scheme?.addEventListener?.('change', repaint);
  return { canvas, update: show, replay: () => running.again(), stop() { running.stop(); sized?.disconnect(); themed?.disconnect(); scheme?.removeEventListener?.('change', repaint); canvas.remove(); } };
}
export { showChart, countUp };
