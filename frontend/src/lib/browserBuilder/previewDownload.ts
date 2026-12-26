/**
 * A preview is sealed and may not save files by itself. When a built page offers a download, the file is handed to the
 * Workspace, which shows its own button: nothing reaches the person's device without their press, and the frame keeps
 * every restriction it had.
 */
export const DOWNLOAD_BRIDGE = '(function(){if(window===window.parent||window.__xrogaDownloads)return;window.__xrogaDownloads=1;'
  // The files the page itself made are remembered by their address, so nothing has to be fetched back.
  + 'var made=new Map(),make=URL.createObjectURL.bind(URL);URL.createObjectURL=function(o){var u=make(o);if(o instanceof Blob)made.set(u,o);return u};'
  + 'function read(h){if(made.has(h))return made.get(h);if(h.slice(0,5)!=="data:")return null;var i=h.indexOf(","),kind=h.slice(5,i),s=h.slice(i+1);'
  + 'if(!/;base64$/.test(kind))return new Blob([decodeURIComponent(s)],{type:kind.split(";")[0]});var raw=atob(s),u=new Uint8Array(raw.length);for(var k=0;k<raw.length;k++)u[k]=raw.charCodeAt(k);return new Blob([u],{type:kind.split(";")[0]})}'
  + 'function pass(a){if(!a.hasAttribute("download"))return false;var b=read(a.href||"");if(!b)return false;parent.postMessage({xrogaFile:1,name:a.getAttribute("download")||"file",file:b},"*");return true}'
  + 'var click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(!pass(this))return click.apply(this,arguments)};'
  + 'addEventListener("click",function(e){var a=e.target&&e.target.closest&&e.target.closest("a[download]");if(a&&pass(a))e.preventDefault()},true)})()';

export interface PreviewFile { name: string; file: Blob }

/** A file a preview handed over, with a name that is only a name. Only a sealed frame (origin "null") may hand one. */
export function previewFile(origin: string, data: unknown): PreviewFile | undefined {
  const message = data as { xrogaFile?: unknown; name?: unknown; file?: unknown } | null;
  if (origin !== 'null' || !message || message.xrogaFile !== 1 || !(message.file instanceof Blob) || !message.file.size) return;
  const name = String(message.name ?? '').replace(/[\\/:*?"<>|\u0000-\u001f\u202a-\u202e\u2066-\u2069]+/g, '-').replace(/^[.\s-]+/, '').slice(-120).trim();
  return { name: name || 'file', file: message.file };
}
