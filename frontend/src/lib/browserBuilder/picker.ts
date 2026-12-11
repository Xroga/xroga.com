/**
 * Point at something in the preview and ask for a change to it (the idea of Onlook's visual editing, written for
 * Xroga). The script runs inside the sealed preview; it only reports what was clicked to the page that opened it.
 */
const MARK = 'xrogaPicked';

export const PICKER = '<script>(function(){var on=false,last;'
  + 'addEventListener("message",function(e){if(e.data&&"xrogaPick"in e.data){on=!!e.data.xrogaPick;if(!on&&last){last.style.outline="";last=null}document.documentElement.style.cursor=on?"crosshair":""}});'
  + 'addEventListener("mouseover",function(e){if(!on)return;if(last)last.style.outline="";last=e.target;last.style.outline="2px solid #3b82f6"},true);'
  + 'addEventListener("click",function(e){if(!on)return;e.preventDefault();e.stopImmediatePropagation();var t=e.target,at=[];for(var n=t;n&&n!==document.body&&at.length<4;n=n.parentElement)at.unshift(n.tagName.toLowerCase()+(n.id?"#"+n.id:typeof n.className==="string"&&n.className.trim()?"."+n.className.trim().split(/\\s+/).slice(0,2).join("."):""));'
  + `parent.postMessage({${MARK}:{path:at.join(" > "),text:(t.innerText||t.alt||t.getAttribute("aria-label")||"").trim().slice(0,200)}},"*")},true)})()</scr` + 'ipt>';

/** A page with the picker added; it does nothing until the opener turns it on. */
export function withPicker(document: string): string {
  const end = document.lastIndexOf('</body>');
  return end < 0 ? document + PICKER : document.slice(0, end) + PICKER + document.slice(end);
}

/** What the next request is told about the clicked element, from a message the preview sent. */
export function pickedElement(data: unknown): string | undefined {
  const picked = (data as { [MARK]?: { path?: unknown; text?: unknown } } | null)?.[MARK];
  if (!picked || typeof picked.path !== 'string') return;
  const text = typeof picked.text === 'string' && picked.text ? ` showing “${picked.text.slice(0, 200)}”` : '';
  return `Change the element ${picked.path.slice(0, 300)}${text}`;
}
