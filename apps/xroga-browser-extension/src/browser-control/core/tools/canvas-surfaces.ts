// Canvas discovery: what a page offers to draw on or work in, found from the page itself (no model, no picture). A working surface is an HTML canvas, an SVG, a
// same-origin iframe that holds either, or a shadow root that does. Each surface is reported with its rectangle in the main viewport (frame offsets added up), so a
// pointer position inside it maps straight to viewport pixels, and with what kind of surface it is, because a canvas, an SVG and a WebGL view are worked differently:
// an SVG exposes its shapes as DOM nodes (they can be counted and read back to verify a drawing), a canvas exposes nothing.

export interface Surface {
  kind: 'canvas' | 'svg';
  /** Inside which frame, '' for the main page. */
  frame: string;
  /** Rectangle in main-viewport CSS pixels. */
  rect: { x: number; y: number; w: number; h: number };
  /** Drawing buffer size of a canvas (differs from its rectangle when the page scales it). */
  buffer?: { w: number; h: number };
  /** SVG: how many shape nodes it holds now, so a drawing can be verified by a changed count. */
  shapes?: number;
  /** Inside a shadow root. */
  shadow?: boolean;
  /** Cross-origin frames cannot be looked into; they are listed so the model knows a surface may hide there. */
  opaque?: boolean;
}

export interface SurfaceReport {
  viewport: { w: number; h: number };
  surfaces: Surface[];
  /** Largest first: the likely working surface. */
  primary: number;
}

/**
 * Runs inside the page (it is serialised with toString), so it must use nothing from this module. `win` is the page window.
 * Kept free of backslashes and imports on purpose.
 */
export function probeSurfaces(win: Window): SurfaceReport {
  const surfaces: Surface[] = [];
  const SHAPES = 'path,rect,circle,ellipse,line,polyline,polygon,text,image,use';
  const visit = (w: Window, frame: string, ox: number, oy: number, depth: number): void => {
    const doc = w.document;
    const walk = (root: Document | ShadowRoot | Element, shadow: boolean): void => {
      for (const c of Array.from(root.querySelectorAll('canvas'))) {
        const r = c.getBoundingClientRect();
        if (r.width < 40 || r.height < 40) continue;
        surfaces.push({ kind: 'canvas', frame, shadow: shadow || undefined, rect: { x: ox + r.left, y: oy + r.top, w: r.width, h: r.height }, buffer: { w: c.width, h: c.height } });
      }
      for (const s of Array.from(root.querySelectorAll('svg'))) {
        const r = s.getBoundingClientRect();
        if (r.width < 80 || r.height < 80) continue;
        surfaces.push({ kind: 'svg', frame, shadow: shadow || undefined, rect: { x: ox + r.left, y: oy + r.top, w: r.width, h: r.height }, shapes: s.querySelectorAll(SHAPES).length });
      }
      for (const el of Array.from(root.querySelectorAll('*'))) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) walk(sr, true);
      }
    };
    walk(doc, false);
    if (depth >= 3) return;
    for (const f of Array.from(doc.querySelectorAll('iframe'))) {
      const r = f.getBoundingClientRect();
      if (r.width < 40 || r.height < 40) continue;
      const name = (f.getAttribute('title') || f.getAttribute('name') || f.getAttribute('src') || 'iframe').slice(0, 60);
      let inner: Window | null = null;
      try {
        inner = f.contentWindow;
        void inner?.document.body;
      } catch {
        inner = null;
      }
      if (inner && inner.document) visit(inner, frame ? frame + ' > ' + name : name, ox + r.left, oy + r.top, depth + 1);
      else surfaces.push({ kind: 'canvas', frame: frame ? frame + ' > ' + name : name, opaque: true, rect: { x: ox + r.left, y: oy + r.top, w: r.width, h: r.height } });
    }
  };
  visit(win, '', 0, 0, 0);
  surfaces.sort((a, b) => b.rect.w * b.rect.h - a.rect.w * a.rect.h);
  return { viewport: { w: win.innerWidth, h: win.innerHeight }, surfaces: surfaces.slice(0, 12), primary: 0 };
}

/** The one-paragraph reading of a report for the model. */
export function describeSurfaces(report: SurfaceReport): string[] {
  if (!report.surfaces.length) return ['No canvas or SVG surface was found in the page or its same-origin frames: the editor may be drawn by WebGL in a cross-origin frame, or the page has none. Take a screenshot with marks and work from the picture.'];
  const vw = report.viewport.w || 1;
  const vh = report.viewport.h || 1;
  const lines = report.surfaces.map((s, i) => {
    const f = [(s.rect.x / vw).toFixed(3), (s.rect.y / vh).toFixed(3), ((s.rect.x + s.rect.w) / vw).toFixed(3), ((s.rect.y + s.rect.h) / vh).toFixed(3)];
    const how =
      s.opaque ? 'a frame from another site: its inside cannot be read, aim by picture'
      : s.kind === 'svg' ? 'SVG, ' + (s.shapes ?? 0) + ' shape nodes now (a drawing adds nodes: count them again to verify)'
      : 'canvas' + (s.buffer && Math.abs(s.buffer.w - s.rect.w) > 2 ? ' (buffer ' + s.buffer.w + 'x' + s.buffer.h + ', scaled)' : '') + ': paints pixels, nothing inside is readable, verify by picture or the editor object list';
    return (i === 0 ? '▶ ' : '  ') + 'surface ' + (i + 1) + (s.frame ? ' in frame «' + s.frame + '»' : '') + (s.shadow ? ' (shadow root)' : '') + ' at [x0 y0 x1 y1 as fractions of the screenshot] ' + f.join(' ') + ': ' + how;
  });
  return ['Working surfaces (largest first; pass its fractions to canvas drag within):', ...lines];
}
