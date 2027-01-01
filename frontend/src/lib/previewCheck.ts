/**
 * Tries a built site's controls in the reader's own browser, in the same sealed frame as the preview. Nothing is sent
 * anywhere: the frame has no origin, links that leave the page and form submissions are stopped, and only the list of
 * what happened comes back to the page that opened it.
 */
import { buildInlinePreviewDocument } from './landingPreview';
import { withMemoryStorage } from './isolatedPreview';
import { WHERE } from './browserBuilder/places';

/** Scripts, and forms so that a form's own handler runs. The guard stops every submission; there is no origin or popup. */
export const CHECK_SANDBOX = 'allow-scripts allow-forms';

export interface PreviewCheckReport {
  pressed: number;
  /** Controls that raised a script error when used. */
  failed: { name: string; error: string }[];
  /** Controls that changed nothing that could be observed. */
  quiet: string[];
  /** Errors raised while the page was opening. */
  loadErrors: string[];
  /** Whether keys and a pointer on the screen changed anything that could be seen. */
  responded?: boolean;
  /** Whether the page draws on a canvas, which a test cannot always read. */
  canvas?: boolean;
  /** Whether anything was drawn on a canvas; absent when that could not be seen. */
  drawn?: boolean;
}

const CONTROLS = 'button,[role="button"],input[type="button"],input[type="submit"],input[type="reset"],input[type="checkbox"],input[type="radio"],select,summary,a[href^="#"]';

const GUARD = `<script>(function(){var errors=window.__xrogaErrors=[];
addEventListener('error',function(e){var t=e.target;if(t&&t.tagName==='IMG'&&/^https:/.test(t.src))errors.push('The picture '+t.src.slice(0,200)+' did not load. Use one that exists, or draw it.')},true);
// A browser extension (a wallet, a blocker) also runs in here; what it raises is not the page's fault.
addEventListener('error',function(e){if(/-extension:/.test(e.filename+' '+(e.error&&e.error.stack)))return;errors.push(String(e.message||'A file did not load')+(window.__at?__at(e.error,e.filename):''))});
addEventListener('securitypolicyviolation',function(e){errors.push('The browser blocked a request this page makes ('+String(e.blockedURI).slice(0,120)+'). Use an https address; a script or package can come from cdn.jsdelivr.net or esm.sh, or be written in the page.')});
addEventListener('unhandledrejection',function(e){if(/-extension:/.test(e.reason&&e.reason.stack))return;errors.push(String(e.reason&&e.reason.message||e.reason)+(window.__where?__where(e.reason):''))});
window.alert=function(){window.__xrogaSaid=true};window.confirm=function(){window.__xrogaSaid=true;return true};window.prompt=function(){window.__xrogaSaid=true;return ''};
window.open=function(){return null};window.print=function(){window.__xrogaSaid=true};
// Only in this test: what is drawn is counted and WebGL keeps its picture, so a canvas can be judged; and frames go on
// in a tab that is not in view, where a browser would otherwise stop them and nothing would ever be drawn.
var draw=window.__xrogaDraw={asked:0,drawn:0};
if(window.HTMLCanvasElement){var context=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,options){if(/^(2d|webgl2?|experimental-webgl)$/.test(type)){draw.asked++;if(type!=='2d')options=Object.assign({},options,{preserveDrawingBuffer:true})}return context.call(this,type,options)}}
[[window.CanvasRenderingContext2D,['fill','stroke','fillRect','strokeRect','drawImage','fillText','strokeText','putImageData']],[window.WebGLRenderingContext,['drawArrays','drawElements']],[window.WebGL2RenderingContext,['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced','drawRangeElements']]].forEach(function(kind){if(!kind[0])return;kind[1].forEach(function(name){var own=kind[0].prototype[name];if(own)kind[0].prototype[name]=function(){draw.drawn++;return own.apply(this,arguments)}})});
if(window.requestAnimationFrame){var frame=window.requestAnimationFrame.bind(window),cancel=window.cancelAnimationFrame.bind(window),waiting={};window.requestAnimationFrame=function(run){var id,done=false,once=function(at){if(done)return;done=true;clearTimeout(waiting[id]);delete waiting[id];run(at===undefined?performance.now():at)};id=frame(once);waiting[id]=setTimeout(once,120);return id};window.cancelAnimationFrame=function(id){clearTimeout(waiting[id]);delete waiting[id];cancel(id)}}
// A sealed page resolves every link, even "#section", against another address and would be replaced, so no link navigates.
document.addEventListener('click',function(e){var a=e.target&&e.target.closest&&e.target.closest('a[href]');if(!a)return;var to=a.getAttribute('href');e.preventDefault();if(to.length>1&&to.charAt(0)==='#'){var mark=document.getElementById(to.slice(1));if(mark){mark.scrollIntoView();window.__xrogaSaid=true}}},true);
document.addEventListener('submit',function(e){e.preventDefault()},true);})();</script>`;

const runner = (nonce: string) => `<script>addEventListener('load',function(){setTimeout(async function(){
var errors=window.__xrogaErrors||[],loadErrors=errors.slice(0,5),failed=[],quiet=[],pressed=0;
var wait=function(){return new Promise(function(r){setTimeout(r,60)})};
var shown=function(el){var s=getComputedStyle(el);return !el.disabled&&s.display!=='none'&&s.visibility!=='hidden'&&el.getClientRects().length>0};
var name=function(el){return String(el.getAttribute('aria-label')||el.innerText||el.value||el.getAttribute('title')||el.id||el.tagName).replace(/\\s+/g,' ').trim().slice(0,40)||el.tagName};
var sample={number:'5',email:'test@example.com',tel:'5550100',date:'2030-01-15',time:'12:00',url:'https://example.com',password:'Test-1234'};
document.querySelectorAll('input:not([type]),input[type="text"],input[type="search"],input[type="number"],input[type="email"],input[type="tel"],input[type="date"],input[type="time"],input[type="url"],input[type="password"],textarea').forEach(function(el){if(!el.value){el.value=sample[el.type]||'Test';el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))}});
await wait();
var list=Array.prototype.slice.call(document.querySelectorAll(${JSON.stringify(CONTROLS)}));
// A card or row that shows a pointer is pressed by people too.
Array.prototype.forEach.call(document.body.querySelectorAll('div,li,article,section,span,tr'),function(e){if(getComputedStyle(e).cursor==='pointer'&&getComputedStyle(e.parentElement).cursor!=='pointer'&&!e.closest('button,a,label,[role="button"]')&&!e.querySelector('button,a,input,select'))list.push(e)});
list=list.slice(0,40);
// The pointer goes to each control before it is used, so whoever is watching sees what is being tried.
var pointer=document.createElement('div');pointer.setAttribute('aria-hidden','true');
pointer.style.cssText='position:fixed;left:50%;top:50%;width:26px;height:26px;margin:-4px 0 0 -4px;z-index:2147483647;pointer-events:none;transition:left .14s ease,top .14s ease';
pointer.innerHTML='<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 3l16 8-7 2-3 7z" fill="#006aff" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
document.documentElement.appendChild(pointer);
for(var i=0;i<list.length;i++){var el=list[i];if(!el.isConnected||!shown(el))continue;
if(el.scrollIntoView)el.scrollIntoView({block:'nearest'});var spot=el.getBoundingClientRect();pointer.style.left=(spot.left+spot.width/2)+'px';pointer.style.top=(spot.top+spot.height/2)+'px';
parent.postMessage({xrogaCheck:${JSON.stringify(nonce)},step:i+1},'*');await new Promise(function(r){setTimeout(r,160)});
// Using what is already chosen, or a form the browser itself holds back, rightly changes nothing.
var rests=el.matches('[aria-pressed="true"],[aria-selected="true"],[aria-current],.active,.current,.selected,input[type="radio"]:checked,input[type="reset"]')||(el.form&&el.type==='submit'&&!el.form.checkValidity())||!!document.querySelector('canvas');
var before=errors.length,moved=0,place=scrollY+location.hash,state=String(el.checked)+el.value;window.__xrogaSaid=false;
var alertsNow=function(){return Array.prototype.filter.call(document.querySelectorAll('[role="alert"]'),function(a){return shown(a)&&a.innerText.trim()}).map(function(a){return a.innerText.replace(/\\s+/g,' ').trim().slice(0,160)})};
var alertsBefore=alertsNow();
var watch=new MutationObserver(function(m){moved+=m.length});watch.observe(document.documentElement,{subtree:true,childList:true,attributes:true,characterData:true});
try{if(el.tagName==='SELECT'){if(el.options.length>1){el.selectedIndex=(el.selectedIndex+1)%el.options.length;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))}}else el.click()}catch(error){errors.push(String(error&&error.message||error)+(window.__where?__where(error):''))}
await wait();
// What answers a little later is given that moment before it is called silent.
if(!moved&&!window.__xrogaSaid&&place===scrollY+location.hash)await new Promise(function(r){setTimeout(r,400)});
watch.disconnect();pressed++;
var answered=el.type==='submit'?[]:alertsNow().filter(function(t){return alertsBefore.indexOf(t)<0});
if(errors.length>before)failed.push({name:name(el),error:String(errors[before])});
else if(answered.length)failed.push({name:name(el),error:'The page showed an error message: '+answered[0]});
else if(!rests&&!moved&&place===scrollY+location.hash&&state===String(el.checked)+el.value&&!window.__xrogaSaid)quiet.push(name(el));}
pointer.remove();
// The page is then used as a person would: keys and a pointer on the screen, and whether anything answered is told truthfully.
var responded=false,drawn,canvas=!!document.querySelector('canvas');
try{
var fp=function(){var s=String(document.body.innerText.length)+'|'+document.body.innerText.slice(0,400)+'|'+document.querySelectorAll('*').length;
Array.prototype.forEach.call(document.querySelectorAll('canvas'),function(c){try{var u=c.toDataURL();s+='|'+u.length+u.slice(-40)}catch(e){}});
Array.prototype.slice.call(document.querySelectorAll('[style]'),0,80).forEach(function(e){s+=e.getAttribute('style')});return s};
var first=fp(),errorsBefore=errors.length;
var area=document.querySelector('canvas')||document.querySelector('main')||document.body;var box=area.getBoundingClientRect();var cx=box.left+box.width/2,cy=box.top+box.height/2;
var mouse=function(type,x,y){var down=type!=='mouseup'?1:0;try{area.dispatchEvent(new MouseEvent(type,{clientX:x,clientY:y,bubbles:true,cancelable:true,buttons:down}))}catch(e){}try{area.dispatchEvent(new PointerEvent(type.replace('mouse','pointer'),{clientX:x,clientY:y,bubbles:true,cancelable:true,pointerId:1,buttons:down}))}catch(e){}};
mouse('mousedown',cx,cy);mouse('mousemove',cx+40,cy+10);await wait();mouse('mousemove',cx+80,cy+20);mouse('mouseup',cx+80,cy+20);try{area.click()}catch(e){}
var send=function(type,key,code,kc){[document,window,document.activeElement,document.querySelector('canvas')].forEach(function(t){if(!t||!t.dispatchEvent)return;try{t.dispatchEvent(new KeyboardEvent(type,{key:key,code:code,keyCode:kc,which:kc,bubbles:true,cancelable:true}))}catch(e){}})};
var keys=[['Enter','Enter',13],[' ','Space',32],['ArrowRight','ArrowRight',39],['ArrowUp','ArrowUp',38],['ArrowLeft','ArrowLeft',37],['ArrowDown','ArrowDown',40],['d','KeyD',68],['w','KeyW',87]];
for(var k=0;k<keys.length;k++){send('keydown',keys[k][0],keys[k][1],keys[k][2]);await new Promise(function(r){setTimeout(r,180)});send('keyup',keys[k][0],keys[k][1],keys[k][2])}
await new Promise(function(r){setTimeout(r,300)});
responded=fp()!==first;
if(canvas&&window.__xrogaDraw&&window.__xrogaDraw.asked)drawn=window.__xrogaDraw.drawn>0;
if(errors.length>errorsBefore)failed.push({name:'the keyboard and the pointer',error:String(errors[errorsBefore]).slice(0,160)});
}catch(error){}
var visible=Array.prototype.some.call(document.body.querySelectorAll('*'),function(e){return shown(e)&&((e.innerText&&e.innerText.trim())||/^(CANVAS|IMG|SVG|VIDEO|IFRAME|PICTURE)$/i.test(e.tagName))});
if(!visible)loadErrors.push('The screen is empty after opening: nothing is shown.');
var over=document.documentElement.scrollWidth-innerWidth;if(innerWidth&&over>24)loadErrors.push('The page is '+over+'px wider than the '+innerWidth+'px screen, so it slides sideways and things look oversized or cut off. Fit every part to the screen.');
parent.postMessage({xrogaCheck:${JSON.stringify(nonce)},report:{pressed:pressed,failed:failed,quiet:quiet,loadErrors:loadErrors,responded:responded,canvas:canvas,drawn:drawn}},'*');
},300)});</script>`;

export function previewCheckDocument(html: string, css: string, js: string, nonce: string): string {
  return previewCheckOf(buildInlinePreviewDocument(html, css, js), nonce);
}

/** A whole page, with what is needed to try it. */
export function previewCheckOf(document: string, nonce: string): string {
  const page = withMemoryStorage(document);
  const head = /<head(?:\s[^>]*)?>/i.exec(page)!;
  const body = /<body(?:\s[^>]*)?>/i.exec(page)!;
  // The guard listens before any of the site's own code runs; the runner is added ahead of it and waits for load.
  const start = head.index + head[0].length, inside = body.index + body[0].length;
  return page.slice(0, start) + GUARD + page.slice(start, inside) + runner(nonce) + page.slice(inside);
}

const text = (value: unknown) => String(value ?? '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 160);

/** An error's own words and the place it happened, each cut to size. */
const problem = (value: unknown) => {
  const [said, ...at] = String(value ?? '').split(WHERE);
  return text(said) + (at.length ? WHERE + at.join(' ').replace(/[\u0000-\u001f]/g, ' ').slice(0, 700) : '');
};

/** The frame runs untrusted code, so its report is read field by field. */
export function readPreviewCheckReport(value: unknown): PreviewCheckReport | undefined {
  const report = value as Partial<PreviewCheckReport> | undefined;
  if (!report || typeof report.pressed !== 'number' || !Array.isArray(report.failed) || !Array.isArray(report.quiet) || !Array.isArray(report.loadErrors)) return;
  return {
    pressed: Math.max(0, Math.min(40, Math.floor(report.pressed))),
    failed: report.failed.slice(0, 10).map(item => ({ name: text(item?.name), error: problem(item?.error) })),
    quiet: report.quiet.slice(0, 10).map(text),
    loadErrors: report.loadErrors.slice(0, 5).map(problem),
    responded: report.responded === true,
    canvas: report.canvas === true,
    ...(typeof report.drawn === 'boolean' ? { drawn: report.drawn } : {}),
  };
}

export function previewCheckHeadline(report: PreviewCheckReport): string {
  const problems = report.failed.length + report.loadErrors.length;
  const pressed = `${report.pressed} ${report.pressed === 1 ? 'control' : 'controls'}`;
  if (problems) return `Tried ${pressed} in your browser: ${problems} script ${problems === 1 ? 'error' : 'errors'} found`;
  return report.pressed ? `Tried ${pressed} in your browser: no script errors` : 'Opened in your browser: no script errors and no buttons to try';
}
