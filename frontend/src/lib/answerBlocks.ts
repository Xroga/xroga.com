import { plainOfMarks, takeMark, type AnswerMark } from './answerMarks';
import { compileFormula } from './answerFormula';
import { safeExpression } from './answerAlgebra';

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
const OUNCE_GRAMS = 31.1034768;
const WEIGHTS: Array<[RegExp, number, string]> = [
  [/\b10[\s-]*(?:g|gm|gms|grams?)\b/i, 10, '10 grams'], [/\btolas?\b|तोला|تولہ/i, 11.6638038, '1 tola'],
  [/\b(?:kg|kilos?|kilograms?)\b/i, 1000, '1 kilogram'], [/\b(?:g|gm|grams?)\b/i, 1, '1 gram'],
];

const METALS: Record<string, string> = { gold: 'XAU', silver: 'XAG', platinum: 'XPT', palladium: 'XPD' };

/**
 * "live USD PKR" is today's published price, fetched when shown; it is never a number the writer remembered.
 * The second code may be left to the unit. Metals are published pure and per troy ounce, so the weight and
 * karat a label names (22K per gram, per tola) are converted here; arithmetic written after the codes counts
 * only when the label names neither.
 */
function liveInput(written: string, label: string, unit: string): CalculatorInput['live'] {
  // A metal may be named instead of coded, and its weight may follow the codes; both mean the same price.
  const weighed = /\s+per\s+(?:\d+\s*)?[a-z]+(?:\s+ounce)?\s*$/i.exec(written)?.[0] ?? '';
  const coded = written.slice(0, written.length - weighed.length)
    .replace(/^(live\s+)(gold|silver|platinum|palladium)\b/i, (_, live: string, metalName: string) => live + METALS[metalName.toLowerCase()]);
  const labelled = label + weighed;
  const found = /^live\s+([A-Za-z][A-Za-z0-9]{2,4})(?:(?:\s+(?:to|in)\s+|\s*\/\s*|\s+)([A-Za-z][A-Za-z0-9]{2,4}))?((?:\s*[*\/]\s*\d+(?:\.\d+)?)*)$/i.exec(coded);
  const from = found?.[1]?.toUpperCase();
  const to = (found?.[2] ?? /^[A-Za-z]{3,5}$/.exec(unit.trim())?.[0])?.toUpperCase();
  if (!from || !to) return;
  const metal = /^X(?:AU|AG|PT|PD)$/.test(from);
  const weight = metal ? WEIGHTS.find(([named]) => named.test(labelled)) : undefined;
  const karat = from === 'XAU' ? Number(/\b(\d{1,2})\s*(?:k|kt|karat|carat)\b/i.exec(label)?.[1] ?? 24) : 24;
  const pure = karat >= 8 && karat < 24 ? karat / 24 : 1;
  let per = (weight ? weight[1] / OUNCE_GRAMS : 1) * pure;
  if (!weight && pure === 1) {
    for (const [, operator, number] of (found![3] ?? '').matchAll(/([*\/])\s*(\d+(?:\.\d+)?)/g)) per = operator === '*' ? per * Number(number) : per / Number(number);
  }
  const named = [pure < 1 ? karat + 'K' : '', weight?.[2] ?? (pure < 1 ? '1 troy ounce' : '')].filter(Boolean).join(', ');
  return { from, to, ...(per !== 1 && per > 0 && Number.isFinite(per) ? { per } : {}), ...(named ? { weight: named } : {}) };
}

export interface CalculatorInput { name: string; label: string; value: number; unit: string; date?: boolean; options?: Array<{ label: string; value: number }>; live?: { from: string; to: string; per?: number; weight?: string } }
/** An expression for the algebra engine: calculus, equations or matrices. */
export interface CalculatorMath { label: string; expression: string }
/** A curve of one result while one input runs between two ends. */
export interface CalculatorPlot { label: string; result: string; input: string; from: number; to: number; formula?: string }
/** `words` name the values of a result that is a category or a yes and no. */
export interface CalculatorResult { name: string; label: string; formula: string; unit: string; words?: Array<{ label: string; value: number }> }
export type AnswerBlock =
  | { kind: 'connect'; apps: string[] }
  | { kind: 'choices'; items: Array<{ label: string; note?: string }> }
  | { kind: 'xroga-build'; id: string }
  | { kind: 'calculator'; inputs: CalculatorInput[]; results: CalculatorResult[]; notes?: string[]; plots?: CalculatorPlot[]; keypad?: boolean; maths?: CalculatorMath[] }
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
    if (line.startsWith('@')) { const url = drawable(line.slice(1).trim()); if (url) card.picture = url.href; }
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

/** A picture that can be drawn. Google Books serves a missing cover as a real picture reading "image not available",
 * so its covers are left out, including from answers saved earlier. */
const drawable = (raw: string): URL | undefined => {
  const url = secure(raw);
  return url && !/(?:^|\.)books\.google\./i.test(url.hostname) ? url : undefined;
};

/** Lines the server resolved from searched pages: "picture | caption | page". Anything else is not drawn. */
function pictures(code: string): PictureItem[] | undefined {
  const items = code.split(/\r?\n/).flatMap(line => {
    const [src, caption, from] = line.split('|').map(part => part.trim());
    const url = drawable(src ?? ''), page = secure(from ?? '');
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
    const picture = shown ? drawable(shown.slice(1).trim())?.href : undefined;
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

/** Signs people write by hand, read as the formula's own: × ÷ − ² √ π ≤ and a trailing percentage. */
function writtenFormula(source: string): string {
  const signs = source.replace(/[×✕·]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/π/g, ' pi ').replace(/²/g, '^2').replace(/³/g, '^3')
    .replace(/√\s*\(/g, 'sqrt(').replace(/√\s*([a-z_]\w*|\d+(?:\.\d+)?)/gi, 'sqrt($1)').replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/≠/g, '!=')
    .replace(/(\d+(?:\.\d+)?)\s*%(?!\s*[\w(.])/g, '($1/100)');
  const honest = unguarded(signs);
  // Thousands separators, only where no function takes a list of values.
  return /[a-z_]\s*\(/i.test(honest) ? honest : honest.replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
}

/** A 0 standing in for a value that does not exist, such as a root that is not real, would be false: the guard is
 * dropped so the reader is told there is no value. */
function unguarded(formula: string): string {
  const root = /^[^?:]+>=?\s*0\s*\?([^?:]*\b(?:sqrt|ln|log)\b[^?:]*):\s*0\s*$/i.exec(formula);
  if (root) return root[1]!.trim();
  const zero = /^\s*([a-z_]\w*)\s*==\s*0\s*\?\s*0\s*:([^?:]+)$/i.exec(formula);
  const divides = zero && zero[2]!.toLowerCase().split('/').slice(1).some(part => part.split(/[^a-z0-9_]+/).includes(zero[1]!.toLowerCase()));
  return divides ? zero[2]!.trim() : formula;
}

/** Days since 1970, so dates can be subtracted and added like numbers. */
const dayNumber = (text: string) => Date.parse(text + 'T00:00:00Z') / 86_400_000;

/** A written starting number: "$25", "10,000 PKR", "6.674e-11", "6.674 × 10^-11" or "0xFF". */
function writtenNumber(text: string): number {
  const joined = text.replace(/(\d)[, ](?=\d{2,3}(?!\d))/g, '$1').replace(/\s*[×x*]\s*10\s*\^\s*\(?\s*([+-]?\d+)\s*\)?/i, 'e$1').replace(/[−–]/g, '-');
  const found = joined.match(/-?(?:0x[0-9a-f]+|0b[01]+|\d+(?:\.\d+)?(?:e[+-]?\d+)?)/gi);
  return found?.length === 1 ? Number(found[0]) : Number.NaN;
}

/** "Monthly=12, Yearly=1": a choice the reader picks, each standing for a number. */
function choices(text: string): Array<{ label: string; value: number }> | undefined {
  const parts = text.split(/\s*[;,]\s*(?=[^;,=]+=)/);
  const found = parts.map(part => /^([^=]{1,60})=\s*(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)$/i.exec(part.trim()));
  return parts.length > 1 && parts.length <= 40 && found.every(Boolean) ? found.map(m => ({ label: plain(m![1]!.trim()), value: Number(m![2]) })) : undefined;
}

/** "name | Label | starting number | unit" inputs, then "= name | Label | formula | unit" results. A line that cannot
 * work is left out and the rest of the calculator is still drawn; a result is kept only when it evaluates to a finite
 * number with the starting values. */
export function calculator(code: string): { inputs: CalculatorInput[]; results: CalculatorResult[]; notes?: string[]; plots?: CalculatorPlot[]; keypad?: boolean; maths?: CalculatorMath[] } | undefined {
  const inputs: CalculatorInput[] = [], results: CalculatorResult[] = [];
  const names = new Set<string>();
  const all = lines(code);
  // "keypad" asks for a free scientific calculator; "plot | Title | result | input from A to B" draws a curve.
  const keypad = all.some(line => /^(?:keypad|scientific)\b[^|=]*$/i.test(line));
  const asked = all.flatMap(line => {
    const found = /^plot\s*\|([^|]*)\|([^|]+)\|\s*([a-z_]\w*)\s+from\s+(\S+)\s+to\s+(\S+)\s*$/i.exec(line);
    return found ? [{ label: plain(found[1]!.trim()), result: found[2]!.trim(), input: found[3]!.toLowerCase(), from: writtenNumber(found[4]!), to: writtenNumber(found[5]!) }] : [];
  });
  const maths = all.flatMap(line => {
    const [kind = '', label = '', ...rest] = line.split('|').map(part => part.trim());
    const expression = rest.join('|').trim();
    return /^math$/i.test(kind) && label && safeExpression(expression) ? [{ label: plain(label).slice(0, 160), expression }] : [];
  }).slice(0, 12);
  const rows = all.filter(line => !/^math\s*\|/i.test(line) && !/^plot\s*\|/i.test(line) && !/^(?:keypad|scientific)\b[^|=]*$/i.test(line));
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
      const formula = writtenFormula(third);
      // "Underweight=1, Normal=2" in the unit's place, or a bare comparison, is read as words, never as a code.
      const words = choices(unit) ?? (!unit && /[<>]|==|!=/.test(formula) && !formula.includes('?') ? [{ label: 'Yes', value: 1 }, { label: 'No', value: 0 }] : undefined);
      const next = [...results, { name: key, label: plain(label).slice(0, 160), formula, unit: words ? '' : shownUnit, ...(words ? { words } : {}) }];
      if (next.length > 40) continue;
      // Every name it uses must already be known; a value outside the real numbers today may work with other inputs.
      if (!usable(inputs, next)) {
        // Try again after the others, while the last pass still added something.
        if (waiting++ <= queue.length - at) queue.push(raw);
        continue;
      }
      waiting = 0;
      results.push(next[next.length - 1]!);
    } else {
      const options = choices(third);
      // "live USD PKR" is today's published rate, fetched when shown; it is never a number the writer remembered.
      const live = liveInput(third, label, shownUnit);
      const date = /^\d{4}-\d{2}-\d{2}$/.test(third);
      const value = live ? 1 : options ? options[0]!.value : date ? dayNumber(third) : writtenNumber(third);
      if (!Number.isFinite(value) || inputs.length >= 40) continue;
      inputs.push({ name: key, label: plain(label).slice(0, 160), value, unit: shownUnit, ...(date ? { date } : {}), ...(options ? { options } : {}), ...(live ? { live } : {}) });
    }
    names.add(key);
  }
  // Lines that could not be calculated are still shown, as the words they say.
  const left = written.filter(line => { const name = line.replace(/^=/, '').split('|')[0]!.trim().toLowerCase(); return line.includes('|') && !names.has(name); });
  const notes = readableBlockLines(left.join('\n'));
  // The third part is a result's name, or the curve's own formula in the running value.
  const plots = asked.flatMap((plot): CalculatorPlot[] => {
    if (!(Number.isFinite(plot.from) && Number.isFinite(plot.to) && plot.to > plot.from)) return [];
    const result = plot.result.toLowerCase();
    if (results.some(r => r.name === result) && inputs.some(i => i.name === plot.input)) return [{ ...plot, result }];
    const formula = writtenFormula(plot.result);
    const known = calculatorResults(inputs, results, {});
    const works = [0.25, 0.5, 0.75].some(share => {
      try { return Number.isFinite(compileFormula(formula)?.({ ...known, [plot.input]: plot.from + (plot.to - plot.from) * share })); } catch { return false; }
    });
    return works && formula.toLowerCase() !== plot.input ? [{ ...plot, result: '', formula }] : [];
  }).slice(0, 4);
  // A price that was only asked to be shown needs no result.
  if (!(inputs.length && results.length) && !inputs.some(input => input.live) && !plots.length && !keypad && !maths.length) return undefined;
  return { inputs, results, ...(notes.length ? { notes } : {}), ...(plots.length ? { plots } : {}), ...(keypad ? { keypad } : {}), ...(maths.length ? { maths } : {}) };
}

/** Whether every result is a formula over names known by then. */
function usable(inputs: readonly CalculatorInput[], results: readonly CalculatorResult[]): boolean {
  const values = Object.fromEntries(inputs.map(input => [input.name, input.value]));
  const known = calculatorResults(inputs, results, values);
  if (Object.keys(known).length === inputs.length + results.length) return true;
  const last = results[results.length - 1]!;
  const names = new Set([...inputs, ...results.slice(0, -1)].map(item => item.name));
  const words = last.formula.toLowerCase().match(/(?<![\d.\w])[a-z_]\w*(?!\w|\s*\()/g) ?? [];
  return Boolean(compileFormula(last.formula)) && words.every(word => names.has(word) || ['pi', 'e', 'tau', 'today', 'and', 'or'].includes(word));
}

/** What the reader sees when a block cannot be drawn: its words as plain lines, never the block's own notation. */
export function readableBlockLines(code: string): string[] {
  return code.split(/\r?\n/).map(line => line.trim().replace(/^find\s*:\s*[^|]*\|\s*|^find\s*:\s*/i, '')).filter(line => line && !line.startsWith('@') && !/^[-=|]+$/.test(line))
    .map(line => {
      const result = line.startsWith('=');
      const parts = line.replace(/^(?:=|#+|->|→|[-*•])\s*/u, '').replace(/\{[a-z0-9-]+(?:\s+[a-z]+)?\}\s*/gi, '').split('|').map(part => part.trim()).filter(part => part && !/^https?:\/\//i.test(part));
      // A calculator line's short internal name and its formula are not words for the reader.
      if (parts.length >= 3 && /^[a-z_][a-z0-9_]*$/i.test(parts[0]!)) return result ? parts[1]! : parts[1] + ': ' + parts.slice(2).join(' ');
      return parts.join(' \u00b7 ');
    }).filter(Boolean);
}

/** Block names the Workspace draws. A block with one of these names is never shown to the reader as code. */
export const DRAWN_BLOCKS: ReadonlySet<string> = new Set(['xroga-build', 'calculator', 'chart', 'flow', 'cards', 'places', 'pictures', 'videos', 'stats', 'bars', 'progress', 'checklist', 'timeline', 'connect', 'choices']);

/** Every result that can be worked out, in order; one with no real value is left out, not guessed. */
export function calculatorResults(inputs: readonly CalculatorInput[], results: readonly CalculatorResult[], entered: Record<string, number>): Record<string, number> {
  const values: Record<string, number> = { today: Math.floor(Date.now() / 86_400_000) };
  for (const input of inputs) values[input.name] = entered[input.name] ?? input.value;
  for (const result of results) {
    try {
      const value = compileFormula(result.formula)?.(values);
      if (value !== undefined && Number.isFinite(value)) values[result.name] = value;
    } catch { /* this result has no value with these inputs */ }
  }
  if (!inputs.some(input => input.name === 'today')) delete values.today;
  return values;
}

/** All of them, or undefined when any has no value. */
export function calculatorValues(inputs: readonly CalculatorInput[], results: readonly CalculatorResult[], entered: Record<string, number>): Record<string, number> | undefined {
  const values = calculatorResults(inputs, results, entered);
  return results.every(result => Object.hasOwn(values, result.name)) ? values : undefined;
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

/** One app per line, as its catalog name: "shopify", "gmail". Anything else on a line is not an app. */
function connectApps(code: string): string[] | undefined {
  const apps = [...new Set(code.split('\n').map(line => line.trim().toLowerCase().replace(/^[-*]\s+/, '')).filter(line => /^[a-z0-9][a-z0-9_-]{1,49}$/.test(line)))];
  return apps.length ? apps.slice(0, 6) : undefined;
}

/** The answers a question offers, one per line: "Label | what it means". One alone is not a choice. */
function offered(code: string): Array<{ label: string; note?: string }> | undefined {
  const items = code.split(/\r?\n/).map(line => line.trim().replace(/^(?:[-*•]|\d+[.)])\s+/, '')).filter(Boolean).flatMap(line => {
    const [label = '', ...rest] = line.split('|').map(part => part.trim().replace(/\*\*/g, '')), note = rest.filter(Boolean).join(', ');
    return label ? [{ label, ...(note ? { note } : {}) }] : [];
  });
  return items.length > 1 && new Set(items.map(item => item.label)).size === items.length ? items : undefined;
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
  if (kind === 'connect') { const apps = connectApps(code); return apps && { kind, apps }; }
  if (kind === 'choices') { const items = offered(code); return items && { kind, items }; }
  // Written by the chat itself when a build starts; it only names a build saved in this browser.
  if (kind === 'xroga-build') { const id = code.trim(); return /^[0-9a-f-]{36}$/i.test(id) ? { kind, id } : undefined; }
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
  // A chart fenced by its shape, such as "donut", is that chart.
  if (['bar', 'line', 'donut'].includes(word)) return { code: /^\s*(?:bar|line|donut)\b/i.test(code) ? code : `${word} |\n${code}`, language: 'chart' };
  if (!['', 'code', 'text', 'plaintext', 'txt'].includes((language ?? '').toLowerCase())) return { code, language };
  const unnamed = notationKind(code);
  if (unnamed) return { code, language: unnamed };
  const named = /^\s*([a-z]+)[ \t]*:?[ \t]*\r?\n([\s\S]*\S[\s\S]*)$/i.exec(code);
  const kind = named?.[1]!.toLowerCase();
  // Only lines in the block's own notation count, so ordinary text that opens with such a word stays as it is.
  return kind && DRAWN_BLOCKS.has(kind) && /\||->|\u2192|:\s*-?\d/.test(named![2]!) ? { code: named![2]!, language: kind } : { code, language };
}
