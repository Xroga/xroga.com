// What a page is built with, read from the page itself: the framework, the platform or builder, the UI library. One call tells the agent how an unfamiliar site behaves
// (a React app keeps its own copy of every input's value; a Shopify admin pages its lists; a Webflow or Wix site is a builder with its own editor) so it chooses the way of
// working at once instead of discovering it with clicks. The idea (runtime detection of site frameworks, with confidence) comes from Crawlio Browser (Apache-2.0); the signature
// table and the advice are written fresh for Xroga.
//
// `STACK_PROBE` runs inside the page (it is a string for Runtime.evaluate and must not use anything outside itself). `describeStack` is pure and tested.

export interface StackHit {
  name: string;
  kind: 'framework' | 'platform' | 'builder' | 'ui' | 'library' | 'host';
  confidence: 'high' | 'medium';
  version?: string;
}

/** The probe: a table of signals checked on the live page. Returns JSON text of StackHit[]. */
export const STACK_PROBE = `(() => {
  const w = window, d = document;
  const out = [];
  const q = s => { try { return d.querySelector(s); } catch { return null; } };
  const has = s => !!q(s);
  const attr = (s, a) => { const e = q(s); return e ? e.getAttribute(a) || undefined : undefined; };
  const meta = n => { const e = q('meta[name="' + n + '"]'); return e ? e.getAttribute('content') || '' : ''; };
  const gen = meta('generator');
  const add = (name, kind, confidence, version) => { if (!out.some(x => x.name === name)) out.push({ name, kind, confidence, ...(version ? { version: String(version).slice(0, 24) } : {}) }); };
  // Frameworks
  if (w.__NEXT_DATA__ || w.__next_f || has('next-route-announcer') || has('script[src*="/_next/"]')) add('Next.js', 'framework', 'high');
  if (w.__NUXT__ || w.__nuxt) add('Nuxt', 'framework', 'high');
  if (w.__sveltekit) add('SvelteKit', 'framework', 'high');
  if (w.__remixContext) add('Remix', 'framework', 'high');
  if (w.___gatsby) add('Gatsby', 'framework', 'high');
  const hook = w.__REACT_DEVTOOLS_GLOBAL_HOOK__;
  if (hook && hook.renderers && hook.renderers.size) add('React', 'framework', 'high');
  else if (has('[data-reactroot]') || has('#root[data-reactroot]') || (q('#root') && Object.keys(q('#root')).some(k => k.startsWith('__reactContainer')))) add('React', 'framework', 'medium');
  if (w.__vue_app__ || w.__VUE__ || has('[data-v-app]')) add('Vue', 'framework', 'high');
  if (has('[ng-version]')) add('Angular', 'framework', 'high', attr('[ng-version]', 'ng-version'));
  if (has('[class*="svelte-"]') || w.__svelte_meta) add('Svelte', 'framework', w.__svelte_meta ? 'high' : 'medium');
  if (has('astro-island') || /^Astro/.test(gen)) add('Astro', 'framework', 'high');
  if (d.documentElement.hasAttribute('q:container')) add('Qwik', 'framework', 'high');
  if (w._$HY) add('SolidJS', 'framework', 'high');
  if (w.litElementVersions) add('Lit', 'framework', 'high');
  if (has('[x-data]')) add('Alpine.js', 'framework', 'medium');
  if (has('[hx-get],[hx-post],[hx-trigger]')) add('HTMX', 'framework', 'medium');
  if (has('turbo-frame,turbo-stream') || w.Turbo) add('Turbo', 'framework', 'medium');
  if (w.Ember) add('Ember', 'framework', 'high');
  if (w.jQuery) add('jQuery', 'library', 'high', w.jQuery.fn && w.jQuery.fn.jquery);
  // Platforms and builders
  if (w.Shopify || w.ShopifyAPI || has('link[href*="cdn.shopify.com"]')) add('Shopify', 'platform', 'high');
  if (has('link[href*="wp-content"]') || has('script[src*="wp-includes"]') || /^WordPress/.test(gen)) add('WordPress', 'platform', 'high');
  if (w.woocommerce_params || has('.woocommerce')) add('WooCommerce', 'platform', 'high');
  if (has('[data-wf-site]') || /Webflow/i.test(gen)) add('Webflow', 'builder', 'high');
  if (w.wixBiSession || has('script[src*="static.parastorage.com"]') || /Wix/i.test(gen)) add('Wix', 'builder', 'high');
  if (has('script[src*="static1.squarespace.com"]') || /Squarespace/i.test(gen)) add('Squarespace', 'builder', 'high');
  if (has('[data-framer-name],[data-framer-root]') || /Framer/i.test(gen)) add('Framer', 'builder', 'high');
  if (has('script[src*="bubble.io"]') || w.bubble_page_load) add('Bubble', 'builder', 'high');
  if (/Drupal/i.test(gen) || w.Drupal) add('Drupal', 'platform', 'high');
  if (/Joomla/i.test(gen)) add('Joomla', 'platform', 'high');
  if (/Ghost/i.test(gen)) add('Ghost', 'platform', 'high');
  if (has('script[src*="cdn.bigcommerce.com"]')) add('BigCommerce', 'platform', 'high');
  if (w.Mage || has('script[src*="mage/"]')) add('Magento', 'platform', 'medium');
  if (has('meta[name="csrf-param"]') && has('meta[name="csrf-token"]')) add('Ruby on Rails', 'framework', 'medium');
  if (has('input[name="csrfmiddlewaretoken"]')) add('Django', 'framework', 'medium');
  // UI libraries
  if (has('[class*="MuiButton"],[class*="MuiBox"],[class^="css-"][class*="Mui"]')) add('Material UI', 'ui', 'high');
  if (has('[class*="ant-btn"],[class*="ant-select"]')) add('Ant Design', 'ui', 'high');
  if (has('[data-radix-popper-content-wrapper],[data-radix-collection-item]')) add('Radix UI', 'ui', 'high');
  if (has('[class*="chakra-"]')) add('Chakra UI', 'ui', 'high');
  if (has('[class*="bp4-"],[class*="bp5-"]')) add('Blueprint', 'ui', 'high');
  if (has('.p-component,[class*="p-button"]')) add('PrimeReact/PrimeVue', 'ui', 'medium');
  if (has('.btn.btn-primary,[class*="col-md-"]')) add('Bootstrap', 'ui', 'medium');
  if (has('[class*="tw-"],[class*="sm:"]') || Array.from(d.querySelectorAll('[class]')).slice(0, 80).some(e => /\\b(?:flex|grid)\\b/.test(e.className) && /\\b(?:px|py|mt|mb)-\\d/.test(e.className))) add('Tailwind CSS', 'ui', 'medium');
  // Painted-interface engines the page exposes
  if (has('.excalidraw')) add('Excalidraw', 'ui', 'high');
  if (has('.tl-container,.tldraw')) add('tldraw', 'ui', 'high');
  if (w.fabric) add('Fabric.js', 'library', 'high');
  if (w.Konva) add('Konva', 'library', 'high');
  if (w.PIXI) add('PixiJS', 'library', 'high');
  if (w.THREE) add('Three.js', 'library', 'high', w.THREE.REVISION);
  // Hosting hints visible in the page
  if (has('script[src*="vercel-scripts.com"],script[src*="/_vercel/"]')) add('Vercel', 'host', 'medium');
  if (has('script[src*="cdn-cgi/"]')) add('Cloudflare', 'host', 'medium');
  return JSON.stringify(out);
})()`;

const ADVICE: Record<string, string> = {
  React: 'inputs are controlled: type with real keystrokes (type, set) so its state updates; a changed value that the page does not accept was set around React',
  'Next.js': 'pages may load by client-side navigation: after a click, wait for the new content, not a page load',
  Vue: 'inputs are model-bound: use type or set so the change event fires',
  Angular: 'forms are reactive: type or set fires the events it needs; wait for the spinner to go before reading',
  Shopify: 'a store admin pages its lists and asks before destructive changes: read the whole list before counting, and every write needs approval',
  WordPress: 'the admin has its own block editor (iframe): look inside frames before concluding a control is missing',
  WooCommerce: 'product and order lists are paged: follow the pages to the end',
  Webflow: 'the designer is a painted editor: use keyboard shortcuts and its panels; a published site is plain pages',
  Wix: 'the editor is an iframe-heavy builder: look inside frames, and expect an autosave before publishing',
  Squarespace: 'the editor is a layered builder: panels open over the page; close them before the next step',
  Framer: 'the editor paints on a canvas with a properties panel: use shortcuts and the panel fields',
  Bubble: 'the editor is a canvas with property panels; the app logic is in its workflow tab',
  'Material UI': 'selects and menus are custom popups: click to open, then pick the option from the list that appears',
  'Ant Design': 'selects and date pickers are custom popups: click to open, then pick from the popup',
  'Radix UI': 'menus and dialogs mount in a portal at the end of the page: look for them there after opening',
  Excalidraw: 'a painted whiteboard: tool keys r o d a l t v, colours by hex in the style panel (see the whiteboard skill)',
  tldraw: 'a painted whiteboard: tool keys r o d a l t v, colours from the style panel',
  'Fabric.js': 'a painted scene: the scene readout lists the objects with exact places',
  Konva: 'a painted scene: the scene readout lists the nodes with exact places',
  'Three.js': 'a 3D view: orbit and click work by pointer; there are no page elements inside the picture',
};

export function describeStack(hits: StackHit[], host: string): string {
  if (!hits.length) return `stack · nothing recognisable on ${host}: a plain page, or an interface painted on a canvas. Use the outline, then a screenshot.`;
  const order = { framework: 0, platform: 1, builder: 2, ui: 3, library: 4, host: 5 } as const;
  const sorted = [...hits].sort((a, b) => order[a.kind] - order[b.kind]);
  const lines = sorted.map(h => `- ${h.name}${h.version ? ` ${h.version}` : ''} (${h.kind}${h.confidence === 'medium' ? ', likely' : ''})`);
  const tips = sorted.map(h => ADVICE[h.name]).filter((t): t is string => !!t);
  return [`stack · ${host} is built with:`, ...lines, ...(tips.length ? ['How that changes the work:', ...[...new Set(tips)].slice(0, 5).map(t => `- ${t}`)] : [])].join('\n');
}

export function parseStack(text: unknown): StackHit[] {
  try {
    const v = JSON.parse(String(text ?? '[]')) as unknown;
    return Array.isArray(v) ? (v.filter(x => x && typeof x === 'object' && typeof (x as StackHit).name === 'string') as StackHit[]).slice(0, 40) : [];
  } catch {
    return [];
  }
}
