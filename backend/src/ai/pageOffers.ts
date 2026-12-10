/**
 * Prices as the seller's own page publishes them. A product page the search returned is read with the same
 * credential-free fetcher as pictures, and only its published product data is used: the standard structured offer or
 * price tags that stores of every size carry. A price is taken only when the page names that exact item. A page that
 * cannot be read, or refuses to be, changes nothing; nothing is bypassed.
 */
import type { PageFetch } from './answerPictures.js';
import { namesSubject } from './pictureMatch.js';

export interface PageOffer { price: string; seller?: string; soldOut: boolean }

const PAGES = 8, READ_MS = 2_500, BLOCKS = 12, BLOCK_CHARACTERS = 200_000;
const CARDS = /(^|\n)([ \t]{0,8})```cards[^\n]*\n([\s\S]*?)\n[ \t]{0,8}```/g;
/** One line of plain words: page text is untrusted and must not carry structure into a block. */
const words = (value: unknown, length = 60) => typeof value === 'string'
  ? value.replace(/&amp;/g, '&').replace(/[\u0000-\u001f\u007f|`<>*~{}]+/g, ' ').replace(/https?:\S+/gi, '').replace(/\s+/g, ' ').trim().slice(0, length) : '';

function priceText(amount: unknown, currency: unknown): string | undefined {
  const written = String(amount ?? '').replace(/,(?=\d{3}\b)/g, '').trim();
  const code = String(currency ?? '').trim().toUpperCase();
  if (!/^\d{1,12}(?:\.\d{1,4})?$/.test(written) || !/^[A-Z]{3}$/.test(code) || Number(written) <= 0) return;
  return `${code} ${Number(written).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

type Node = Record<string, unknown>;
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : value === undefined ? [] : [value];
const isType = (node: Node, type: string) => list(node['@type']).some(found => String(found).toLowerCase() === type);

/** Every product described anywhere in one structured data block. */
function products(value: unknown, depth = 0): Node[] {
  if (depth > 6 || !value || typeof value !== 'object') return [];
  if (Array.isArray(value)) return value.slice(0, 50).flatMap(item => products(item, depth + 1));
  const node = value as Node;
  return [...(isType(node, 'product') || isType(node, 'productgroup') ? [node] : []),
    ...['@graph', 'mainEntity', 'hasVariant', 'itemListElement', 'item'].flatMap(key => products(node[key], depth + 1))];
}

export function readOffer(html: string, item: string): PageOffer | undefined {
  const blocks = [...html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].slice(0, BLOCKS);
  for (const block of blocks) {
    let data: unknown;
    try { data = JSON.parse(block[1]!.slice(0, BLOCK_CHARACTERS).trim()); } catch { continue; }
    for (const product of products(data)) {
      if (!namesSubject(item, words(product.name, 140))) continue;
      for (const offer of list(product.offers).slice(0, 20) as Node[]) {
        if (!offer || typeof offer !== 'object') continue;
        const specification = (list(offer.priceSpecification)[0] ?? {}) as Node;
        const lowest = offer.price === undefined && specification.price === undefined;
        const price = priceText(offer.price ?? specification.price ?? offer.lowPrice, offer.priceCurrency ?? specification.priceCurrency);
        if (!price) continue;
        return { price: lowest ? `from ${price}` : price, seller: words((offer.seller as Node | undefined)?.name) || undefined,
          soldOut: /OutOfStock|SoldOut|Discontinued/i.test(String(offer.availability ?? '')) };
      }
    }
  }
  // Price tags speak for the page's own subject, so the page title must name the item.
  const tags = new Map<string, string>();
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const name = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    const content = /content\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1];
    if (name && content !== undefined && !tags.has(name)) tags.set(name, content);
  }
  const title = words(tags.get('og:title') ?? /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1], 140);
  const price = priceText(tags.get('product:price:amount') ?? tags.get('og:price:amount'), tags.get('product:price:currency') ?? tags.get('og:price:currency'));
  return price && namesSubject(item, title) ? { price, soldOut: /out ?of ?stock/i.test(tags.get('product:availability') ?? '') } : undefined;
}

const cleanName = (line: string) => line.replace(/^#+\s*/, '').split('|')[0]!.replace(/\{[^}]*\}|\*\*|\[\d{1,3}\]/g, '').trim().slice(0, 80);
const siteLabel = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };

/** The currencies a card's own figure can mean. Empty when it names none. */
function cardCurrencies(figure: string): string[] {
  const code = /\b(USD|EUR|GBP|PKR|INR|AED|SAR|QAR|CAD|AUD|NZD|SGD|HKD|JPY|CNY|BDT|LKR|NPR|TRY|ZAR|NGN|EGP|MYR|IDR|CHF)\b/.exec(figure)?.[1];
  if (code) return [code];
  if (figure.includes('$')) return ['USD', 'CAD', 'AUD', 'NZD', 'SGD', 'HKD'];
  if (figure.includes('£')) return ['GBP'];
  if (figure.includes('€')) return ['EUR'];
  return /\bRs\b|₨|₹/i.test(figure) ? ['PKR', 'INR', 'LKR', 'NPR'] : [];
}

export interface Wanted { item: string; url: string }

/** The pages a finished answer already links to for its items: its sellers and its item buttons. */
export function linkedPages(answer: string): Wanted[] {
  const wanted: Wanted[] = [];
  for (const match of answer.matchAll(CARDS)) {
    let item = '';
    for (const line of match[3]!.split('\n').map(text => text.trim())) {
      if (line.startsWith('#')) item = cleanName(line);
      const url = line.startsWith('~') ? line.split('|')[2]?.trim()
        : /^>\s*(https:\/\/\S+)\s*\|[^|]*\|\s*(?:official|page)$/.exec(line)?.[1];
      if (item && url?.startsWith('https://') && !wanted.some(found => found.url === url && found.item === item)) wanted.push({ item, url });
    }
  }
  return wanted.slice(0, PAGES);
}

const amounts = (text: string) => (text.replace(/(\d),(?=\d{2,3}\b)/g, '$1').match(/\d+(?:\.\d+)?/g) ?? []).map(Number);

/**
 * A card's headline price never undercuts every seller under it: "Under $50" above an only seller asking USD 65 is
 * false in any language, so the headline then shows the lowest price a listed seller really asks.
 */
export function honestCardPrices(answer: string): string {
  return answer.replace(CARDS, (_whole, lead: string, indent: string, body: string) => {
    const cards: string[][] = [[]];
    for (const line of body.split('\n')) {
      if (line.trim().startsWith('#')) cards.push([line]); else cards[cards.length - 1]!.push(line);
    }
    const out = cards.flatMap(lines => {
      const at = lines.findIndex(line => line.trim().startsWith('='));
      if (at < 0) return lines;
      const headline = lines[at]!.trim().slice(1);
      const currencies = cardCurrencies(headline), said = amounts(headline);
      if (!currencies.length || !said.length) return lines;
      const asked = lines.map(line => line.trim()).filter(line => line.startsWith('~'))
        .map(line => (line.split('|')[1] ?? '').trim())
        .filter(price => currencies.includes(cardCurrencies(price)[0] ?? ''))
        .flatMap(price => amounts(price).slice(0, 1).map(value => ({ value, price })));
      const lowest = asked.sort((a, b) => a.value - b.value)[0];
      if (!lowest || lowest.value <= Math.max(...said) * 1.01) return lines;
      return lines.map((line, index) => index === at ? `${indent}= ${lowest.price}` : line);
    });
    return `${lead}${indent}\`\`\`cards\n${out.join('\n')}\n${indent}\`\`\``;
  });
}

export async function addPagePrices(answer: string, read: PageFetch, signal?: AbortSignal): Promise<string> {
  return honestCardPrices(await withPagePrices(answer, read, signal));
}

/** Each seller shows the price its page publishes; a linked item page that sells the thing is listed as a seller. */
async function withPagePrices(answer: string, read: PageFetch, signal?: AbortSignal): Promise<string> {
  const wanted = linkedPages(answer);
  if (!wanted.length) return answer;
  const limit = AbortSignal.any([AbortSignal.timeout(READ_MS), ...(signal ? [signal] : [])]);
  const offers = new Map<string, PageOffer>();
  await Promise.all(wanted.map(async ({ item, url }) => {
    try {
      const page = await Promise.race([read(url, limit), new Promise<never>((_, reject) => {
        if (limit.aborted) reject(new Error('late'));
        else limit.addEventListener('abort', () => reject(new Error('late')), { once: true });
      })]);
      if (!/^text\/html\b/i.test(page.contentType)) return;
      const offer = readOffer(page.bytes.toString('utf8'), item);
      if (offer) offers.set(item + '\n' + url, offer);
    } catch { /* The page keeps what the search said about it. */ }
  }));
  if (!offers.size) return answer;
  const shown = (offer: PageOffer) => offer.soldOut ? `${offer.price}, out of stock` : offer.price;
  return answer.replace(CARDS, (_whole, lead: string, indent: string, body: string) => {
    const cards: string[][] = [[]];
    for (const line of body.split('\n')) {
      if (line.trim().startsWith('#')) cards.push([line]); else cards[cards.length - 1]!.push(line);
    }
    const out = cards.flatMap(lines => {
      const head = lines[0]?.trim() ?? '';
      if (!head.startsWith('#')) return lines;
      const item = cleanName(head);
      const listed = new Set<string>();
      // A page priced in another currency than the card's own figure is not put beside it: the two would read as one wrong price.
      const wantedIn = cardCurrencies(lines.map(line => line.trim()).find(line => line.startsWith('=')) ?? '');
      const fits = (offer: PageOffer | undefined) => offer && (!wantedIn.length || wantedIn.includes(/[A-Z]{3}/.exec(offer.price)?.[0] ?? '')) ? offer : undefined;
      const priced = lines.map(line => {
        const text = line.trim();
        if (!text.startsWith('~')) return line;
        const [store = '', price = '', url = ''] = text.slice(1).split('|').map(part => part.trim());
        const offer = fits(offers.get(item + '\n' + url));
        if (url) listed.add(url);
        return `${indent}~ ${store} | ${offer ? shown(offer) : price} | ${url}`;
      });
      for (const line of lines) {
        const url = /^>\s*(https:\/\/\S+)\s*\|/.exec(line.trim())?.[1];
        const offer = url ? fits(offers.get(item + '\n' + url)) : undefined;
        if (url && offer && !listed.has(url)) priced.push(`${indent}~ ${offer.seller ?? siteLabel(url)} | ${shown(offer)} | ${url}`);
      }
      return priced;
    });
    return `${lead}${indent}\`\`\`cards\n${out.join('\n')}\n${indent}\`\`\``;
  });
}
