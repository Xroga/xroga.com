// Sets the developer effort mode of the extension in the login-session Chromium: none, adaptive or high (unset means high).
// Usage: node effort-mode.mjs <none|adaptive|high>
const mode = process.argv[2];
if (!['none', 'adaptive', 'high'].includes(mode)) throw new Error('mode must be none, adaptive or high');
const v = await (await fetch('http://127.0.0.1:9333/json/version')).json();
const ws = new WebSocket(v.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
let n = 0; const w = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && w.has(m.id)) { w.get(m.id)(m); w.delete(m.id); } });
const send = (method, params = {}, sessionId) => new Promise(res => { const i = ++n; w.set(i, res); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
const page = (await send('Target.getTargets')).result.targetInfos.find(t => t.type === 'page' && t.url.includes('sidepanel.html'));
const s = (await send('Target.attachToTarget', { targetId: page.targetId, flatten: true })).result.sessionId;
const r = await send('Runtime.evaluate', { expression: `chrome.storage.local.set({ xroga_effort_mode: '${mode}' }).then(() => chrome.storage.local.get('xroga_effort_mode')).then(x => JSON.stringify(x))`, awaitPromise: true, returnByValue: true }, s);
console.log('mode', r.result.result.value);
ws.close();
