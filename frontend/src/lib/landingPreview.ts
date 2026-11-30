import { normalizeBuildFiles } from './normalizeBuildSource';

/** Built pages are shown without an origin of their own, so they cannot reach Xroga's sign-in or storage. Storage
 * they expect is kept in memory for the life of the preview, so they keep working. */
export const PREVIEW_FRAME_SANDBOX = 'allow-scripts allow-forms allow-popups allow-modals';
const MEMORY_STORAGE = "<script>['localStorage','sessionStorage'].forEach(function(name){try{window[name].length}catch(e){var kept=new Map();"
  + "Object.defineProperty(window,name,{configurable:true,value:{getItem:function(k){k=String(k);return kept.has(k)?kept.get(k):null},"
  + "setItem:function(k,v){kept.set(String(k),String(v))},removeItem:function(k){kept.delete(String(k))},clear:function(){kept.clear()},"
  + "key:function(i){return Array.from(kept.keys())[i]||null},get length(){return kept.size}}})}})</script>";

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

  return `<!DOCTYPE html>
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
</html>`;
}
