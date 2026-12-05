// Canvas benchmark: runs the REAL extension (login-session Chromium on CDP port 9333, see login-session.mjs) on unfamiliar editors and judges each result from the
// editor's OWN state, never from what the model says. Per task it records wall time, model-visible tool calls by name, the verdict and the reasons.
// Usage: node canvas-bench.mjs <extension id> <out.json> [task ids comma separated]
// Needs: the extension loaded in that Chromium and the user signed in to Xroga there (same recipe as driver-realpanel.mjs). Never clicks Allow/Deny.
import { writeFileSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const [extId, outFile, only] = process.argv.slice(2);
if (!extId || !outFile) throw new Error('usage: node canvas-bench.mjs <extension id> <out.json> [ids]');

const cdp = async () => {
  const v = await (await fetch('http://127.0.0.1:9333/json/version')).json();
  const ws = new WebSocket(v.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r));
  let n = 0;
  const w = new Map();
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && w.has(m.id)) { w.get(m.id)(m); w.delete(m.id); } });
  const send = (method, params = {}, sessionId) => new Promise(res => { const i = ++n; w.set(i, res); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
  return { send, close: () => ws.close() };
};
/** Selects everything in the editor tab and deletes it with real key events. */
async function clearScene(frag) {
  const c = await cdp();
  try {
    const { result: { targetInfos } } = await c.send('Target.getTargets');
    const t = targetInfos.find(x => x.type === 'page' && x.url.includes(frag));
    if (!t) return;
    const sid = (await c.send('Target.attachToTarget', { targetId: t.targetId, flatten: true })).result.sessionId;
    const key = (type, k, code, vk, mod = 0) => c.send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, modifiers: mod }, sid);
    await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 700, y: 600, button: 'left', clickCount: 1 }, sid);
    await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 700, y: 600, button: 'left', clickCount: 1 }, sid);
    await key('keyDown', 'a', 'KeyA', 65, 2); await key('keyUp', 'a', 'KeyA', 65, 2);
    await key('keyDown', 'Delete', 'Delete', 46); await key('keyUp', 'Delete', 'Delete', 46);
  } finally { c.close(); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Evaluates an expression in the first page whose url contains `frag`. */
async function evalIn(frag, expression) {
  const c = await cdp();
  try {
    const { result: { targetInfos } } = await c.send('Target.getTargets');
    const t = targetInfos.find(x => x.type === 'page' && x.url.includes(frag));
    if (!t) return { error: 'no tab ' + frag };
    const sid = (await c.send('Target.attachToTarget', { targetId: t.targetId, flatten: true })).result.sessionId;
    const r = await c.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sid);
    return r.result?.result?.value ?? { error: JSON.stringify(r.result?.exceptionDetails ?? r.result) };
  } finally { c.close(); }
}

/** The text of the agent's last reply in the panel; every pattern must appear in it. */
let currentLog = '';
let currentPrompt = '';
async function answerCheck(...patterns) {
  // The panel has reset by now: the driver's last snapshot of it, taken while the answer was shown, is what the person saw.
  let t = '';
  try { const parts = readFileSync(currentLog, 'utf8').split(/^--- /m); t = parts.slice(-2).join(' '); } catch { t = await evalIn('sidepanel.html', 'document.body.innerText'); }
  // The person's own words are in the snapshot too: a pattern must be met by the answer, not by the question.
  if (typeof t === 'string' && currentPrompt) t = t.split(currentPrompt).join(' ');
  if (typeof t !== 'string') return { pass: false, reasons: ['could not read the panel'], facts: String(t) };
  const reasons = patterns.filter(p => !p.test(t)).map(p => 'the answer lacks ' + p);
  return { pass: reasons.length === 0, reasons, facts: t.slice(-1200) };
}

// Each verifier reads the editor's own state and returns { pass, reasons, facts }.
const EXCALIDRAW_STATE = `(() => { const raw = localStorage.getItem('excalidraw'); const els = raw ? JSON.parse(raw).filter(e => !e.isDeleted) : [];
  return els.map(e => ({ id: e.id, type: e.type, x: Math.round(e.x), y: Math.round(e.y), w: Math.round(e.width), h: Math.round(e.height), stroke: e.strokeColor, fill: e.backgroundColor })); })()`;
const hue = hex => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return null; const n = parseInt(m[1], 16); const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mx - mn < 0.15) return null; let h = mx === r ? ((g - b) / (mx - mn)) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4; h *= 60; return h < 0 ? h + 360 : h; };
const isRed = hex => { const h = hue(hex); return h !== null && (h < 20 || h > 340); };
const isBlue = hex => { const h = hue(hex); return h !== null && h > 190 && h < 260; };
const overlap = (a, b) => !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);

const TASKS = [
  {
    id: 'excalidraw-two-shapes',
    app: 'Excalidraw',
    url: 'https://excalidraw.com/',
    frag: 'excalidraw.com',
    clear: 'excalidraw.com',
    count: `(() => { const raw = localStorage.getItem('excalidraw'); return raw ? JSON.parse(raw).filter(e => !e.isDeleted).length : 0; })()`,
    prompt: 'In Excalidraw, draw one rectangle and one ellipse side by side, not touching. Make the rectangle red and the ellipse blue.',
    async verify() {
      const els = (await evalIn('excalidraw.com', EXCALIDRAW_STATE)); const fresh = Array.isArray(els) ? els.filter(e => !baseline.has(e.id)) : els;
      if (!Array.isArray(fresh)) return { pass: false, reasons: ['could not read the editor state'], facts: fresh };
      const rect = fresh.find(e => e.type === 'rectangle');
      const ell = fresh.find(e => e.type === 'ellipse');
      const reasons = [];
      if (!rect) reasons.push('no rectangle');
      if (!ell) reasons.push('no ellipse');
      if (rect && !(isRed(rect.fill) || isRed(rect.stroke))) reasons.push('rectangle is not red');
      if (ell && !(isBlue(ell.fill) || isBlue(ell.stroke))) reasons.push('ellipse is not blue');
      if (rect && ell && overlap(rect, ell)) reasons.push('shapes touch or overlap');
      const extra = fresh.filter(e => e.type === 'rectangle' || e.type === 'ellipse').length - 2;
      if (extra > 0) reasons.push(extra + ' duplicate shape(s)');
      return { pass: reasons.length === 0, reasons, facts: fresh };
    },
  },
  {
    id: 'excalidraw-move-and-text',
    app: 'Excalidraw',
    url: 'https://excalidraw.com/',
    frag: 'excalidraw.com',
    clear: 'excalidraw.com',
    count: `(() => { const raw = localStorage.getItem('excalidraw'); return raw ? JSON.parse(raw).filter(e => !e.isDeleted).length : 0; })()`,
    prompt: 'In Excalidraw, draw a rectangle, then type the word Xroga as text below it, then move the rectangle to the right of the text.',
    async verify() {
      const els = (await evalIn('excalidraw.com', EXCALIDRAW_STATE)); const fresh = Array.isArray(els) ? els.filter(e => !baseline.has(e.id)) : els;
      if (!Array.isArray(fresh)) return { pass: false, reasons: ['could not read the editor state'], facts: fresh };
      const rect = fresh.find(e => e.type === 'rectangle');
      const text = fresh.find(e => e.type === 'text');
      const reasons = [];
      if (!rect) reasons.push('no rectangle');
      if (!text) reasons.push('no text');
      if (rect && text && !(rect.x > text.x + text.w - 2)) reasons.push('rectangle is not to the right of the text');
      return { pass: reasons.length === 0, reasons, facts: fresh };
    },
  },
  {
    id: 'tldraw-two-shapes',
    app: 'tldraw',
    url: 'https://www.tldraw.com/',
    frag: 'tldraw.com',
    clear: 'tldraw.com',
    count: `document.querySelectorAll('[data-shape-type]').length`,
    prompt: 'In tldraw, draw one rectangle and one ellipse side by side, not touching.',
    async verify() {
      const s = await evalIn('tldraw.com', `(() => [...document.querySelectorAll('[data-shape-type]')].map(e => { const r = e.getBoundingClientRect(); return { type: e.getAttribute('data-shape-type'), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; }))()`);
      if (!Array.isArray(s)) return { pass: false, reasons: ['could not read the editor state'], facts: s };
      const geo = s.filter(e => e.type === 'geo');
      const reasons = [];
      if (geo.length < 2) reasons.push('fewer than two shapes (' + geo.length + ')');
      if (geo.length > 2) reasons.push(geo.length - 2 + ' extra shape(s)');
      if (geo.length >= 2 && overlap(geo[0], geo[1])) reasons.push('shapes touch or overlap');
      return { pass: reasons.length === 0, reasons, facts: s };
    },
  },
  // ---- Beyond canvases: familiar and unfamiliar sites, judged from the page's own state or from the answer the agent gave in the panel. ----
  {
    id: 'wikipedia-answer',
    app: 'Wikipedia (familiar, answer)',
    url: 'https://en.wikipedia.org/wiki/Main_Page',
    frag: 'wikipedia.org',
    count: '0',
    prompt: 'On Wikipedia find in which year the Eiffel Tower was completed and how tall it is. Tell me both.',
    async verify() { return answerCheck(/1889/, /(300|330|324)\s*(m|metre|meter)/i); },
  },
  {
    id: 'github-answer',
    app: 'GitHub (familiar, answer)',
    url: 'https://github.com/',
    frag: 'github.com',
    count: '0',
    prompt: 'On GitHub find the repository excalidraw/excalidraw and tell me its main programming language and roughly how many stars it has.',
    async verify() { return answerCheck(/typescript/i, /\d+(\.\d+)?\s*k|\d{2,3},\d{3}|\d{5,6}/i); },
  },
  {
    id: 'supabase-docs',
    app: 'Supabase docs (unfamiliar docs)',
    url: 'https://supabase.com/docs',
    frag: 'supabase.com',
    count: '0',
    prompt: 'On the Supabase docs find how to turn on Row Level Security for a table and tell me the exact SQL statement.',
    async verify() { return answerCheck(/enable\s+row\s+level\s+security/i); },
  },
  {
    id: 'hn-top',
    app: 'Hacker News (familiar, answer)',
    url: 'https://news.ycombinator.com/',
    frag: 'ycombinator.com',
    count: '0',
    prompt: 'On Hacker News open the first story on the front page and tell me its title and how many points it has.',
    async verify() {
      const top = await evalIn('ycombinator.com', `document.querySelector('.titleline a')?.innerText`);
      const r = await answerCheck(/\d+\s*points?/i);
      if (typeof top === 'string' && top && !r.facts.toLowerCase().includes(top.toLowerCase().slice(0, 20))) { r.reasons.push('title of the first story was not given'); r.pass = false; }
      return r;
    },
  },
  {
    id: 'maps-route',
    app: 'Google Maps (real service)',
    url: 'https://www.google.com/maps',
    frag: 'google.com/maps',
    count: '0',
    prompt: 'On Google Maps find the driving distance and time from Dubai Mall to Dubai International Airport Terminal 3 and tell me both.',
    async verify() { return answerCheck(/[0-9]+(.[0-9]+)? ?km/i, /[0-9]+ ?(min|minutes)/i); },
  },
  {
    id: 'youtube-first',
    app: 'YouTube (real service)',
    url: 'https://www.youtube.com/',
    frag: 'youtube.com',
    count: '0',
    prompt: 'On YouTube search for "Excalidraw tutorial", open the first video result and tell me its title and the channel that uploaded it.',
    async verify() {
      const t = await evalIn('youtube.com/watch', 'document.title');
      const r = await answerCheck(/excalidraw/i);
      if (typeof t !== 'string' || !t.includes('YouTube')) { r.reasons.push('no video page is open'); r.pass = false; }
      return r;
    },
  },
  {
    id: 'npm-version',
    app: 'npm registry site (real service)',
    url: 'https://www.npmjs.com/',
    frag: 'npmjs.com',
    count: '0',
    prompt: 'On npmjs.com find the package "zod" and tell me its latest version number and its weekly download count.',
    async verify() {
      const v = await evalIn('npmjs.com', "document.body.innerText");
      const m = typeof v === 'string' ? /([0-9]+[.][0-9]+[.][0-9]+)/.exec(v) : null;
      const r = await answerCheck(/[0-9]+[.][0-9]+[.][0-9]+/, /[0-9][0-9,.]*[0-9] ?[mMkK]?/);
      if (m && !r.facts.includes(m[1])) { r.reasons.push('the version given is not the one on the page (' + m[1] + ')'); r.pass = false; }
      return r;
    },
  },
  {
    id: 'shop-compare',
    app: 'Noon / Amazon.ae (real shop, read only)',
    url: 'https://www.amazon.ae/',
    frag: 'amazon.ae',
    count: '0',
    prompt: 'On Amazon.ae search for "Anker power bank 20000mAh" and tell me the names and prices (AED) of the first three results.',
    async verify() { return answerCheck(/AED|د.إ/i, /anker/i); },
  },
];

// Elements that were already in the scene when the task began: never judged, never counted.
let baseline = new Set();
const wanted = only ? only.split(',') : TASKS.map(t => t.id);
const results = [];

async function toolCounts(mark) {
  return evalIn('sidepanel.html', `(async () => { const db = await new Promise(r => { const q = indexedDB.open('nanobrowser'); q.onsuccess = () => r(q.result); });
    const all = s => new Promise(r => { const o = []; const c = db.transaction(s).objectStore(s).openCursor(); c.onsuccess = () => { const x = c.result; if (x) { o.push(x.value); x.continue(); } else r(o); }; });
    const cs = (await all('conversations')).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    const ents = await all('entries');
    const mine = cs.find(c => ents.some(e => e.conversationId === c.id && e.message?.role === 'user' && JSON.stringify(e.message.parts).includes(${JSON.stringify(mark)})));
    if (!mine) return { invalid: 'no conversation holds this task' };
    const es = ents.filter(e => e.conversationId === mine.id).flatMap(e => e.message?.parts || []).filter(p => p.type === 'tool-result');
    return es.reduce((a, p) => (a[p.toolName] = (a[p.toolName] || 0) + 1, a), {}); })()`);
}

for (const task of TASKS.filter(t => wanted.includes(t.id))) {
  const started = Date.now();
  // A clean page, verified: every tab of every benchmark app is closed (a stale tab re-saves its old scene), the origin's data is wiped, and the page is opened again; if
  // it still holds any object the whole thing is repeated. A run on a cluttered scene measures the clutter, not the extension.
  let clean = false;
  for (let attempt = 0; attempt < 4 && !clean; attempt++) {
    const c = await cdp();
    const { result: { targetInfos: old } } = await c.send('Target.getTargets');
    for (const t of old.filter(x => x.type === 'page' && TASKS.some(k => x.url.includes(k.frag)))) await c.send('Target.closeTarget', { targetId: t.targetId });
    await sleep(2000);
    await c.send('Storage.clearDataForOrigin', { origin: new URL(task.url).origin, storageTypes: 'all' });
    const { result: { targetId } } = await c.send('Target.createTarget', { url: task.url });
    await c.send('Target.activateTarget', { targetId });
    c.close();
    await sleep(9000);
    let n = await evalIn(task.frag, task.count);
    // Editors restore an old scene from outside the origin's wiped storage: empty it the way a user would (select all, Delete) and check again.
    if (n !== 0) { await clearScene(task.frag); await sleep(1500); n = await evalIn(task.frag, task.count); }
    clean = n === 0;
    if (!clean) console.log(task.id, 'scene not empty (' + JSON.stringify(n) + '), retrying');
  }
  if (!clean) { results.push({ id: task.id, app: task.app, pass: false, invalid: true, reasons: ['could not get an empty scene: the run did not start'] }); console.log(task.id, 'INVALID (scene never empty)'); continue; }
  { const b = await evalIn(task.frag, EXCALIDRAW_STATE); baseline = new Set(Array.isArray(b) ? b.map(e => e.id) : []); }
  const open = spawn('node', [join(here, 'open-panel.mjs'), task.frag], { stdio: 'ignore' });
  await new Promise(r => open.on('exit', r));
  let signedIn = false;
  for (let i = 0; i < 20 && !signedIn; i++) {
    const t = await evalIn('sidepanel.html', 'document.body.innerText');
    signedIn = typeof t === 'string' && /Signed in to Xroga/.test(t) && !/session unavailable/i.test(t);
    if (!signedIn) await sleep(6000);
  }
  if (!signedIn) { results.push({ id: task.id, app: task.app, pass: false, invalid: true, reasons: ['panel never signed in: the run did not start'] }); console.log(task.id, 'INVALID (not signed in)'); continue; }
  const taskFile = join(here, '..', '.canvas-bench-task.txt');
  writeFileSync(taskFile, task.prompt);
  const logFile = join(here, '..', '.canvas-bench-' + task.id + '.log');
  currentLog = logFile; currentPrompt = task.prompt;
  const drive = spawn('node', [join(here, 'driver-realpanel.mjs'), extId, taskFile, logFile, '8'], { stdio: 'ignore', env: { ...process.env, NEWCHAT: '1' } });
  await new Promise(r => drive.on('exit', r));
  const seconds = Math.round((Date.now() - started) / 1000);
  const verdict = await task.verify();
  const calls = await toolCounts(task.prompt.slice(0, 40)).catch(() => ({}));
  const total = typeof calls === 'object' && calls ? Object.values(calls).reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0) : null;
  results.push({ id: task.id, app: task.app, seconds, pass: verdict.pass, reasons: verdict.reasons, toolCalls: calls, totalToolCalls: total, facts: verdict.facts });
  console.log(task.id, verdict.pass ? 'PASS' : 'FAIL', seconds + 's', verdict.reasons.join('; '));
  writeFileSync(outFile, JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
}
const passed = results.filter(r => r.pass).length;
console.log('passed ' + passed + ' of ' + results.length);
