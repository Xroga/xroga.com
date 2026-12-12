/**
 * Point at something in the preview and ask for a change to it (the idea of Onlook's visual editing, written for
 * Xroga). The script runs inside the sealed preview; it only reports what was clicked to the page that opened it.
 */
import { PICTURE_JS } from './pointer';

const MARK = 'xrogaPicked';

/** Lets the panel ask the preview for a PDF (the browser's print) or a picture of the whole page. */
export const SAVER = '<script>(function(){function send(m){m.xrogaSaved=1;parent.postMessage(m,"*")}' + PICTURE_JS.replace(/\n/g, ' ') + 'addEventListener("message",function(e){if(e.source!==parent||!e.data)return;if(e.data.xrogaImage===1)picture();if(e.data.xrogaPrint===1)print()})})()</scr' + 'ipt>';

export const PICKER = '<script>(function(){var on=false,last;'
  + 'addEventListener("message",function(e){if(e.data&&"xrogaPick"in e.data){on=!!e.data.xrogaPick;if(!on&&last){last.style.outline="";last=null}document.documentElement.style.cursor=on?"crosshair":""}});'
  + 'addEventListener("mouseover",function(e){if(!on)return;if(last)last.style.outline="";last=e.target;last.style.outline="2px solid #3b82f6"},true);'
  + 'addEventListener("click",function(e){if(!on)return;e.preventDefault();e.stopImmediatePropagation();var t=e.target,at=[];for(var n=t;n&&n!==document.body&&at.length<4;n=n.parentElement)at.unshift(n.tagName.toLowerCase()+(n.id?"#"+n.id:typeof n.className==="string"&&n.className.trim()?"."+n.className.trim().split(/\\s+/).slice(0,2).join("."):""));'
  + `parent.postMessage({${MARK}:{path:at.join(" > "),text:(t.innerText||t.alt||t.getAttribute("aria-label")||"").trim().slice(0,200)}},"*")},true)})()</scr` + 'ipt>';

/** A page with the picker added; it does nothing until the opener turns it on. */
export function withPicker(document: string): string {
  const end = document.lastIndexOf('</body>');
  const both = PICKER + SAVER;
  return end < 0 ? document + both : document.slice(0, end) + both + document.slice(end);
}

/** What the next request is told about the clicked element, from a message the preview sent. */
export function pickedElement(data: unknown): string | undefined {
  const picked = (data as { [MARK]?: { path?: unknown; text?: unknown } } | null)?.[MARK];
  if (!picked || typeof picked.path !== 'string') return;
  const text = typeof picked.text === 'string' && picked.text ? ` showing “${picked.text.slice(0, 200)}”` : '';
  return `Change the element ${picked.path.slice(0, 300)}${text}`;
}

/** A picture of the page, from a message the preview sent after the panel asked for one. */
export function savedPicture(data: unknown): { image?: string; failed?: true } | undefined {
  const message = data as { xrogaSaved?: unknown; image?: unknown; imageFailed?: unknown } | null;
  if (!message || message.xrogaSaved !== 1) return;
  if (typeof message.image === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(message.image)) return { image: message.image };
  return message.imageFailed ? { failed: true } : undefined;
}
