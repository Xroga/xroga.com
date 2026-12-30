/** Generated code is previewed in a frame with no origin of its own, so it cannot reach Xroga's sign-in or storage. */
export const PREVIEW_FRAME_SANDBOX = 'allow-scripts allow-forms allow-popups allow-modals';

/** What each previewed build saved, held by the workspace so that reloading its preview keeps it, as the published site would. */
const saved = new Map<string, Array<[string, string]>>();
/**
 * The same is kept for this browser tab: reloading the whole workspace emptied a built to-do list, so it looked as if the app
 * did not save (seen live, 2026-12-30). Only the workspace reads it; the sealed frame is handed its own build's entries.
 */
const KEPT = 'xroga-preview-data:';
const KEPT_MOST = 500_000;
const isPair = (pair: unknown): pair is [string, string] => Array.isArray(pair) && typeof pair[0] === 'string' && typeof pair[1] === 'string';
function recall(key: string): Array<[string, string]> {
  try {
    const value: unknown = JSON.parse(window.sessionStorage.getItem(KEPT + key) ?? '[]');
    return Array.isArray(value) ? value.filter(isPair) : [];
  } catch { return []; }
}
function keep(key: string, entries: Array<[string, string]>): void {
  try {
    const text = JSON.stringify(entries);
    // Too much to keep is dropped rather than leaving an older copy to come back.
    if (entries.length && text.length <= KEPT_MOST) window.sessionStorage.setItem(KEPT + key, text);
    else window.sessionStorage.removeItem(KEPT + key);
  } catch { /* A full or blocked store leaves the data in memory. */ }
}
let listening = false;
function listenForSaved(): void {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('message', (event) => {
    const data = event.data as { xrogaSaved?: unknown; xrogaData?: unknown; entries?: unknown } | null;
    // Only a sealed frame (no origin of its own) speaks this way, and only about a build the workspace itself showed.
    if (event.origin !== 'null' || !data || typeof data.xrogaData !== 'string' || !saved.has(data.xrogaData) || !Array.isArray(data.entries)) return;
    const entries = data.entries.filter(isPair);
    saved.set(data.xrogaData, entries);
    keep(data.xrogaData, entries);
  });
}

/** Storage a built page expects is kept in memory, so it keeps working. With a key, what it saves outlives a reload. */
function memoryStorage(key?: string): string {
  let seed: Array<[string, string]> = [];
  if (key) {
    listenForSaved();
    seed = saved.get(key) ?? recall(key);
    saved.set(key, seed);
  }
  const written = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');
  return "<script>['localStorage','sessionStorage'].forEach(function(name){try{window[name].length}catch(e){"
    + "var key=" + written(key ?? '') + ",kept=new Map(name==='localStorage'?" + written(seed) + ":[]);"
    + "var tell=function(){if(!key||name!=='localStorage')return;try{parent.postMessage({xrogaData:key,entries:Array.from(kept)},'*')}catch(x){}};"
    + "Object.defineProperty(window,name,{configurable:true,value:{getItem:function(k){k=String(k);return kept.has(k)?kept.get(k):null},"
    + "setItem:function(k,v){kept.set(String(k),String(v));tell()},removeItem:function(k){kept.delete(String(k));tell()},clear:function(){kept.clear();tell()},"
    + "key:function(i){return Array.from(kept.keys())[i]||null},get length(){return kept.size}}})}})</script>";
}

/**
 * A page with no origin of its own may not change its address or set a cookie: both throw a SecurityError. Pages
 * written to remember a value in the address (history.replaceState) or a cookie would fail in a preview that works once
 * shipped. The address is left as it is and the cookie is kept in memory, so the page behaves as it will when deployed.
 */
const HISTORY_AND_COOKIE = "<script>(function(){['pushState','replaceState'].forEach(function(n){var real=history[n];"
  + "try{history[n]=function(){try{return real.apply(history,arguments)}catch(x){if(!x||x.name!=='SecurityError')throw x}}}catch(y){}});"
  + "try{document.cookie}catch(e){var jar={};try{Object.defineProperty(document,'cookie',{configurable:true,get:function(){return Object.keys(jar).map(function(k){return k+'='+jar[k]}).join('; ')},"
  + "set:function(v){var p=String(v).split(';')[0].split('=');var k=p.shift().trim();if(k)jar[k]=p.join('=')}})}catch(z){}}})()</script>";

/** A preview frame often refuses the clipboard API. Copy buttons then fall back to selecting text and the older copy command, which a click allows. */
const CLIPBOARD_FALLBACK = "<script>(function(){try{var c=navigator.clipboard;if(!c||!c.writeText)return;var w=c.writeText.bind(c);"
  + "var legacy=function(t){var a=document.createElement('textarea');a.value=String(t);a.setAttribute('readonly','');a.style.cssText='position:fixed;top:0;left:0;opacity:0';"
  + "document.body.appendChild(a);a.select();var ok=false;try{ok=document.execCommand('copy')}catch(e){}a.remove();return ok};"
  + "Object.defineProperty(c,'writeText',{configurable:true,value:function(t){return w(t).catch(function(e){if(legacy(t))return;throw e})}})}catch(e){}})()</script>";

/** In a preview the page's address is the workspace's own, so following a "#section" link would load the workspace
 * inside the frame and show a broken page. Such a link scrolls to its section instead, unless the page handled it. */
const SECTION_LINKS = "<script>window.addEventListener('click',function(e){if(e.defaultPrevented)return;"
  + "var a=e.target&&e.target.closest&&e.target.closest('a[href^=\\\"#\\\"]');if(!a)return;e.preventDefault();"
  + "var id=a.getAttribute('href').slice(1);var mark=id&&(document.getElementById(id)||document.getElementsByName(id)[0]);"
  + "if(mark)mark.scrollIntoView({behavior:'smooth'});else if(!id)window.scrollTo({top:0,behavior:'smooth'})})</script>";

/** A page's own "display" rule on an element beats the hidden attribute, so a message the page hid ("no WebGL", a loading screen)
 * covers the working page. Hidden stays hidden. */
const HIDDEN_STAYS = '<style>[hidden]:not([hidden="until-found"]){display:none!important}</style>';

/** The stand-in is placed first, before any of the page's own code runs. */
export function withMemoryStorage(page: string, key?: string): string {
  const head = /<head[^>]*>/i.exec(page);
  const stands = memoryStorage(key) + HISTORY_AND_COOKIE + CLIPBOARD_FALLBACK + SECTION_LINKS + HIDDEN_STAYS;
  return head ? page.slice(0, head.index + head[0].length) + stands + page.slice(head.index + head[0].length) : stands + page;
}

/**
 * A built page that loads a code engine (a database, a chart library, a package) from a public source, builds code at run time, or
 * calls a web API, cannot run in a plain preview frame: that frame follows Xroga's own strict policy. Such a page is shown in the run frame instead,
 * which allows only the pinned engine and package sources and has no origin of its own.
 */
export const needsEngineFrame = (page: string): boolean => /<script data-xroga-modules>|https:\/\/(?:cdn\.jsdelivr\.net|esm\.sh|unpkg\.com|cdnjs\.cloudflare\.com)\/|new\s+Function\s*\(|\beval\s*\(|\bfetch\s*\(|\bXMLHttpRequest\b|\bnew\s+(?:WebSocket|EventSource)\s*\(/.test(page);
