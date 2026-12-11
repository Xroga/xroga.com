/** Generated code is previewed in a frame with no origin of its own, so it cannot reach Xroga's sign-in or storage. */
export const PREVIEW_FRAME_SANDBOX = 'allow-scripts allow-forms allow-popups allow-modals';

/** Storage a built page expects is kept in memory for the life of the preview, so it keeps working. */
const MEMORY_STORAGE = "<script>['localStorage','sessionStorage'].forEach(function(name){try{window[name].length}catch(e){var kept=new Map();"
  + "Object.defineProperty(window,name,{configurable:true,value:{getItem:function(k){k=String(k);return kept.has(k)?kept.get(k):null},"
  + "setItem:function(k,v){kept.set(String(k),String(v))},removeItem:function(k){kept.delete(String(k))},clear:function(){kept.clear()},"
  + "key:function(i){return Array.from(kept.keys())[i]||null},get length(){return kept.size}}})}})</script>";

/** In a preview the page's address is the workspace's own, so following a "#section" link would load the workspace
 * inside the frame and show a broken page. Such a link scrolls to its section instead, unless the page handled it. */
const SECTION_LINKS = "<script>window.addEventListener('click',function(e){if(e.defaultPrevented)return;"
  + "var a=e.target&&e.target.closest&&e.target.closest('a[href^=\\\"#\\\"]');if(!a)return;e.preventDefault();"
  + "var id=a.getAttribute('href').slice(1);var mark=id&&(document.getElementById(id)||document.getElementsByName(id)[0]);"
  + "if(mark)mark.scrollIntoView({behavior:'smooth'});else if(!id)window.scrollTo({top:0,behavior:'smooth'})})</script>";

/** The stand-in is placed first, before any of the page's own code runs. */
export function withMemoryStorage(page: string): string {
  const head = /<head[^>]*>/i.exec(page);
  return head ? page.slice(0, head.index + head[0].length) + MEMORY_STORAGE + SECTION_LINKS + page.slice(head.index + head[0].length) : MEMORY_STORAGE + SECTION_LINKS + page;
}
