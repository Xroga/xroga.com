// Opens the REAL side panel on the Excel tab of the login-session Chromium: a genuine mouse click (CDP Input events) inside an
// extension page is the user gesture chrome.sidePanel.open needs. Usage: node open-panel.mjs [url fragment of the target tab]
const id = 'ogebkgkppocnjeojdbkiokcpeaenonop';
const want = process.argv[2] || 'excel.cloud';
const v = await (await fetch('http://127.0.0.1:9333/json/version')).json();
const ws = new WebSocket(v.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
let n = 0; const w = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && w.has(m.id)) { w.get(m.id)(m); w.delete(m.id); } });
const send = (method, params = {}, sessionId) => new Promise(res => { const i = ++n; w.set(i, res); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const targets = async () => (await send('Target.getTargets')).result.targetInfos;
const page = (await targets()).find(t => t.type === 'page' && t.url.includes(want));
await send('Target.activateTarget', { targetId: page.targetId });
const { result: { targetId } } = await send('Target.createTarget', { url: `chrome-extension://${id}/sidepanel.html` });
await sleep(2500);
const s = (await send('Target.attachToTarget', { targetId, flatten: true })).result.sessionId;
const ev = async e => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }, s)).result.result?.value;
const tab = await ev(`chrome.tabs.query({}).then(ts => ts.find(t => (t.url || '').includes(${JSON.stringify(want)}))?.id)`);
await ev(`chrome.sidePanel.setOptions({ tabId: ${tab}, path: 'sidepanel.html', enabled: true })`);
await ev(`(() => { const b = document.createElement('button'); b.style.cssText = 'position:fixed;left:10px;top:10px;width:120px;height:50px;z-index:99999'; b.textContent = 'open'; b.onclick = () => { chrome.sidePanel.open({ tabId: ${tab} }).then(() => { window.__r = 'opened'; }, e => { window.__r = String(e); }); }; document.body.append(b); })()`);
await send('Target.activateTarget', { targetId });
for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: 60, y: 35, button: 'left', clickCount: 1 }, s);
await sleep(2500);
console.log('sidePanel.open ->', await ev('window.__r'));
await send('Target.closeTarget', { targetId });
await send('Target.activateTarget', { targetId: page.targetId });
await sleep(1000);
console.log((await targets()).filter(t => t.type === 'page').map(t => t.url.slice(0, 60)).join(' | '));
ws.close();
