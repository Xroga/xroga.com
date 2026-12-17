const v = await (await fetch('http://127.0.0.1:9333/json/version')).json();
const ws = new WebSocket(v.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
let n=0; const w=new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && w.has(m.id)) { w.get(m.id)(m); w.delete(m.id); } });
const send=(method,params={},sessionId)=>new Promise(res=>{const i=++n;w.set(i,res);ws.send(JSON.stringify({id:i,method,params,sessionId}))});
const ts=(await send('Target.getTargets')).result.targetInfos.filter(t=>t.type==='page'&&t.url.includes('sidepanel.html'));
let s;for(const t of ts){const a=(await send('Target.attachToTarget',{targetId:t.targetId,flatten:true})).result.sessionId;const r=await send('Runtime.evaluate',{expression:'innerWidth',returnByValue:true},a);if(r.result.result.value<700){s=a;break}}
const ev=async x=>(await send('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true},s)).result.result?.value;
// Stand-in for the paired Workspace: the panel is told it is connected and the voice bridge answers with fixed text.
await ev(`(()=>{window.__sent=[];const orig=chrome.runtime.sendMessage.bind(chrome.runtime);chrome.runtime.sendMessage=(m,...r)=>{if(m?.type==='xroga.browser.connection.v1')return Promise.resolve({paired:true,direct:true,voice:true});if(m?.type==='xroga.browser.voice.v1'){window.__sent.push(m.base64.length);return new Promise(res=>setTimeout(()=>res({text:'hello from segment '+window.__sent.length}),300))}return orig(m,...r)};})()`);
await new Promise(r=>setTimeout(r,6000));
console.log('button disabled?', await ev(`document.querySelector('button[aria-label="Voice input"]')?.disabled`));
console.log('click', await ev(`(()=>{const b=document.querySelector('button[aria-label="Voice input"]');if(!b)return 'none';b.click();return 'clicked'})()`));
await new Promise(r=>setTimeout(r,4000));
console.log('bar', await ev(`!!document.querySelector('[data-testid="dictation-bar"]')`), 'wave', await ev(`!!document.querySelector('[data-testid="voice-wave"]')`));
console.log('notices', await ev(`[...document.querySelectorAll('[role=alert],[role=status]')].map(e=>e.innerText).join(' | ').slice(0,300)`));
console.log('level samples nonzero:', await ev(`(()=>{const c=document.querySelector('[data-testid="voice-wave"]');const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let k=0;for(let i=3;i<d.length;i+=4)if(d[i]>0)k++;return k})()`));
await new Promise(r=>setTimeout(r,3000));
console.log('stop', await ev(`(()=>{const b=document.querySelector('button[aria-label="Stop recording"]');if(!b)return 'none';b.click();return 'stopped'})()`));
await new Promise(r=>setTimeout(r,5000));
console.log('segments sent', await ev(`window.__sent.length`), '| input:', await ev(`document.querySelector('#nb-composer-input')?.value`));
console.log('notices', await ev(`[...document.querySelectorAll('[role=alert],[role=status]')].map(e=>e.innerText).join(' | ').slice(0,300)`));
ws.close();
