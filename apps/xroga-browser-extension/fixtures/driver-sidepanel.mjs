// Opens the real side panel on the tab whose address contains the pattern (a user gesture is simulated through the service worker, over raw CDP) and lists the targets.
// Usage: node driver-sidepanel.mjs <extension id> <url pattern>
const [id, pattern] = process.argv.slice(2);
const version = await (await fetch('http://127.0.0.1:9333/json/version')).json();
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let n = 0;
const waiting = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } });
const send = (method, params = {}, sessionId) => new Promise(res => { const i = ++n; waiting.set(i, res); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
const { result: { targetInfos } } = await send('Target.getTargets');
const sw = targetInfos.find(t => t.type === 'service_worker' && t.url.includes(id));
const page = targetInfos.find(t => t.type === 'page' && t.url.includes(pattern));
if (!sw || !page) throw new Error('missing target ' + JSON.stringify({ sw: !!sw, page: !!page }));
await send('Target.activateTarget', { targetId: page.targetId });
const { result: { sessionId } } = await send('Target.attachToTarget', { targetId: sw.targetId, flatten: true });
const q = await send('Runtime.evaluate', { expression: `chrome.tabs.query({}).then(ts => ts.find(t => (t.url || '').includes(${JSON.stringify(pattern)}))?.id)`, awaitPromise: true, returnByValue: true }, sessionId);
const tabId = q.result.result.value;
const o = await send('Runtime.evaluate', { expression: `chrome.sidePanel.open({ tabId: ${tabId} }).then(() => 'opened', e => String(e))`, awaitPromise: true, userGesture: true, returnByValue: true }, sessionId);
console.log('tab', tabId, 'sidePanel.open ->', JSON.stringify(o.result.result?.value ?? o.result));
await new Promise(r => setTimeout(r, 2500));
const after = await send('Target.getTargets');
console.log(after.result.targetInfos.map(t => `${t.type} ${t.url.slice(0, 90)}`).join('\n'));
ws.close();
