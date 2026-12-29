/**
 * The changes from one shot to the next, and the words of a film as a subtitle file. Xroga's own code.
 */
const softly = (t) => t * t * (3 - 2 * t);

/** Each draws what is left of the shot before over the new one; `k` runs 0..1. */
const JOINS = {
  fade(c, old, k, w, h) { c.globalAlpha = 1 - k; c.drawImage(old, 0, 0, w, h); },
  wipe(c, old, k, w, h) { const x = w * softly(k); c.drawImage(old, x, 0, w - x, h, x, 0, w - x, h); },
  'wipe-up'(c, old, k, w, h) { const left = h * (1 - softly(k)); if (left >= 1) c.drawImage(old, 0, 0, w, left, 0, 0, w, left); },
  slide(c, old, k, w, h) { c.drawImage(old, -w * softly(k), 0, w, h); },
  drop(c, old, k, w, h) { c.drawImage(old, 0, h * softly(k), w, h); },
  push(c, old, k, w, h) {
    const x = w * softly(k), next = c.canvas;
    c.drawImage(next, 0, 0, w - x, h, x, 0, w - x, h);
    c.drawImage(old, x, 0, w - x, h, 0, 0, w - x, h);
  },
  zoom(c, old, k, w, h) { const grow = 1 + softly(k) * 0.6; c.globalAlpha = 1 - k; c.drawImage(old, (w - w * grow) / 2, (h - h * grow) / 2, w * grow, h * grow); },
  circle(c, old, k, w, h) { c.beginPath(); c.rect(0, 0, w, h); c.arc(w / 2, h / 2, softly(k) * Math.hypot(w, h) * 0.55, 0, Math.PI * 2, true); c.clip('evenodd'); c.drawImage(old, 0, 0, w, h); },
  blinds(c, old, k, w, h) { const tall = h / 9, left = tall * (1 - softly(k)); if (left < 1) return; for (let i = 0; i < 9; i++) c.drawImage(old, 0, i * tall, w, left, 0, i * tall, w, left); },
  clock(c, old, k, w, h) { c.beginPath(); c.moveTo(w / 2, h / 2); c.arc(w / 2, h / 2, Math.hypot(w, h), -Math.PI / 2 + softly(k) * Math.PI * 2, Math.PI * 1.5); c.clip(); c.drawImage(old, 0, 0, w, h); },
};

function joinShots(c, old, cut, k, width, height) {
  const join = JOINS[cut];
  if (!join || k >= 1) return;
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  join(c, old, k, width, height);
  c.restore();
}

/** Every spoken line with its place in the whole film, as SRT or WebVTT. */
function subtitlesOf(rows, format = 'srt') {
  const vtt = format === 'vtt', stamp = (s) => { const ms = Math.round(s * 1000), two = (v, n = 2) => String(v).padStart(n, '0'); return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)}${vtt ? '.' : ','}${two(ms % 1000, 3)}`; };
  const lines = rows.flatMap(({ shot, start }) => shot.lines?.filter((line) => line.text).map((line) => ({ from: start + line.at, to: start + line.at + line.seconds, text: String(line.text).replace(/\n{2,}/g, '\n') })) || []).sort((a, b) => a.from - b.from);
  return (vtt ? 'WEBVTT\n\n' : '') + lines.map((line, i) => `${vtt ? '' : `${i + 1}\n`}${stamp(line.from)} --> ${stamp(line.to)}\n${line.text}\n`).join('\n');
}
export { JOINS, joinShots, subtitlesOf };
