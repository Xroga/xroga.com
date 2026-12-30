/**
 * The finish of a film, laid over each drawn frame: light that glows, a colour grade, darker corners, grain and cinema
 * bars. Xroga's own code.
 */
const GRADES = {
  warm: ['rgba(255,150,60,0.16)', 'soft-light'],
  cold: ['rgba(70,130,255,0.18)', 'soft-light'],
  teal: ['rgba(0,160,170,0.16)', 'soft-light'],
  golden: ['rgba(255,196,80,0.22)', 'overlay'],
  dusk: ['rgba(120,70,200,0.18)', 'soft-light'],
  grey: ['#808080', 'saturation'],
  old: ['rgba(150,100,40,0.55)', 'color'],
};

/** A .cube colour table as film and grading programs write it: { size, table }. */
function readCube(text) {
  const size = Number(/^\s*LUT_3D_SIZE\s+(\d+)/m.exec(text)?.[1]);
  const rows = String(text).split(/\r?\n/).filter((line) => /^\s*-?[\d.]/.test(line)).map((line) => line.trim().split(/\s+/).map(Number));
  return size > 1 && rows.length >= size ** 3 ? { size, table: Float32Array.from(rows.slice(0, size ** 3).flat()) } : null;
}

/**
 * A grade made for this film, the way a colourist sets it: { lift, gamma, gain } (a number or [r, g, b]; 0, 1 and 1 leave
 * the picture as it is), contrast, saturation, temperature (-1 cold to 1 warm), and cube, the text of a .cube colour
 * table. The pixels are changed in place.
 */
function gradePixels(data, grade) {
  const three = (value, or) => (Array.isArray(value) ? value : [value ?? or, value ?? or, value ?? or]);
  const lift = three(grade.lift, 0), gamma = three(grade.gamma, 1), gain = three(grade.gain, 1), contrast = grade.contrast ?? 1, warm = grade.temperature || 0;
  const tables = [0, 1, 2].map((k) => Uint8ClampedArray.from({ length: 256 }, (_, i) => {
    let v = (i / 255) * gain[k] * (1 + warm * 0.12 * (1 - k)) + lift[k] * (1 - i / 255);
    v = Math.max(0, v) ** (1 / Math.max(0.05, gamma[k]));
    return ((v - 0.5) * contrast + 0.5) * 255;
  }));
  const saturation = grade.saturation ?? 1, cube = grade.cube ? (grade.read ||= readCube(grade.cube)) : null;
  for (let i = 0; i < data.length; i += 4) {
    let r = tables[0][data[i]], g = tables[1][data[i + 1]], b = tables[2][data[i + 2]];
    if (saturation !== 1) { const grey = r * 0.2126 + g * 0.7152 + b * 0.0722; r = grey + (r - grey) * saturation; g = grey + (g - grey) * saturation; b = grey + (b - grey) * saturation; }
    if (cube) {
      const n = cube.size - 1, at = (v) => Math.round((Math.min(255, Math.max(0, v)) / 255) * n), o = (at(r) + at(g) * cube.size + at(b) * cube.size * cube.size) * 3;
      r = cube.table[o] * 255; g = cube.table[o + 1] * 255; b = cube.table[o + 2] * 255;
    }
    data[i] = r; data[i + 1] = g; data[i + 2] = b;
  }
  return data;
}

/** look: { glow: 0..1, grade: 'warm'|... or a grade of this film's own (see gradePixels), vignette: 0..1, grain: 0..1, bars: true } on the film or on one shot. */
function finishFrame(c, look, time, spare) {
  const { width, height } = c.canvas;
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  if (look.glow > 0) {
    // The picture, small and only its bright parts, laid back over itself as light.
    const small = spare.glow || (spare.glow = Object.assign(document.createElement('canvas'), { width: Math.ceil(width / 6), height: Math.ceil(height / 6) })), s = small.getContext('2d');
    s.globalCompositeOperation = 'source-over'; s.filter = 'blur(3px) brightness(0.82) contrast(2.2)'; s.drawImage(c.canvas, 0, 0, small.width, small.height); s.filter = 'none';
    c.globalCompositeOperation = 'screen'; c.globalAlpha = Math.min(1, look.glow); c.drawImage(small, 0, 0, width, height);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }
  if (look.grade && typeof look.grade === 'object') { const picture = c.getImageData(0, 0, width, height); gradePixels(picture.data, look.grade); c.putImageData(picture, 0, 0); }
  const grade = GRADES[look.grade];
  if (grade) { c.fillStyle = grade[0]; c.globalCompositeOperation = grade[1]; c.fillRect(0, 0, width, height); c.globalCompositeOperation = 'source-over'; }
  const dark = look.vignette ?? 0.25;
  if (dark > 0) { const g = c.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.35, width / 2, height / 2, Math.hypot(width, height) * 0.6); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${Math.min(1, dark)})`); c.fillStyle = g; c.fillRect(0, 0, width, height); }
  if (look.grain > 0) {
    const tile = spare.grain || (spare.grain = (() => { const t = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }), g = t.getContext('2d'), data = g.createImageData(256, 256); let n = 12345; for (let i = 0; i < data.data.length; i += 4) { n = (Math.imul(n, 1103515245) + 12345) | 0; const v = (n >>> 16) & 255; data.data[i] = data.data[i + 1] = data.data[i + 2] = v; data.data[i + 3] = 255; } g.putImageData(data, 0, 0); return t; })());
    const frame = Math.floor(time * 24);
    c.globalAlpha = look.grain * 0.18; c.globalCompositeOperation = 'overlay';
    for (let x = -((frame * 97) % 256); x < width; x += 256) for (let y = -((frame * 61) % 256); y < height; y += 256) c.drawImage(tile, x, y);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }
  if (look.bars) { const bar = Math.max(0, (height - width / 2.39) / 2); c.fillStyle = '#000000'; c.fillRect(0, 0, width, bar); c.fillRect(0, height - bar, width, bar); }
  c.restore();
}

/**
 * One frame with the blur of movement: several moments of the shutter drawn and averaged. `draw(t)` draws onto the
 * canvas of `c`; used only while saving, where time is not short.
 */
function blurred(c, draw, time, each, samples, spare) {
  if (samples < 2) { draw(time); return; }
  const sheet = spare.blur || (spare.blur = Object.assign(document.createElement('canvas'), { width: c.canvas.width, height: c.canvas.height })), s = sheet.getContext('2d', { alpha: false });
  for (let k = 0; k < samples; k++) {
    draw(time + (k / samples) * each * 0.5);
    s.globalAlpha = 1 / (k + 1);
    s.drawImage(c.canvas, 0, 0);
  }
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(sheet, 0, 0); c.restore();
}
/**
 * Takes a plain backdrop (green or blue screen) out of picture pixels, in place: keyOut(picture.data, { key: '#00d040' }).
 * near is how close to the key colour is fully gone, soft how far the edge fades; the key's glow on the subject's edge
 * is taken off too.
 */
function keyOut(data, { key = '#00d040', near = 0.14, soft = 0.12 } = {}) {
  const c = [1, 3, 5].map((at) => parseInt(key.slice(at, at + 2), 16));
  // Compared by colour and not by brightness, so a shaded fold of the screen goes as well.
  const colour = (r, g, b) => [-0.169 * r - 0.331 * g + 0.5 * b, 0.5 * r - 0.419 * g - 0.081 * b];
  const [ku, kv] = colour(...c), main = c.indexOf(Math.max(...c));
  for (let i = 0; i < data.length; i += 4) {
    const [u, v] = colour(data[i], data[i + 1], data[i + 2]), far = Math.hypot(u - ku, v - kv) / 255;
    const keep = Math.min(1, Math.max(0, (far - near) / Math.max(0.001, soft)));
    data[i + 3] *= keep;
    if (keep < 1 || far < near + soft * 2) { const others = Math.max(data[i + ((main + 1) % 3)], data[i + ((main + 2) % 3)]); if (data[i + main] > others) data[i + main] = others; }
  }
  return data;
}

export { finishFrame, blurred, gradePixels, readCube, keyOut, GRADES };
