// Drives the REAL side panel (docked) over raw CDP: types a task and logs the panel text until it settles. Never clicks Allow/Deny.
// Usage: node driver-realpanel.mjs <extension id> <task file> <log file> [max minutes]
import { readFileSync, appendFileSync, writeFileSync } from 'node:fs';
const [id, taskFile, logFile, maxMin = '15'] = process.argv.slice(2);
const task = readFileSync(taskFile, 'utf8').trim();
const log = l => appendFileSync(logFile, l + '\n'); writeFileSync(logFile, '');
const v = await (await fetch('http://127.0.0.1:9333/json/version')).json();
const ws = new WebSocket(v.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
let n = 0; const w = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && w.has(m.id)) { w.get(m.id)(m); w.delete(m.id); } });
const send = (method, params = {}, sessionId) => new Promise(res => { const i = ++n; w.set(i, res); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
const { result: { targetInfos } } = await send('Target.getTargets');
const candidates = targetInfos.filter(x => x.type === 'page' && x.url.includes(id + '/sidepanel.html'));
let t;
for (const c of candidates) {
  const sid = (await send('Target.attachToTarget', { targetId: c.targetId, flatten: true })).result.sessionId;
  const width = (await send('Runtime.evaluate', { expression: 'innerWidth', returnByValue: true }, sid)).result.result?.value;
  // The real docked panel is narrow; a helper tab is full width and a closed one has no size.
  if (width > 0 && width < 800) { t = c; break; }
}
t ??= candidates[0];
if (!t) throw new Error('no panel target');
const { result: { sessionId } } = await send('Target.attachToTarget', { targetId: t.targetId, flatten: true });
const ev = async expr => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId)).result.result?.value;
log('panel info ' + JSON.stringify(await ev(`({w: innerWidth, h: innerHeight, vis: document.visibilityState, tabs: chrome.tabs.query({active:true,currentWindow:true}).then(t=>t.map(x=>x.url))})`).catch(()=>null)));
log('active tab ' + JSON.stringify(await ev(`chrome.tabs.query({active:true,currentWindow:true}).then(t=>t.map(x=>x.url))`)));
if (process.env.DRY) process.exit(0);
if (process.env.RESUME) { log('resume ' + await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>/^resume$/i.test(b.textContent.trim()));if(!b)return 'none';b.click();return 'clicked'})()`)); } else {
if (process.env.ATTACH) {
  const doc = (await send('DOM.getDocument', {}, sessionId)).result.root.nodeId;
  const q = (await send('DOM.querySelector', { nodeId: doc, selector: 'input[type=file]' }, sessionId)).result.nodeId;
  await send('DOM.setFileInputFiles', { nodeId: q, files: [process.env.ATTACH] }, sessionId);
  log('attached'); await new Promise(r => setTimeout(r, 1500));
}
const esc = JSON.stringify(task);
if (process.env.NEWCHAT) { log('newchat ' + await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>/new chat/i.test(b.getAttribute('aria-label')||b.textContent));if(!b)return 'none';b.click();return 'clicked'})()`)); await new Promise(r=>setTimeout(r,800)); log('confirm ' + await ev(`(()=>{const bs=[...document.querySelectorAll('button')].filter(b=>/^new chat$/i.test((b.getAttribute('aria-label')||b.textContent).trim()));if(bs.length<2)return 'no dialog';bs[bs.length-1].click();return 'clicked'})()`)); await new Promise(r=>setTimeout(r,1000)); }
log('fill ' + await ev(`(()=>{const ta=document.querySelector('textarea');const s=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set;s.call(ta,${esc});ta.dispatchEvent(new Event('input',{bubbles:true}));return ta.value.length})()`));
await new Promise(r => setTimeout(r, 500));
log('send ' + await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>/send/i.test(b.getAttribute('aria-label')||b.textContent));if(!b)return 'no button';b.click();return 'clicked'})()`));
}
let last = '', stable = 0; const end = Date.now() + Number(maxMin) * 60000;
while (Date.now() < end) {
  await new Promise(r => setTimeout(r, 10000));
  const text = await ev('document.body.innerText');
  const norm = t => t.replace(/[0-9]+ (second|minute|hour)s? ago|now|just now/g, '#');
  if (norm(text) !== norm(last)) { log('--- ' + new Date().toISOString() + '\n' + text.slice(-3500)); last = text; stable = 0; } else stable++;
  const busy = await ev(`[...document.querySelectorAll('button')].some(b=>/stop/i.test(b.getAttribute('aria-label')||b.textContent))`);
  if (!busy && stable >= 3) break;
}
log('DONE'); ws.close();
