// The images of a page as an inventory a model can choose from: the best address of each (the largest of a srcset, a lazy-load attribute, a picture source, a CSS background, the share and icon images
// of the head), its own size and the size it is shown at, its alt text, the link it sits in, its caption and nearest heading. Tiny tracking pictures are left out. The idea of listing images with their
// context before looking at or collecting any comes from qz-browser-agent's list_images (Apache-2.0); the code is written fresh.

export interface RawImage {
  url: string;
  source: 'img' | 'picture' | 'background' | 'meta' | 'icon';
  naturalWidth?: number;
  naturalHeight?: number;
  shownWidth?: number;
  shownHeight?: number;
  alt?: string;
  title?: string;
  link?: string;
  caption?: string;
  heading?: string;
}
export interface RawImages {
  url: string;
  images: RawImage[];
}

export function imagesExpression(): string {
  return `(function(){
var out=[], seen={};
function abs(u){ try{ return new URL(u, document.baseURI).href; }catch(e){ return ''; } }
function best(srcset){
  if(!srcset) return '';
  var top='', w=-1;
  srcset.split(',').forEach(function(part){
    var p=part.trim().split(/\\s+/); if(!p[0]) return;
    var d=p[1]||''; var n=/w$/.test(d)?parseFloat(d):/x$/.test(d)?parseFloat(d)*1000:0;
    if(n>=w){ w=n; top=p[0]; }
  });
  return top;
}
function ok(u){ return /^https?:/i.test(u); }
function add(o){
  if(!o.url||!ok(o.url)||seen[o.url]) return; seen[o.url]=1; out.push(o);
}
function ctx(el){
  var r={};
  var a=el.closest&&el.closest('a[href]'); if(a&&a.href) r.link=a.href;
  var fig=el.closest&&el.closest('figure'); if(fig){ var c=fig.querySelector('figcaption'); if(c) r.caption=c.textContent.replace(/\\s+/g,' ').trim().slice(0,200); }
  var node=el; var h='';
  for(var i=0;i<6&&node&&!h;i++){ var prev=node.previousElementSibling; while(prev&&!h){ var hh=/^H[1-6]$/.test(prev.tagName)?prev:prev.querySelector&&prev.querySelector('h1,h2,h3,h4'); if(hh) h=hh.textContent.replace(/\\s+/g,' ').trim().slice(0,120); prev=prev.previousElementSibling; } node=node.parentElement; }
  if(h) r.heading=h;
  return r;
}
Array.prototype.forEach.call(document.images,function(img){
  var src=best(img.getAttribute('srcset'))||img.currentSrc||img.getAttribute('data-src')||img.getAttribute('data-lazy-src')||img.getAttribute('data-original')||img.src;
  var pic=img.closest('picture'); if(pic){ var s=Array.prototype.map.call(pic.querySelectorAll('source'),function(x){return best(x.getAttribute('srcset'));}).filter(Boolean); if(!src&&s.length) src=s[0]; }
  var u=abs(src||''); var rect=img.getBoundingClientRect();
  var o={url:u,source:pic?'picture':'img',naturalWidth:img.naturalWidth||undefined,naturalHeight:img.naturalHeight||undefined,shownWidth:Math.round(rect.width),shownHeight:Math.round(rect.height),alt:(img.getAttribute('alt')||'').trim().slice(0,200)||undefined,title:(img.getAttribute('title')||'').trim().slice(0,120)||undefined};
  var c=ctx(img); for(var k in c) o[k]=c[k];
  add(o);
});
var all=document.querySelectorAll('body *'), n=0;
for(var i=0;i<all.length&&n<4000;i++,n++){
  var el=all[i]; if(el.tagName==='IMG') continue;
  var bg=''; try{ bg=getComputedStyle(el).backgroundImage; }catch(e){}
  if(!bg||bg==='none') continue;
  var m=/url\\(["']?([^"')]+)["']?\\)/.exec(bg); if(!m) continue;
  var r=el.getBoundingClientRect(); if(r.width<100||r.height<60) continue;
  var o2={url:abs(m[1]),source:'background',shownWidth:Math.round(r.width),shownHeight:Math.round(r.height),alt:(el.getAttribute('aria-label')||'').trim().slice(0,200)||undefined};
  var c2=ctx(el); for(var k2 in c2) o2[k2]=c2[k2];
  add(o2);
}
Array.prototype.forEach.call(document.querySelectorAll('meta[property="og:image"],meta[name="twitter:image"],meta[property="og:image:url"]'),function(m){ add({url:abs(m.getAttribute('content')||''),source:'meta',alt:'share image'}); });
Array.prototype.forEach.call(document.querySelectorAll('link[rel~="icon"],link[rel="apple-touch-icon"],link[rel="apple-touch-icon-precomposed"]'),function(l){ add({url:abs(l.getAttribute('href')||''),source:'icon',alt:'icon '+(l.getAttribute('sizes')||'')}); });
return {url:location.href,images:out.slice(0,1000)};
})()`;
}

const tiny = (i: RawImage): boolean => {
  if (i.source === 'meta' || i.source === 'icon') return false;
  const w = i.naturalWidth || i.shownWidth || 0;
  const h = i.naturalHeight || i.shownHeight || 0;
  // a picture that is a few pixels across is a tracker or a spacer; one not yet loaded (0 by 0) is kept because it may be a lazy picture
  return w > 0 && h > 0 && w < 40 && h < 40;
};

export function formatImages(raw: RawImages): string {
  const list = (raw.images ?? []).filter(i => !tiny(i));
  if (!list.length) return 'This page has no images of a useful size.';
  const area = (i: RawImage): number => (i.naturalWidth && i.naturalHeight ? i.naturalWidth * i.naturalHeight : (i.shownWidth ?? 0) * (i.shownHeight ?? 0));
  const order = [...list].sort((a, b) => area(b) - area(a));
  const lines = order.map((i, n) => {
    const size = i.naturalWidth && i.naturalHeight ? `${i.naturalWidth}×${i.naturalHeight}${i.shownWidth ? ` (shown ${i.shownWidth}×${i.shownHeight})` : ''}` : i.shownWidth ? `shown ${i.shownWidth}×${i.shownHeight}` : 'size not known (not loaded yet: scroll)';
    return [`${n + 1}. ${i.url}`, i.source === 'img' ? undefined : i.source, size, i.alt ? `alt: ${i.alt}` : i.source === 'img' ? 'no alt' : undefined, i.title ? `title: ${i.title}` : undefined, i.link && i.link !== i.url ? `links to ${i.link}` : undefined, i.caption ? `caption: ${i.caption}` : undefined, i.heading ? `under: ${i.heading}` : undefined].filter(Boolean).join(' | ');
  });
  return `${list.length} images on this page, largest first:\n${lines.join('\n')}`;
}
