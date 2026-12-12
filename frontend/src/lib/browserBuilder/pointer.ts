/**
 * Point at a part of the preview to change it, and hear what the preview raises while the reader uses it. The script
 * runs inside the sealed preview frame and only sends short descriptions to its own parent. The idea is common to
 * visual builders (as in bolt.diy, Onlook and screenshot-to-code); the code is Xroga's own.
 */
export interface Picked { tag: string; text: string; selector: string; html: string }

/** Draws the page as one picture and sends it to its parent through the page's own send(). Shared by every preview script. */
export const PICTURE_JS = `function picture(){var w=Math.max(document.documentElement.scrollWidth,document.documentElement.clientWidth),h=Math.max(document.documentElement.scrollHeight,document.body.scrollHeight);if(w*h>16000000){var k=Math.sqrt(16000000/(w*h));w=Math.floor(w*k);h=Math.floor(h*k)}
var css='';[].forEach.call(document.styleSheets,function(sh){try{[].forEach.call(sh.cssRules,function(r){css+=r.cssText+' '})}catch(x){}});
var clone=document.documentElement.cloneNode(true);[].forEach.call(clone.querySelectorAll('script,iframe,link'),function(x){x.remove()});
var svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><foreignObject width="100%" height="100%"><style>'+css.replace(/</g,'&lt;')+'</style>'+new XMLSerializer().serializeToString(clone)+'</foreignObject></svg>';
var img=new Image();img.onload=function(){var c=document.createElement('canvas');c.width=w;c.height=h;var x=c.getContext('2d');x.fillStyle=getComputedStyle(document.body).backgroundColor||'#fff';x.fillRect(0,0,w,h);x.drawImage(img,0,0);try{send({image:c.toDataURL('image/png')})}catch(y){send({imageFailed:true})}};
img.onerror=function(){send({imageFailed:true})};img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)}`;

const SCRIPT = (nonce: string) => `<script>(function(){
var N=${JSON.stringify(nonce)},on=false,last=null;
function send(m){m.xrogaPointer=N;parent.postMessage(m,'*')}
addEventListener('error',function(e){if(e.message)send({error:String(e.message)})});
addEventListener('unhandledrejection',function(e){send({error:String((e.reason&&e.reason.message)||e.reason)})});
function mark(el){if(last){last.style.outline=last.__x||'';if(!last.getAttribute('style'))last.removeAttribute('style')}last=el;if(el){el.__x=el.style.outline;el.style.outline='2px solid #3b82f6'}}
function path(el){var out=[];while(el&&el.nodeType===1&&el!==document.body){if(el.id){out.unshift('#'+el.id);break}
var s=el.tagName.toLowerCase(),i=1,p=el;while((p=p.previousElementSibling))if(p.tagName===el.tagName)i++;out.unshift(s+':nth-of-type('+i+')');el=el.parentElement}if(el===document.body)out.unshift('body');return out.join(' > ')}
${PICTURE_JS}
addEventListener('message',function(e){if(e.source===parent&&e.data&&e.data.xrogaImage===N){picture();return}
if(e.source===parent&&e.data&&e.data.xrogaPrint===N){print();return}
if(e.source!==parent||!e.data||e.data.xrogaPoint!==N)return;on=!!e.data.on;if(!on)mark(null)});
addEventListener('mouseover',function(e){if(on)mark(e.target)},true);
var from=null;
addEventListener('pointerdown',function(e){if(!on)return;e.preventDefault();from={el:e.target,x:e.clientX,y:e.clientY}},true);
addEventListener('pointerup',function(e){if(!on||!from)return;var a=from;from=null;if(Math.abs(e.clientX-a.x)+Math.abs(e.clientY-a.y)<12)return;
var t=document.elementFromPoint(e.clientX,e.clientY);if(!t||t===a.el||a.el.contains(t)||t.contains(a.el))return;var r=t.getBoundingClientRect();mark(null);on=false;
send({moved:{from:path(a.el),to:path(t),after:e.clientY>r.top+r.height/2}})},true);
addEventListener('dragstart',function(e){if(on)e.preventDefault()},true);
addEventListener('click',function(e){if(!on)return;e.preventDefault();e.stopImmediatePropagation();var el=e.target;mark(null);on=false;
send({picked:{tag:el.tagName.toLowerCase(),text:String(el.innerText||el.getAttribute('alt')||el.getAttribute('aria-label')||'').slice(0,200),selector:path(el),html:String(el.outerHTML).slice(0,800)}})},true);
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
export interface Moved { from: string; to: string; after: boolean }

export function readPointer(data: unknown, nonce: string): { picked?: Picked; moved?: Moved; error?: string; go?: string; image?: string; imageFailed?: true } | undefined {
  const message = data as { xrogaPointer?: unknown; picked?: Partial<Picked>; error?: unknown; go?: unknown; image?: unknown; imageFailed?: unknown } | null;
  if (!message || message.xrogaPointer !== nonce) return;
  if (typeof message.image === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(message.image)) return { image: message.image };
  if (message.imageFailed) return { imageFailed: true };
  if (message.picked) {
    const { tag, text, selector, html } = message.picked;
    return { picked: { tag: short(tag, 20), text: short(text, 200).replace(/\s+/g, ' ').trim(), selector: short(selector, 900), html: short(html, 800) } };
  }
  const moved = (data as { moved?: Partial<Moved> }).moved;
  if (moved) return { moved: { from: short(moved.from, 900), to: short(moved.to, 900), after: Boolean(moved.after) } };
  if (message.go) return { go: short(message.go, 300) };
  return message.error ? { error: short(message.error, 300) } : undefined;
}

export const pickedNote = (part: Picked) =>
  `The person pointed at one part of the page. Their request is about this part, so change it and leave the rest as it is. This is read from the running page, so find the code that draws it, which may be written differently (JSX, or made by a script).\nElement: <${part.tag}>${part.text ? ` reading “${part.text}”` : ''}\nWhere: ${part.selector}\nIts HTML now:\n${part.html}`;

export const errorNote = (error: string) => `While the person used the preview it raised this error. Fix its cause:\n${error}`;

/** Written so it stays plain words in a page, in JSX and inside a script's text. */
const asText = (text: string) => text.replace(/[&<>{}"'`$\\]/g, (mark) => `&#${mark.charCodeAt(0)};`);

/**
 * Changes the words of the part pointed at, without asking the model (the direct text editing of visual builders such
 * as Onlook; the code is Xroga's own). Only when those words are written exactly once, as the text of one element, in
 * the page shown, or failing that in the whole build: a guess would change the wrong thing.
 */
export function reword(files: Record<string, string>, page: string, from: string, to: string): Record<string, string> | undefined {
  const words = from.trim().split(/\s+/).filter(Boolean).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length || !to.trim()) return;
  const written = new RegExp(`(>\\s*)${words.join('\\s+')}(?=\\s*<)`, 'g');
  const places = (name: string) => files[name]?.match(written)?.length ?? 0;
  const sources = Object.keys(files).filter((name) => /\.(?:html?|jsx?|tsx?)$/i.test(name) && !/(?:^|\/)xroga\.test\.js$/.test(name));
  const found = places(page) ? [page] : sources.filter(places);
  if (found.length !== 1 || places(found[0]!) !== 1) return;
  return { ...files, [found[0]!]: files[found[0]!]!.replace(written, (_, before: string) => before + asText(to.trim())) };
}

/** What can be changed about the part pointed at without asking the model. */
export interface Look { color?: string; background?: string; size?: string; padding?: string; margin?: string; corners?: string }

const SAFE = /^(#[0-9a-f]{6}|\d{1,3}(\.\d+)?(px|em|rem|%))$/i;

/**
 * Restyles the part pointed at without asking the model (the direct style editing of visual builders such as Onlook;
 * the code is Xroga's own). The rule goes at the end of the page's own stylesheet, so it is part of the project and
 * can be undone like any other change. Choosing again for the same part replaces its rule.
 */
export function restyle(files: Record<string, string>, page: string, selector: string, look: Look): Record<string, string> | undefined {
  const html = files[page];
  const rules = ([['color', look.color], ['background', look.background], ['font-size', look.size], ['padding', look.padding], ['margin', look.margin], ['border-radius', look.corners]] as const)
    .flatMap(([property, value]) => (value && SAFE.test(value) ? [`${property}: ${value} !important;`] : []));
  if (html === undefined || !rules.length || !/^[\w#.:()> -]+$/.test(selector)) return;
  const note = `/* chosen in the preview: ${selector} */`;
  const rule = `${note}\n${selector} { ${rules.join(' ')} }\n`;
  const place = (text: string) => {
    const at = text.indexOf(note);
    if (at < 0) return text.replace(/\n*$/, '\n\n') + rule;
    const end = text.indexOf('}', at);
    return text.slice(0, at) + rule + text.slice(end + 1).replace(/^\n/, '');
  };
  // The page's last stylesheet of its own wins over the ones before it.
  const linked = Array.from(html.matchAll(/<link\b[^>]*href=["']([^"':?#]+\.css)["']/gi), (match) => match[1]!.replace(/^\.?\//, ''))
    .filter((name) => files[name] !== undefined).at(-1);
  if (linked) return { ...files, [linked]: place(files[linked]!) };
  const own = /(<style data-chosen>)([\s\S]*?)(<\/style>)/.exec(html);
  if (own) return { ...files, [page]: html.replace(own[0], () => own[1] + place(own[2]!) + own[3]) };
  const block = `<style data-chosen>\n${rule}</style>\n`;
  return { ...files, [page]: html.includes('</head>') ? html.replace('</head>', () => block + '</head>') : block + html };
}
