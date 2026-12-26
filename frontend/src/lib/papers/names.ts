/**
 * Dividing a line of authors into people, with the trained models GROBID uses for it (Apache-2.0, github.com/grobidOrg/grobid,
 * commit 2616c0f). The models are conditional random fields in Wapiti's text form, so they run here directly: no Java,
 * no server, no graphics chip. GROBID's tokens and features are reproduced; its large dictionary of common words is not
 * loaded, so that one feature is always off. Each file is checked against its SHA-256 before it is used.
 */
const BASE = 'https://cdn.jsdelivr.net/gh/grobidOrg/grobid@2616c0f080ee1b861baf68287e5cd2f740d7823f/grobid-home/';
export const NAME_FILES: Record<string, string> = {
  'models/name/header/model.wapiti': '76bda0356a4b745d049378c8d64680312781808cb4aaacebf07b62184ac0f209',
  'models/name/citation/model.wapiti': '67611eac7ce7aa1f945d28282ff0d36aabd71be9dc751323d8f18e9165845d94',
  'lexicon/names/names.female': '0af41143fdb9002088169064d73420b5eda7deb0bc42f7a635980d44998cac19',
  'lexicon/names/names.male': '1bc0b13ace2a7d3f05a44ceec1880044a94bd226ff17391b470603da813225f6',
  'lexicon/names/firstname.5k': '61699eae8b13f2ba42de1b9e4c04f3399ad86021cea55b25439f201065d50c87',
  'lexicon/names/names.family': '52e61e4fd375e7df6a8809c514c18b99b56397f6f5aee9079b5f770307347122',
  'lexicon/names/lastname.5k': '1b9616a47bb9c5421d5f25a14387246fe9f1acadd7eae34d037c446376309632',
  'lexicon/names/suffix.txt': 'a3f7b738dc54b89574f9bfcf71462f127b780c9c911fa2f16add939fe47fc6de',
};
/** The titles GROBID also lists; the common ones are enough here. */
const TITLES = ['dr', 'prof', 'professor', 'mr', 'mrs', 'ms', 'miss', 'sir', 'rev', 'phd', 'md', 'msc', 'bsc', 'dipl', 'ing'];

export type Read = (path: string) => Promise<string>;
const sha = async (bytes: ArrayBuffer) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((one) => one.toString(16).padStart(2, '0')).join('');

const fromSource: Read = async (path) => {
  const url = BASE + path, store = typeof caches === 'undefined' ? undefined : await caches.open('xroga-local-ai-1');
  const held = await store?.match(url), response = held ?? await fetch(url);
  if (!response.ok) throw new Error('The names model could not be downloaded.');
  const bytes = await response.arrayBuffer();
  if (await sha(bytes) !== NAME_FILES[path]) { await store?.delete(url); throw new Error('A downloaded file of the names model did not match its checksum and was not used.'); }
  if (!held) await store?.put(url, new Response(bytes.slice(0)));
  return new TextDecoder().decode(bytes);
};

/** A number as C writes it in base sixteen: -0x1.8p+1 is -3. */
export function hexNumber(text: string): number {
  const found = /^(-?)0x([0-9a-f]+)(?:\.([0-9a-f]*))?p([+-]?\d+)$/i.exec(text);
  if (!found) return Number(text);
  const [, sign, whole, part = '', power] = found;
  return (sign ? -1 : 1) * (parseInt(whole!, 16) + (part ? parseInt(part, 16) / 16 ** part.length : 0)) * 2 ** Number(power);
}

export interface Model { templates: string[]; labels: string[]; unigram: Map<string, number>; bigram: Map<string, number>; weights: Map<number, number> }

export function readModel(text: string): Model {
  const lines = text.split('\n');
  let at = 0;
  const count = (mark: string) => {
    while (at < lines.length && !lines[at]!.startsWith(mark)) at++;
    if (at >= lines.length) throw new Error('This is not a model file that can be read.');
    return Number(lines[at++]!.slice(mark.length).split('/')[0]);
  };
  // A string in Wapiti's files is its length, a colon, the string and a comma.
  const word = () => { const line = lines[at++]!; return line.slice(line.indexOf(':') + 1, line.lastIndexOf(',')); };
  const templates = Array.from({ length: count('#rdr#') }, word);
  const labels = Array.from({ length: count('#qrk#') }, word);
  const observations = count('#qrk#'), unigram = new Map<string, number>(), bigram = new Map<string, number>(), Y = labels.length;
  let features = 0;
  for (let i = 0; i < observations; i++) {
    const name = word();
    if (name[0] === 'u' || name[0] === '*') { unigram.set(name, features); features += Y; }
    if (name[0] === 'b' || name[0] === '*') { bigram.set(name, features); features += Y * Y; }
  }
  const weights = new Map<number, number>();
  for (; at < lines.length; at++) {
    const equals = lines[at]!.indexOf('=');
    if (equals > 0) weights.set(Number(lines[at]!.slice(0, equals)), hexNumber(lines[at]!.slice(equals + 1).trim()));
  }
  return { templates, labels, unigram, bigram, weights };
}

/** The most likely label of every row of features (Viterbi). */
export function decode(model: Model, rows: readonly string[][]): string[] {
  const Y = model.labels.length, T = rows.length;
  if (!T) return [];
  const fill = (template: string, t: number) => template.replace(/%x\[\s*(-?\d+)\s*,\s*(\d+)\s*\]/gi, (_, row: string, column: string) => {
    const where = t + Number(row);
    // Past either end Wapiti names how far past it is.
    return where < 0 ? `_x-${Math.min(4, -where)}` : where >= T ? `_x+${Math.min(4, where - T + 1)}` : rows[where]![Number(column)] ?? '';
  });
  let best = new Float64Array(Y);
  const back: Int32Array[] = [];
  for (let t = 0; t < T; t++) {
    const own = new Float64Array(Y), moves = new Float64Array(Y * Y);
    for (const template of model.templates) {
      const name = fill(template, t), one = model.unigram.get(name), two = model.bigram.get(name);
      if (one !== undefined) for (let y = 0; y < Y; y++) own[y]! += model.weights.get(one + y) ?? 0;
      if (two !== undefined) for (let i = 0; i < Y * Y; i++) moves[i]! += model.weights.get(two + i) ?? 0;
    }
    if (!t) { best = own; continue; }
    const next = new Float64Array(Y), from = new Int32Array(Y);
    for (let y = 0; y < Y; y++) {
      let most = -Infinity;
      for (let before = 0; before < Y; before++) {
        const score = best[before]! + moves[before * Y + y]!;
        if (score > most) { most = score; from[y] = before; }
      }
      next[y] = most + own[y]!;
    }
    best = next;
    back.push(from);
  }
  let label = 0;
  for (let y = 1; y < Y; y++) if (best[y]! > best[label]!) label = y;
  const out = [label];
  for (let t = back.length - 1; t >= 0; t--) out.push((label = back[t]![label]!));
  return out.reverse().map((one) => model.labels[one]!);
}

const DELIMITERS = /([\s([,:;?.!/)\-–−=≠≤≥±¬^~\\*"“”'‘’`$\]♦♥♣♠†‡§¶∗@&|{}#+])/u;
export const tokensOf = (line: string): string[] => line.split(DELIMITERS).filter((one) => one.trim());

export interface Lists { first: Set<string>; last: Set<string>; titles: Set<string>; suffixes: Set<string> }

/** GROBID's features of each token, in its order of columns. */
export function rowsFor(tokens: readonly string[], lists: Lists): string[][] {
  return tokens.map((text, n) => {
    const lower = text.toLowerCase(), digits = /^\d+$/.test(text), flag = (on: boolean) => (on ? '1' : '0');
    const punct = text === '(' || text === '[' ? 'OPENBRACKET' : text === ')' || text === ']' ? 'ENDBRACKET' : text === '.' ? 'DOT' : text === ',' ? 'COMMA' : text === '-' ? 'HYPHEN'
      : text === '"' || text === "'" || text === '`' ? 'QUOTE' : /^[,:;?.]+$/.test(text) ? 'PUNCT' : 'NOPUNCT';
    const capital = digits ? 'NOCAPS' : text !== text.toLowerCase() && text === text.toUpperCase() ? 'ALLCAP' : text[0] !== text[0]!.toLowerCase() ? 'INITCAP' : 'NOCAPS';
    return [text, lower, ...[1, 2, 3, 4].map((size) => text.slice(0, size)), ...[1, 2, 3, 4].map((size) => text.slice(-size)),
      !n ? 'LINESTART' : n === tokens.length - 1 ? 'LINEEND' : 'LINEIN', capital, digits ? 'ALLDIGIT' : /\d/.test(text) ? 'CONTAINSDIGITS' : 'NODIGIT',
      flag(text.length === 1), '0', flag(lists.first.has(lower)), flag(lists.last.has(lower)), flag(lists.titles.has(lower)), flag(lists.suffixes.has(lower)), punct];
  });
}

/** The labelled tokens put together into people, each name written as it stood. */
export function peopleOf(tokens: readonly string[], labels: readonly string[]): string[] {
  type Person = Record<'first' | 'middle' | 'last' | 'suffix', string[]>;
  const fresh = (): Person => ({ first: [], middle: [], last: [], suffix: [] });
  const people: Person[] = [];
  let person = fresh(), comma = false;
  const close = () => { if (person.last.length || person.first.length) people.push(person); person = fresh(); };
  tokens.forEach((token, i) => {
    const label = labels[i]!.replace(/^I-/, ''), starts = labels[i]!.startsWith('I-');
    const kind = label === '<forename>' ? 'first' : label === '<middlename>' ? 'middle' : label === '<surname>' ? 'last' : label === '<suffix>' ? 'suffix' : undefined;
    if (label === '<marker>' || /^(?:;|&|and)$/i.test(token) && !kind) close();
    // A given name after a family name, or either begun again, is the next person; "Surname, Given" stays one.
    if (kind === 'first' && starts && (person.first.length || (person.last.length && !comma))) close();
    if (kind === 'last' && starts && person.last.length) close();
    comma = token === ',';
    if (!kind) return;
    const list = person[kind], joined = list.length && i > 0 && (tokens[i - 1] === '-' || token === '-' || token === '.' || /^['’]$/.test(token) || /^['’]$/.test(tokens[i - 1]!));
    if (joined) list[list.length - 1] += token; else list.push(token);
  });
  close();
  return people.map((one) => [...one.first, ...one.middle, ...one.last, ...one.suffix].join(' ').replace(/\s+([.\-])/g, '$1'));
}

interface Loaded { lists: Lists; model: (kind: 'header' | 'citation') => Promise<Model> }
async function load(read: Read): Promise<Loaded> {
  const words = async (...names: string[]) => new Set((await Promise.all(names.map((name) => read(`lexicon/names/${name}`)))).join('\n').split('\n').map((line) => line.split('\t')[0]!.trim().toLowerCase()).filter(Boolean));
  const [first, last, suffixes] = await Promise.all([words('names.female', 'names.male', 'firstname.5k'), words('names.family', 'lastname.5k'), words('suffix.txt')]);
  const models = new Map<string, Promise<Model>>();
  return {
    lists: { first, last, titles: new Set(TITLES), suffixes },
    model: (kind) => {
      let found = models.get(kind);
      if (!found) { found = read(`models/name/${kind}/model.wapiti`).then(readModel); models.set(kind, found); found.catch(() => models.delete(kind)); }
      return found;
    },
  };
}
const loaded = new Map<Read, Promise<Loaded>>();

/** The people named in a line of authors, in order. `header` for the line under a paper's title, `citation` for a reference's. */
export async function splitNames(line: string, kind: 'header' | 'citation' = 'header', read: Read = fromSource): Promise<string[]> {
  let found = loaded.get(read);
  if (!found) { found = load(read); loaded.set(read, found); found.catch(() => loaded.delete(read)); }
  const { lists, model } = await found, tokens = tokensOf(line.slice(0, 4000));
  return peopleOf(tokens, decode(await model(kind), rowsFor(tokens, lists)));
}
