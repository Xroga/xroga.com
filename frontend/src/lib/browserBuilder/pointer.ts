/**
 * Hear what the preview raises while the reader uses it, save it as a PDF or a picture, and follow links to other pages of
 * the site. The script runs inside the sealed preview frame and only sends short descriptions to its own parent.
 * Changes to a page are asked for in words, so there is no pointing or clicking to choose a part.
 */
import { WHERE, messageOf } from './places';

/** Draws the page as one picture and sends it to its parent through the page's own send(). Shared by every preview script. */
export const PICTURE_JS = `function picture(){var w=Math.max(document.documentElement.scrollWidth,document.documentElement.clientWidth),h=Math.max(document.documentElement.scrollHeight,document.body.scrollHeight);if(w*h>16000000){var k=Math.sqrt(16000000/(w*h));w=Math.floor(w*k);h=Math.floor(h*k)}
var css='';[].forEach.call(document.styleSheets,function(sh){try{[].forEach.call(sh.cssRules,function(r){css+=r.cssText+' '})}catch(x){}});
var clone=document.documentElement.cloneNode(true);[].forEach.call(clone.querySelectorAll('script,iframe,link'),function(x){x.remove()});
var svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><foreignObject width="100%" height="100%"><style>'+css.replace(/</g,'&lt;')+'</style>'+new XMLSerializer().serializeToString(clone)+'</foreignObject></svg>';
var img=new Image();img.onload=function(){var c=document.createElement('canvas');c.width=w;c.height=h;var x=c.getContext('2d');x.fillStyle=getComputedStyle(document.body).backgroundColor||'#fff';x.fillRect(0,0,w,h);x.drawImage(img,0,0);try{send({image:c.toDataURL('image/png')})}catch(y){send({imageFailed:true})}};
img.onerror=function(){send({imageFailed:true})};img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)}`;

const SCRIPT = (nonce: string) => `<script>(function(){
var N=${JSON.stringify(nonce)};
function send(m){m.xrogaPointer=N;parent.postMessage(m,'*')}
addEventListener('error',function(e){if(e.message)send({error:String(e.message),at:window.__at?__at(e.error,e.filename):""})});
addEventListener('unhandledrejection',function(e){send({error:String((e.reason&&e.reason.message)||e.reason),at:window.__where?__where(e.reason):""})});
${PICTURE_JS}
addEventListener('message',function(e){if(e.source===parent&&e.data&&e.data.xrogaImage===N){picture();return}
if(e.source===parent&&e.data&&e.data.xrogaPrint===N){print();return}});

// A sealed page would resolve a link against Xroga's own address. A place on the page is scrolled to, and another page
// of the site is asked for. A link the page's own script already handled is left alone.
addEventListener('click',function(e){var a=!e.defaultPrevented&&e.target&&e.target.closest&&e.target.closest('a[href]');if(!a)return;var to=a.getAttribute('href');
if(to.charAt(0)==='#'){e.preventDefault();location.hash=to}else if(!/^([a-z][a-z0-9+.-]*:|\\/\\/)/i.test(to)){e.preventDefault();send({go:to})}});
})();</script>`;

/** Placed first in the page, so an error raised while it opens is heard too. */
export function withPointer(page: string, nonce: string): string {
  return page.includes('<head>') ? page.replace('<head>', () => '<head>' + SCRIPT(nonce)) : SCRIPT(nonce) + page;
}

const short = (value: unknown, length: number) => (typeof value === 'string' ? value.slice(0, length) : '');

/** What the frame sent, if it is from this preview. The page is the model's own code, so everything is cut to size. */
export function readPointer(data: unknown, nonce: string): { error?: string; go?: string; image?: string; imageFailed?: true } | undefined {
  const message = data as { xrogaPointer?: unknown; error?: unknown; at?: unknown; go?: unknown; image?: unknown; imageFailed?: unknown } | null;
  if (!message || message.xrogaPointer !== nonce) return;
  if (typeof message.image === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(message.image)) return { image: message.image };
  if (message.imageFailed) return { imageFailed: true };
  if (message.go) return { go: short(message.go, 300) };
  return message.error ? { error: messageOf(short(message.error, 300)) + (short(message.at, 700).startsWith(WHERE) ? short(message.at, 700) : '') } : undefined;
}

export const errorNote = (error: string) => `While the person used the preview it raised this error. Fix its cause:\n${error}`;
