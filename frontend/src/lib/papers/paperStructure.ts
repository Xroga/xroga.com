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
  const marked = (line: string) => /^(?:[[(](\d{1,4})[\])]|(\d{1,4})[.)])\s*(?=\S)/.exec(line);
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
  if (keyed.length > 1 && keyed.length * LONGEST * 0.6 > body.reduce((sum, line) => sum + line.text.length, 0)) return keyed;
  // First names first: “Ada Lovelace, Bo Li, and Cy Ray. 2024. Title.” An entry begins where names and then a year follow a full stop.
  const NAMED = /^(\p{Lu}[^\d:?!"“]{2,600}?)\.\s*((?:19|20)\d{2}[a-z]?)\./u, named: Reference[] = [];
  body.forEach((line, index) => {
    const before = body[index - 1]?.text, ahead = body.slice(index, index + 8).map((one) => one.text).join(' ');
    const begins = (!before || /[.\d/]$/.test(before)) && NAMED.exec(ahead);
    const people = begins ? begins[1]!.split(/,\s|\s(?:and|&)\s/)[0]!.trim() : '';
    if (begins && people.length < 60 && !/\.\s+\p{Lu}\p{Ll}{2,}\s\p{Ll}/u.test(begins[1]!)) named.push({ key: `${people.split(/\s+/).at(-1)!.toLowerCase()} ${begins[2]}`, text: line.text, page: line.page });
    else if (named.length) { const last = named.at(-1)!; if (last.text.length < LONGEST) last.text = (last.text.replace(/(\p{L})-$/u, '$1') + (/\p{L}-$/u.test(last.text) ? '' : ' ') + line.text).slice(0, LONGEST); }
  });
  return named.length > Math.max(1, keyed.length) ? named : keyed.length > 1 ? keyed : [];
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
    // Raised numbers, where the paper uses no brackets: “as shown.^3,5–7”. After a digit or a single letter it is a power.
    if (!keys.size) for (const [, inside] of text.matchAll(/(?<=\p{L}{2}|[.,;:)\]”"’])\^(\d{1,3}(?:\s?[,–—-]\s?\d{1,3})*)/gu)) {
      for (const part of inside!.split(',')) { const [from, to] = part.split(/[–—-]/).map((item) => Number(item.trim())); for (let key = from!; key <= Math.min(to ?? from!, from! + 60); key++) keys.add(String(key)); }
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

const HEADING = /^(?:#{1,6} (.{2,100})|((?:\d{1,2}(?:\.\d+){0,2}\.?|[IVX]+\.|Appendix [A-Z])\s+\p{Lu}[^.!?]{1,90}(?<![,;])))$/u;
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

/** Its figures and tables, each with its page and the opening of its caption: often the answer stands there. */
export function captionsOf(text: string): string[] {
  const found = new Map<string, string>();
  let page = '';
  for (const raw of text.split('\n')) {
    const line = raw.trim(), turned = PAGE.exec(line)?.[1];
    if (turned) { page = turned; continue; }
    const caption = /^(?:#+ )?(Fig(?:ure|\.)|Table|Algorithm|Scheme|Abbildung|Tabelle|Tableau|Tabla)\s*(\d{1,3}|[IVX]{1,5}|[A-Z]\.?\d{1,2})\s*[.:|]\s*(\S.{3,})$/i.exec(line);
    const name = caption && `${/^fig/i.test(caption[1]!) ? 'Figure' : caption[1]!} ${caption[2]}`;
    if (name && !found.has(name)) found.set(name, `${name}${page ? ` (page ${page})` : ''}: ${caption![3]!.slice(0, 90).trim()}`);
  }
  return [...found.values()];
}

/** The name the paper itself goes by, from its first pages: a DOI or an arXiv number. Those of works it cites come later. */
export function paperId(text: string): string | undefined {
  const start = text.slice(0, 6000);
  const doi = /\b10\.\d{4,9}\/[^\s"<>|]+/.exec(start)?.[0].replace(/[.,;:)\]]+$/, '');
  if (doi) return `DOI ${doi}`;
  const arxiv = /\barXiv:\s?(\d{4}\.\d{4,5}(?:v\d+)?)/i.exec(start)?.[1];
  return arxiv && `arXiv ${arxiv}`;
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
  const sections = sectionsOf(whole), captions = captionsOf(whole), id = paperId(whole);
  const front = frontMatterOf(whole);
  const writers = front?.authors.length ? `${front.authors.slice(0, 15).join(', ')}${front.authors.length > 15 ? ' and others' : ''}` : front?.byline?.slice(0, 200);
  const about = front?.title && writers ? ` Title: ${front.title.slice(0, 200)}. Authors: ${writers}.` : '';
  let out = `[The paper’s own list has ${list.length} references.${about}${id ? ` The paper is ${id}.` : ''}${sections.length > 1 ? ` Its sections: ${sections.slice(0, 40).join('; ')}.` : ''}]`;
  if (out.length > room) return '';
  const lines = known.map((key) => { const entry = byKey.get(key)!; return `${numbered ? `[${key}] ` : ''}${entry.text}${entry.page ? ` (page ${entry.page})` : ''}`; });
  let head = '\nWorks cited in the passages above, as the paper lists them:';
  for (const line of lines) { if (out.length + head.length + line.length + 1 > room) break; out += head + '\n' + line; head = ''; }
  let pictures = '\nIts figures and tables:';
  const most = Math.min(room, out.length + 3_000);
  for (const line of captions) { if (out.length + pictures.length + line.length + 1 > most) break; out += pictures + '\n' + line; pictures = ''; }
  if (unknown.length && out.length + 200 < room) out += `\n[Cited, but not in the paper’s list as it was read, so do not name them: ${unknown.join(', ')}.]`;
  return out;
}

export interface FrontMatter { title?: string; byline?: string; authors: string[]; affiliations: string[]; emails: string[]; abstract?: string; keywords: string[]; id?: string; year?: string }

const ABSTRACT = /^(?:#{1,6}\s+)?(?:abstract|a b s t r a c t|summary|zusammenfassung|résumé|resumen|resumo|riassunto|摘要|概要|सारांश|خلاصہ|ملخص)\b\s*[.:—–-]?\s*/i;
const KEYWORDS = /^(?:#{1,6}\s+)?(?:key ?words(?: and phrases)?|index terms|schlüsselwörter|mots[- ]clés|palabras clave|关键词)\b\s*[.:—–-]?\s*/i;
const BODY = /^(?:#{1,6}\s+)?(?:(?:1|I)\.?\s+)?(?:introduction|einleitung|introducción|引言)\b/i;
const PLACE = /\b(?:universit|institut|department|dept\.|laborator|school of|college|faculty|centre|center for|research\b|inc\.|ltd\.|gmbh|hospital|academy|google|microsoft|meta ai|deepmind|openai)/i;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

/** Who wrote a paper and what it says it is about, from its opening. What cannot be told apart is left out, never guessed. */
export function frontMatterOf(text: string): FrontMatter | undefined {
  const lines = text.slice(0, 12_000).split('\n').map((line) => line.trim()).filter((line) => line && !PAGE.test(line));
  const at = lines.findIndex((line) => ABSTRACT.test(line));
  if (at < 0) return undefined;
  let titleAt = lines.findIndex((line, index) => index < at && line.startsWith('# '));
  if (titleAt < 0) titleAt = 0;
  const title = titleAt < at ? lines[titleAt]!.replace(/^#+\s+/, '') : undefined;
  const authors: string[] = [], affiliations: string[] = [], emails: string[] = [];
  let byline: string | undefined;
  for (const line of lines.slice(titleAt + 1, at)) {
    emails.push(...(line.match(EMAIL) ?? []));
    if (/^arXiv:|^https?:|©|copyright|preprint|published|conference|journal|permission|licen[cs]e/i.test(line)) continue;
    if (PLACE.test(line)) { affiliations.push(line.replace(EMAIL, '').replace(/^[\d*†‡^,\s]+/, '').trim()); continue; }
    // Names set apart only by space cannot be divided safely; the line is kept as it stands.
    if (!byline && !/[,;|&]|[{}@]/.test(line) && /^(?:\p{Lu}[\p{L}'’.-]*\s+){3,30}\p{Lu}[\p{L}'’.-]*[*†‡\d]*$/u.test(line)) byline = line;
    for (const part of line.replace(EMAIL, '').split(/\s+\|\s+|,|;|\s+and\s+|\s*&\s*|\^[\d*†‡,]+/)) {
      const name = part.replace(/[\d*†‡§¶∗^]+/g, '').trim();
      // A name is two to five words that each begin with a capital, or are a small particle of one.
      if (/^(?:\p{Lu}[\p{L}'’.-]*|van|von|de|der|den|da|di|la|le|bin)(?:\s+(?:\p{Lu}[\p{L}'’.-]*|van|von|de|der|den|da|di|la|le|bin)){1,4}$/u.test(name) && authors.length < 60) authors.push(name);
    }
  }
  const after = lines.slice(at);
  after[0] = after[0]!.replace(ABSTRACT, '');
  const end = after.findIndex((line, index) => index > 0 && (BODY.test(line) || KEYWORDS.test(line) || line.startsWith('#')));
  const abstract = after.slice(0, end < 0 ? 40 : end).join(' ').replace(/(\p{L})- (\p{Ll})/gu, '$1$2').trim().slice(0, 4000) || undefined;
  const words = lines.find((line) => KEYWORDS.test(line))?.replace(KEYWORDS, '');
  const id = paperId(text), year = /\b(?:19|20)\d{2}\b/.exec(lines.slice(0, at).join(' '))?.[0];
  return { title, ...(!authors.length && byline ? { byline } : {}), authors, affiliations: [...new Set(affiliations.filter(Boolean))].slice(0, 20), emails: [...new Set(emails)].slice(0, 30), abstract,
    keywords: words ? words.split(/[,;·•|]/).map((word) => word.replace(/\.$/, '').trim()).filter(Boolean).slice(0, 30) : [], id, year };
}

export interface ReferenceParts { key: string; raw: string; authors: string[]; title?: string; venue?: string; year?: string; volume?: string; issue?: string; pages?: string; doi?: string; arxiv?: string; url?: string }

/** One entry of a reference list taken apart. A part that cannot be told apart is left out; the entry itself is always kept. */
export function referenceParts({ key, text }: Reference): ReferenceParts {
  const doi = /\b10\.\d{4,9}\/[^\s"<>|]+/.exec(text)?.[0].replace(/[.,;:)\]]+$/, '');
  const arxiv = /\barXiv[: ]\s?(?:preprint\s+arXiv:)?(\d{4}\.\d{4,5}(?:v\d+)?|[a-z-]+\/\d{7})/i.exec(text)?.[1];
  const url = /https?:\/\/[^\s<>"]+/.exec(text)?.[0].replace(/[.,;:)\]]+$/, '');
  const rest = text.replace(/https?:\/\/\S+|\bdoi:?\s*10\.\S+|\b10\.\d{4,9}\/\S+/gi, ' ').replace(/\s+/g, ' ').trim();
  const year = [...rest.replace(/arXiv\S*|\d{4}\.\d{4,5}/gi, ' ').matchAll(/\b(?:1[89]|20)\d{2}(?=[a-z]?\b)/g)].at(-1)?.[0];
  const pages = /(?:\bpp?\.\s*|:\s?|,\s)(\d{1,6}\s?[–—-]{1,2}\s?\d{1,6})\b/.exec(rest)?.[1]?.replace(/\s?[–—-]+\s?/, '-');
  const volumeIssue = /\b(?:vol(?:ume|\.)\s*)?(\d{1,4})\s*\((\d{1,4}(?:[-–]\d{1,4})?)\)/i.exec(rest);
  const volume = /\bvol(?:ume|\.)\s*(\d{1,4})/i.exec(rest)?.[1] ?? volumeIssue?.[1] ?? /(?:\p{L}|,)\s(\d{1,4}):\d/u.exec(rest)?.[1];
  const issue = volumeIssue?.[2] ?? /\bno\.\s*(\d{1,4})/i.exec(rest)?.[1];
  let people = '', title: string | undefined, after = '';
  // “Title” in quotes (IEEE), names then (year) (APA), or names, title and place as sentences.
  const quoted = /^(.*?)[“"](.{8,300}?)[,.]?[”"][,.]?\s*(.*)$/.exec(rest), dated = /^(.{3,600}?)\s*\(((?:1[89]|20)\d{2}[a-z]?)\)\s*[.,:]?\s*(.*)$/.exec(rest);
  if (quoted) { people = quoted[1]!; title = quoted[2]; after = quoted[3]!; }
  else {
    const body = dated ? dated[3]! : rest;
    // A full stop after an initial does not end a sentence.
    const sentences = body.split(/(?<!\b\p{Lu})(?<!\bet al)[.?]\s+(?=[\p{Lu}\d“"]|arXiv\b)/u);
    if (dated) { people = dated[1]!; title = sentences[0]; after = sentences.slice(1).join('. '); }
    else {
      people = sentences[0] ?? '';
      const next = /^(?:1[89]|20)\d{2}[a-z]?$/.test(sentences[1] ?? '') ? 2 : 1;
      title = sentences[next];
      after = sentences.slice(next + 1).join('. ');
    }
  }
  const names = people.replace(/[,\s]+$/, '').replace(/\bet al\.?/i, '').replace(/,\s*(?=(?:\p{Lu}\.[\s-]?)+(?:,|$|\s+(?:and|&)))/gu, ' ');
  const authors = names.split(/\s*;\s*|,\s*(?:and\s+|&\s*)?|\s+and\s+|\s*&\s*/).map((name) => name.trim().replace(/\.$/, (dot) => (/\b\p{Lu}\.$/u.test(name.trim()) ? dot : ''))).filter((name) => name.length > 1 && /\p{L}/u.test(name)).slice(0, 80);
  const venue = after.replace(/^in:?\s+/i, '').split(/,\s*(?=\d|vol|pp?\.|abs\/)|\.\s|\s\d{1,4}\s*[(:]/i)[0]?.replace(/[,.\s]+$/, '');
  return { key, raw: text, authors, title: title?.replace(/[,.\s]+$/, '') || undefined, venue: venue && venue.length > 2 && !/^\d+$/.test(venue) ? venue : undefined, year, volume, issue, pages, doi, arxiv, url };
}

const bibSafe = (value: string) => value.replace(/[{}\\]/g, '').replace(/([&%#_$])/g, '\\$1');

export function bibtexOf(entries: readonly ReferenceParts[]): string {
  const taken = new Set<string>();
  return entries.map((entry) => {
    const base = `${(entry.authors[0]?.match(/\p{L}{2,}/gu)?.at(-1) ?? 'ref').normalize('NFKD').replace(/[^A-Za-z]/g, '').toLowerCase() || 'ref'}${entry.year ?? ''}`;
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}_${n}`;
    taken.add(id);
    const fields: Array<[string, string | undefined]> = [['author', entry.authors.join(' and ')], ['title', entry.title], [entry.volume ? 'journal' : 'booktitle', entry.venue], ['year', entry.year],
      ['volume', entry.volume], ['number', entry.issue], ['pages', entry.pages?.replace('-', '--')], ['doi', entry.doi], ['eprint', entry.arxiv], ['url', entry.url], ['note', entry.title ? undefined : entry.raw]];
    return `@${entry.volume ? 'article' : entry.venue ? 'inproceedings' : 'misc'}{${id},\n${fields.filter(([, value]) => value).map(([name, value]) => `  ${name} = {${bibSafe(value!)}}`).join(',\n')}\n}`;
  }).join('\n\n') + '\n';
}

export function risOf(entries: readonly ReferenceParts[]): string {
  return entries.map((entry) => {
    const [from, to] = entry.pages?.split('-') ?? [];
    const fields: Array<[string, string | undefined]> = [['TY', entry.volume ? 'JOUR' : entry.venue ? 'CONF' : 'GEN'], ...entry.authors.map((name): [string, string] => ['AU', name]), ['TI', entry.title ?? entry.raw], ['T2', entry.venue],
      ['PY', entry.year], ['VL', entry.volume], ['IS', entry.issue], ['SP', from], ['EP', to], ['DO', entry.doi], ['UR', entry.url]];
    return `${fields.filter(([, value]) => value).map(([tag, value]) => `${tag}  - ${value!.replace(/[\r\n]+/g, ' ')}`).join('\r\n')}\r\nER  - \r\n`;
  }).join('\r\n');
}

export type DocumentType = 'scanned' | 'research paper' | 'financial report' | 'form' | 'slides' | 'general';

/** What kind of document this is, from what stands in it. It decides which reading is worth doing. */
export function documentTypeOf(text: string, shape: { pages: number; blank: number; fields?: number; wide?: boolean }): DocumentType {
  if (shape.pages && shape.blank / shape.pages > 0.6) return 'scanned';
  if ((shape.fields ?? 0) >= 3) return 'form';
  const start = text.slice(0, 200_000);
  if (referencesOf(start).length > 4 || (start.split('\n').some((line) => ABSTRACT.test(line.trim())) && paperId(start))) return 'research paper';
  const money = start.match(/\b(?:balance sheet|cash flows?|income statement|statement of (?:operations|earnings|financial position)|net (?:income|revenue|sales)|total (?:assets|liabilities|equity)|earnings per share|fiscal (?:year )?\d{4}|annual report|10-K|EBITDA)\b/gi);
  if ((money?.length ?? 0) >= 6) return 'financial report';
  return shape.wide ? 'slides' : 'general';
}
