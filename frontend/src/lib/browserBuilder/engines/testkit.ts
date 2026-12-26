/**
 * For checking a page: record what a person does as steps, play the steps again, write a first set from what the page
 * shows, and compare two pictures of it. Studied in Batch 7 (dsh-verify); the code is Xroga's own.
 */
export type Step = { do: 'click'; on: string } | { do: 'type'; on: string; value: string } | { do: 'see'; text: string };

const words = (element: Element) => (element.getAttribute('aria-label') || (element as HTMLInputElement).labels?.[0]?.textContent || element.getAttribute('placeholder') || (/^(INPUT|SELECT|TEXTAREA)$/.test(element.tagName) ? element.getAttribute('name') ?? '' : element.textContent) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
const CONTROLS = 'button, a[href], input, select, textarea, [role=button], [role=tab], summary';
const find = (root: Element | Document, on: string) => [...root.querySelectorAll<HTMLElement>(CONTROLS)].find((element) => words(element) === on && element.getClientRects().length > 0);

/** Records clicks and typing inside `root`, by the names a person sees. Passwords are never taken down. */
export function record(root: Element = document.body) {
  const steps: Step[] = [];
  const click = (event: Event) => {
    const element = (event.target as Element).closest?.(CONTROLS);
    if (element && !element.matches('input:not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button]), textarea, select') && words(element)) steps.push({ do: 'click', on: words(element) });
  };
  const change = (event: Event) => {
    const element = event.target as HTMLInputElement;
    if (!element.matches('input:not([type=checkbox]):not([type=radio]), textarea, select') || element.type === 'password' || element.type === 'file' || !words(element)) return;
    steps.push({ do: 'type', on: words(element), value: element.value });
  };
  root.addEventListener('click', click, true);
  root.addEventListener('change', change, true);
  return { steps, see: (text: string) => steps.push({ do: 'see', text }), stop: () => { root.removeEventListener('click', click, true); root.removeEventListener('change', change, true); return steps; } };
}

/** Plays steps and says which failed; it stops at the first, since what follows would be meaningless. */
export async function replay(steps: readonly Step[], root: Element = document.body, wait = 1500): Promise<{ ok: boolean; done: number; problem?: string }> {
  if (!steps.length) return { ok: false, done: 0, problem: 'There is no step, so nothing was checked.' };
  for (const [index, step] of steps.entries()) {
    const until = Date.now() + wait;
    const look = () => (step.do === 'see' ? (root.textContent?.includes(step.text) ? root : undefined) : find(root, step.on));
    let element = look() as HTMLInputElement | undefined;
    while (!element && Date.now() < until) { await new Promise((next) => setTimeout(next, 50)); element = look() as HTMLInputElement | undefined; }
    if (!element) return { ok: false, done: index, problem: step.do === 'see' ? `“${step.text}” is not on the page.` : `There is nothing named “${step.on}”.` };
    if (step.do === 'click') element.click();
    else if (step.do === 'type') { element.value = step.value; element.dispatchEvent(new Event('input', { bubbles: true })); element.dispatchEvent(new Event('change', { bubbles: true })); }
    await new Promise((next) => setTimeout(next, 0));
  }
  return { ok: true, done: steps.length };
}

/** A first set of checks from the page as it is: its headings are seen, and each in-page tab or button is there. */
export function starter(root: Element = document.body): Step[] {
  const seen = [...root.querySelectorAll('h1, h2')].map(words).filter(Boolean).slice(0, 5).map((text): Step => ({ do: 'see', text }));
  const tabs = [...root.querySelectorAll('nav button, nav a[href^="#"], [role=tab]')].map(words).filter(Boolean).slice(0, 8).map((on): Step => ({ do: 'click', on }));
  return [...seen, ...tabs];
}

export type Picture = { width: number; height: number; data: Uint8ClampedArray };
/**
 * How two pictures of a page differ: the share of pixels that changed and the box around them. `allow` names boxes that
 * are meant to change, so a wanted change of design is not called a fault.
 */
export function comparePictures(before: Picture, after: Picture, options: { tolerance?: number; allow?: ReadonlyArray<{ x: number; y: number; width: number; height: number }> } = {}) {
  const width = Math.max(before.width, after.width), height = Math.max(before.height, after.height), tolerance = options.tolerance ?? 24;
  let changed = 0, left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    if (options.allow?.some((box) => x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height)) continue;
    let differs = x >= before.width || y >= before.height || x >= after.width || y >= after.height;
    if (!differs) { const a = (y * before.width + x) * 4, b = (y * after.width + x) * 4; for (let c = 0; c < 4; c += 1) if (Math.abs(before.data[a + c]! - after.data[b + c]!) > tolerance) { differs = true; break; } }
    if (differs) { changed += 1; left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y); }
  }
  return { same: changed === 0, share: width * height ? changed / (width * height) : 0, box: changed ? { x: left, y: top, width: right - left + 1, height: bottom - top + 1 } : null };
}

/** A picture file or data address as pixels, for comparePictures. */
export async function readPicturePixels(source: Blob | string): Promise<Picture> {
  const image = await createImageBitmap(typeof source === 'string' ? await (await fetch(source)).blob() : source);
  const canvas = new OffscreenCanvas(image.width, image.height), pen = canvas.getContext('2d')!;
  pen.drawImage(image, 0, 0);
  return pen.getImageData(0, 0, image.width, image.height);
}

/** Loading and response figures the page can measure on itself, after it has been used for a moment. */
export async function measureSpeed(wait = 300) {
  const read = { largestPaintMs: 0, layoutShift: 0, blockingMs: 0, slowestResponseMs: 0 };
  const watch = (type: string, take: (entry: Record<string, number & boolean>) => void) => {
    try { const observer = new PerformanceObserver((list) => list.getEntries().forEach((entry) => take(entry as never))); observer.observe({ type, buffered: true, durationThreshold: 16 } as never); return observer; } catch { return undefined; }
  };
  const observers = [
    watch('largest-contentful-paint', (entry) => { read.largestPaintMs = Math.round(entry.startTime!); }),
    watch('layout-shift', (entry) => { if (!entry.hadRecentInput) read.layoutShift = Math.round((read.layoutShift + entry.value!) * 1000) / 1000; }),
    watch('longtask', (entry) => { read.blockingMs += Math.max(0, Math.round(entry.duration!) - 50); }),
    watch('event', (entry) => { read.slowestResponseMs = Math.max(read.slowestResponseMs, Math.round(entry.duration!)); }),
  ];
  await new Promise((next) => setTimeout(next, wait));
  observers.forEach((observer) => observer?.disconnect());
  return read;
}

/**
 * Checks an agent resource catalogue (/.well-known/ai-catalog.json): the rules of the ARD draft a publisher most often
 * breaks. It does not verify signatures.
 */
export function checkCatalog(text: string | object): { errors: string[]; warnings: string[] } {
  const errors: string[] = [], warnings: string[] = [];
  let read: { specVersion?: unknown; entries?: unknown; host?: { displayName?: unknown } };
  try { read = typeof text === 'string' ? JSON.parse(text) : text as never; } catch { return { errors: ['It is not valid JSON.'], warnings }; }
  if (!read || !Array.isArray(read.entries)) return { errors: ['It needs a list named entries.'], warnings };
  if (typeof read.specVersion !== 'string') warnings.push('specVersion is missing.');
  if (read.host && typeof read.host.displayName !== 'string') errors.push('host needs a displayName.');
  const seen = new Set<string>();
  read.entries.forEach((entry: Record<string, unknown>, at) => {
    const name = `Entry ${at + 1}`, id = entry?.identifier;
    if (typeof id !== 'string' || !/^[a-z][a-z0-9+.-]*:\S+$/i.test(id)) errors.push(`${name}: identifier must be an absolute URI, such as urn:air:example.com:name.`);
    else if (!/^urn:air:[a-z0-9.-]+:[^:\s]+(:[^:\s]+)?$/i.test(id)) warnings.push(`${name}: identifier is not in the urn:air:publisher:name form.`);
    if (typeof entry?.type !== 'string' || !/^[\w.+-]+\/[\w.+-]+/.test(entry.type)) errors.push(`${name}: type must be a media type, such as application/mcp-server-card+json.`);
    if ((entry?.url === undefined) === (entry?.data === undefined)) errors.push(`${name}: give exactly one of url and data.`);
    else if (entry.url !== undefined && !/^[a-z][a-z0-9+.-]*:\S+$/i.test(String(entry.url))) errors.push(`${name}: url must be a full address.`);
    const key = `${String(id)} ${String(entry?.version ?? '')}`;
    if (seen.has(key)) errors.push(`${name}: the same identifier and version appear twice.`);
    seen.add(key);
    const queries = entry?.representativeQueries;
    if (!Array.isArray(queries) || queries.length < 2 || queries.length > 5) warnings.push(`${name}: give 2 to 5 representativeQueries so it can be found.`);
    if (!entry?.displayName) warnings.push(`${name}: displayName is missing.`);
  });
  return { errors, warnings };
}
