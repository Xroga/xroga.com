/**
 * The words of documents that are packed or marked up: web pages, Word, OpenDocument, EPUB books and RTF. Used by the
 * server, and as an identical copy in the browser, where a large file is read before it is sent. MinerU reads the same
 * kinds; the reading here is Xroga's own.
 */
const entities: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };

/** The readable words of a page, without its code, menus and footers. */
export function readableText(html: string): string {
  const clean = html.replace(/<!--[\s\S]*?-->|<(script|style|noscript|template|svg|iframe)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(nav|aside|footer|header|form)\b[\s\S]*?<\/\1>/gi, ' ');
  const main = [...clean.matchAll(/<(article|main)\b[^>]*>[\s\S]*?<\/\1>/gi)].map(found => found[0]).sort((a, b) => b.length - a.length)[0];
  return (main && main.length > clean.length / 5 ? main : clean)
    .replace(/<h([1-6])\b[^>]*>/gi, (_tag, level: string) => '\n' + '#'.repeat(Number(level)) + ' ').replace(/<li\b[^>]*>/gi, '\n- ').replace(/<\/t[dh]>\s*(?=<t[dh]\b)/gi, ' | ')
    .replace(/<\/(?:p|div|li|h[1-6]|tr|section|ul|ol|table|blockquote)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, name: string) => {
      if (name[0] !== '#') return entities[name.toLowerCase()] ?? all;
      const code = parseInt(name.slice(name[1]?.toLowerCase() === 'x' ? 2 : 1), name[1]?.toLowerCase() === 'x' ? 16 : 10);
      return code > 31 && code < 0x110000 ? String.fromCodePoint(code) : ' ';
    })
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/[^\S\n]+/g, ' ').replace(/ ?\n[\s]*/g, '\n').trim();
}


/** The words of a piece of Office or OpenDocument XML, on one line. */
const plain = (xml: string) => xml.replace(/<w:(?:tab|br|cr)\b[^>]*\/>|<text:(?:tab|line-break)\b[^>]*\/>/g, ' ').replace(/<text:s\b[^>]*\/>/g, ' ').replace(/<w:(?:delText|instrText)\b[^>]*>[\s\S]*?<\/w:(?:delText|instrText)>/g, '')
  .replace(/<[^>]+>/g, '').replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, decimal: string, hex: string, name: string) => {
    if (name) return entities[name.toLowerCase()] ?? all;
    const code = decimal ? Number(decimal) : parseInt(hex, 16);
    return code > 31 && code < 0x110000 ? String.fromCodePoint(code) : ' ';
  }).replace(/\s+/g, ' ').trim();

/** What else a Word file holds beside its main part. */
export interface WordParts { footnotes?: string; endnotes?: string; comments?: string }

/**
 * The text of a Word document: a line a paragraph, # before headings, - before list items, | between cells. A cell merged
 * over several rows says its words in each of them, so a row can be read alone. Notes and comments keep their marks.
 */
export function wordText(xml: string, beside: WordParts = {}): string {
  const lines: string[] = [];
  let cells: string[] | undefined, above: string[] = [];
  const marked = (body: string) => body.replace(/<w:footnoteReference\b[^>]*w:id="(\d+)"[^>]*\/>/g, (_all, id: string) => (beside.footnotes ? `<w:t>[^${id}]</w:t>` : ''))
    .replace(/<w:endnoteReference\b[^>]*w:id="(\d+)"[^>]*\/>/g, (_all, id: string) => (beside.endnotes ? `<w:t>[^e${id}]</w:t>` : ''))
    .replace(/<w:commentReference\b[^>]*w:id="(\d+)"[^>]*\/>/g, (_all, id: string) => (beside.comments ? `<w:t>[comment ${id}]</w:t>` : ''));
  let spans = 1, merged = false;
  const close = () => {
    if (!cells?.length) return;
    if (merged && !cells.at(-1)) cells[cells.length - 1] = above[cells.length - 1] ?? '';
    for (let more = 1; more < spans; more++) cells.push('');
    spans = 1; merged = false;
  };
  for (const found of xml.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>|<w:tr(?:\s[^>]*)?>|<w:tc(?:\s[^>]*)?>|<\/w:tr>|<\/w:tbl>|<w:gridSpan\b[^>]*w:val="(\d+)"[^>]*\/>|<w:vMerge\b([^>]*)\/>/g)) {
    const [tag, body, span, vertical] = found;
    if (tag.startsWith('<w:tr')) { cells = []; continue; }
    if (tag.startsWith('<w:tc')) { close(); cells?.push(''); continue; }
    if (span) { spans = Math.min(60, Number(span)); continue; }
    if (tag.startsWith('<w:vMerge')) { merged = !/restart/.test(vertical ?? ''); continue; }
    if (tag === '</w:tbl>') { above = []; continue; }
    if (tag === '</w:tr>') { close(); if (cells?.some(Boolean)) lines.push(cells.join(' | ')); above = cells ?? []; cells = undefined; continue; }
    const text = plain(marked(body ?? ''));
    if (!text) continue;
    if (cells?.length) { cells[cells.length - 1] = [cells.at(-1), text].filter(Boolean).join(' '); continue; }
    const style = /<w:pStyle\s[^>]*w:val="([^"]+)"/.exec(body!)?.[1] ?? '';
    const level = /^heading\s*([1-6])$/i.exec(style)?.[1] ?? (/^title$/i.test(style) ? '1' : undefined);
    lines.push(level ? `${'#'.repeat(Number(level))} ${text}` : /<w:numPr\b/.test(body!) ? `- ${text}` : text);
  }
  const notes = (part: string | undefined, tag: string, mark: (id: string) => string) => [...(part ?? '').matchAll(new RegExp(`<w:${tag}\\b([^>]*)>([\\s\\S]*?)</w:${tag}>`, 'g'))].flatMap(([, given, body]) => {
    const id = /w:id="(\d+)"/.exec(given!)?.[1], who = /w:author="([^"]+)"/.exec(given!)?.[1], text = plain(body!);
    // The first notes of every file are only the lines drawn between notes and text.
    return id && text && !/w:type=/.test(given!) ? [`${mark(id)}${who ? ` ${plain(who)}:` : ''} ${text}`] : [];
  });
  const foot = [...notes(beside.footnotes, 'footnote', (id) => `[^${id}]`), ...notes(beside.endnotes, 'endnote', (id) => `[^e${id}]`)];
  const said = notes(beside.comments, 'comment', (id) => `[comment ${id}]`);
  return [...lines, ...(foot.length ? ['## Notes', ...foot] : []), ...(said.length ? ['## Comments', ...said] : [])].join('\n');
}

/** An OpenDocument text, presentation or sheet (.odt, .odp, .ods), from its content.xml. */
export function odfText(xml: string): string {
  const lines: string[] = [];
  let cells: string[] | undefined, slide = 0, depth = 0;
  const body = xml.replace(/<text:tracked-changes>[\s\S]*?<\/text:tracked-changes>/g, '').replace(/<office:annotation\b[\s\S]*?<\/office:annotation>/g, '');
  for (const found of body.matchAll(/<text:(h|p)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/text:\1>)|<draw:page\b[^>]*>|<table:table\s[^>]*>|<table:table-row\b[^>]*>|<\/table:table-row>|<table:(?:covered-)?table-cell\b([^>]*?)\/?>|<(\/?)text:list-item>/g)) {
    const [tag, kind, given, inner, cell, closing] = found;
    if (tag.startsWith('<draw:page')) { lines.push(`[Slide ${++slide}]`); continue; }
    if (tag.startsWith('<table:table ')) { const name = /table:name="([^"]+)"/.exec(tag)?.[1]; if (name && !slide) lines.push(`[Table ${plain(name)}]`); continue; }
    if (tag.startsWith('<table:table-row')) { cells = []; continue; }
    if (tag === '</table:table-row>') { if (cells?.some(Boolean)) lines.push(cells.join(' | ').replace(/(?: \| )+$/, '')); cells = undefined; continue; }
    if (cell !== undefined) { for (let times = Math.min(60, Number(/number-columns-repeated="(\d+)"/.exec(cell)?.[1] ?? 1)); times > 0; times--) cells?.push(''); continue; }
    if (closing !== undefined) { depth = Math.max(0, depth + (closing ? -1 : 1)); continue; }
    const text = plain(inner ?? '');
    if (!text) continue;
    if (cells?.length) { cells[cells.length - 1] = [cells.at(-1), text].filter(Boolean).join(' '); continue; }
    lines.push(kind === 'h' ? `${'#'.repeat(Math.min(6, Number(/outline-level="(\d+)"/.exec(given ?? '')?.[1] ?? 1)))} ${text}` : depth ? `- ${text}` : text);
  }
  return lines.join('\n');
}

/** The parts of an EPUB that are read: its lists and its pages. */
export const EPUB_PART = /^META-INF\/container\.xml$|\.opf$|\.x?html?$/i;
/** A book in its own reading order, each chapter from its page. */
export function epubText(parts: ReadonlyMap<string, string>): string {
  const packed = /full-path="([^"]+)"/.exec(parts.get('META-INF/container.xml') ?? '')?.[1] ?? [...parts.keys()].find((name) => name.endsWith('.opf')) ?? '';
  const list = parts.get(packed) ?? '', folder = packed.includes('/') ? packed.slice(0, packed.lastIndexOf('/') + 1) : '';
  const files = new Map([...list.matchAll(/<(?:opf:)?item\b[^>]*>/g)].flatMap(([item]) => {
    const id = /\bid="([^"]+)"/.exec(item)?.[1], href = /\bhref="([^"]+)"/.exec(item)?.[1];
    if (!id || !href) return [];
    let name = folder + plain(href);
    try { name = decodeURIComponent(name); } catch { /* It is written as it is. */ }
    return [[id, name] as const];
  }));
  const order = [...list.matchAll(/<(?:opf:)?itemref\b[^>]*\bidref="([^"]+)"/g)].flatMap(([, id]) => files.get(id!) ?? []);
  const title = plain(/<dc:title\b[^>]*>([\s\S]*?)<\/dc:title>/.exec(list)?.[1] ?? ''), author = plain(/<dc:creator\b[^>]*>([\s\S]*?)<\/dc:creator>/.exec(list)?.[1] ?? '');
  const pages = (order.length ? order : [...parts.keys()].filter((name) => /html?$/i.test(name)).sort()).map((name) => readableText(/<body\b[\s\S]*/i.exec(parts.get(name) ?? '')?.[0] ?? '')).filter(Boolean);
  return [title && `# ${title}${author ? `\nBy ${author}` : ''}`, ...pages].filter(Boolean).join('\n\n');
}

const HIDDEN = /^(?:fonttbl|colortbl|stylesheet|listtable|listoverridetable|info|pict|object|themedata|colorschememapping|latentstyles|datastore|generator|xmlnstbl|rsidtbl|fldinst|header[lrf]?|footer[lrf]?)$/;
const RTF_WORDS: Record<string, string> = { par: '\n', sect: '\n', page: '\n', line: '\n', row: '\n', tab: ' ', cell: ' | ', emdash: '—', endash: '–', bullet: '•', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”' };
/** An RTF file, given one character a byte. */
export function rtfText(rtf: string): string {
  let decoder: { decode(bytes: Uint8Array): string };
  try { decoder = new TextDecoder(`windows-${/\\ansicpg(\d+)/.exec(rtf)?.[1] ?? 1252}`); } catch { decoder = new TextDecoder('windows-1252'); }
  let out = '', skip = 0, bytes: number[] = [];
  const say = (text: string) => { if (bytes.length) { out += decoder.decode(new Uint8Array(bytes)); bytes = []; } out += text; };
  const groups: Array<{ hidden: boolean; after: number }> = [{ hidden: false, after: 1 }];
  for (const found of rtf.matchAll(/([{}])|\\([a-z]+)(-?\d+)? ?|\\'([0-9a-f]{2})|\\([^a-z])|([^\\{}\r\n]+)/gi)) {
    const [, brace, word, number, hex, sign, text] = found, group = groups.at(-1)!;
    if (brace === '{') { groups.push({ ...group }); continue; }
    if (brace === '}') { if (groups.length > 1) groups.pop(); skip = 0; continue; }
    if (sign === '*' || (word && HIDDEN.test(word))) { group.hidden = true; continue; }
    if (word === 'uc') { group.after = Number(number ?? 1); continue; }
    if (group.hidden) continue;
    if (word === 'u' && number) { say(String.fromCharCode((Number(number) + 65536) % 65536)); skip = group.after; }
    else if (word) { if (RTF_WORDS[word]) say(RTF_WORDS[word]!); }
    else if (skip && (hex || text)) { if (hex) skip--; else { const left = text!.slice(skip); skip = Math.max(0, skip - text!.length); say(left); } }
    else if (hex) bytes.push(parseInt(hex, 16));
    else if (text) say(text);
    else if (sign) say(sign === '~' ? ' ' : sign === '_' ? '-' : '\\{}'.includes(sign) ? sign : '');
  }
  say('');
  return out.replace(/ \| *\n/g, '\n').replace(/[^\S\n]+/g, ' ').replace(/ ?\n[\s]*/g, '\n').trim();
}
