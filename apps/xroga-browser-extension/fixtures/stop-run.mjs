// Presses Stop in the real side panel if a run is going (the person's own control; nothing is approved or denied).
const v = await (await fetch('http://127.0.0.1:9333/json/version')).json();
const ws = new WebSocket(v.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
let n = 0; const w = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && w.has(m.id)) { w.get(m.id)(m); w.delete(m.id); } });
const send = (method, params = {}, sessionId) => new Promise(res => { const i = ++n; w.set(i, res); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
const page = (await send('Target.getTargets')).result.targetInfos.find(t => t.type === 'page' && t.url.includes('sidepanel.html'));
const s = (await send('Target.attachToTarget', { targetId: page.targetId, flatten: true })).result.sessionId;
const r = await send('Runtime.evaluate', { expression: `(() => { const b = [...document.querySelectorAll('button')].find(b => /^stop$/i.test((b.getAttribute('aria-label') || b.textContent).trim())); if (!b) return 'idle'; b.click(); return 'stopped'; })()`, returnByValue: true }, s);
console.log(r.result.result.value);
ws.close();
