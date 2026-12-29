/**
 * How a linked page looks, for a build asked to look like it: its main colours, fonts and corner rounding, read from its
 * own styles with the same credential-free fetcher as page text. Open Lovable offers this through a paid scraping
 * service; this is Xroga's own reading. Only values of a known shape are passed on, so a page cannot slip words into
 * the request.
 */
import type { PageFetch } from './answerPictures.js';
import { linkedAddresses } from './pageText.js';

const SHEETS = 3, SHEET_CHARACTERS = 400_000, LOOK_MS = 10_000;
const COLOUR = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3})\b|(?:rgb|hsl)a?\(\s*[\d.%\s,/deg-]{5,40}\)/gi;
const FAMILY = /^[\p{L}\p{N}][\p{L}\p{N} _-]{0,39}$/u;
const GENERIC = /^(?:inherit|initial|unset|revert|serif|sans-serif|monospace|cursive|system-ui|ui-[a-z-]+|-apple-system|BlinkMacSystemFont|var)$/i;

const most = (values: string[], keep: number) => {
  const count = new Map<string, number>();
  for (const value of values) count.set(value, (count.get(value) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, keep).map(([value]) => value);
};

/** The look written in a page and its style sheets; '' when it says nothing about itself. */
export function lookOf(html: string, sheets: readonly string[]): string {
  const css = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi), ...html.matchAll(/\sstyle=("|')(.*?)\1/gi)]
    .map((found) => found[found.length === 3 ? 2 : 1]!).concat(sheets).join('\n').slice(0, SHEET_CHARACTERS * SHEETS);
  const theme = (/<meta\b[^>]*name=["']theme-color["'][^>]*content=["']([^"']{3,40})["']/i.exec(html)?.[1] ?? '').match(COLOUR)?.[0];
  const named = [...css.matchAll(/(--[a-z0-9-]{1,40})\s*:\s*([^;}{]{3,40})\s*(?=[;}])/gi)]
    .filter(([, , value]) => value!.trim().match(COLOUR)?.[0] === value!.trim()).map(([, name, value]) => `${name} ${value!.trim()}`);
  const colours = most((css.match(COLOUR) ?? []).map((colour) => colour.toLowerCase()), 8);
  const linked = [...html.matchAll(/fonts\.googleapis\.com\/css2?\?([^"'\s>]+)/gi)]
    .flatMap((found) => [...found[1]!.matchAll(/family=([^&:]+)/g)].map((family) => family[1]!.replace(/\+/g, ' ')));
  const used = [...css.matchAll(/font-family\s*:\s*([^;}{]+)/gi)].map((found) => found[1]!.split(',')[0]!.replace(/["']/g, '').replace(/!important/i, '').trim());
  const fonts = most([...linked, ...used].filter((font) => FAMILY.test(font) && !GENERIC.test(font)), 4);
  const corners = most([...css.matchAll(/border-radius\s*:\s*(\d{1,3}(?:\.\d+)?(?:px|rem|em|%))\s*(?=[;}!])/gi)].map((found) => found[1]!), 2);
  return [
    theme ? `Theme colour: ${theme}` : '',
    named.length ? `Named colours: ${[...new Set(named)].slice(0, 10).join('; ')}` : '',
    colours.length ? `Colours used most: ${colours.join(', ')}` : '',
    fonts.length ? `Fonts: ${fonts.join(', ')}` : '',
    corners.length ? `Corner rounding: ${corners.join(', ')}` : '',
  ].filter(Boolean).join('\n');
}

const sheetAddresses = (html: string, base: string) => [...html.matchAll(/<link\b[^>]*>/gi)].map((found) => found[0])
  .filter((tag) => /rel=["']?stylesheet/i.test(tag)).flatMap((tag) => {
    const href = /href=["']([^"']+)["']/i.exec(tag)?.[1]?.replace(/&amp;/g, '&');
    try { const url = new URL(href ?? '', base); return href && url.protocol === 'https:' ? [url.href] : []; } catch { return []; }
  }).slice(0, SHEETS);

/** The looks of the pages the person linked; a page or sheet that cannot be read adds nothing. */
export async function readPageLooks(prompt: string, read: PageFetch, signal?: AbortSignal): Promise<string> {
  const limit = AbortSignal.any([AbortSignal.timeout(LOOK_MS), ...(signal ? [signal] : [])]);
  const late = new Promise<never>((_, reject) => limit.addEventListener('abort', () => reject(new Error('late')), { once: true }));
  late.catch(() => undefined);
  const looks = await Promise.all(linkedAddresses(prompt).map(async (url) => {
    try {
      const page = await Promise.race([read(url, limit), late]);
      if (!/^text\/html\b/i.test(page.contentType)) return '';
      const html = page.bytes.toString('utf8');
      const sheets = await Promise.all(sheetAddresses(html, page.finalUrl).map(async (sheet) => {
        try {
          const found = await Promise.race([read(sheet, limit), late]);
          return /^text\/css\b/i.test(found.contentType) ? found.bytes.toString('utf8').slice(0, SHEET_CHARACTERS) : '';
        } catch { return ''; }
      }));
      const look = lookOf(html, sheets);
      return look ? `HOW ${url} LOOKS (read from its styles; use it when asked to look like this page)\n${look}` : '';
    } catch { return ''; }
  }));
  return looks.filter(Boolean).join('\n\n');
}
