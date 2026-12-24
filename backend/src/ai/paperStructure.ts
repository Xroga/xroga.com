/**
 * A research paper as what it is: its sections, its list of references, and which reference each citation mark in the
 * text means. An answer can then name the work behind “[12]” from the paper itself, and a mark that has no entry is said
 * and never filled in from memory. The kinds of part are GROBID's; that tool reads them with trained models on a Java
 * server, while this reads the text already extracted, in a few milliseconds, and its code is Xroga's.
 */
export interface Reference { key: string; text: string; page?: string }

const LIST = /^(?:#{1,6}\s+)?(?:(?:\d+|[IVX]+)\.?\s+)?(?:references|bibliography|works cited|literature cited|references and notes|literaturverzeichnis|literatur|références|bibliographie|referencias|bibliografía|riferimenti bibliografici|referências)\s*:?$/i;
const AFTER = /^(?:#{1,6}\s+)?(?:[A-Z]\.?\s+|\d+\.?\s+)?(?:appendix|appendices|supplementary|supplemental|annex|anhang|annexe|apéndice|acknowledge?ments?|author contributions|checklist)\b.{0,80}$/i;
const PAGE = /^\[Page (\d+)\]$/;
const YEAR = /\b(?:1[89]|20)\d{2}[a-z]?\b/;
const LONGEST = 700;

const surname = (text: string) => /[\p{Lu}][\p{L}'’-]+/u.exec(text.replace(/^(?:van|von|de|der|den|la|le|di|da)\s+/i, ''))?.[0].toLowerCase();
const authorKey = (text: string, year: string | undefined) => { const name = surname(text); return name && year ? `${name} ${year.toLowerCase()}` : undefined; };

/** The entries of the reference list, in order. Empty when there is no list that can be told apart from other text. */
export function referencesOf(text: string): Reference[] {
  const lines = text.split('\n');
  let start = -1;
  // The last heading of that name: a table of contents names it too.
  lines.forEach((line, index) => { if (LIST.test(line.trim())) start = index; });
  if (start < 0) return [];
  let page: string | undefined;
  for (const line of lines.slice(0, start)) page = PAGE.exec(line.trim())?.[1] ?? page;
  const body: Array<{ text: string; page?: string }> = [];
  for (const raw of lines.slice(start + 1)) {
    const line = raw.trim(), turned = PAGE.exec(line)?.[1];
    if (turned) { page = turned; continue; }
    if (body.length > 1 && AFTER.test(line)) break;
    // A number alone on its line is a page number.
    if (line && !/^\d{1,4}$/.test(line)) body.push({ text: line, page });
  }
  const marked = (line: string) => /^(?:\[(\d{1,4})\]|(\d{1,4})[.)])\s*(?=\S)/.exec(line);
  const found: Reference[] = [];
  const add = (line: string) => { const last = found.at(-1)!; if (last.text.length < LONGEST) last.text = (last.text.replace(/(\p{L})-$/u, '$1') + (/\p{L}-$/u.test(last.text) ? '' : ' ') + line).slice(0, LONGEST); };
  const first = body[0] && marked(body[0].text);
  if (first) {
    // Entries count up by one, so a year or a volume that opens a line is not taken for the next entry.
    let next = Number(first[1] ?? first[2]);
    for (const line of body) {
      const mark = marked(line.text);
      if (mark && Number(mark[1] ?? mark[2]) === next) { found.push({ key: String(next), text: line.text.slice(mark[0].length), page: line.page }); next++; } else if (found.length) add(line.text);
    }
    return found.length > 1 ? found : [];
  }
  for (const line of body) {
    const last = found.at(-1), begins = /^(?:(?:van|von|de|der|den|la|le|di|da)\s+)*\p{Lu}[\p{L}'’-]+(?:,|\s+(?:\p{Lu}\.|and\b|&|et al))/u.test(line.text);
    if (begins && (!last || (YEAR.test(last.text) && /[.\d)/]$/.test(last.text)))) found.push({ key: '', text: line.text, page: line.page }); else if (last) add(line.text);
  }
  for (const entry of found) entry.key = authorKey(entry.text, YEAR.exec(entry.text)?.[0]) ?? '';
  const keyed = found.filter((entry) => entry.key);
  return keyed.length > 1 ? keyed : [];
}

/** The works a piece of text cites, by the same keys as the list. */
export function citedIn(text: string, numbered: boolean): string[] {
  const keys = new Set<string>();
  if (numbered) {
    for (const [, inside] of text.matchAll(/\[(\d{1,4}(?:\s*[,;–—-]\s*\d{1,4})*)\]/g)) {
      for (const part of inside!.split(/[,;]/)) {
        const [from, to] = part.split(/[–—-]/).map((item) => Number(item.trim()));
        if (to === undefined) keys.add(String(from)); else if (to >= from! && to - from! < 60) for (let key = from!; key <= to; key++) keys.add(String(key));
      }
    }
    return [...keys];
  }
  // (Smith and Lee, 2020; Ito et al. 2019a) and Smith et al. (2020)
  for (const [, inside] of text.matchAll(/\(([^()]{4,300})\)/g)) for (const part of inside!.split(';')) {
    const year = new RegExp(YEAR.source + '(?=\\s*(?:,|$))').exec(part.trim())?.[0], key = authorKey(part.replace(/^\s*(?:see|e\.g\.,?|cf\.)\s+/i, ''), year);
    if (key && /^\s*(?:(?:see|e\.g\.,?|cf\.)\s+)?(?:(?:van|von|de|der|den|la|le|di|da)\s+)*\p{Lu}/u.test(part)) keys.add(key);
  }
  for (const [, name, year] of text.matchAll(/(\p{Lu}[\p{L}'’-]+)(?:\s+(?:and|&)\s+\p{Lu}[\p{L}'’-]+|\s+et al\.?)?\s+\(((?:1[89]|20)\d{2}[a-z]?)\)/gu)) keys.add(`${name!.toLowerCase()} ${year}`);
  return [...keys];
}

const HEADING = /^(?:#{1,6} (.{2,100})|((?:\d+(?:\.\d+){0,2}\.?|[IVX]+\.|Appendix [A-Z])\s+\p{Lu}[^.!?]{1,90}))$/u;
const PART = /^(?:abstract|summary|introduction|background|related work|methods?|materials and methods|results|discussion|conclusions?|limitations|references)$/i;
/** The headings with their pages, so an answer can say where to look for what was not shown. */
export function sectionsOf(text: string): string[] {
  const found: string[] = [];
  let page = '';
  for (const raw of text.split('\n')) {
    const line = raw.trim(), turned = PAGE.exec(line)?.[1];
    if (turned) { page = turned; continue; }
    const name = PART.test(line) ? line : (HEADING.exec(line)?.[1] ?? HEADING.exec(line)?.[2]);
    if (name) found.push(page ? `${name.trim()} (page ${page})` : name.trim());
    if (LIST.test(line)) break;
  }
  return found;
}

/**
 * What a long paper gets beside its chosen passages: its sections, and the full entries of the works those passages cite.
 * '' for a document that has no reference list.
 */
export function paperNotes(whole: string, shown: string, room: number): string {
  const list = referencesOf(whole);
  if (!list.length) return '';
  const byKey = new Map(list.map((entry) => [entry.key, entry])), numbered = /^\d+$/.test(list[0]!.key);
  const start = shown.split('\n').findIndex((line) => LIST.test(line.trim()));
  const body = start < 0 ? shown : shown.split('\n').slice(0, start).join('\n');
  const cited = citedIn(body, numbered), known = cited.filter((key) => byKey.has(key));
  // A number in brackets may be a range or an index, so only a paper that cites by number is held to its list.
  const unknown = numbered && known.length > 2 ? cited.filter((key) => !byKey.has(key) && Number(key) > 0).slice(0, 20) : [];
  const sections = sectionsOf(whole);
  let out = `[The paper’s own list has ${list.length} references.${sections.length > 1 ? ` Its sections: ${sections.slice(0, 40).join('; ')}.` : ''}]`;
  if (out.length > room) return '';
  const lines = known.map((key) => { const entry = byKey.get(key)!; return `${numbered ? `[${key}] ` : ''}${entry.text}${entry.page ? ` (page ${entry.page})` : ''}`; });
  let head = '\nWorks cited in the passages above, as the paper lists them:';
  for (const line of lines) { if (out.length + head.length + line.length + 1 > room) break; out += head + '\n' + line; head = ''; }
  if (unknown.length && out.length + 200 < room) out += `\n[Cited, but not in the paper’s list as it was read, so do not name them: ${unknown.join(', ')}.]`;
  return out;
}
