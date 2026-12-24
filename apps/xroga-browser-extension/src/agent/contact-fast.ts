// The fast reader of find_contacts: the contact facts of a page taken from its HTML as the person's own browser fetched it, with no tab. A business site's home and contact
// pages come back in about a second this way, against ten to twenty seconds for a tab that has to draw the page, and most of them hold their address, phone and social links in
// the HTML itself. The rules here are the in-page reader's (browser-control/core/page-data.ts and contact-decode.ts) written for a string instead of a document: the tests run
// both on the same input so they cannot differ. A page that only draws its contacts by script, or that sends a challenge, is not settled here; the caller opens a tab for it.
import { detectChallenge } from './challenge';
import type { Challenge } from './challenge';

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;

/** Cloudflare's email protection: the address is hex in data-cfemail, XOR-ed with its first byte. */
export function decodeCf(h: string): string {
  try {
    const k = parseInt(h.slice(0, 2), 16);
    let s = '';
    for (let i = 2; i < h.length; i += 2) s += String.fromCharCode(parseInt(h.slice(i, i + 2), 16) ^ k);
    return /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(s) ? s : '';
  } catch {
    return '';
  }
}

/** The spelled-out forms people write: "name [at] company [dot] com", "name (at) company.com", "name at company dot com". */
export function deobfuscate(t: string): string {
  return String(t)
    .replace(/&#0*64;|&commat;|%40/gi, '@')
    .replace(/\s*[[({<]\s*(?:at|@)\s*[\])}>]\s*/gi, '@')
    .replace(/\s*[[({<]\s*(?:dot|\.)\s*[\])}>]\s*/gi, '.')
    .replace(/([A-Za-z0-9._%+-]{2,})\s+at\s+([A-Za-z0-9-]{2,}(?:\s+dot\s+[A-Za-z0-9-]{2,}|\.[A-Za-z0-9-]{2,})+)/gi, (_m, a: string, b: string) => `${a}@${b.replace(/\s+dot\s+/gi, '.')}`);
}

/** What looks like an address and is not: a picture name, a tracking id, an example domain. */
export function junkEmail(e: string): boolean {
  const l = e.toLowerCase();
  return /\.(png|jpe?g|gif|svg|webp|avif|css|js|woff2?)$/.test(l) || /@\d+x\./.test(l) || /@(sentry|wixpress|example|domain|email|test)\./.test(l) || /^(you|your|name|user|username|email|someone|yourname)@/.test(l) || /sentry\.io|\.wixpress\.com|@2x|@3x/.test(l);
}

/** The technology a page names in its own markup, in the order the in-page reader lists it. */
export const TECH: Array<[string, RegExp]> = [
  ['WordPress', /wp-content|wp-includes|WordPress/i], ['WooCommerce', /woocommerce/i], ['Elementor', /elementor/i], ['Shopify', /cdn\.shopify\.com|Shopify\.theme/i],
  ['Wix', /wixstatic\.com|Wix\.com/i], ['Squarespace', /squarespace\.com|Squarespace/], ['Webflow', /webflow/i], ['GoDaddy builder', /img1\.wsimg\.com|GoDaddy Website Builder/i],
  ['Weebly', /weebly/i], ['Joomla', /Joomla/], ['Drupal', /Drupal|\/sites\/default\/files/], ['Magento', /Magento|\/static\/version\d+\//], ['Next.js', /\/_next\/static/],
  ['Google Analytics', /google-analytics\.com|gtag\/js\?id=(G|UA)-/i], ['Google Tag Manager', /googletagmanager\.com\/gtm\.js|GTM-[A-Z0-9]{4,}/],
  ['Google Ads tag', /googleadservices\.com|gtag\/js\?id=AW-|AW-\d{6,}/], ['Meta pixel', /connect\.facebook\.net[^ ]*fbevents|fbq\(/], ['TikTok pixel', /analytics\.tiktok\.com/i],
  ['HubSpot', /js\.hs-scripts\.com|hsforms/i], ['Mailchimp', /chimpstatic|list-manage\.com/i], ['Klaviyo', /klaviyo/i], ['Intercom', /widget\.intercom\.io/i],
  ['Tawk.to', /embed\.tawk\.to/i], ['Calendly', /calendly\.com/i], ['Stripe', /js\.stripe\.com/i], ['PayPal', /paypal\.com\/sdk/i], ['Hotjar', /static\.hotjar\.com/i],
  ['Cloudflare', /cdnjs\.cloudflare\.com|\/cdn-cgi\//i],
];

const NETS: Record<string, string> = {
  'twitter.com': 'x', 'x.com': 'x', 'facebook.com': 'facebook', 'instagram.com': 'instagram', 'linkedin.com': 'linkedin', 'youtube.com': 'youtube', 'tiktok.com': 'tiktok',
  'github.com': 'github', 'pinterest.com': 'pinterest', 't.me': 'telegram', 'wa.me': 'whatsapp', 'threads.net': 'threads', 'discord.gg': 'discord', 'reddit.com': 'reddit',
  'medium.com': 'medium', 'gitlab.com': 'gitlab',
};
const NOT_A_PROFILE = /^\/(share|sharer|intent|login|signup|dialog|plugins|home|sharer\.php|share\.php|tr|policies|policy|privacy|legal|help|about|settings|hashtag|explore|search|watch|events|groups|marketplace|stories|reel|reels|p|i)(\b|\/|$)/i;
const BUILDER_HANDLE = /^(squarespace|wix|wixsite|shopify|wordpress|wordpressdotcom|godaddy|weebly|webflow|hubspot|mailchimp|yelp|tripadvisor|opentable|doordash|ubereats|grubhub|toasttab|squareup)$/i;

/** Vendors a business site embeds for a job; the words say what each one does, so "none detected" is a finding about the page, not a verdict about the business. */
const SIGNALS: Array<[string, RegExp]> = [
  ['online booking', /calendly\.com|acuityscheduling|simplybook|booksy\.com|fresha\.com|setmore|squareup\.com\/appointments|opentable\.com|resy\.com|exploretock|treatwell|mindbody|jane\.app|cliniko|zocdoc|cal\.com|savvycal|meetings\.hubspot|reservio|vagaro|noona|nexhealth|localmed|bookwhen|timely\.|appointlet|youcanbook|10to8|schedulicity|bookeo|rezdy|fareharbor|checkfront|sevenrooms|quandoo|thefork|bookatable/i],
  ['live chat', /widget\.intercom|tawk\.to|crisp\.chat|js\.driftt|livechatinc|tidio|zdassets|olark|freshchat|wa\.me\/|api\.whatsapp\.com|m\.me\/|messenger\.com\/t/i],
  ['online shop', /woocommerce|cdn\.shopify|bigcommerce|add[-_]to[-_]cart|\/cart[\/"\x27?]|\/checkout[\/"\x27?]|js\.stripe\.com|paypal\.com\/sdk|snipcart|ecwid/i],
  ['reviews widget', /trustpilot|elfsight|birdeye|podium\.com|reviews\.io|yotpo|feefo|grade\.us|embedsocial/i],
  ['email sign-up', /chimpstatic|list-manage\.com|klaviyo|mailerlite|convertkit|sendinblue|brevo|constantcontact|hsforms|activecampaign/i],
];

/** What a business site's own HTML shows it has, as plain findings for the person to judge against what they sell. */
export function siteFacts(html: string, landed: URL, tech: string[]): string[] {
  const found = (re: RegExp) => re.test(html);
  const pick = (name: string) => {
    const hit = SIGNALS.find(([n]) => n === name);
    const m = hit ? hit[1].exec(html) : null;
    return m ? m[0].toLowerCase().replace(/["'?/]+$/g, '') : '';
  };
  const gen = /<meta[^>]+name\s*=\s*["\x27]generator["\x27][^>]*content\s*=\s*["\x27]([^"\x27]*)/i.exec(html)?.[1] ?? '';
  const years = [...html.matchAll(/(?:©|&copy;|&#169;|copyright)[^0-9<]{0,12}(?:(?:19|20)\d\d\s*[-–—]\s*)?((?:19|20)\d\d)/gi)].map(m => Number(m[1]));
  const form = /<form\b[\s\S]{0,4000}?(?:type\s*=\s*["\x27]?email|<textarea)/i.test(html);
  const say = (label: string, value: string) => `${label}: ${value || 'none detected'}`;
  return [
    say('platform', [...tech.filter(t => /WordPress|Wix|Squarespace|Shopify|Webflow|GoDaddy|Weebly|Joomla|Drupal|Magento|Next\.js/.test(t)), gen && !tech.length ? gen : ''].filter(Boolean).join(', ')),
    `secure address: ${landed.protocol === 'https:' ? 'yes' : 'no (http)'}`,
    `mobile viewport tag: ${found(/<meta[^>]+name\s*=\s*["\x27]viewport/i) ? 'yes' : 'missing'}`,
    say('online booking', pick('online booking')),
    say('live chat or messaging', pick('live chat')),
    say('online shop', pick('online shop')),
    `contact form: ${form ? 'yes' : 'none detected'}`,
    say('email sign-up', pick('email sign-up')),
    say('reviews widget', pick('reviews widget')),
    say('analytics', tech.filter(t => /Analytics|Tag Manager/.test(t)).join(', ')),
    say('ad pixels', tech.filter(t => /pixel|Ads tag/i.test(t)).join(', ')),
    `structured business data: ${found(/application\/ld\+json/i) ? 'yes' : 'none detected'}`,
    years.length ? `latest copyright year: ${Math.max(...years)}` : 'latest copyright year: none shown',
    `page size: ${Math.round(html.length / 1024)} KB`,
  ];
}

export interface PageFacts {
  emails: string[];
  phones: string[];
  social: string[];
  tech: string[];
  /** What the page shows it has and lacks (see siteFacts). */
  gaps: string[];
  /** The page's links as markdown, for the contact-page finder. */
  links: string;
  title?: string;
  /** Characters of visible text: a few hundred or fewer means the page is drawn by script. */
  textChars: number;
  /** Set when the page is a bot check or a wall rather than the site. */
  challenge?: Challenge;
}

const decodeEntities = (s: string) =>
  s
    .replace(/&(amp|lt|gt|quot|apos|nbsp|#39|#x27);/gi, (_m, n: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#x27': "'" })[n.toLowerCase() as 'amp'] ?? ' ')
    .replace(/&#(\d{1,6});/g, (_m, n: string) => String.fromCodePoint(Math.min(Number(n), 0x10ffff)))
    .replace(/&#x([0-9a-f]{1,6});/gi, (_m, n: string) => String.fromCodePoint(Math.min(parseInt(n, 16), 0x10ffff)));

/** Takes a page's contact facts from its HTML. `page` is where it was fetched from (links are made absolute against it). */
export function readHtml(html: string, page: URL): PageFacts {
  const title = decodeEntities(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '').replace(/\s+/g, ' ').trim() || undefined;
  const em = new Map<string, true>();
  const ph = new Map<string, true>();

  for (const m of html.matchAll(/data-cfemail\s*=\s*["']?([0-9a-f]{6,})/gi)) {
    const d = decodeCf(m[1]!);
    if (d) em.set(d.toLowerCase(), true);
  }
  for (const m of html.matchAll(/\/cdn-cgi\/l\/email-protection#([0-9a-f]{6,})/gi)) {
    const d = decodeCf(m[1]!);
    if (d) em.set(d.toLowerCase(), true);
  }

  // Addresses a page publishes outside its visible text (the way of Sellbird's emails_on_page, AGPL, written here): schema.org data in a script
  // ("email": "..."), and the local part and domain split across two attributes of a mail link or a mail-classed element (data-user + data-domain,
  // data-front + data-back), which WordPress team plugins emit.
  for (const block of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi))
    for (const m of block[1]!.matchAll(/"email"\s*:\s*"(?:mailto:)?([^"\s]+@[^"\s]+)"/gi)) if (!junkEmail(m[1]!)) em.set(decodeEntities(m[1]!).toLowerCase(), true);
  for (const tag of html.matchAll(/<[a-z][^>]*\bdata-[a-z-]+\s*=[^>]*>/gi)) {
    const raw = tag[0];
    if (!/^<a\b/i.test(raw) && !/\b(?:class|id|title|aria-label)\s*=\s*["'][^"']*mail/i.test(raw)) continue;
    const attrs = new Map([...raw.matchAll(/\b(data-[a-z-]+)\s*=\s*["']([^"']*)["']/gi)].map(m => [m[1]!.toLowerCase(), m[2]!] as const));
    const local = attrs.get('data-user') ?? attrs.get('data-front') ?? attrs.get('data-mailbox');
    const domain = attrs.get('data-domain') ?? attrs.get('data-back');
    if (local && domain && /^[a-z0-9._%+-]+$/i.test(local) && /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(domain)) em.set(`${local}@${domain}`.toLowerCase(), true);
  }

  // A page drawn by script (Wix, Squarespace, Next.js, Nuxt) carries its text as data in a script. An address there is taken only on the site's own domain, so a
  // library author's or a tracking service's address is never read as the business's.
  const own = page.hostname.replace(/^www\./, '').toLowerCase();
  for (const m of html.replace(/\\u0040|\\x40/gi, '@').matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi))
    for (const e of m[1]!.match(EMAIL) ?? []) { const d = e.toLowerCase().split('@')[1]!; if ((d === own || own.endsWith(`.${d}`)) && !junkEmail(e)) em.set(e.toLowerCase(), true); }
  // An address hidden in an attribute as base64 (data-email="aGVsbG9A…"), as anti-spam plugins write it.
  for (const m of html.matchAll(/\bdata-(?:e-?mail|mailto|contact|enc(?:oded)?(?:-email)?)\s*=\s*["']([^"']{6,200})["']/gi)) {
    let v = decodeEntities(m[1]!);
    if (!v.includes('@') && /^[A-Za-z0-9+/=]+$/.test(v)) { try { v = atob(v); } catch { /* not base64 */ } }
    const e = /^(?:mailto:)?([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})$/.exec(v.trim())?.[1];
    if (e && !junkEmail(e)) em.set(e.toLowerCase(), true);
  }

  const social = new Map<string, string[]>();
  const links: string[] = [];
  let anchors = 0;
  for (const a of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    if (++anchors > 4000) break;
    const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(a[1]!);
    const target = decodeEntities(href?.[1] ?? href?.[2] ?? href?.[3] ?? '').trim();
    if (!target) continue;
    if (/^mailto:/i.test(target)) {
      let v = '';
      try {
        v = decodeURIComponent(target.slice(7).split('?')[0]!).trim();
      } catch {
        v = target.slice(7).split('?')[0]!.trim();
      }
      if (v) em.set(v.toLowerCase(), true);
      continue;
    }
    if (/^tel:/i.test(target)) {
      let v = '';
      try {
        v = decodeURIComponent(target.slice(4)).trim();
      } catch {
        v = target.slice(4).trim();
      }
      if (v) ph.set(v, true);
      continue;
    }
    let url: URL;
    try {
      url = new URL(target, page);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol)) continue;
    const text = decodeEntities(a[2]!.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 120);
    links.push(`[${text.replace(/[[\]]/g, '')}](${url.href})`);
    const net = NETS[url.hostname.replace(/^(www|m|mobile)\./, '')];
    if (!net || url.pathname.length < 2 || NOT_A_PROFILE.test(url.pathname)) continue;
    const handle = url.pathname.split('/')[1] ?? '';
    if (BUILDER_HANDLE.test(handle)) continue;
    const list = social.get(net) ?? [];
    const profile = url.origin + url.pathname.replace(/\/$/, '');
    if (!list.includes(profile) && list.length < 5) list.push(profile);
    social.set(net, list);
  }

  // Technology is named in the markup, scripts included; the visible text is what is left once the parts a person never reads are gone.
  const src = [...html.matchAll(/\b(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].map(m => m[1] ?? m[2] ?? '').join(' ');
  const gen = /<meta[^>]+name\s*=\s*["']generator["'][^>]*content\s*=\s*["']([^"']*)["']|<meta[^>]+content\s*=\s*["']([^"']*)["'][^>]*name\s*=\s*["']generator["']/i.exec(html);
  const inline = [...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]!.slice(0, 4000)).join(' ').slice(0, 200_000);
  const mark = `${src} ${gen?.[1] ?? gen?.[2] ?? ''} ${inline}`;
  const tech = TECH.filter(([, re]) => re.test(mark)).map(([name]) => name);

  const visible = decodeEntities(
    html
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|svg|template|head)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]*>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();
  const body = visible.slice(0, 300_000);
  for (const e of deobfuscate(body).match(EMAIL) ?? []) if (!junkEmail(e)) em.set(e.toLowerCase(), true);
  for (const p of body.match(/(?:\+|\b)\d[\d\s().-]{7,18}\d/g) ?? []) {
    const d = p.replace(/\D/g, '');
    if (d.length >= 8 && d.length <= 15 && !/(19|20)\d\d-\d\d-\d\d/.test(p) && !/^(19|20)\d{2}[\s.-]/.test(p.trim())) ph.set(p.trim(), true);
  }

  const challenge = detectChallenge({ title, text: visible.slice(0, 3_000) });
  return {
    emails: [...em.keys()].slice(0, 40),
    phones: [...ph.keys()].slice(0, 40),
    social: [...social.values()].flat(),
    tech,
    gaps: siteFacts(html, page, tech),
    links: links.join('\n'),
    ...(title ? { title } : {}),
    textChars: visible.length,
    ...(challenge ? { challenge } : {}),
  };
}

/** Hosts a business site is never on: a name for one's own machine or network. The fast reader asks only public sites; anything else goes through the browser's own checks. */
export function isPublicHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (!h.includes('.') || h.includes(':') || /^\d+(\.\d+){3}$/.test(h)) return false;
  return !/(^|\.)(localhost|local|internal|lan|home|corp|intranet|test|invalid|example)$/.test(h);
}

const FETCH_MS = 8_000;
const MAX_HTML = 3_000_000;

/** One page straight from the person's browser: no cookies, no tab, html only. Null when it did not come back as a page. */
export async function fetchHtml(address: string, signal: AbortSignal, get: typeof fetch = fetch): Promise<{ url: string; html: string } | null> {
  try {
    const res = await get(address, { credentials: 'omit', redirect: 'follow', signal: AbortSignal.any([signal, AbortSignal.timeout(FETCH_MS)]), headers: { accept: 'text/html,application/xhtml+xml' } });
    if (!res.ok) return null;
    const type = res.headers.get('content-type') ?? '';
    if (type && !/html|xml|text\/plain/i.test(type)) return null;
    return { url: res.url || address, html: (await res.text()).slice(0, MAX_HTML) };
  } catch {
    return null;
  }
}
