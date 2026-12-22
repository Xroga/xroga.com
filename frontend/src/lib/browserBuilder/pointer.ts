/**
 * Hear what the preview raises while the reader uses it, save it as a PDF or a picture, and follow links to other pages of
 * the site. The script runs inside the sealed preview frame and only sends short descriptions to its own parent.
 * The person can also edit the page by hand when they turn editing on (see visualEdit.ts).
 */
import { EDIT_JS, readVisualEdit, type VisualEdit } from './visualEdit';
/** Draws the page as one picture and sends it to its parent through the page's own send(). Shared by every preview script. */
export const PICTURE_JS = `function picture(){var w=Math.max(document.documentElement.scrollWidth,document.documentElement.clientWidth),h=Math.max(document.documentElement.scrollHeight,document.body.scrollHeight);if(w*h>16000000){var k=Math.sqrt(16000000/(w*h));w=Math.floor(w*k);h=Math.floor(h*k)}
var css='';[].forEach.call(document.styleSheets,function(sh){try{[].forEach.call(sh.cssRules,function(r){css+=r.cssText+' '})}catch(x){}});
var clone=document.documentElement.cloneNode(true);[].forEach.call(clone.querySelectorAll('script,iframe,link'),function(x){x.remove()});
var svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><foreignObject width="100%" height="100%"><style>'+css.replace(/</g,'&lt;')+'</style>'+new XMLSerializer().serializeToString(clone)+'</foreignObject></svg>';
var img=new Image();img.onload=function(){var c=document.createElement('canvas');c.width=w;c.height=h;var x=c.getContext('2d');x.fillStyle=getComputedStyle(document.body).backgroundColor||'#fff';x.fillRect(0,0,w,h);x.drawImage(img,0,0);try{send({image:c.toDataURL('image/png')})}catch(y){send({imageFailed:true})}};
img.onerror=function(){send({imageFailed:true})};img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)}`;

/** What reports a raised error or a failed request to the page that holds the preview. */
const WATCH = (nonce: string) => `var N=${JSON.stringify(nonce)};
function send(m){m.xrogaPointer=N;parent.postMessage(m,'*')}
addEventListener('error',function(e){if(e.message)send({error:String(e.message)})});
addEventListener('unhandledrejection',function(e){send({error:String((e.reason&&e.reason.message)||e.reason)})});
// A request that fails (the service is unreachable, has moved, or refuses pages from other sites) or is answered with a server error is
// heard even when the page catches it and shows its own message, so the builder repairs it without the person asking. A refused or
// missing item (4xx) is an ordinary answer and is not reported.
var realFetch=window.fetch;
if(realFetch)window.fetch=function(){var a=arguments,u=String((a[0]&&a[0].url)||a[0]).slice(0,160);
return realFetch.apply(this,a).then(function(r){if(r.status>=500)send({error:'A request this page makes failed: '+u+' answered with status '+r.status+'. The service may have changed. Look up its current address and use it.'});
else if(r.status!==404&&/json/i.test(r.headers.get('content-type')||''))r.clone().text().then(function(t){if(t.length>20000)return;var j;try{j=JSON.parse(t)}catch(x){return}
if(j&&typeof j==='object'&&!Array.isArray(j)&&(j.success===false||j.ok===false||j.status==='error'||(j.errors&&j.errors.length)||(j.error&&!j.data))){var m=j.message||(j.errors&&j.errors[0]&&(j.errors[0].message||j.errors[0]))||j.error||'';
send({error:'The service answered a request this page makes with a failure: '+u+' said: '+String(typeof m==='string'?m:JSON.stringify(m)).slice(0,160)+'. If this is an ordinary answer to what was typed (nothing found), change nothing. If it says the service moved, changed or was retired, find its current address or version and use it. If it now needs a key or a sign-up, use another free public service that gives the same facts without one, or the facts you know, say so in the answer, and never ask the person for a key.'})}}).catch(function(){});
return r},function(e){
if(!(e&&e.name==='AbortError'))send({error:'A request this page makes failed: '+u+' ('+String((e&&e.message)||e).slice(0,60)+'). The service may have moved, changed its address or refuse pages from other sites. Look up its current address and use it.'});throw e})};`;

const SCRIPT = (nonce: string) => `<script>(function(){
${WATCH(nonce)}
${PICTURE_JS}
addEventListener('message',function(e){if(e.source===parent&&e.data&&e.data.xrogaImage===N){picture();return}
if(e.source===parent&&e.data&&e.data.xrogaPrint===N){print();return}});
${EDIT_JS}

// A sealed page would resolve a link against Xroga's own address. A place on the page is scrolled to, and another page
// of the site is asked for. A link the page's own script already handled is left alone.
addEventListener('click',function(e){var a=!e.defaultPrevented&&e.target&&e.target.closest&&e.target.closest('a[href]');if(!a)return;var to=a.getAttribute('href');
if(to.charAt(0)==='#'){e.preventDefault();location.hash=to}else if(!/^([a-z][a-z0-9+.-]*:|\\/\\/)/i.test(to)){e.preventDefault();send({go:to})}});
})();</script>`;

/** Placed first in the page, so an error raised while it opens is heard too. */
export function withPointer(page: string, nonce: string): string {
  return page.includes('<head>') ? page.replace('<head>', () => '<head>' + SCRIPT(nonce)) : SCRIPT(nonce) + page;
}

/** Only the watch, for a preview the panel shows: errors and failed requests reach the page that holds it. */
export function withWatch(page: string, nonce: string): string {
  const script = `<script>(function(){${WATCH(nonce)}})();</script>`;
  return page.includes('<head>') ? page.replace('<head>', () => '<head>' + script) : script + page;
}

const short = (value: unknown, length: number) => (typeof value === 'string' ? value.slice(0, length) : '');

/** What the frame sent, if it is from this preview. The page is the model's own code, so everything is cut to size. */
export function readPointer(data: unknown, nonce: string): { error?: string; go?: string; image?: string; imageFailed?: true; edit?: VisualEdit; scroll?: number } | undefined {
  const message = data as { xrogaPointer?: unknown; error?: unknown; go?: unknown; image?: unknown; imageFailed?: unknown; edit?: unknown } | null;
  if (!message || message.xrogaPointer !== nonce) return;
  if (message.edit) {
    const edit = readVisualEdit(message.edit);
    const scroll = Number((message.edit as { scroll?: unknown }).scroll);
    return edit ? { edit, ...(Number.isFinite(scroll) && scroll >= 0 ? { scroll } : {}) } : undefined;
  }
  if (typeof message.image === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(message.image)) return { image: message.image };
  if (message.imageFailed) return { imageFailed: true };
  if (message.go) return { go: short(message.go, 300) };
  return message.error ? { error: short(message.error, 300) } : undefined;
}

export const errorNote = (error: string) => `While the person used the preview it raised this error. Fix its cause:\n${error}`;
