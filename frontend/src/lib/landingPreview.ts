import { normalizeBuildFiles } from './normalizeBuildSource';

/** Generated code runs in an inner frame with no origin of its own, so it cannot reach Xroga's sign-in or storage,
 * whatever the frame around it allows. */
export const PREVIEW_FRAME_SANDBOX = 'allow-scripts allow-forms allow-popups allow-modals';
/** Storage a built page expects is kept in memory for the life of the preview, so it keeps working. */
const MEMORY_STORAGE = "<script>['localStorage','sessionStorage'].forEach(function(name){try{window[name].length}catch(e){var kept=new Map();"
  + "Object.defineProperty(window,name,{configurable:true,value:{getItem:function(k){k=String(k);return kept.has(k)?kept.get(k):null},"
  + "setItem:function(k,v){kept.set(String(k),String(v))},removeItem:function(k){kept.delete(String(k))},clear:function(){kept.clear()},"
  + "key:function(i){return Array.from(kept.keys())[i]||null},get length(){return kept.size}}})}})</script>";
const attribute = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
/** The outer page runs no script at all; it only holds the isolated frame. */
const isolated = (page: string) => '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
  + '<title>XROGA Preview</title><style>html,body{margin:0;height:100%}iframe{display:block;border:0;width:100%;height:100%;background:#fff}</style></head><body>'
  + `<iframe title="Preview" sandbox="${PREVIEW_FRAME_SANDBOX}" srcdoc="${attribute(page)}"></iframe></body></html>`;

/** Build a self-contained HTML document for inline iframe preview (never 404). */
export function buildInlinePreviewDocument(html: string, css: string, js: string): string {
  const normalized = normalizeBuildFiles(html, css, js);
  const inlineCss = normalized.css.trim();
  const inlineJs = normalized.js.trim();
  let bodyHtml = normalized.html.trim();

  // Strip outer document shell when we will rebuild a merged document
  if (bodyHtml.includes('<!DOCTYPE') || bodyHtml.includes('<html')) {
    const bodyMatch = bodyHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    if (bodyMatch?.[1]) {
      bodyHtml = bodyMatch[1].trim();
    }
  }

  return isolated(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>XROGA Preview</title>
${MEMORY_STORAGE}
<style>${inlineCss}</style>
</head>
<body>
${bodyHtml}
${inlineJs ? `<script>${inlineJs}</script>` : ''}
</body>
</html>`);
}
