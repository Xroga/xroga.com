import { plainOfMarks, takeMark, type AnswerMark } from './answerMarks';
import { compileFormula } from './answerFormula';

/**
 * The shared answer blocks. The model writes plain lines inside a fenced block and the Workspace draws them.
 * Anything that cannot be drawn truthfully returns undefined, so the reader sees the written text instead.
 */
export interface StatItem extends AnswerMark { label: string; value: string; note: string }
export interface BarItem extends StatItem { share: number }
export interface CardItem extends AnswerMark { title: string; tag: string; figure: string; text: string[]; points: string[]; picture?: string; website?: string; action?: CardAction; sellers?: CardSeller[] }
/** Who sells the item, at what published price, with the server's link to that seller's page when one was found. */
export interface CardSeller { name: string; price: string; url?: string }
/** A link the server chose for this item. */
export interface CardAction { url: string; label: string; kind: 'official' | 'page' | 'search' }
export type ChartType = 'bar' | 'line' | 'donut';
export interface ChartPoint { label: string; value: string; amount: number }
export interface TimelineItem extends AnswerMark { when: string; title: string; detail: string }
/** A published video the server found, or the search for it when none matched. */
export interface VideoItem { url: string; title: string; caption: string; id?: string; priority?: 'first' | 'next'; tag?: string }
export interface PictureItem { url: string; caption: string; page: string; site: string }
export interface PlaceItem extends AnswerMark { name: string; note: string; map: string; directions: string; address?: string; website?: string; picture?: string; ratings?: PlaceRating[] }
export interface PlaceRating { score: string; source: string }
export interface CalculatorInput { name: string; label: string; value: number; unit: string }
export interface CalculatorResult { name: string; label: string; formula: string; unit: string }
export type AnswerBlock =
  | { kind: 'calculator'; inputs: CalculatorInput[]; results: CalculatorResult[]; notes?: string[] }
  | { kind: 'chart'; type: ChartType; title: string; points: ChartPoint[] }
  | { kind: 'pictures'; items: PictureItem[] }
  | { kind: 'videos'; items: VideoItem[] }
  | { kind: 'places'; items: PlaceItem[] }
  | { kind: 'stats'; items: StatItem[] }
  | { kind: 'bars'; items: BarItem[] }
  | { kind: 'progress'; items: BarItem[] }
  | { kind: 'checklist'; items: Array<AnswerMark & { label: string; note: string }> }
  | { kind: 'cards'; cards: CardItem[] }
  | { kind: 'timeline'; items: TimelineItem[] };

// An evidence number such as [3] cannot be a link inside a drawn block, so it is not shown there as bare text.
const plain = (text: string) => plainOfMarks(text.replace(/\*\*/g, '').replace(/\s*\[\d{1,3}\](?:\[\d{1,3}\])*/g, '')).trim();
const bullet = /^\s*(?:[-*•]|\d{1,3}[.)])\s+/u;
const lines = (code: string) => code.split(/\r?\n/).map(line => line.replace(bullet, '').trim()).filter(Boolean);
/** "First: rest", where a colon inside a time such as 6:00 does not split. */
const labelled = (line: string) => /^(.{1,90}?):\s+(.+)$/u.exec(line);
const piped = (text: string): [string, string] => {
  const at = text.indexOf('|');
  return at < 0 ? [plain(text), ''] : [plain(text.slice(0, at)), plain(text.slice(at + 1))];
};

/** One non-negative number written with optional currency words, or undefined. */
export function blockAmount(value: string): number | undefined {
  // "/month" and "per month" describe the amount; they are not a second number.
  const numbers = value.match(/\d+(?:,\d+)*(?:\.\d+)?/g);
  if (numbers?.length !== 1 || /(?:^|\s|[^\p{L}\p{N}])[-−]\s?\d/u.test(value)) return;
  const amount = Number(numbers[0]!.replace(/,/g, ''));
  return Number.isFinite(amount) ? amount : undefined;
}

/** The scale word or percent sign after a number. Bars share one axis, so these must match. */
const scale = (value: string) => /\d\s?(%|[kmb]\b|thousand|million|billion|lakh|crore)/iu.exec(value)?.[1]?.toLowerCase() ?? '';

/** A long bare number is grouped for reading; anything already written with words or separators is left as it is. */
const grouped = (value: string) => /^\d{5,}(?:\.\d+)?$/.test(value) ? value.replace(/^\d+/, whole => whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')) : value;

function stats(code: string): StatItem[] | undefined {
  const items: StatItem[] = [];
  for (const line of lines(code)) {
    const { text, ...mark } = takeMark(line);
    const match = labelled(text);
    if (!match) return;
    const [value, note] = piped(match[2]!);
    items.push({ ...mark, label: plain(match[1]!), value: grouped(value), note });
  }
  return items.length ? items : undefined;
}

/** How full a bar is: a percentage, "a of b" or "a/b". A word such as a status fills it, shown in its colour. */
function filled(value: string): number {
  const percent = /(\d+(?:\.\d+)?)\s*%/.exec(value);
  const part = /^\D{0,6}(\d+(?:\.\d+)?)\s*(?:\/|of|out of)\s*(\d+(?:\.\d+)?)/i.exec(value);
  const share = percent ? Number(percent[1]) / 100 : part && Number(part[2]) > 0 ? Number(part[1]) / Number(part[2]) : 1;
  return Math.min(1, Math.max(0, share));
}

function progress(code: string): BarItem[] | undefined {
  const items = stats(code);
  return items?.length ? items.map(item => ({ ...item, share: filled(item.value) })) : undefined;
}

/** Things to gather or do, one per line as "Item | note". Written tick boxes are accepted and drawn as real ones. */
function checklist(code: string) {
  const items = lines(code).map(line => {
    const { text, ...mark } = takeMark(line.replace(/^\[[ xX✓]?\]\s*|^[☐☑✅]\s*/u, ''));
    const [label, note] = piped(text);
    return { ...mark, label, note };
  }).filter(item => item.label);
  return items.length ? items : undefined;
}

function bars(code: string): BarItem[] | undefined {
  const items = stats(code);
  if (!items || items.length < 2 || new Set(items.map(item => scale(item.value))).size > 1) return;
  const amounts = items.map(item => blockAmount(item.value));
  if (amounts.some(amount => amount === undefined)) return;
  const largest = Math.max(...amounts as number[]);
  if (largest <= 0) return;
  // Percentages are measured against the whole, other amounts against the largest.
  const whole = scale(items[0]!.value) === '%' && largest <= 100 ? 100 : largest;
  return items.map((item, i) => ({ ...item, share: amounts[i]! / whole }));
}

function cards(code: string): CardItem[] | undefined {
  const found: CardItem[] = [];
  for (const raw of code.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^-{3,}$/.test(line)) continue;
    if (line.startsWith('#')) {
      const { text, ...mark } = takeMark(line.replace(/^#+\s*/, ''));
      const [title, tag] = piped(text);
      found.push({ ...mark, title, tag, figure: '', text: [], points: [] });
      continue;
    }
    const card = found[found.length - 1];
    if (!card) return;
    // "> address | words | kind" is the server's link for this item; a line without a secure address is not shown.
    if (line.startsWith('>')) {
      const [address = '', label = '', kind = ''] = line.slice(1).split('|').map(part => part.trim());
      const url = secure(address);
      if (url) card.action = { url: url.href, label: plain(label), kind: kind === 'official' || kind === 'search' ? kind : 'page' };
      continue;
    }
    if (line.startsWith('~')) {
      const [name = '', price = '', address = ''] = line.slice(1).split('|').map(part => part.trim());
      if (plain(name)) (card.sellers ??= []).push({ name: plain(name), price: plain(price), url: secure(address)?.href });
      continue;
    }
    // A picture line is written by the server only; anything but a secure address is dropped.
    if (line.startsWith('@')) { const url = secure(line.slice(1).trim()); if (url) card.picture = url.href; }
    // Its own website: drawn as the real logo and an Official website link.
    else if (/^https:\/\/\S+$/i.test(line)) { const url = secure(line); if (url) card.website = url.href; }
    else if (line.startsWith('=')) card.figure = plain(line.slice(1));
    else if (bullet.test(line)) card.points.push(plain(line.replace(bullet, '')));
    else card.text.push(plain(line));
  }
  return found.length ? found : undefined;
}

function timeline(code: string): TimelineItem[] | undefined {
  const items: TimelineItem[] = [];
  for (const line of lines(code)) {
    const { text, ...mark } = takeMark(line);
    const match = labelled(text);
    if (!match) return;
    const [title, detail] = piped(match[2]!);
    items.push({ ...mark, when: plain(match[1]!), title, detail });
  }
  return items.length ? items : undefined;
}

const secure = (raw: string): URL | undefined => {
  try { const url = new URL(raw); return url.protocol === 'https:' && !url.username && !url.password ? url : undefined; } catch { return; }
};

/** Lines the server resolved from searched pages: "picture | caption | page". Anything else is not drawn. */
function pictures(code: string): PictureItem[] | undefined {
  const items = code.split(/\r?\n/).flatMap(line => {
    const [src, caption, from] = line.split('|').map(part => part.trim());
    const url = secure(src ?? ''), page = secure(from ?? '');
    return url && page && caption ? [{ url: url.href, caption: plain(caption), page: page.href, site: page.hostname.replace(/^www\./, '') }] : [];
  });
  return items.length ? items : undefined;
}

/** Lines the server resolved: "video address | title | caption". Only the video site's own addresses are drawn. */
function videos(code: string): VideoItem[] | undefined {
  // "tags: first label | next label" is written by the server in the answer's language.
  const labels = (/^tags\s*:\s*(.+)$/im.exec(code)?.[1] ?? '').split('|').map(part => plain(part.trim())).filter(Boolean);
  const items = code.split(/\r?\n/).flatMap(line => {
    const [address = '', title = '', caption = '', rank = ''] = line.split('|').map(part => part.trim());
    const url = secure(address);
    if (!url || url.hostname !== 'www.youtube.com' || !title) return [];
    const id = url.pathname === '/watch' ? url.searchParams.get('v') ?? '' : '';
    const found = /^[A-Za-z0-9_-]{11}$/.test(id);
    if (!found && url.pathname !== '/results') return [];
    const priority: 'first' | 'next' | undefined = found && rank === 'first' ? 'first' : found && rank === 'next' ? 'next' : undefined;
    const tag = priority ? labels[priority === 'first' ? 0 : 1] : undefined;
    return [{ url: url.href, title: plain(title), caption: plain(caption), ...(found ? { id } : {}), ...(priority ? { priority } : {}), ...(tag ? { tag } : {}) }];
  });
  return items.length ? items : undefined;
}

/** "Name | address | note | https://website | @ picture" (all but the name optional; the picture is written by the server). The map link is built here from the
 * written name and address, never taken from the answer; a website is kept only as a plain secure link. */
function places(code: string): PlaceItem[] | undefined {
  const items = lines(code).map(line => {
    const { text, ...mark } = takeMark(line);
    const parts = text.split('|').map(part => part.trim()).filter(Boolean);
    const link = parts.find(part => /^https:\/\//i.test(part));
    const website = link ? secure(link)?.href : undefined;
    const shown = parts.find(part => part.startsWith('@'));
    const picture = shown ? secure(shown.slice(1).trim())?.href : undefined;
    // "★ 3.9 Google (8,277 reviews)" is a published score and who gave it.
    const ratings = parts.flatMap(part => {
      const found = /^[★⭐]\s*(\d(?:[.,]\d{1,2})?(?:\s*\/\s*(?:5|10))?)\s+(.{1,60})$/u.exec(plain(part));
      return found ? [{ score: found[1]!.replace(/\s+/g, ''), source: found[2]!.trim() }] : [];
    }).slice(0, 6);
    const words = parts.filter(part => !/^(?:https?:\/\/|@|[★⭐])/iu.test(part)).map(plain);
    // A line must start with the place's name; one that starts with an address is not a place.
    const [name = '', second = '', third = ''] = /^https?:/i.test(parts[0] ?? '') ? [] : words;
    const address = third ? second : undefined, note = third || second;
    const query = address ? name + ', ' + address : name;
    return { ...mark, name, note, map: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query),
      directions: 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(query),
      ...(address ? { address } : {}), ...(website ? { website } : {}), ...(picture ? { picture } : {}), ...(ratings.length ? { ratings } : {}) };
  }).filter(item => item.name && item.name.length <= 160 && !/https?:/i.test(item.name + (item.address ?? '')));
  return items.length ? items : undefined;
}

/** Signs people write by hand, read as the formula's own: × ÷ − and a trailing percentage. */
function writtenFormula(source: string): string {
  // "rate == 0 ? a : b" only guards a division by zero; the general case b is the formula.
  const signs = source.replace(/^\s*[a-z_]\w*\s*={2,3}\s*0\s*\?[^?:]+:/i, '').replace(/[×✕]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/(\d+(?:\.\d+)?)\s*%(?!\s*[\w(.])/g, '($1/100)');
  // Thousands separators, only where no function takes a list of values.
  return /[a-z_]\s*\(/i.test(signs) ? signs : signs.replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
}

/** "name | Label | starting number | unit" inputs, then "= name | Label | formula | unit" results. A line that cannot
 * work is left out and the rest of the calculator is still drawn; a result is kept only when it evaluates to a finite
 * number with the starting values. */
export function calculator(code: string): { inputs: CalculatorInput[]; results: CalculatorResult[]; notes?: string[] } | undefined {
  const inputs: CalculatorInput[] = [], results: CalculatorResult[] = [];
  const names = new Set<string>();
  const rows = lines(code);
  // A result written without its leading "=" is still a result when its formula works from other lines' names.
  const declared = new Set(rows.map(line => line.replace(/^=/, '').split('|')[0]!.trim().toLowerCase()));
  const written = rows.map(line => {
    const third = line.split('|')[2]?.trim() ?? '';
    const used = third.toLowerCase().match(/[a-z_]\w*/g) ?? [];
    return !line.startsWith('=') && used.some(word => declared.has(word)) && /[-+*/^(]/.test(third) && compileFormula(writtenFormula(third)) ? '= ' + line : line;
  });
  // A result may use one written after it, so results wait until what they need is known.
  const queue = [...written.filter(line => !line.startsWith('=')), ...written.filter(line => line.startsWith('='))];
  let waiting = 0;
  for (let at = 0; at < queue.length && at < 400; at++) {
    const raw = queue[at]!;
    const result = raw.startsWith('=');
    const [name = '', label = '', third = '', unit = ''] = (result ? raw.slice(1) : raw).split('|').map(part => part.trim());
    const key = name.toLowerCase();
    if (!/^[a-z_][a-z0-9_]{0,40}$/.test(key) || names.has(key) || !label) continue;
    const shownUnit = unit.slice(0, 40);
    if (result) {
      const next = [...results, { name: key, label: plain(label).slice(0, 160), formula: writtenFormula(third), unit: shownUnit }];
      if (next.length > 40) continue;
      if (!calculatorValues(inputs, next, Object.fromEntries(inputs.map(input => [input.name, input.value])))) {
        // Try again after the others, while the last pass still added something.
        if (waiting++ <= queue.length - at) queue.push(raw);
        continue;
      }
      waiting = 0;
      results.push(next[next.length - 1]!);
    } else {
      // "$25", "25%" and "10,000" are written numbers too.
      // One number with any currency or unit words around it, such as "3,000 PKR" or "Rs. 1800".
      const numbers = third.replace(/(\d)[, ](?=\d{2,3}(?!\d))/g, '$1').match(/-?\d+(?:\.\d+)?/g);
      const value = numbers?.length === 1 ? Number(numbers[0]) : Number.NaN;
      if (!Number.isFinite(value) || inputs.length >= 40) continue;
      inputs.push({ name: key, label: plain(label).slice(0, 160), value, unit: shownUnit });
    }
    names.add(key);
  }
  // Lines that could not be calculated are still shown, as the words they say.
  const left = written.filter(line => { const name = line.replace(/^=/, '').split('|')[0]!.trim().toLowerCase(); return line.includes('|') && !names.has(name); });
  const notes = readableBlockLines(left.join('\n'));
  return inputs.length && results.length ? { inputs, results, ...(notes.length ? { notes } : {}) } : undefined;
}

/** What the reader sees when a block cannot be drawn: its words as plain lines, never the block's own notation. */
export function readableBlockLines(code: string): string[] {
  return code.split(/\r?\n/).map(line => line.trim().replace(/^find\s*:\s*[^|]*\|\s*|^find\s*:\s*/i, '')).filter(line => line && !line.startsWith('@') && !/^[-=|]+$/.test(line))
    .map(line => {
      const result = line.startsWith('=');
      const parts = line.replace(/^(?:=|#+|->|→|[-*•])\s*/u, '').replace(/\{[a-z0-9-]+(?:\s+[a-z]+)?\}\s*/gi, '').split('|').map(part => part.trim()).filter(part => part && !/^https?:\/\//i.test(part));
      // A calculator line's short internal name and its formula are not words for the reader.
      if (parts.length >= 3 && /^[a-z_][a-z0-9_]*$/.test(parts[0]!)) return result ? parts[1]! : parts[1] + ': ' + parts.slice(2).join(' ');
      return parts.join(' \u00b7 ');
    }).filter(Boolean);
}

/** Block names the Workspace draws. A block with one of these names is never shown to the reader as code. */
export const DRAWN_BLOCKS: ReadonlySet<string> = new Set(['calculator', 'chart', 'flow', 'cards', 'places', 'pictures', 'videos', 'stats', 'bars', 'progress', 'checklist', 'timeline']);

/** Every result in order, each able to use the inputs and the results before it. Undefined when any is not a finite number. */
export function calculatorValues(inputs: readonly CalculatorInput[], results: readonly CalculatorResult[], entered: Record<string, number>): Record<string, number> | undefined {
  const values: Record<string, number> = {};
  for (const input of inputs) values[input.name] = entered[input.name] ?? input.value;
  for (const result of results) {
    const formula = compileFormula(result.formula);
    if (!formula) return;
    let value: number;
    try { value = formula(values); } catch { return; }
    if (!Number.isFinite(value)) return;
    values[result.name] = value;
  }
  return values;
}

/** "line | Title" (or bar, donut), then "Label: value" rows in one unit. */
function chart(code: string): { type: ChartType; title: string; points: ChartPoint[] } | undefined {
  const [head = '', ...rows] = code.split(/\r?\n/).filter(line => line.trim());
  const [kind, title] = piped(head);
  const type = (['bar', 'line', 'donut'] as const).find(name => name === kind.toLowerCase());
  const items = type && stats(rows.join('\n'));
  if (!type || !items || items.length < 2 || new Set(items.map(item => scale(item.value))).size > 1) return;
  const amounts = items.map(item => blockAmount(item.value));
  if (amounts.some(amount => amount === undefined) || !amounts.some(amount => amount! > 0)) return;
  return { type, title, points: items.map((item, i) => ({ label: item.label,
    // A four-digit amount beside grouped ones is grouped too, so the column reads evenly.
    value: /^\d{4}(?:\.\d+)?$/.test(item.value) && items.some(other => /^\d{1,3}(?:,\d{3})+/.test(other.value)) ? item.value.replace(/^(\d)(\d{3})/, '$1,$2') : item.value,
    amount: amounts[i]! })) };
}

export function answerBlock(language: string | undefined, code: string): AnswerBlock | undefined {
  const kind = language?.toLowerCase();
  if (kind === 'calculator') { const found = calculator(code); return found && { kind, ...found }; }
  if (kind === 'pictures') { const items = pictures(code); return items && { kind, items }; }
  if (kind === 'places') { const items = places(code); return items && { kind, items }; }
  if (kind === 'videos') { const items = videos(code); return items && { kind, items }; }
  if (kind === 'chart') { const found = chart(code); return found && { kind, ...found }; }
  if (kind === 'stats') { const items = stats(code); return items && { kind, items }; }
  if (kind === 'bars') { const items = bars(code); return items && { kind, items }; }
  if (kind === 'progress') { const items = progress(code); return items && { kind, items }; }
  if (kind === 'checklist') { const items = checklist(code); return items && { kind, items }; }
  if (kind === 'cards') { const found = cards(code); return found && { kind, cards: found }; }
  if (kind === 'timeline') { const items = timeline(code); return items && { kind, items }; }
}

/** The block a fence with no name was written as, recognised only by notation that code and prose do not use. */
function notationKind(code: string): string | undefined {
  const rows = code.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (rows.length < 2 || rows.some(line => /[{};]$/.test(line) && !/^\{/.test(line))) return;
  if (/^(?:bar|line|donut)\s*\|/i.test(rows[0]!) && rows.slice(1).every(line => /^[^|:]{1,90}:\s*\S*\d/.test(line))) return 'chart';
  const result = rows.filter(line => /^=\s*[a-z_]\w*\s*\|[^|]+\|/i.test(line)).length;
  if (result && rows.length > result && rows.every(line => /^=?\s*[a-z_]\w*\s*\|[^|]+\|/i.test(line))) return 'calculator';
  if (rows.every(line => (line.match(/\|/g)?.length ?? 0) >= 2 && !line.startsWith('|')) && rows.some(line => /\|\s*[\u2605\u2b50]\s*\d/.test(line))) return 'places';
  // A flow names its apps as "@ shopify.com", or sets side by side steps with "||" between titled parts.
  const app = /\s@\s[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,10}(?:\s*,\s*[a-z0-9.-]+)*$/i;
  const titled = rows.filter(line => /^(?:\{[a-z0-9 -]+\}\s*)?[^:|=()]{1,90}:\s+\S/i.test(line)).length;
  if (titled >= Math.ceil(rows.length * 0.7) && rows.some(line => app.test(line) || /\S\s\|\|\s[^:|]{1,90}:\s/.test(line))) return 'flow';
  if (rows.some(line => /[=<>$`\\]|\(\)|=>|^\s*(?:#!|\/\/|--)/.test(line.replace(/^=\s*/, '')))) {
    // Cards write their figure as "= $9" under a "# Title" line; anything else with these signs is code.
    return rows[0]!.startsWith('# ') && rows.some(line => /^=\s*\S/.test(line)) && rows.every(line => /^(?:#\s|=\s|[-*]\s)?[^{}<>`]*$/.test(line)) ? 'cards' : undefined;
  }
  if (rows.every(line => /^\p{L}{1,12}\.?\s?\d{1,3}[^:|]{0,20}:\s[^|]+\|\s*\S/u.test(line))) return 'timeline';
  if (rows.every(line => /^[^:|]{1,60}:\s*[^|]*\d[^|]*\|\s*\S/.test(line))) return 'stats';
  // Three or more titled sentences are steps. Settings files have short values, which stay code.
  if (rows.length >= 3 && rows.every(line => /^(?:\{[a-z0-9 -]+\}\s*)?\p{L}[^:|]{1,70}:\s+(?:\S+\s+){3,}\S+$/u.test(line))) return 'flow';
}

/** A drawn block whose name was written as the first line instead of on the fence is still that block. */
export function drawnFence(code: string, language?: string): { code: string; language?: string } {
  // "Calculator:", "calc", "profit-calculator" and "calculator PKR" all name the same block.
  const word = (language ?? '').trim().toLowerCase().split(/[\s{]/)[0]!.replace(/:+$/, '');
  const same = word === 'calc' || /(?:^|[-_])calculator$/.test(word) ? 'calculator'
    : /(?:^|[-_])chart$/.test(word) && /^\s*(?:bar|line|donut)\b/i.test(code) ? 'chart' : DRAWN_BLOCKS.has(word) ? word : undefined;
  if (same) return { code, language: same };
  if (!['', 'code', 'text', 'plaintext', 'txt'].includes((language ?? '').toLowerCase())) return { code, language };
  const unnamed = notationKind(code);
  if (unnamed) return { code, language: unnamed };
  const named = /^\s*([a-z]+)[ \t]*:?[ \t]*\r?\n([\s\S]*\S[\s\S]*)$/i.exec(code);
  const kind = named?.[1]!.toLowerCase();
  // Only lines in the block's own notation count, so ordinary text that opens with such a word stays as it is.
  return kind && DRAWN_BLOCKS.has(kind) && /\||->|\u2192|:\s*-?\d/.test(named![2]!) ? { code: named![2]!, language: kind } : { code, language };
}
