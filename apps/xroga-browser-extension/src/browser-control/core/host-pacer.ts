// Politeness per site, shared by every tab and worker of this browser (they all come from one address). Bottleneck's idea of a limiter per key with a minimum gap between starts and a penalty,
// written for page opens: no cap on how many pages are open at once and no delay at all, until a site itself pushes back (429, bot check); only then are opens on that one site spaced apart,
// and the gap goes away again as opens succeed. Other sites are never held up.

// No gap at all until a site pushes back: an ordinary page open is never delayed.
const FIRST_GAP_MS = 500;
const MAX_GAP_MS = 4_000;

export class HostPacer {
  readonly #gap = new Map<string, number>();
  readonly #next = new Map<string, number>();
  readonly #now: () => number;
  constructor(now: () => number = Date.now) { this.#now = now; }

  /** How long this open must wait so opens on one host start at least the current gap apart. Reserves the slot. */
  reserve(host: string): number {
    const now = this.#now();
    const start = Math.max(now, this.#next.get(host) ?? 0);
    this.#next.set(host, start + (this.#gap.get(host) ?? 0));
    return start - now;
  }
  /** The site pushed back: double the gap (to a ceiling), so a burst of workers eases off at once. */
  penalize(host: string): void { const g = this.#gap.get(host); this.#gap.set(host, g === undefined ? FIRST_GAP_MS : Math.min(MAX_GAP_MS, g * 2)); }
  /** An open succeeded: the gap shrinks back toward the base. */
  reward(host: string): void {
    const g = this.#gap.get(host);
    if (g === undefined) return;
    const smaller = Math.floor(g / 1.5);
    if (smaller < FIRST_GAP_MS) { this.#gap.delete(host); this.#next.delete(host); } else this.#gap.set(host, smaller);
  }
  gap(host: string): number { return this.#gap.get(host) ?? 0; }
}

/** The site a host belongs to (www.example.com and shop.example.com are one site; a.example.co.uk is example.co.uk), the grouping Crawlee's throttling manager uses. IP addresses stay whole. */
export function siteOf(host: string): string {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')) return host;
  const labels = host.toLowerCase().split('.').filter(Boolean);
  if (labels.length <= 2) return labels.join('.');
  const last = labels[labels.length - 1]!;
  const second = labels[labels.length - 2]!;
  const wide = last.length === 2 && ['co', 'com', 'org', 'net', 'gov', 'edu', 'ac', 'or', 'ne'].includes(second);
  return labels.slice(wide ? -3 : -2).join('.');
}

export const hostPacer = new HostPacer();
