(() => {
// Written by Xroga. It is part of this app and needs nothing from Xroga to run.
/**
 * Motion graphics over a shot: words that arrive, shapes, lines that draw themselves, counters, charts, pictures and
 * name bars. Places are shares of the frame (0..1, from the top left), sizes are shares of its shorter side, so one film
 * fits wide, tall and square. Everything depends on the moment alone. Xroga's own code.
 */
const gClamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const CURVES = {
  smooth: (t) => t * t * (3 - 2 * t),
  out: (t) => 1 - (1 - t) ** 3,
  back: (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
  elastic: (t) => (t === 0 || t === 1 ? t : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
  linear: (t) => t,
};

/** How a piece stands at a time of its shot: seen at all, how far it has arrived and how far it has left. */
function stageOf(item, into, seconds) {
  const at = item.at ?? 0, until = item.until ?? seconds, take = item.take ?? 0.7;
  if (into < at || into > until) return null;
  const arrived = gClamp((into - at) / take), leaving = item.out === false || until >= seconds ? 0 : gClamp((into - (until - 0.4)) / 0.4);
  return { arrived, leaving, age: into - at, eased: CURVES[item.ease || (item.in === 'pop' ? 'back' : 'out')](arrived) };
}

/** A property that changes over the shot: a number, or [[time, value], ...]. */
function valueAt(value, into, otherwise) {
  if (value === undefined) return otherwise;
  if (!Array.isArray(value) || !Array.isArray(value[0])) return value;
  const next = value.findIndex(([t]) => t > into);
  if (next === 0) return value[0][1];
  if (next < 0) return value[value.length - 1][1];
  const [t0, a] = value[next - 1], [t1, b] = value[next], k = CURVES.smooth(gClamp((into - t0) / (t1 - t0 || 1)));
  return Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * k) : a + (b - a) * k;
}

const PALETTE = ['#5b8cff', '#ff7a59', '#2fc6a0', '#f4c542', '#b57bff', '#ff5d8f'];

/** A number as it is read, with its separators: 12,480 or 3.5M. */
function sayNumber(value, item) {
  const decimals = item.decimals ?? 0;
  if (item.short && Math.abs(value) >= 1000) { const step = Math.abs(value) >= 1e9 ? [1e9, 'B'] : Math.abs(value) >= 1e6 ? [1e6, 'M'] : [1e3, 'K']; return (item.before || '') + (value / step[0]).toFixed(1).replace(/\.0$/, '') + step[1] + (item.after || ''); }
  return (item.before || '') + value.toLocaleString(item.locale || 'en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + (item.after || '');
}

function roundedBox(c, x, y, w, h, r) {
  c.beginPath();
  c.roundRect(x, y, w, h, Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2)));
}

/** Words that arrive by 'fade' | 'rise' | 'pop' | 'type' | 'words' | 'letters' | 'wipe'. */
function drawWords(c, item, stage, x, y, size, font) {
  const text = String(item.text ?? ''), way = item.in || 'rise', weight = item.weight || 700;
  c.font = `${weight} ${size}px ${item.font || font}`;
  c.textBaseline = 'middle';
  c.direction = /[֐-ࣿ]/.test(text) ? 'rtl' : 'ltr';
  const align = item.align || 'center', rows = [];
  for (const paragraph of text.split('\n')) {
    let row = '';
    for (const word of paragraph.split(' ')) { const next = row ? row + ' ' + word : word; if (row && c.measureText(next).width > (item.width ?? 0.86) * c.canvas.width) { rows.push(row); row = word; } else row = next; }
    rows.push(row);
  }
  const paint = () => (item.gradient ? (() => { const g = c.createLinearGradient(x - size * 4, y, x + size * 4, y + size); item.gradient.forEach((colour, i) => g.addColorStop(i / Math.max(1, item.gradient.length - 1), colour)); return g; })() : item.color || '#ffffff');
  const show = (piece, px, py) => {
    if (item.outline !== false) { c.lineJoin = 'round'; c.lineWidth = size * 0.14; c.strokeStyle = item.outline || 'rgba(8,8,20,0.45)'; c.strokeText(piece, px, py); }
    c.fillStyle = paint(); c.fillText(piece, px, py);
  };
  const typed = way === 'type' ? Math.round(text.length * gClamp(stage.age / Math.max(0.2, item.take ?? text.length / 24))) : Infinity;
  let used = 0, piece = 0;
  rows.forEach((row, r) => {
    const py = y + (r - (rows.length - 1) / 2) * size * 1.22, wide = c.measureText(row).width, left = align === 'left' ? x : align === 'right' ? x - wide : x - wide / 2;
    c.textAlign = 'left';
    if (way === 'words' || way === 'letters') {
      const parts = way === 'words' ? row.split(/(?<= )/) : Array.from(new Intl.Segmenter().segment(row), (s) => s.segment);
      let px = left;
      for (const part of parts) {
        const k = CURVES.back(gClamp((stage.age - piece * (item.stagger ?? (way === 'words' ? 0.16 : 0.035))) / 0.45)), base = c.globalAlpha;
        c.globalAlpha = base * gClamp(k);
        show(part, px, py + (1 - k) * size * 0.7);
        c.globalAlpha = base;
        px += c.measureText(part).width; piece++;
      }
    } else if (way === 'type') {
      show(row.slice(0, Math.max(0, typed - used)), left, py);
      used += row.length + 1;
    } else if (way === 'wipe') {
      c.save(); c.beginPath(); c.rect(left - size, py - size, (wide + size * 2) * stage.eased, size * 2); c.clip(); show(row, left, py); c.restore();
    } else show(row, left, py);
  });
}

const DRAWN = {
  text(c, item, stage, box) { drawWords(c, item, stage, box.x, box.y, box.size(item.size ?? 0.07), box.font); },
  box(c, item, stage, box) {
    const w = (item.width ?? 0.4) * box.width, h = (item.height ?? 0.2) * box.height;
    roundedBox(c, box.x - w / 2, box.y - h / 2, w, h, box.size(item.round ?? 0.02));
    if (item.color !== 'none') { c.fillStyle = item.color || 'rgba(12,14,28,0.72)'; c.fill(); }
    if (item.border) { c.lineWidth = box.size(item.thick ?? 0.005); c.strokeStyle = item.border; c.stroke(); }
  },
  circle(c, item, stage, box) {
    c.beginPath(); c.arc(box.x, box.y, box.size(item.size ?? 0.1) / 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (item.in === 'draw' ? stage.eased : 1));
    if (item.color !== 'none' && item.in !== 'draw') { c.fillStyle = item.color || '#5b8cff'; c.fill(); }
    if (item.border || item.in === 'draw') { c.lineWidth = box.size(item.thick ?? 0.008); c.lineCap = 'round'; c.strokeStyle = item.border || item.color || '#5b8cff'; c.stroke(); }
  },
  line(c, item, stage, box) {
    const points = (item.points || []).map(([px, py]) => [px * box.width, py * box.height]);
    if (points.length < 2) return;
    const lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
    let left = lengths.reduce((a, b) => a + b, 0) * stage.eased, tip = points[0], from = points[0];
    c.lineWidth = box.size(item.thick ?? 0.008); c.lineCap = c.lineJoin = 'round'; c.strokeStyle = item.color || '#ffffff';
    c.beginPath(); c.moveTo(...points[0]);
    for (let i = 0; i < lengths.length && left > 0; i++) { const k = Math.min(1, left / (lengths[i] || 1)); from = points[i]; tip = [points[i][0] + (points[i + 1][0] - points[i][0]) * k, points[i][1] + (points[i + 1][1] - points[i][1]) * k]; c.lineTo(...tip); left -= lengths[i]; }
    c.stroke();
    if (item.arrow && stage.arrived > 0.05) { const a = Math.atan2(tip[1] - from[1], tip[0] - from[0]), s = box.size(item.thick ?? 0.008) * 3.2; c.beginPath(); c.moveTo(tip[0] - Math.cos(a - 0.5) * s, tip[1] - Math.sin(a - 0.5) * s); c.lineTo(...tip); c.lineTo(tip[0] - Math.cos(a + 0.5) * s, tip[1] - Math.sin(a + 0.5) * s); c.stroke(); }
  },
  path(c, item, stage, box) {
    // An SVG path drawn in a square of the given size, 0..100 across: icons, logos, symbols.
    const side = box.size(item.size ?? 0.2);
    c.translate(box.x - side / 2, box.y - side / 2); c.scale(side / (item.view ?? 100), side / (item.view ?? 100));
    const shape = new Path2D(item.d || '');
    if (item.in === 'draw') { c.setLineDash([2000]); c.lineDashOffset = 2000 * (1 - stage.eased); c.lineWidth = item.thick ?? 3; c.strokeStyle = item.color || '#ffffff'; c.stroke(shape); if (stage.arrived >= 1 && item.fill) { c.fillStyle = item.fill; c.fill(shape); } }
    else { c.fillStyle = item.color || '#ffffff'; c.fill(shape); }
  },
  number(c, item, stage, box) {
    const k = CURVES.out(gClamp(stage.age / (item.take ?? 1.6))), from = item.from ?? 0, value = from + ((item.value ?? 0) - from) * k;
    const size = box.size(item.size ?? 0.16);
    drawWords(c, { ...item, text: sayNumber(value, item), in: 'fade' }, stage, box.x, box.y, size, box.font);
    if (item.label) drawWords(c, { text: item.label, in: 'fade', color: item.labelColor || item.color, weight: 500, font: item.font }, stage, box.x, box.y + size * 0.85, size * 0.3, box.font);
  },
  chart(c, item, stage, box) {
    const data = (item.data || []).map((d, i) => (typeof d === 'number' ? { value: d, label: '' } : d)).map((d, i) => ({ ...d, color: d.color || (item.colors || PALETTE)[i % (item.colors || PALETTE).length] }));
    if (!data.length) return;
    const w = (item.width ?? 0.7) * box.width, h = (item.height ?? 0.5) * box.height, left = box.x - w / 2, top = box.y - h / 2, size = box.size(item.size ?? 0.032), ink = item.color || '#ffffff';
    c.font = `600 ${size}px ${item.font || box.font}`; c.textBaseline = 'middle';
    const grow = (i) => CURVES.out(gClamp((stage.age - i * (item.stagger ?? 0.12)) / (item.take ?? 1)));
    if (item.kind === 'pie' || item.kind === 'ring') {
      const total = data.reduce((sum, d) => sum + Math.max(0, d.value), 0) || 1, r = Math.min(h, w) / 2, whole = CURVES.smooth(gClamp(stage.age / (item.take ?? 1.4))) * Math.PI * 2;
      let turned = 0;
      for (const d of data) {
        const a = (Math.max(0, d.value) / total) * Math.PI * 2, from = -Math.PI / 2 + Math.min(turned, whole), to = -Math.PI / 2 + Math.min(turned + a, whole);
        turned += a;
        if (to <= from) continue;
        c.beginPath(); c.arc(box.x, box.y, r, from, to); if (item.kind === 'ring') c.arc(box.x, box.y, r * 0.6, to, from, true); else c.lineTo(box.x, box.y); c.closePath(); c.fillStyle = d.color; c.fill();
        const middle = (from + to) / 2;
        if (d.label && whole >= turned) { c.fillStyle = ink; c.textAlign = Math.cos(middle) < 0 ? 'right' : 'left'; c.fillText(`${d.label} ${Math.round((d.value / total) * 100)}%`, box.x + Math.cos(middle) * r * 1.1, box.y + Math.sin(middle) * r * 1.1); }
      }
      return;
    }
    const top2 = item.max ?? Math.max(...data.map((d) => d.value), 0), low = Math.min(0, item.min ?? 0, ...data.map((d) => d.value)), span = top2 - low || 1, base = top + h - size * 1.6, tall = h - size * 3.2;
    const yOf = (v) => base - ((v - low) / span) * tall;
    const solid = c.globalAlpha;
    c.globalAlpha = solid * 0.35; c.strokeStyle = ink; c.lineWidth = size * 0.08; c.beginPath(); c.moveTo(left, yOf(0)); c.lineTo(left + w, yOf(0)); c.stroke();
    c.globalAlpha = solid;
    c.textAlign = 'center';
    if (item.kind === 'line') {
      const xOf = (i) => left + (w * (i + 0.5)) / data.length, share = CURVES.smooth(gClamp(stage.age / (item.take ?? 1.8))) * (data.length - 1);
      c.strokeStyle = data[0].color; c.lineWidth = size * 0.22; c.lineJoin = c.lineCap = 'round'; c.beginPath();
      for (let i = 0; i < data.length; i++) {
        if (i > share + 1) break;
        const k = Math.min(1, share - i + 1), px = i ? xOf(i - 1) + (xOf(i) - xOf(i - 1)) * k : xOf(0), py = i ? yOf(data[i - 1].value) + (yOf(data[i].value) - yOf(data[i - 1].value)) * k : yOf(data[0].value);
        if (i) c.lineTo(px, py); else c.moveTo(px, py);
      }
      c.stroke();
      data.forEach((d, i) => { if (i > share) return; c.fillStyle = data[0].color; c.beginPath(); c.arc(xOf(i), yOf(d.value), size * 0.28, 0, Math.PI * 2); c.fill(); c.fillStyle = ink; c.fillText(sayNumber(d.value, item), xOf(i), yOf(d.value) - size); c.fillText(d.label, xOf(i), base + size); });
      return;
    }
    const slot = w / data.length, wide = slot * 0.66;
    data.forEach((d, i) => {
      const k = grow(i), x = left + slot * i + (slot - wide) / 2, y = yOf(d.value * k);
      roundedBox(c, x, Math.min(y, yOf(0)), wide, Math.abs(yOf(0) - y), size * 0.4); c.fillStyle = d.color; c.fill();
      c.fillStyle = ink;
      if (k > 0.05) c.fillText(sayNumber(d.value * k, item), x + wide / 2, y - size * 0.8);
      c.fillText(d.label, x + wide / 2, base + size, slot * 0.96);
    });
  },
  lower(c, item, stage, box) {
    // The bar with a name and what the person or thing is, low on one side.
    const size = box.size(item.size ?? 0.05), x = (item.x ?? 0.06) * box.width, y = (item.y ?? 0.8) * box.height, font = item.font || box.font;
    c.font = `700 ${size}px ${font}`; const first = c.measureText(item.text || '').width;
    c.font = `500 ${size * 0.6}px ${font}`; const wide = Math.max(first, c.measureText(item.sub || '').width) + size * 1.2, tall = size * (item.sub ? 2.2 : 1.6);
    c.save(); c.beginPath(); c.rect(x, y - size, wide * stage.eased, tall + size); c.clip();
    c.fillStyle = item.background || 'rgba(12,14,28,0.78)'; roundedBox(c, x, y - size * 0.8, wide, tall, size * 0.2); c.fill();
    c.fillStyle = item.accent || '#5b8cff'; c.fillRect(x, y - size * 0.8, size * 0.18, tall);
    c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = item.color || '#ffffff';
    c.font = `700 ${size}px ${font}`; c.fillText(item.text || '', x + size * 0.6, y);
    if (item.sub) { c.globalAlpha *= 0.8; c.font = `500 ${size * 0.6}px ${font}`; c.fillText(item.sub, x + size * 0.6, y + size * 0.85); }
    c.restore();
  },
  picture(c, item, stage, box, pictures) {
    const image = pictures.get(item.src);
    if (!image) return;
    const w = (item.width ?? 0.4) * box.width, h = w * (image.height / image.width);
    roundedBox(c, box.x - w / 2, box.y - h / 2, w, h, box.size(item.round ?? 0.02)); c.clip();
    c.drawImage(image, box.x - w / 2, box.y - h / 2, w, h);
  },
  burst(c, item, stage, box) {
    const many = item.many ?? 80, reach = box.size(item.size ?? 0.5), colours = item.colors || PALETTE;
    for (let i = 0; i < many; i++) {
      const a = (i * 2.399963) % (Math.PI * 2), v = 0.35 + ((i * 0.618034) % 1) * 0.65, t = stage.age / (item.take ?? 1.6);
      if (t > 1) return;
      const out = CURVES.out(t) * reach * v, x = box.x + Math.cos(a) * out, y = box.y + Math.sin(a) * out + t * t * reach * 0.5, s = box.size(0.014) * (1 - t * 0.6);
      c.save(); c.translate(x, y); c.rotate(a + t * 9 * (i % 2 ? 1 : -1)); c.fillStyle = colours[i % colours.length]; c.globalAlpha *= 1 - t * t; c.fillRect(-s / 2, -s, s, s * 2); c.restore();
    }
  },
};

/** Draws a shot's `graphics` at a time of the shot onto the frame. `pictures` holds the loaded images by address. */
function drawGraphics(c, items, into, seconds, width, height, { font = 'system-ui, "Segoe UI", Arial, sans-serif', pictures = new Map() } = {}) {
  for (const item of items || []) {
    const draw = DRAWN[item.type];
    const stage = stageOf(item, into, seconds);
    if (!draw || !stage) continue;
    const short = Math.min(width, height);
    const [px, py] = valueAt(item.path, into, [item.x ?? 0.5, item.y ?? 0.5]), box = { width, height, font, x: px * width, y: py * height, size: (share) => share * short };
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    const way = item.in || (item.type === 'text' ? 'rise' : 'fade');
    let alpha = valueAt(item.opacity, into, 1) * (1 - stage.leaving), grow = valueAt(item.scale, into, 1);
    if (!['words', 'letters', 'type', 'draw', 'wipe'].includes(way)) alpha *= gClamp(stage.arrived * (way === 'none' ? 1e9 : 2));
    const shift = { rise: [0, 0.06], drop: [0, -0.06], left: [-0.25, 0], right: [0.25, 0] }[way];
    if (shift) c.translate(shift[0] * (1 - stage.eased) * width, shift[1] * (1 - stage.eased) * height);
    if (way === 'pop' || way === 'zoom') grow *= way === 'zoom' ? 0.4 + 0.6 * stage.eased : stage.eased;
    c.globalAlpha = gClamp(alpha);
    c.translate(box.x, box.y); c.rotate((valueAt(item.turn, into, 0) * Math.PI) / 180); c.scale(Math.max(0, grow), Math.max(0, grow)); c.translate(-box.x, -box.y);
    draw(c, item, stage, box, pictures);
    c.restore();
  }
}

/**
 * The film graphics at work on an ordinary page: a chart that grows into place when it is first seen and a figure that
 * counts up, in the page's own colour and typeface. On paper, and for people who ask for less movement, both stand
 * finished at once. Xroga's own code.
 */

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
window.xrogaCharts = { showChart, countUp };
})();
