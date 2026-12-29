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

/** look: { glow: 0..1, grade: 'warm'|..., vignette: 0..1, grain: 0..1, bars: true } on the film or on one shot. */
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
export { finishFrame, blurred, GRADES };
