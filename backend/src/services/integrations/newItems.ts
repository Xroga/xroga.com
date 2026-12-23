/**
 * What is new in an app or on a page since a task last looked. Everything here is counted by the server from the answer itself, so
 * a check that finds nothing new needs no model call, and the same thing is never reported or acted on twice.
 */
import { createHash } from 'node:crypto';

type Item = Record<string, unknown> | unknown[];
export type Seen = { since: string; field?: string; keys: string[] };
/** What one look found: its items, or only its text where there are no items to tell apart. */
export type Look = { items: Item[] } | { text: string };

const digest = (value: unknown) => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value) ?? '').digest('base64url').slice(0, 16);
const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isList = (value: unknown): value is Item[] => Array.isArray(value) && value.every((one) => isObject(one) || Array.isArray(one));
/** Lists beside the answer that say nothing about it. */
const SIDE_LIST = /^(?:errors?|warnings?|links|messages_meta|scopes|headers)$/i;

/** The list an answer is about: the nearest one to the top, and the longest of those. Undefined when there is no list at all. */
export function itemsIn(answer: unknown): Item[] | undefined {
  let level: unknown[] = [answer], empty = false;
  for (let depth = 0; depth < 10 && level.length; depth++) {
    let best: Item[] | undefined;
    const next: unknown[] = [];
    for (const value of level) {
      if (isList(value)) { if (!value.length) empty = true; else if (value.length > (best?.length ?? 0)) best = value; }
      else if (isObject(value)) next.push(...Object.entries(value).filter(([name]) => !SIDE_LIST.test(name)).map(([, inner]) => inner));
    }
    if (best) return best;
    level = next;
  }
  return empty ? [] : undefined;
}

const NAMES = ['id', '_id', 'uuid', 'guid', 'uid', 'key', 'sha', 'gid', 'ts'];
/** An id that belongs to something else than the item itself. */
const OF_ANOTHER = /thread|parent|user|owner|author|account|customer|project|team|channel|workspace|organi[sz]ation|calendar|list|folder/i;
const scalar = (value: unknown) => typeof value === 'number' || (typeof value === 'string' && value !== '') ? String(value) : undefined;

/** The field that tells the items apart: always the same one for a task, so a different choice never makes everything look new. */
export function keyField(items: Item[]): string | undefined {
  const first = items[0];
  if (!isObject(first)) return undefined;
  const distinct = (name: string) => {
    const values = items.map((one) => isObject(one) ? scalar(one[name]) : undefined);
    return values.every(Boolean) && new Set(values).size === values.length;
  };
  const names = Object.keys(first), idLike = names.filter((name) => /(?:[a-z0-9]I[dD]|_id|_ID|_key|_uuid|_guid)$/.test(name));
  return [...NAMES.filter((name) => names.includes(name)), ...idLike.filter((name) => !OF_ANOTHER.test(name)),
    ...names.filter((name) => /^(?:url|link|href|html_url|permalink|number|slug)$/i.test(name)), ...idLike.filter((name) => OF_ANOTHER.test(name))].find(distinct);
}

/** When an item came into being, where it says so. A time that means something else, such as when it is due, is not used. */
function bornAt(item: Item): number | undefined {
  if (!isObject(item)) return undefined;
  for (const [name, value] of Object.entries(item)) {
    if (!/^(?:created|received|sent|published|posted|placed|submitted|internal_?date|message_?timestamp)(?:_?(?:at|on|time|date|datetime|timestamp|utc))?$/i.test(name)) continue;
    const text = scalar(value);
    if (!text) continue;
    const number = Number(text), at = Number.isFinite(number) ? (number > 1e14 ? number / 1e3 : number > 1e11 ? number : number > 1e9 ? number * 1e3 : NaN) : Date.parse(text);
    if (Number.isFinite(at)) return at;
  }
  return undefined;
}

const KEEP = 1_000;

/** Which items were not there before, and the memory to keep once they have been dealt with. The first look only remembers. */
export function whatIsNew(look: Look, before: Seen | undefined, now: Date): { first: boolean; items: Item[]; changed: boolean; after: (handled: number) => Seen } {
  const since = before?.since ?? now.toISOString();
  if ('text' in look) {
    const key = digest(look.text), changed = Boolean(before) && !before!.keys.includes(key);
    return { first: !before, items: [], changed, after: () => ({ since, keys: [key] }) };
  }
  const { items } = look;
  const field = before?.field && items.every((one) => isObject(one) && scalar(one[before.field!])) ? before.field : keyField(items);
  const times = new Map<string, number>();
  const keys = items.map((one) => {
    const base = digest(field && isObject(one) ? scalar(one[field])! : one), nth = times.get(base) ?? 0;
    times.set(base, nth + 1);
    // Two equal rows are two rows.
    return nth ? `${base}#${nth}` : base;
  });
  // Another way of telling them apart (the app changed its answer) says nothing about what is new: start again from here.
  const first = !before || (before.keys.length > 0 && items.length > 0 && before.field !== field);
  const known = new Set(first ? keys : before!.keys);
  const fresh = items.flatMap((item, index) => {
    if (known.has(keys[index]!)) return [];
    const born = bornAt(item);
    // An older item that only now came into view, because a newer one was deleted, is not new. Clocks differ a little.
    return born !== undefined && born < Date.parse(since) - 10 * 60_000 ? [] : [index];
  });
  return {
    first, items: fresh.map((index) => items[index]!), changed: false,
    after: (handled) => {
      const waiting = new Set(fresh.slice(handled).map((index) => keys[index]!));
      return { since, ...(field ? { field } : {}), keys: [...new Set([...keys.filter((key) => !waiting.has(key)), ...(first ? [] : before!.keys)])].slice(0, Math.max(KEEP, keys.length)) };
    },
  };
}

const words = (html: string) => html.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/** The entries of a feed, the items of a JSON answer, or the links of a page: what a page adds when it has something new. */
export function lookAtPage(body: string, contentType: string, address: string): Look {
  if (/json/i.test(contentType)) { try { const items = itemsIn(JSON.parse(body)); if (items) return { items }; } catch { /* read as text below */ } }
  const entries = [...body.matchAll(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi)].map(([entry]) => entry);
  if (entries.length && /<(?:rss|feed|rdf:RDF)[\s>]/i.test(body.slice(0, 4_000))) {
    return { items: entries.map((entry) => {
      const tag = (name: string) => words(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(entry)?.[1] ?? '');
      const link = tag('link') || (/<link[^>]*href=["']([^"']+)/i.exec(entry)?.[1] ?? '');
      return { id: tag('guid') || tag('id') || link || tag('title'), title: tag('title'), link, published: tag('pubDate') || tag('published') || tag('updated'), summary: (tag('description') || tag('summary') || tag('content')).slice(0, 2_000) };
    }) };
  }
  const plain = body.replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, ' ');
  const links = new Map<string, string>();
  for (const [, , href = '', inner = ''] of plain.matchAll(/<a\s[^>]*?href=(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi)) {
    const title = words(inner);
    if (title.length < 3) continue;
    try {
      const url = new URL(href.replace(/&amp;/g, '&'), address);
      url.hash = '';
      if (/^https?:$/.test(url.protocol) && url.href !== address && !links.has(url.href)) links.set(url.href, title);
    } catch { /* not an address */ }
  }
  return links.size ? { items: [...links].map(([url, title]) => ({ url, title: title.slice(0, 500) })) } : { text: words(plain) };
}

/** True when a read asks for a certain day or moment, so tomorrow it has to be worked out again. */
export function namesAMoment(args: unknown): boolean {
  const text = JSON.stringify(args ?? null);
  return /\b(?:19|20)\d{2}[-/.](?:0?[1-9]|1[0-2])\b|\b\d{1,2}[-/.]\d{1,2}[-/.](?:19|20)\d{2}\b|(?<!\d)1[5-9]\d{8}(?:\d{3})?(?!\d)|"(?:19|20)\d{2}"/.test(text);
}
