/**
 * A game's interface over its picture: bars, objectives, a map that turns with the player, an inventory, talk with
 * choices, prompts and messages. The game says what it looks like; nothing here is one game's style.
 *
 * const ui = gameScreen({ theme: { accent: '#e8b450', panel: 'rgba(12,14,18,.72)', font: 'Cinzel, serif' } });
 * ui.bar('health', { value: 1, colour: '#c0392b' }); ui.objective('gate', 'Find the north gate'); ui.say(...)
 */
const esc = (text) => String(text ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Where a point of the world falls on a round or square map that has the player at its middle, facing up. */
function mapSpot(player, heading, point, reach, size) {
  const dx = point.x - player.x, dz = point.z - player.z, c = Math.cos(heading), s = Math.sin(heading);
  // Heading 0 faces -z, and turns towards -x, as a three.js object turning about y does.
  const right = dx * c - dz * s, ahead = -dx * s - dz * c, k = size / 2 / reach;
  const far = Math.hypot(right, ahead) / reach, held = far > 0.92 ? 0.92 / far : 1;
  return { x: size / 2 + right * held * k, y: size / 2 - ahead * held * k, beyond: far > 0.92 };
}

/** Puts things into stacks: returns how many would not fit. */
function stackItems(slots, item, size) {
  let left = item.count ?? 1;
  const most = item.stack ?? 99;
  for (const slot of slots) if (slot && slot.id === item.id && left) { const take = Math.min(left, most - slot.count); slot.count += take; left -= take; }
  for (let i = 0; i < size && left; i += 1) if (!slots[i]) { const take = Math.min(left, most); slots[i] = { ...item, count: take }; left -= take; }
  return left;
}

function gameScreen({ parent, theme = {}, slots = 20, keys = { inventory: 'KeyI' } } = {}) {
  const host = parent || document.body;
  const t = { accent: '#e8b450', ink: '#f3f1ea', panel: 'rgba(10,12,16,.66)', edge: 'rgba(255,255,255,.14)', font: 'system-ui, sans-serif', radius: '10px', ...theme };
  const id = 'gs' + Math.floor(Math.random() * 1e9).toString(36);
  const style = document.createElement('style');
  style.textContent = `#${id}{position:fixed;inset:0;pointer-events:none;font-family:${t.font};color:${t.ink};z-index:20;text-shadow:0 1px 2px #000a}
#${id} .p{background:${t.panel};border:1px solid ${t.edge};border-radius:${t.radius};backdrop-filter:blur(6px)}
#${id} .bars{position:absolute;left:18px;bottom:18px;display:flex;flex-direction:column;gap:7px;width:min(280px,36vw)}
#${id} .bar{position:relative;height:13px;overflow:hidden;transform:skewX(-8deg)}
#${id} .bar i,#${id} .bar b{position:absolute;inset:0;transform-origin:left;transition:transform .15s}
#${id} .bar b{background:#fff;opacity:.55;transition:transform .7s .25s}
#${id} .bar span{position:relative;font-size:9px;letter-spacing:.14em;text-transform:uppercase;padding-left:8px;line-height:12px;display:block}
#${id} .goals{position:absolute;right:18px;top:18px;padding:10px 14px;max-width:300px;font-size:13px}
#${id} .goals div{margin:4px 0;display:flex;gap:8px}#${id} .goals div:before{content:'◆';color:${t.accent}}
#${id} .goals .done{opacity:.5;text-decoration:line-through}
#${id} canvas{position:absolute;left:18px;top:18px;width:170px;height:170px;border-radius:50%;border:2px solid ${t.edge};background:${t.panel}}
#${id} .hint{position:absolute;left:50%;bottom:24%;transform:translateX(-50%);padding:7px 14px;font-size:14px;white-space:nowrap}
#${id} .hint kbd{border:1px solid ${t.accent};color:${t.accent};border-radius:5px;padding:0 7px;margin-right:8px;font-family:inherit}
#${id} .note{position:absolute;left:50%;top:16%;transform:translateX(-50%);font-size:clamp(20px,3vw,34px);letter-spacing:.08em;white-space:nowrap;opacity:0;transition:opacity .5s}
#${id} .talk{position:absolute;left:50%;bottom:26px;transform:translateX(-50%);width:min(720px,92vw);padding:16px 20px;pointer-events:auto;font-size:16px;line-height:1.55}
#${id} .talk h4{margin:0 0 6px;color:${t.accent};font-size:13px;letter-spacing:.14em;text-transform:uppercase}
#${id} button{font:inherit;color:${t.ink};background:transparent;border:1px solid ${t.edge};border-radius:${t.radius};padding:7px 12px;margin:8px 8px 0 0;cursor:pointer}
#${id} button:hover,#${id} button:focus{border-color:${t.accent};color:${t.accent}}
#${id} .bag{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:18px;pointer-events:auto;display:grid;grid-template-columns:repeat(5,64px);gap:8px}
#${id} .bag button{width:64px;height:64px;margin:0;padding:2px;font-size:11px;position:relative;overflow:hidden}
#${id} .bag em{position:absolute;right:4px;bottom:2px;font-style:normal;color:${t.accent}}
#${id} [hidden]{display:none}`;
  const root = document.createElement('div');
  root.id = id;
  root.innerHTML = '<div class="bars"></div><div class="goals p" hidden></div><canvas width="340" height="340" hidden></canvas><div class="hint p" hidden></div><div class="note"></div><div class="talk p" hidden></div><div class="bag p" hidden></div>';
  document.head.appendChild(style); host.appendChild(root);
  const [bars, goals, map, hint, note, talk, bag] = root.children;
  const meters = new Map(), objectives = new Map(), bagSlots = [], choose = new Set();
  let noteTimer = null, typing = null, closeTalk = null;

  const drawBag = () => {
    bag.innerHTML = Array.from({ length: slots }, (_, i) => { const it = bagSlots[i]; return `<button data-i="${i}">${it ? `${it.icon ? `<img src="${esc(it.icon)}" width="56" height="56" alt="">` : esc(it.name || it.id)}${it.count > 1 ? `<em>${it.count}</em>` : ''}` : ''}</button>`; }).join('');
  };
  bag.addEventListener('click', (e) => { const i = e.target.closest('button')?.dataset.i; if (bagSlots[i]) choose.forEach((fn) => fn(bagSlots[i], Number(i))); });
  const onKey = (e) => { if (e.code === keys.inventory) me.inventory(bag.hidden); else if (e.code === 'Escape' && !bag.hidden) me.inventory(false); };
  addEventListener('keydown', onKey);

  const me = {
    element: root,
    /** bar('stamina', { value: 0.6, colour: '#3b8', label: 'Stamina' }); call again to change it. */
    bar(name, { value, colour, label } = {}) {
      let m = meters.get(name);
      if (!m) {
        const el = document.createElement('div');
        el.className = 'bar p'; el.innerHTML = '<b></b><i></i><span></span>';
        bars.appendChild(el);
        m = { el, lag: el.children[0], fill: el.children[1], text: el.children[2], value: 1 };
        m.fill.style.background = t.accent; m.text.textContent = label ?? name;
        meters.set(name, m);
      }
      if (colour) m.fill.style.background = colour;
      if (label !== undefined) m.text.textContent = label;
      if (value !== undefined) { m.value = Math.max(0, Math.min(1, value)); m.fill.style.transform = m.lag.style.transform = `scaleX(${m.value})`; }
      return m.value;
    },
    objective(key, text, { done = false } = {}) {
      if (text === null) objectives.delete(key); else objectives.set(key, { text: text ?? objectives.get(key)?.text, done });
      goals.hidden = !objectives.size;
      goals.innerHTML = [...objectives.values()].map((o) => `<div class="${o.done ? 'done' : ''}">${esc(o.text)}</div>`).join('');
    },
    /** Each frame: map({ x, z }, heading, [{ x, z, colour, size }], { reach: 80, land: canvas, landSpan }). */
    map(player, heading, marks = [], { reach = 80, land, landSpan } = {}) {
      map.hidden = false;
      const g = map.getContext('2d'), size = map.width;
      g.clearRect(0, 0, size, size); g.save(); g.beginPath(); g.arc(size / 2, size / 2, size / 2, 0, 7); g.clip();
      if (land && landSpan) {
        g.translate(size / 2, size / 2); g.rotate(heading); const k = size / (reach * 2);
        g.drawImage(land, (-landSpan / 2 - player.x) * k, (-landSpan / 2 - player.z) * k, landSpan * k, landSpan * k);
        g.setTransform(1, 0, 0, 1, 0, 0);
      }
      for (const mark of marks) { const s = mapSpot(player, heading, mark, reach, size); g.fillStyle = mark.colour || t.accent; g.globalAlpha = s.beyond ? 0.55 : 1; g.beginPath(); g.arc(s.x, s.y, mark.size || 7, 0, 7); g.fill(); }
      g.globalAlpha = 1; g.fillStyle = t.ink; g.beginPath(); g.moveTo(size / 2, size / 2 - 12); g.lineTo(size / 2 + 8, size / 2 + 9); g.lineTo(size / 2 - 8, size / 2 + 9); g.fill();
      g.restore();
    },
    prompt(text, key = 'E') { hint.hidden = !text; if (text) hint.innerHTML = `<kbd>${esc(key)}</kbd>${esc(text)}`; },
    message(text, seconds = 2.5) { note.textContent = text; note.style.opacity = '1'; clearTimeout(noteTimer); noteTimer = setTimeout(() => { note.style.opacity = '0'; }, seconds * 1000); },
    /** const picked = await say('Mira', 'The bridge is gone.', ['Another way?', 'Leave']); resolves with the choice's place. */
    say(who, text, choices = ['Continue'], { speed = 55 } = {}) {
      closeTalk?.(-1);
      talk.hidden = false;
      talk.innerHTML = `<h4>${esc(who)}</h4><p style="margin:0;min-height:1.6em"></p><nav>${choices.map((c, i) => `<button data-i="${i}">${i + 1}. ${esc(c)}</button>`).join('')}</nav>`;
      const line = talk.children[1];
      let shown = 0;
      clearInterval(typing);
      typing = setInterval(() => { shown += 1; line.textContent = String(text).slice(0, shown); if (shown >= String(text).length) clearInterval(typing); }, 1000 / speed);
      return new Promise((resolve) => {
        const finish = (i) => { clearInterval(typing); talk.hidden = true; talk.onclick = null; removeEventListener('keydown', press); closeTalk = null; resolve(i); };
        const press = (e) => { const i = Number(e.key) - 1; if (i >= 0 && i < choices.length) finish(i); };
        talk.onclick = (e) => { const i = e.target.closest('button')?.dataset.i; if (i !== undefined) finish(Number(i)); else line.textContent = String(text); };
        addEventListener('keydown', press);
        closeTalk = finish;
      });
    },
    give(item) { const left = stackItems(bagSlots, item, slots); drawBag(); return left; },
    take(itemId, count = 1) {
      if (bagSlots.reduce((s, x) => s + (x?.id === itemId ? x.count : 0), 0) < count) return false;
      for (let i = bagSlots.length - 1; i >= 0 && count; i -= 1) if (bagSlots[i]?.id === itemId) { const n = Math.min(count, bagSlots[i].count); bagSlots[i].count -= n; count -= n; if (!bagSlots[i].count) bagSlots[i] = undefined; }
      drawBag();
      return true;
    },
    has: (itemId) => bagSlots.reduce((s, x) => s + (x?.id === itemId ? x.count : 0), 0),
    items: () => bagSlots.filter(Boolean).map((x) => ({ ...x })),
    onUse(fn) { choose.add(fn); return () => choose.delete(fn); },
    inventory(open = true) { drawBag(); bag.hidden = !open; },
    dispose() { removeEventListener('keydown', onKey); clearInterval(typing); clearTimeout(noteTimer); closeTalk?.(-1); root.remove(); style.remove(); },
  };
  drawBag();
  return me;
}

export { gameScreen, mapSpot, stackItems };
