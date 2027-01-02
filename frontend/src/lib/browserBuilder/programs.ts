/**
 * Runs projects that a browser cannot open as they are: React and TypeScript apps, and Python programs. They run in
 * the same sealed run frame and on the same pinned open runtimes as "Run" on a code block, on the reader's device.
 * Each document reports what went wrong to the page that opened it.
 */
import { PAGE_AUDIT } from './pageAuditText';
import { PYTHON_RUNTIME, previewDocument, type RunnableKind } from '@/lib/runPreview';
import { withMemoryStorage } from '@/lib/isolatedPreview';
import type { BuildFiles } from './loop';
import { PLACES, sourceMark } from './places';
import { SERVER_DATA } from './serverData';
import { THREE_VERSION } from './libraries';
import { PYTHON_SERVE, SERVER_RUNTIME, pythonServerEntry, serverEntry, serviceEntries } from './serverRuntime';

export type ProjectKind = 'site' | 'react' | 'server' | 'python' | 'program' | 'other';

/** One program in a language the preview has a runtime for, with no page or manifest beside it. */
const LANGUAGES: Array<[RegExp, RunnableKind]> = [[/\.java$/i, 'java'], [/\.(?:cpp|cc|cxx)$/i, 'cpp'], [/\.c$/i, 'c'], [/\.rb$/i, 'ruby'], [/\.lua$/i, 'lua'], [/\.sql$/i, 'sql']];
function singleProgram(files: BuildFiles): { code: string; kind: RunnableKind } | undefined {
  for (const [extension, kind] of LANGUAGES) {
    const found = Object.keys(files).filter((name) => extension.test(name));
    if (found.length === 1) return { code: files[found[0]!]!, kind };
  }
}

const PACKAGES = 'https://cdn.jsdelivr.net/npm/';
/** Where an app's packages come from. Every one is asked to use the app's own React: a second copy breaks every hook. */
const MODULES = 'https://esm.sh/';
const TYPESCRIPT = PACKAGES + 'typescript@5.9.3/lib/typescript.js';
/** Frameworks that need their own server or build tool, which this runtime does not have. */
const OWN_TOOLING = /"(?:next|nuxt|@angular\/core|svelte|vue|astro|@remix-run\/[a-z]+|express|fastify|@nestjs\/core|react-native|expo)"\s*:/;
const SERVER_PYTHON = /^\s*(?:from|import)\s+(?:flask|fastapi|django|uvicorn|aiohttp|tornado|streamlit)\b/m;

const names = (files: BuildFiles, kind: RegExp) => Object.keys(files).filter((name) => kind.test(name) && !/\.d\.ts$|\.test\.|\.spec\.|\.config\./i.test(name)).sort();

export function reactEntry(files: BuildFiles): string | undefined {
  return ['src/main.tsx', 'src/main.jsx', 'src/index.tsx', 'src/index.jsx', 'main.tsx', 'main.jsx', 'index.tsx', 'index.jsx', 'src/App.tsx', 'src/App.jsx', 'App.tsx', 'App.jsx']
    .find((name) => name in files);
}

export function projectKind(files: BuildFiles): ProjectKind {
  if (serverEntry(files) && !OWN_TOOLING.test((files['package.json'] ?? '').replace(/"(?:express)"\s*:/g, '"":'))) return 'server';
  if (OWN_TOOLING.test(files['package.json'] ?? '')) return 'other';
  if (reactEntry(files)) return 'react';
  if (names(files, /\.(?:tsx|jsx|ts)$/i).length) return 'other';
  if (files['index.html']) return files['package.json'] ? 'other' : 'site';
  if (pythonServerEntry(files)) return 'server';
  if (names(files, /\.py$/i).length) return 'python';
  return !files['package.json'] && singleProgram(files) ? 'program' : 'other';
}

const data = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');
const script = (body: string) => '<script>' + body + '</scr' + 'ipt>';

/**
 * The sealed frame blocks real form posting, which would also stop the app's own submit handler. The submit event is
 * raised for the app here instead; nothing is ever posted anywhere.
 */
const FORMS = 'addEventListener("click",function(e){var b=e.target&&e.target.closest&&e.target.closest("button,input");'
  + 'if(!b||!b.form||b.type!=="submit"||e.defaultPrevented)return;e.preventDefault();var f=b.form;'
  + 'if(!f.noValidate&&!b.formNoValidate&&!f.reportValidity())return;f.dispatchEvent(new SubmitEvent("submit",{bubbles:true,cancelable:true,submitter:b}))});';

export const CHECKS_FILE = 'xroga.test.js';

const SEEN = 'window.__seen=function(){var out=[],all=document.body.querySelectorAll("h1,h2,h3,button,a[href],input,select,textarea,[role=button],[role=alert],[role=dialog]");for(var i=0;i<all.length&&out.length<40;i++){var e=all[i];if(!e.getClientRects().length)continue;var n=String(e.getAttribute("aria-label")||e.innerText||e.getAttribute("placeholder")||e.value||e.name||e.id||"").replace(/\\s+/g," ").trim().slice(0,40);out.push(e.tagName.toLowerCase()+(e.id?"#"+e.id:"")+(n?" \\u201c"+n+"\\u201d":""))}return out.join("; ")||"nothing to read or press"};';

/** Runs the checks the builder wrote for its own work: check(name, fn), expect(condition, message), wait(ms). */
// Browsers slow timers in frames nobody is looking at, so a check that is only slow is given up on, never failed.
const harness = (tests: string) => script(SEEN + 'window.__checks=[];window.check=function(n,f,p){__checks.push([String(n),f,p])};window.expect=function(ok,m){if(!ok)throw new Error(m||"not as expected")};window.wait=function(ms){return new Promise(function(r){setTimeout(r,ms||50)})};window.see=async function(text){var flat=function(t){return String(t).replace(/\\s+/g," ").trim().toLowerCase()};var want=flat(text);for(var i=0;i<50;i++){if(flat(document.body.innerText).indexOf(want)>=0)return true;await wait(100)}throw new Error("never showed "+text)};'
  // Typing goes through the browser\u2019s own value setter, so frameworks that track the value notice it.
  + 'window.type=async function(el,text){var e=typeof el==="string"?document.querySelector(el):el;if(!e)throw new Error("no field "+el);var s=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),"value");if(s&&s.set)s.set.call(e,String(text));else e.value=String(text);e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));await wait(30)};'
  + 'window.__runChecks=async function(note){var shownOnce=false,all=__checks.filter(function(c){return(!window.__page||(c[2]||"index.html")===window.__page)&&(!window.__only||c[0]===window.__only)});for(var i=0;i<all.length&&i<12;i++){window.__left="";window.__beat&&__beat();try{await Promise.race([all[i][1](),wait(5000)])}catch(e){note("The check \\u201c"+all[i][0]+"\\u201d failed: "+(e&&e.message||e)+(window.__left?" (it pressed a link to "+window.__left+", which a check cannot follow: give that page as the third argument of check)":"")+(window.__where?__where(e):""));if(!shownOnce){shownOnce=true;note("On screen when it failed: "+__seen())}}}};')
  + script('\n' + tests.replace(/<\/script/gi, '<\\/script') + sourceMark(CHECKS_FILE));

/** What a reader on a phone would see wrong: a page wider than the screen, and pictures that do not load. */
/** A column layout turns a button's wished width into its height: a title screen was two blocks filling it (seen 2027-01-02). */
export const TALL = 'window.__tall=function(note){var list=document.querySelectorAll("button,[role=button]");for(var i=0;i<list.length&&i<60;i++){var e=list[i],t=(e.textContent||"").trim(),h=e.getBoundingClientRect().height;if(!e.children.length&&t&&t.length<30&&h>150){note("The button \\u201c"+t+"\\u201d is "+Math.round(h)+" pixels tall for a few words. A flex-basis or height meant for a row is stretching it in a column: give buttons their own height at every width.");return}}};';

const LAYOUT = TALL + 'window.__layout=function(note){var w=document.documentElement.clientWidth;if(w&&w<600&&document.documentElement.scrollWidth>w+8){var wide=[].filter.call(document.body.querySelectorAll("*"),function(e){return e.getBoundingClientRect().right>w+8})[0];note("On a phone screen the page is wider than the screen"+(wide?" (see <"+wide.tagName.toLowerCase()+(wide.className&&typeof wide.className==="string"?" class=\\""+wide.className+"\\"":"")+">)":"")+". Make it fit.")}[].slice.call(document.images,0,40).forEach(function(i){var s=i.getAttribute("src")||"";if(/^https:/i.test(s)&&i.complete&&!i.naturalWidth)note("The picture "+s.slice(0,200)+" does not load. Use one that exists, or draw it with CSS or SVG.")});'
  + '[].slice.call(document.images,0,60).forEach(function(i){var s=i.currentSrc||i.src||"",w=i.clientWidth;if(w>=160&&i.complete&&i.naturalWidth&&i.naturalWidth<w*0.7&&/^https:/i.test(s)&&!/\\.svg(\\?|$)/i.test(s))note("The picture "+s.slice(0,200)+" is "+i.naturalWidth+" pixels wide but shown "+w+" wide, so it looks blurry. Ask for it at twice the width it is shown.")});'
  + '[].forEach.call(document.querySelectorAll("a[href^=\\"tel:\\"],a[href*=\\"wa.me/\\"]"),function(a){var h=a.getAttribute("href");if(!(/^tel:/i.test(h)?h.replace(/\\D/g,"").length>=7:/wa\\.me\\/\\d{7,15}(\\?|$)/.test(h)))note("The link "+h.slice(0,80)+" would not work. A call link is tel:+ and the digits; WhatsApp is https://wa.me/ and then only digits.")})};'
  // What keeps people from using the page is read before anything is pressed, and told with the other problems at the end.
  + PAGE_AUDIT + 'var __fits=window.__layout;window.__layout=function(note){__fits(note);window.__tall&&__tall(note);try{window.__looked=window.__audit()}catch(e){window.__looked={serious:[],notes:["Names, contrast and use by keyboard could not be checked on this page"]}}};';

/** A control with something else on top of it cannot be tapped (the hit test Playwright makes before a click). Asked before anything is pressed, so an opened dialog is not taken for a fault. */
const COVERED = 'window.__covered=function(note){var list=document.querySelectorAll("button,[role=button],a[href],input:not([type=hidden]),select,textarea"),told=0,x=scrollX,y=scrollY;for(var i=0;i<list.length&&i<60&&told<3;i++){var e=list[i];if(e.disabled||!e.getClientRects().length)continue;var s=getComputedStyle(e);if(s.visibility!=="visible"||s.opacity==="0"||s.pointerEvents==="none")continue;e.scrollIntoView({block:"center",inline:"center",behavior:"instant"});var r=e.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;if(r.width<2||r.height<2||cx<0||cy<0||cx>=innerWidth||cy>=innerHeight)continue;var hit=document.elementFromPoint(cx,cy);if(!hit||e===hit||e.contains(hit)||hit.contains(e)||(hit.closest("label")&&hit.closest("label").control===e))continue;told++;var n=(e.getAttribute("aria-label")||e.textContent||e.name||e.tagName).trim().slice(0,60),by=hit.tagName.toLowerCase()+(hit.id?"#"+hit.id:typeof hit.className==="string"&&hit.className?"."+hit.className.trim().split(/\\s+/)[0]:"");note("\\u201c"+n+"\\u201d is covered by <"+by+">, so a person cannot tap it. Move or resize what covers it.")}scrollTo({left:x,top:y,behavior:"instant"})};';

/** Every button shown is pressed once, so a page or action that breaks when used is found, not only one that breaks on opening. */
const PRESS = 'window.__press=async function(note){if(window.__covered)__covered(note);var seen={},count=0,all=function(){var found=[].slice.call(document.querySelectorAll("button,[role=button],nav a"));[].forEach.call(document.body.querySelectorAll("div,li,article,section,span,tr"),function(e){if(getComputedStyle(e).cursor==="pointer"&&getComputedStyle(e.parentElement).cursor!=="pointer"&&!e.closest("button,a,label,[role=button]")&&!e.querySelector("button,a,input,select"))found.push(e)});return found.filter(function(e){var k=(e.getAttribute("aria-label")||e.textContent||"").trim().slice(0,60);return e.isConnected&&!e.disabled&&e.getClientRects().length&&!seen[k]})};'
  + 'for(var next=all()[0];next&&count<30&&!window.__broke;next=all()[0]){var name=(next.getAttribute("aria-label")||next.textContent||"").trim().slice(0,60);seen[name]=1;count++;window.__pressing=name;window.__beat&&__beat();var moved=0,place=scrollY+location.href,rests=next.matches("[aria-pressed=true],[aria-selected=true],[aria-current],.active,.current,.selected,[type=submit],[type=reset]")||!!document.querySelector("canvas"),watch=new MutationObserver(function(m){moved+=m.length});watch.observe(document.documentElement,{subtree:true,childList:true,attributes:true,characterData:true});window.__left="";window.__saved=0;try{next.click()}catch(e){note("Using \\u201c"+name+"\\u201d raised: "+(e&&e.message||e)+(window.__where?__where(e):""))}await new Promise(function(r){setTimeout(r,120)});if(!moved&&!rests)await new Promise(function(r){setTimeout(r,400)});watch.disconnect();if(!moved&&!rests&&!window.__left&&!window.__saved&&place===scrollY+location.href&&!window.__broke)note("Nothing happens when \\u201c"+name+"\\u201d is used. Make it do what its label says, or remove it.")}window.__pressing=""};'
  // Saving a file changes nothing on the page, but the button did its work.
  + 'var __click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.hasAttribute("download"))window.__saved=1;return __click.apply(this,arguments)};';

/** A WebGL drawing is cleared once shown, so a frame that will be photographed keeps it. Never put in the preview. */
export const KEEP_DRAWING = 'var __context=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,a){if(/webgl/.test(t))a=Object.assign({},a,{preserveDrawingBuffer:true});return __context.call(this,t,a)};';
/** A copy of a page holds its canvases empty, so each is put into the copy as a picture, at its place and size. */
const CANVASES = 'var copies=clone.querySelectorAll("canvas");[].forEach.call(document.querySelectorAll("canvas"),function(c,i){try{var cw=c.offsetWidth,ch=c.offsetHeight;if(!cw||!ch||!c.width||!c.height||!copies[i])return;'
  + 'var flat=document.createElement("canvas");flat.width=Math.min(cw,1600);flat.height=Math.min(ch,1600);flat.getContext("2d").drawImage(c,0,0,flat.width,flat.height);'
  + 'var shown=document.createElement("img"),look=getComputedStyle(c);["id","class","style"].forEach(function(n){if(c.hasAttribute(n))shown.setAttribute(n,c.getAttribute(n))});'
  + '["display","position","top","left","right","bottom","margin","transform","transform-origin","z-index","opacity","visibility","filter","float","object-fit","background-color"].forEach(function(n){shown.style.setProperty(n,look.getPropertyValue(n))});'
  + 'shown.style.boxSizing="border-box";shown.style.width=cw+"px";shown.style.height=ch+"px";shown.style.maxWidth="none";shown.style.maxHeight="none";shown.setAttribute("src",flat.toDataURL());copies[i].replaceWith(shown)}catch(e){}});';

/**
 * A picture drawn this way shows nothing fetched from elsewhere, so every photograph looked broken to whoever judged it.
 * Each is put into the copy as data; one its host will not hand over is marked as present and left out of the picture.
 * A picture that truly failed to load is left as it is, so that is still seen.
 */
export const PICTURES = 'window.__pictures=function(){var held={},unseen="data:image/svg+xml,"+encodeURIComponent("<svg xmlns=\\"http://www.w3.org/2000/svg\\" width=\\"800\\" height=\\"500\\"><rect width=\\"800\\" height=\\"500\\" fill=\\"#8a8a8a\\"/></svg>");'
  + 'var take=function(url){return held[url]||(held[url]=new Promise(function(done){var i=new Image(),late=setTimeout(function(){done(unseen)},6000);i.crossOrigin="anonymous";'
  + 'i.onload=function(){clearTimeout(late);try{var k=Math.min(1,1000/Math.max(i.naturalWidth,1)),c=document.createElement("canvas");c.width=Math.max(1,Math.round(i.naturalWidth*k));c.height=Math.max(1,Math.round(i.naturalHeight*k));c.getContext("2d").drawImage(i,0,0,c.width,c.height);done(c.toDataURL("image/jpeg",0.8))}catch(e){done(unseen)}};'
  + 'i.onerror=function(){clearTimeout(late);var plain=new Image();plain.onload=function(){done(unseen)};plain.onerror=function(){done("")};plain.src=url};i.src=url}))};'
  + 'var far=function(u){return /^https?:/i.test(u)},jobs=[];'
  + '[].forEach.call(document.querySelectorAll("img"),function(e,at){var u=e.currentSrc||e.src;if(far(u))jobs.push(take(u).then(function(d){return{at:at,src:d}}))});'
  + '[].forEach.call(document.querySelectorAll("body,body *"),function(e,at){var b=getComputedStyle(e).backgroundImage,m=/url\\("?(https?:[^")]+)"?\\)/.exec(b);if(m&&jobs.length<60)jobs.push(take(m[1]).then(function(d){return d?{back:at,css:b.replace(m[0],"url(\\""+d+"\\")")}:{}}))});'
  + 'return Promise.all(jobs)};'
  + 'window.__putPictures=function(clone,got){var imgs=clone.querySelectorAll("img"),all=clone.querySelectorAll("body,body *");[].forEach.call(clone.querySelectorAll("source"),function(e){e.remove()});'
  + 'got.forEach(function(one){if(one.src&&imgs[one.at]){imgs[one.at].removeAttribute("srcset");imgs[one.at].removeAttribute("loading");imgs[one.at].setAttribute("src",one.src)}if(one.css&&all[one.back])all[one.back].style.backgroundImage=one.css})};';

/**
 * A page that searches for its photographs has none yet a moment after it opens. Drawn then, it showed empty boxes, and the
 * builder "repaired" a page that was right (live run, 2027-01-01). The picture waits until nothing is still on its way.
 */
const SETTLE = '(function(){var busy=0,real=window.fetch;if(real)window.fetch=function(){busy++;var got=real.apply(this,arguments),over=function(){busy--};got.then(over,over);return got};'
  + 'window.__settle=function(){return new Promise(function(done){var quiet=0,waited=0,tick=function(){var loading=[].some.call(document.images,function(i){return i.getAttribute("src")&&!i.complete&&(i.loading!=="lazy"||i.getBoundingClientRect().top<innerHeight)});quiet=busy<=0&&!loading?quiet+1:0;waited+=250;if(quiet>=3||waited>=9000)return done();window.__beat&&window.__beat();setTimeout(tick,250)};setTimeout(tick,250)})}})();';

/** The page as it looks on this screen, drawn by the page itself: the document is copied into a picture and drawn on a canvas. */
const SHOT = SETTLE + PICTURES + 'window.__shot=function(){return Promise.resolve(window.__before&&window.__before()).catch(function(){}).then(window.__settle).then(function(){return window.__pictures().catch(function(){return[]})}).then(function(got){return new Promise(function(resolve){try{if(window.__empty)return resolve("");var w=window.__wide||Math.min(document.documentElement.clientWidth||390,800),h=window.__wide?Math.round(w*0.625):Math.min(Math.max(Math.ceil(document.body.getBoundingClientRect().bottom+(window.scrollY||0)),200),1400);'
  + 'var css="";[].forEach.call(document.styleSheets,function(s){try{[].forEach.call(s.cssRules,function(r){css+=r.cssText+" "})}catch(e){}});'
  + 'var clone=document.documentElement.cloneNode(true);[].forEach.call(clone.querySelectorAll("script,noscript,iframe,link"),function(e){e.remove()});'
  // The drawing shows an animation at its first moment, where what fades in is not there yet: it is shown as it ends.
  + 'var still=document.createElement("style");still.textContent="*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;animation-iteration-count:1!important;transition:none!important}";(clone.querySelector("body")||clone).appendChild(still);'
  + 'window.__putPictures(clone,got);'
  + CANVASES
  + 'var svg=\'<svg xmlns="http://www.w3.org/2000/svg" width="\'+w+\'" height="\'+h+\'"><foreignObject width="100%" height="100%"><style>\'+css.replace(/</g,"&lt;")+\'</style>\'+new XMLSerializer().serializeToString(clone)+\'</foreignObject></svg>\';'
  + 'var img=new Image();var late=setTimeout(function(){resolve("")},4000);img.onload=function(){clearTimeout(late);var c=document.createElement("canvas");c.width=w;c.height=h;var x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,w,h);x.drawImage(img,0,0);try{resolve(c.toDataURL("image/jpeg",window.__quality||(window.__wide?0.9:0.7)))}catch(e){resolve("")}};'
  + 'img.onerror=function(){clearTimeout(late);resolve("")};img.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg)}catch(e){resolve("")}})})};';

/**
 * Words drawn over other words above a game's picture: a kit's score panel with a second one laid on top of it. Each
 * label still reads as present to every other check. A screen that covers the game (a menu, an ending) is left alone.
 */
export const STACKED = 'window.__stacked=function(note){if(!document.querySelector("canvas"))return;var found=[],cut="",small="",walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),node,looked=0;while((node=walk.nextNode())&&looked<300){var words=node.nodeValue.trim(),e=node.parentElement;if(!words||!e||/^(SCRIPT|STYLE|OPTION)$/.test(e.tagName))continue;looked++;var faint=1,hidden=false,covered=false,panel=null;for(var a=e;a&&a!==document.documentElement;a=a.parentElement){var s=getComputedStyle(a);faint*=Number(s.opacity);if(s.visibility!=="visible"||s.display==="none")hidden=true;if(!panel&&/absolute|fixed/.test(s.position))panel=a;var b=a.getBoundingClientRect();if(a!==document.body&&b.width>innerWidth*0.8&&b.height>innerHeight*0.8&&(s.backgroundImage!=="none"||!/^(transparent|rgba\\(.*, 0\\))$/.test(s.backgroundColor)))covered=true}if(hidden||covered||faint<0.3||!panel)continue;var range=document.createRange();range.selectNodeContents(node);var r=range.getBoundingClientRect();if(r.width<4||r.height<4||r.right<=0||r.bottom<=0||r.left>=innerWidth||r.top>=innerHeight)continue;var clipped=false;for(var c=e;c&&c!==document.body;c=c.parentElement){if(getComputedStyle(c).overflow!=="visible"){clipped=true;break}}var seen=Math.max(0,Math.min(r.right,innerWidth)-Math.max(r.left,0))*Math.max(0,Math.min(r.bottom,innerHeight)-Math.max(r.top,0));if(!clipped&&!cut&&seen<0.7*r.width*r.height)cut=words.slice(0,40);if(!small&&/[A-Za-z0-9]{3}/.test(words)&&parseFloat(getComputedStyle(e).fontSize)<10)small=words.slice(0,40);found.push({r:r,p:panel,t:words.slice(0,40)})}if(cut)note("\\u201c"+cut+"\\u201d is cut off by the edge of the screen over the game. Keep every display inside the window at this width.");if(small)note("\\u201c"+small+"\\u201d is drawn smaller than 10 pixels over the game, too small to read. Make the game\u2019s text larger.");for(var i=0;i<found.length;i++)for(var j=i+1;j<found.length;j++){var x=found[i],y=found[j];if(x.p===y.p||x.p.contains(y.p)||y.p.contains(x.p)||x.t===y.t)continue;var w=Math.min(x.r.right,y.r.right)-Math.max(x.r.left,y.r.left),h=Math.min(x.r.bottom,y.r.bottom)-Math.max(x.r.top,y.r.top);if(w<=0||h<=0||w*h<0.3*Math.min(x.r.width*x.r.height,y.r.width*y.r.height))continue;note("\\u201c"+x.t+"\\u201d and \\u201c"+y.t+"\\u201d are drawn on top of each other over the game. Keep one display: a kit that draws its own panels needs no second set from the page (or pass it hud: false), and panels of your own need their own space at this screen width.");return}};';

/**
 * A display a game draws on its canvas is not in the page, so the words are noted as they are drawn: those of one moment
 * that lie on each other or are too small to read are told (as the studio's playtest driver measures them).
 */
export const CANVAS_TEXT = '(function(){var proto=window.CanvasRenderingContext2D&&CanvasRenderingContext2D.prototype;if(!proto)return;var last=[],now=[],when=0,draw=proto.fillText;proto.fillText=function(text,x,y){try{var c=this.canvas,words=String(text).trim();if(c&&c.isConnected&&words.length>1&&now.length<200){var t=performance.now();if(t-when>6){if(now.length)last=now;now=[]}when=t;var m=this.measureText(text),f=this.getTransform(),b=c.getBoundingClientRect(),k=b.width/(c.width||1),j=b.height/(c.height||1),left=x-(m.actualBoundingBoxLeft||0),top=y-(m.actualBoundingBoxAscent||8),w=(m.actualBoundingBoxLeft||0)+(m.actualBoundingBoxRight||m.width),h=(m.actualBoundingBoxAscent||8)+(m.actualBoundingBoxDescent||2);if(this.globalAlpha>0.3&&k&&j)now.push({t:words.slice(0,40),x:b.left+(f.a*left+f.c*top+f.e)*k,y:b.top+(f.b*left+f.d*top+f.f)*j,w:w*Math.abs(f.a)*k,h:h*Math.abs(f.d)*j,size:(parseFloat(/([0-9.]+)px/.exec(this.font)[1])||10)*Math.abs(f.d)*j})}}catch(e){}return draw.apply(this,arguments)};window.__canvasText=function(note){var list=now.length>=last.length?now:last;for(var i=0;i<list.length;i++){var a=list[i];if(a.size<9&&/[A-Za-z0-9]{3}/.test(a.t)){note("\\u201c"+a.t+"\\u201d is drawn on the canvas smaller than 9 pixels, too small to read. Draw the game\\u2019s text larger.");break}}for(i=0;i<list.length;i++)for(var n=i+1;n<list.length;n++){var x=list[i],y=list[n];if(x.t===y.t||x.t.length<3||y.t.length<3)continue;var w=Math.min(x.x+x.w,y.x+y.w)-Math.max(x.x,y.x),h=Math.min(x.y+x.h,y.y+y.h)-Math.max(x.y,y.y);if(w<=0||h<=0||w*h<0.4*Math.min(x.w*x.h,y.w*y.h))continue;note("\\u201c"+x.t+"\\u201d and \\u201c"+y.t+"\\u201d are drawn on top of each other on the canvas. Give each its own place at this screen size.");return}}})();';

/** A plain page with its checks, which reports what failed to the page that opened it. */
/** A sealed page would load something else when a link is pressed, and the checks would never report. */
const STAY = 'document.addEventListener("click",function(e){var a=e.target&&e.target.closest&&e.target.closest("a[href]");if(!a||e.defaultPrevented)return;var to=a.getAttribute("href");if(to.charAt(0)==="#"){e.preventDefault();location.hash=to}else if(!/^(mailto|tel):/i.test(to)){e.preventDefault();window.__left=to}});';

/** `name` is the page of a site these checks are for. */
export function checksDocument(page: string, tests: string, nonce: string, name = 'index.html', only = ''): string {
  const run = `${report(nonce)}
var ran=false;function go(){if(ran)return;ran=true;__layout(note);__runChecks(note).then(finish)}
window.addEventListener("load",function(){setTimeout(go,300)});setTimeout(go,5000);`;
  const added = script(`window.__page=${data(name)};window.__only=${data(only)};${STAY}`) + script(FORMS) + script(LAYOUT) + script(CANVAS_TEXT) + script(STACKED) + harness(tests) + script(SHOT) + script(run);
  const head = /<head[^>]*>/i.exec(page), at = head ? head.index + head[0].length : 0;
  const kept = page.slice(0, at) + script(KEEP_DRAWING) + page.slice(at);
  const end = kept.lastIndexOf('</body>');
  return end < 0 ? kept + added : kept.slice(0, end) + added + kept.slice(end);
}

/** Reports once: problems found, and whether the engine itself could be loaded. */
const report = (nonce: string) => `var problems=[],sent=false,shot="";function finish(){if(!window.__shot)return done(true);window.__shot().then(function(s){if(s.indexOf("data:image/jpeg")===0)shot=s;done(true)},function(){done(true)})}window.__beat=function(){parent.postMessage({xrogaProgram:${data(nonce)},beat:1},"*")};function note(t){t=String(t);var cut=t.indexOf("\\nWhere: "),said=(cut<0?t:t.slice(0,cut)).slice(0,600);t=said+(cut<0?"":t.slice(cut,cut+708));
// The same problem heard twice is told once, with its place if either knew it.
var plain=function(a){return a.replace(/^(?:Uncaught )?(?:\\w*Error: )?/,"")};for(var i=0;i<problems.length;i++){if(plain(problems[i])===plain(t)||cut<0&&problems[i].indexOf(said+"\\nWhere: ")===0)return;if(problems[i]===said){problems[i]=t;return}}if(problems.length<12)problems.push(t)}
function done(engine){var looked=window.__looked||{serious:[],notes:[]};looked.serious.forEach(note);try{window.__stacked&&__stacked(note);window.__canvasText&&__canvasText(note)}catch(e){}problems=problems.filter(function(t){return!/Failed to fetch|NetworkError|__SUPABASE|Invalid supabaseUrl/i.test(t.split("\\nWhere: ")[0])});if(sent)return;sent=true;parent.postMessage({xrogaProgram:${data(nonce)},problems:problems,notes:looked.notes.slice(0,5),engine:engine,shot:shot,pace:window.__paceMs||0},"*")}`;

/** What the compiler wrote, with its map kept so a line of it can be followed back. */
const TRACED = 'function traced(name,out){try{__maps[name]=JSON.parse(out.sourceMapText).mappings}catch(e){}return out.outputText.replace(/\\n?\\/\\/# sourceMappingURL=.*\\s*$/,"")}';

function reactDocument(files: BuildFiles, nonce: string): string {
  const sources = Object.fromEntries(names(files, /\.(?:tsx|ts|jsx|js|json|css)$/i).map((name) => [name, files[name]!]));
  let versions: Record<string, string> = {};
  try { versions = { ...JSON.parse(files['package.json'] ?? '{}').dependencies }; } catch { /* an unreadable manifest is reported by the build of its imports */ }
  const body = (files['index.html'] ?? '<div id="root"></div>').replace(/<!doctype[^>]*>/gi, '').replace(/<\/?(?:html|head|body)(?:\s[^>]*)?>/gi, '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<(?:meta|title|link)\b[^>]*>(?:[^<]*<\/title>)?/gi, '');
  const run = `${report(nonce)}
window.onerror=function(m,s,l,c,e){if(/-extension:/.test(s+" "+(e&&e.stack)))return true;note((window.__pressing?"Using “"+window.__pressing+"” raised: "+m:m)+__at(e,s))};window.onunhandledrejection=function(e){if(/-extension:/.test(e.reason&&e.reason.stack))return;note((e.reason&&e.reason.message||e.reason)+__where(e.reason))};
var log=console.error;console.error=function(){var t=[].join.call(arguments," ");if(!/^Warning:/.test(t))note(t+__where([].filter.call(arguments,function(a){return a&&a.stack})[0]));log.apply(console,arguments)};
var files=${data(sources)},versions=${data(versions)},entry=${data(reactEntry(files))},built={},cache={},outside={};window.__sources=files;window.__maps={};
${TRACED}
function compile(name){var out=ts.transpileModule(files[name],{fileName:name,reportDiagnostics:true,compilerOptions:{sourceMap:true,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true,allowJs:true}});
(out.diagnostics||[]).forEach(function(d){note(name+": "+ts.flattenDiagnosticMessageText(d.messageText," "))});return traced(name,out).replace(/import\\.meta\\.env/g,"({})")}
function resolve(from,spec){var parts=spec.indexOf("@/")===0?["src"].concat(spec.slice(2).split("/")):from.split("/").slice(0,-1).concat(spec.split("/")),at=[];
parts.forEach(function(p){if(p==="..")at.pop();else if(p&&p!==".")at.push(p)});var base=at.join("/");
return ["",".tsx",".ts",".jsx",".js",".json","/index.tsx","/index.ts","/index.jsx","/index.js"].map(function(e){return base+e}).filter(function(n){return n in files})[0]}
function local(spec){return spec.charAt(0)==="."||spec.charAt(0)==="/"||spec.indexOf("@/")===0}
function address(spec){var parts=spec.split("/"),size=spec.charAt(0)==="@"?2:1,name=parts.slice(0,size).join("/"),rest=parts.slice(size).join("/");
var wanted=(versions[name]||"").replace(/^[^0-9]*/,"");if(name==="react"||name==="react-dom")wanted="18.3.1";
var shared=name==="react"?"":name==="react-dom"?"?deps=react@18.3.1":"?deps=react@18.3.1,react-dom@18.3.1";
var r3f={"@react-three/fiber":"8.18.0","@react-three/drei":"9.122.0","@react-three/postprocessing":"2.19.1"},three=String(versions.three||"").replace(/^[^0-9]*/,"")||(${Object.values(sources).some((text) => String(text).includes("@react-three/"))}?"${THREE_VERSION}":"");
if(r3f[name])wanted=r3f[name];else if(name==="three")wanted=three;
if(name!=="three"&&three&&shared)shared+=",three@"+three;
if(r3f[name]&&name!=="@react-three/fiber")shared+=",@react-three/fiber@"+r3f["@react-three/fiber"];
return ${data(MODULES)}+name+(wanted?"@"+wanted:"")+(rest?"/"+rest:"")+shared}
function load(name){if(cache[name])return cache[name].exports;var module=cache[name]={exports:{}};
if(/\\.css$/.test(name)){var style=document.createElement("style");style.textContent=files[name];document.head.appendChild(style);return module.exports}
if(/\\.json$/.test(name)){module.exports=JSON.parse(files[name]);return module.exports}
new Function("require","module","exports",built[name]+__mark(name))(function(spec){if(!local(spec))return outside[spec];
var next=resolve(name,spec);if(!next){if(/\\.(png|jpe?g|svg|gif|webp)$/i.test(spec))return {default:""};throw new Error(name+" imports "+spec+", which was never written.")}return load(next)},module,module.exports);return module.exports}
(async function(){try{
var wanted={"react":1,"react-dom/client":1,"react/jsx-runtime":1};
Object.keys(files).filter(function(n){return /\\.(tsx|ts|jsx|js)$/.test(n)}).forEach(function(n){built[n]=compile(n);
(built[n].match(/require\\(["'][^"']+["']\\)/g)||[]).forEach(function(m){var spec=m.slice(9,-2);if(!local(spec)&&!/\\.css$/.test(spec))wanted[spec]=1})});
if(problems.length)return done(true);
await Promise.all(Object.keys(wanted).map(async function(spec){try{var found=await import(address(spec));
outside[spec]=Object.assign({__esModule:true},found.default&&typeof found.default==="object"?found.default:{},found);
// The app runs at the preview page's own address, where no route written for “/” would match.
if(spec==="react-router-dom"){outside[spec].BrowserRouter=outside[spec].HashRouter;outside[spec].createBrowserRouter=outside[spec].createHashRouter}}catch(e){note("The package "+spec+" could not be loaded.")}}));
if(problems.length)return done(true);
// An app that links between pages but never set up a router would not open at all, so it is given one.
var pages=outside["react-router-dom"],dom=outside["react-dom/client"];
if(pages&&dom&&!${Object.values(sources).some((text) => /(?:Browser|Hash|Memory|Static)Router\b|<Router\b|RouterProvider/.test(text))}){var make=dom.createRoot,routed=function(){var root=make.apply(this,arguments);return{render:function(el){root.render(outside["react"].createElement(pages.HashRouter,null,el))},unmount:function(){root.unmount()}}};
dom.createRoot=routed;dom.default=Object.assign({},dom.default,{createRoot:routed})}
var shown=load(entry),root=document.getElementById("root")||document.body.appendChild(document.createElement("div"));
if(/(^|\\/)App\\.(tsx|jsx)$/.test(entry)&&shown.default)outside["react-dom/client"].createRoot(root).render(outside["react"].createElement(shown.default));
setTimeout(function(){if(!problems.length&&!document.body.innerText.trim()&&!document.querySelector("canvas,svg,img,input,button"))note("The app showed nothing on the screen.");if(window.__layout&&!problems.length)__layout(note);var press=function(){return window.__press&&!problems.length?__press(note):Promise.resolve()};if(window.__runChecks&&!problems.length)__runChecks(note).then(press).then(finish,finish);else press().then(function(){done(true)},function(){done(true)})},1500)
}catch(e){note((e&&e.message||e)+__where(e));done(true)}})();`;
  // Stylesheets the page links to are kept: a project file is put in the page, a web one (fonts) is linked as it is.
  const linked = [...(files['index.html'] ?? '').matchAll(/<link\b[^>]*>/gi)].map((match) => match[0]).filter((tag) => /rel\s*=\s*["']?stylesheet/i.test(tag)).map((tag) => {
    const address = /href\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1] ?? '';
    if (/^https:\/\//i.test(address)) return `<link rel="stylesheet" href="${address.replace(/"/g, '%22')}">`;
    const file = address.replace(/^(?:\.?\/)+/, '').split(/[?#]/)[0]!;
    return files[file] !== undefined ? `<style>${files[file]!.replace(/<\/style/gi, '<\\/style')}</style>` : '';
  }).join('');
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
    + (nonce !== 'preview' ? script(KEEP_DRAWING) : '') + PLACES + '<style>html{background:#fff;color:#111}body{font-family:system-ui,sans-serif;margin:0}</style>' + linked + '</head><body>' + body + script(FORMS) + (nonce !== 'preview' ? script(STAY) + script(COVERED) + script(PRESS) + script(LAYOUT) + script(SHOT) + (files[CHECKS_FILE] ? harness(files[CHECKS_FILE]) : '') : '')
    + `<script src="${TYPESCRIPT}"></scr` + 'ipt>' + script(`if(!window.ts){parent.postMessage({xrogaProgram:${data(nonce)},problems:[],engine:false},"*")}else{${run}}`) + '</body></html>';
}

function pythonDocument(files: BuildFiles, nonce: string, syntaxOnly = false): string {
  const python = names(files, /\.py$/i);
  const main = ['main.py', 'app.py', 'run.py'].find((name) => name in files) ?? (python.length === 1 ? python[0] : undefined);
  const server = python.some((name) => SERVER_PYTHON.test(files[name]!));
  const worker = `importScripts('${PYTHON_RUNTIME}pyodide.js');
onmessage = async function (event) {
  const { files, python, main } = event.data;
  let engine;
  try { engine = await loadPyodide({ indexURL: '${PYTHON_RUNTIME}' }); } catch { return postMessage({ engine: false }); }
  engine.setStdout({ batched: line => postMessage({ line }) });
  engine.setStderr({ batched: line => postMessage({ line }) });
  engine.setStdin({ error: true });
  try {
    for (const [name, body] of Object.entries(files)) {
      const folders = name.split('/').slice(0, -1);
      folders.forEach((_, i) => { try { engine.FS.mkdir(folders.slice(0, i + 1).join('/')); } catch {} });
      engine.FS.writeFile(name, body);
    }
    for (const name of python) engine.globals.get('compile')(files[name], name, 'exec');
    if (main) { await engine.loadPackagesFromImports(files[main]); await engine.runPythonAsync("import sys\\nsys.path.insert(0, '.')\\n" + "import runpy\\nrunpy.run_path(" + JSON.stringify(main) + ", run_name='__main__')"); }
  } catch (error) {
    const text = String(error && error.message || error);
    // Typed input and packages this runtime lacks are limits of the preview, not faults in the program.
    if (!/\\[Errno 29\\]|ModuleNotFoundError/.test(text)) postMessage({ problem: text.slice(-600) });
    else postMessage({ line: text.indexOf('[Errno 29]') >= 0 ? '(It waits for typed input, which this preview cannot give.)' : '(It needs a package this preview does not include.)' });
  }
  postMessage({ engine: true });
};`;
  const run = `${report(nonce)}
var out=document.getElementById("out"),state=document.getElementById("state");
try{var worker=new Worker(URL.createObjectURL(new Blob([${data(worker)}],{type:"text/javascript"})));
worker.onerror=function(){state.textContent="Python could not be started.";done(false)};
worker.onmessage=function(e){var m=e.data;if("line" in m)out.textContent+=m.line+"\\n";else if("problem" in m){note(m.problem);out.textContent+=m.problem+"\\n"}else{state.textContent=m.engine?"Finished":"Python could not be started.";done(m.engine)}};
worker.postMessage(${data({ files, python, main: server || syntaxOnly ? undefined : main })})}catch(e){state.textContent="This browser could not run it.";done(false)}`;
  return '<!doctype html><html><head><meta charset="utf-8"><style>html{background:#0d1117;color:#e6edf3}body{font:13px/1.5 ui-monospace,monospace;margin:16px}pre{white-space:pre-wrap}</style></head><body>'
    + '<p id="state">Starting Python…</p><pre id="out"></pre>' + script(run) + '</body></html>';
}

/**
 * Opens a server app's pages in the frame, answering the page's requests with serve(). Links, forms and redirects
 * to the server's own addresses open the next page, as a browser would.
 */
const SERVED_PAGE = `
var real=window.fetch.bind(window),outsideAddress=function(u){return/^(https?:)?\\/\\//.test(u)&&!/^https?:\\/\\/(localhost|127\\.0\\.0\\.1)/.test(u)};
window.fetch=async function(input,init){var url=typeof input==="string"?input:input.url||String(input);if(outsideAddress(url)&&!(typeof inside==="function"&&inside(url)))return real(input,init);
var o=init||{},headers={};new Headers(o.headers||{}).forEach(function(v,k){headers[k]=v});if(o.body instanceof URLSearchParams&&!headers["content-type"])headers["content-type"]="application/x-www-form-urlencoded";
var got=await serve((o.method||"GET").toUpperCase(),url,o.body,headers);return new Response(got.status===204?null:got.body,{status:got.status,headers:got.headers})};
var added=[],shown=0;
async function visit(method,url,body){var headers=body===undefined?{}:{"content-type":"application/x-www-form-urlencoded"};
var got=await serve(method,url,body,headers);for(var hop=0;hop<4&&got.status>=300&&got.status<400;hop++){url=new URL(got.headers.location,"http://app.local"+url).pathname;got=await serve("GET",url)}
var page=got.body,json=/json/.test(got.headers["content-type"]||"")||!/<[a-z!]/i.test(page);
if(got.status>=400){note("Opening "+url+" answered "+got.status+".");return}
var parsed=new DOMParser().parseFromString(json?"<body><h3></h3><pre></pre></body>":page,"text/html");
if(json){parsed.querySelector("h3").textContent="The server answers "+method+" "+url+" with:";parsed.querySelector("pre").textContent=page}
var asset=async function(from){var found=await serve("GET",new URL(from,"http://app.local"+url).pathname);return found.status<300?found.body:undefined};
for(var link of [].slice.call(parsed.querySelectorAll('link[rel="stylesheet"][href]'))){if(outsideAddress(link.getAttribute("href")))continue;var css=await asset(link.getAttribute("href"));if(css!==undefined){var style=parsed.createElement("style");style.textContent=css;link.replaceWith(style)}}
added.forEach(function(e){e.remove()});added=[];
parsed.head.querySelectorAll("style,link").forEach(function(e){var copy=document.importNode(e,true);added.push(copy);document.head.appendChild(copy)});
var scripts=[].slice.call(parsed.querySelectorAll("script"));scripts.forEach(function(e){e.remove()});
document.getElementById("app").innerHTML=parsed.body.innerHTML;shown++;
for(var old of scripts){var next=document.createElement("script"),from=old.getAttribute("src"),code=old.textContent;
if(from&&outsideAddress(from)){next.src=from;next.async=false}else{if(from){code=await asset(from);if(code===undefined){note("The page asks for "+from+", which the server does not serve.");continue}}
next.textContent=shown>1&&old.type!=="module"?"{"+code+"\\n}":code}
if(old.type)next.type=old.type;document.body.appendChild(next);added.push(next)}
document.dispatchEvent(new Event("DOMContentLoaded"));if(shown===1)window.dispatchEvent(new Event("load"))}
document.addEventListener("click",function(e){var a=e.target&&e.target.closest&&e.target.closest("a[href]");if(!a||e.defaultPrevented)return;var to=a.getAttribute("href");if(to.charAt(0)==="#"||/^(blob|data|mailto|tel|sms|javascript):/i.test(to)||outsideAddress(to))return;e.preventDefault();
// A download is the server's answer being saved, not another page to open.
if(a.hasAttribute("download")){serve("GET",to,undefined,{}).then(function(got){if(got.status>=400)note("Downloading "+to+" answered "+got.status+".")});return}visit("GET",to)});
document.addEventListener("submit",function(e){var f=e.target;if(e.defaultPrevented||!f.getAttribute)return;e.preventDefault();var method=(f.getAttribute("method")||"GET").toUpperCase(),to=f.getAttribute("action")||"/",sent=new URLSearchParams(new FormData(f)).toString();
if(method==="GET")visit("GET",to.split("?")[0]+"?"+sent);else visit(method,to,sent)});
function openApp(){window.__beat&&__beat();return visit("GET","/").then(function(){setTimeout(function(){if(window.__layout&&!problems.length)__layout(note);var press=function(){return window.__press&&!problems.length?__press(note):Promise.resolve()};if(window.__runChecks&&!problems.length)__runChecks(note).then(press).then(finish,finish);else press().then(finish,finish)},1500)})}
`;

/** The frame around a server app: the checks, and room for the page the server answers with. */
function servedDocument(files: BuildFiles, nonce: string, loader: string, run: string): string {
  const preview = nonce === 'preview';
  const tools = script(FORMS) + (preview ? '' : script(COVERED) + script(PRESS) + script(LAYOUT) + (files[CHECKS_FILE] ? harness(files[CHECKS_FILE]) : '') + script(SHOT));
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
    + (preview ? '' : script(KEEP_DRAWING)) + PLACES + '<style>html{background:#fff;color:#111}body{font-family:system-ui,sans-serif;margin:0}</style></head><body><div id="app"></div>' + tools + loader + script(run) + '</body></html>';
}

/** An Express app: its server runs in the frame, and the page it serves is opened with its requests answered by it. */
function serverDocument(files: BuildFiles, nonce: string): string {
  const run = `if(!window.ts){parent.postMessage({xrogaProgram:${data(nonce)},problems:[],engine:false},"*")}else{${report(nonce)}
window.onerror=function(m,s,l,c,e){if(/-extension:/.test(s+" "+(e&&e.stack)))return true;note((window.__pressing?"Using “"+window.__pressing+"” raised: "+m:m)+__at(e,s))};window.onunhandledrejection=function(e){if(/-extension:/.test(e.reason&&e.reason.stack))return;note((e.reason&&e.reason.message||e.reason)+__where(e.reason))};
var files=${data(files)},entry=${data(serverEntry(files))},services=${data(serviceEntries(files))};window.__sources=files;window.__maps={};
${TRACED}
function compiled(name){var out=ts.transpileModule(disk[name],{fileName:name,reportDiagnostics:true,compilerOptions:{sourceMap:true,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true,allowJs:true}});
(out.diagnostics||[]).forEach(function(d){note(name+": "+ts.flattenDiagnosticMessageText(d.messageText," "))});return traced(name,out).replace(/\\bimport\\.meta\\.url\\b/g,JSON.stringify("file:///"+name)).replace(/\\bimport\\.meta\\.dirname\\b/g,"__dirname")}
${SERVER_RUNTIME}
${SERVER_DATA}
Object.assign(provided,builtin);
${SERVED_PAGE}
(async function(){try{
// Every other package the server names is fetched before its code runs, since require cannot wait.
for(var name of Object.keys(files).filter(function(n){return/\\.[cm]?[jt]s$/.test(n)&&!/^(public|static)\\//.test(n)&&!/\\.test\\./.test(n)})){var found=compiled(name).match(/require\\(["'][^"'.\\/][^"']*["']\\)/g)||[];
for(var one of found){var spec=one.slice(9,-2).replace(/^node:/,"");if(spec in provided||spec in outside)continue;__beat();
try{var db=await databaseFor(spec);if(db){outside[spec]=db;continue}
if(spec==="bcrypt")spec="bcryptjs";var got=await import(${data(MODULES)}+spec);outside[one.slice(9,-2).replace(/^node:/,"")]=got.default&&Object.keys(got).length===1?got.default:Object.assign({__esModule:true},got)}catch(e){note("The package "+spec+" cannot run in the preview.")}}}
if(/d1_databases/.test(files["wrangler.toml"]||files["wrangler.jsonc"]||files["wrangler.json"]||""))await databaseFor("better-sqlite3");
if(problems.length)return done(true);
if(Object.keys(files).some(function(n){return/\\.[cm]?[jt]s$/.test(n)&&/\\bBuffer\\./.test(files[n])}))window.Buffer=(await import(${data(MODULES)}+"buffer")).Buffer;
__beat();load(entry);services.forEach(load);await new Promise(function(r){setTimeout(r,50)});await dataTests(files,note);await openApp()}catch(e){note((e&&e.message||e)+__where(e));done(true)}})()}`;
  return servedDocument(files, nonce, `<script src="${TYPESCRIPT}"></scr` + 'ipt>', run);
}

/** A Flask or FastAPI app, started with Python in the frame. */
function pythonServerDocument(files: BuildFiles, nonce: string): string {
  const entry = pythonServerEntry(files)!;
  const wanted = (files['requirements.txt'] ?? '').split('\n').map((line) => line.split(/[#;<>=~!\[ ]/)[0]!.trim()).filter((name) => name && !/^(uvicorn|gunicorn|flask|fastapi)$/i.test(name));
  const framework = /^\s*(?:from|import)\s+fastapi\b/m.test(files[entry]!) ? 'fastapi' : 'flask';
  const run = `if(!window.loadPyodide){parent.postMessage({xrogaProgram:${data(nonce)},problems:[],engine:false},"*")}else{${report(nonce)}
window.onerror=function(m,s,l,c,e){if(/-extension:/.test(s+" "+(e&&e.stack)))return true;note(m+__at(e,s))};window.onunhandledrejection=function(e){if(/-extension:/.test(e.reason&&e.reason.stack))return;note((e.reason&&e.reason.message||e.reason)+__where(e.reason))};
var files=${data(files)},engine,answer;window.__sources=files;
async function serve(method,url,body,headers){var at=new URL(url,"http://app.local"),text=typeof body==="string"?body:body?String(body):"";
var told=function(trace){var why=trace.trim().split("\\n").pop();note("The server failed on "+method+" "+at.pathname+": "+why+__where({stack:trace}));return why};
try{var got=JSON.parse(await answer(method,at.pathname+at.search,text,JSON.stringify(headers||{})));if(got.failed)told(got.failed);return got}catch(e){var why=told(String(e.message||e));return{status:500,headers:{},body:why}}}
${SERVED_PAGE}
(async function(){var state=document.getElementById("app");state.textContent="Starting Python. The first run takes a few seconds.";
try{engine=await loadPyodide({indexURL:${data(PYTHON_RUNTIME)}});await engine.loadPackage("micropip");var pip=engine.pyimport("micropip");
await pip.install(${data(framework)});for(var name of ${data(wanted)}){try{await pip.install(name)}catch(e){note("The Python package "+name+" cannot run in the preview.")}}
for(var path in files){var folders=path.split("/").slice(0,-1),at="";for(var folder of folders){at+=(at?"/":"")+folder;try{engine.FS.mkdir(at)}catch(e){}}engine.FS.writeFile(path,files[path])}
for(var py in files){if(/\\.py$/.test(py))await engine.loadPackagesFromImports(files[py])}
engine.runPython("import sys,os\\nsys.path.insert(0,os.getcwd())\\n"+${data(PYTHON_SERVE)});
engine.globals.get("_find")(${data(entry.replace(/\.py$/, '').replace(/\//g, '.'))});answer=engine.globals.get("_serve");
if(problems.length)return done(true);await openApp()}catch(e){note(String(e.message||e).trim().split("\\n").slice(-3).join(" ")+__where({stack:String(e.message||e)}));done(true)}})()}`;
  return servedDocument(files, nonce, `<script src="${PYTHON_RUNTIME}pyodide.js"></scr` + 'ipt>', run);
}

/** The frame these run in has no origin of its own, so storage, the address and cookies are stood in before the project's code runs. */
export function programDocument(files: BuildFiles, nonce: string): string | undefined {
  const kind = projectKind(files);
  if (kind === 'program') { const one = singleProgram(files)!; return previewDocument(one.code, one.kind); }
  const document = kind === 'server' ? (serverEntry(files) ? serverDocument(files, nonce) : pythonServerDocument(files, nonce))
    : kind === 'react' ? reactDocument(files, nonce) : kind === 'python' ? pythonDocument(files, nonce) : undefined;
  return document === undefined ? undefined : withMemoryStorage(document);
}

const SCRIPTS = /\.(?:tsx?|jsx?|mjs|cjs|mts|cts)$/i;

/** The files of a project that cannot be run here whose syntax can still be read: scripts first, else Python. */
export function syntaxFiles(files: BuildFiles): BuildFiles {
  const of = (kind: RegExp) => Object.fromEntries(Object.entries(files).filter(([name]) => kind.test(name) && !/\.min\.|\.d\.[mc]?ts$|(^|\/)(dist|build|vendor|node_modules)\//i.test(name)));
  const scripts = of(SCRIPTS);
  return Object.keys(scripts).length ? scripts : of(/\.py$/i);
}

/** Reads each file's syntax without running anything (the idea of Aider's lint step). */
export function syntaxDocument(files: BuildFiles, nonce: string): string {
  if (Object.keys(files).every((name) => /\.py$/i.test(name))) return pythonDocument(files, nonce, true);
  const run = `${report(nonce)}
var files=${data(files)};Object.keys(files).forEach(function(name){var out=ts.transpileModule(files[name],{fileName:name,reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ESNext,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.Preserve,allowJs:true,experimentalDecorators:true}});
(out.diagnostics||[]).filter(function(d){return d.code<2000}).forEach(function(d){var at=d.file&&d.start!==undefined?" line "+(d.file.getLineAndCharacterOfPosition(d.start).line+1):"";note(name+at+": "+ts.flattenDiagnosticMessageText(d.messageText," "))})});done(true)`;
  return '<!doctype html><html><body>' + `<script src="${TYPESCRIPT}"></scr` + 'ipt>' + script(`if(!window.ts){parent.postMessage({xrogaProgram:${data(nonce)},problems:[],engine:false},"*")}else{${run}}`) + '</body></html>';
}

/** What a successful run really tried, in the reader's words. */
export function triedFor(files: BuildFiles): { checked: string[]; unchecked: string[] } {
  if (projectKind(files) === 'server') {
    return { checked: ['Ran the server in a stand-in, opened its page and pressed its buttons', ...(files[CHECKS_FILE] ? ['Ran the checks written for it'] : [])], unchecked: ['It was not run on a real server, and data in memory is lost on reload'] };
  }
  if (projectKind(files) === 'react') {
    return { checked: ['Compiled the app, opened it and pressed its buttons', ...(files[CHECKS_FILE] ? ['Ran the checks written for it'] : [])], unchecked: [...(Object.values(files).some((body) => body.includes('__SUPABASE_URL__')) ? ['Supabase is not called in this check'] : []), 'Types were not checked', ...(files[CHECKS_FILE] ? [] : ['Its forms were not filled in']), 'Outside services, sign-in and saved data on a server'] };
  }
  const server = Object.entries(files).some(([name, body]) => /\.py$/i.test(name) && SERVER_PYTHON.test(body));
  return server ? { checked: ['Checked the Python syntax'], unchecked: ['The server was not started: a browser cannot run it'] }
    : { checked: ['Ran the Python program'], unchecked: ['Typed input and outside services'] };
}
