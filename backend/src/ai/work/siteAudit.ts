/**
 * What the source of a public web page says about how it is found, read aloud, shared and used by AI agents. It reads the
 * page as it was sent and runs nothing, so it says what that cannot show. Studied in Batch 7 (Lighthouse); the code is
 * Xroga's own.
 */
export interface SiteFinding { area: 'found' | 'reading' | 'speed' | 'sharing' | 'safety' | 'agents'; level: 'serious' | 'better'; what: string; fix: string }
export interface SiteInput { html: string; url: string; bytes?: number; robots?: string | null; llms?: string | null; sitemap?: boolean | null }
const LETTERS: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const unescape = (text: string) => text.replace(/&(#x?[\da-f]+|[a-z]+);/gi, (all, code: string) => { if (code[0] !== '#') return LETTERS[code.toLowerCase()] ?? all; const point = code[1]!.toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1)); return point > 0 && point < 0x110000 ? String.fromCodePoint(point) : ''; });
const plain = (html: string) => unescape(html.replace(/<[^<>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
/** Small letters without moving anything: toLowerCase makes some letters longer. */
const lowered = (text: string) => text.replace(/[A-Z]+/g, (part) => part.toLowerCase());
function withoutComments(html: string): string {
  let out = '', from = 0;
  for (let at = html.indexOf('<!--'); at >= 0; at = html.indexOf('<!--', from)) { out += html.slice(from, at); const end = html.indexOf('-->', at + 4); if (end < 0) return out; from = end + 3; }
  return out + html.slice(from);
}
interface Tag { name: string; at: number; end: number; has: Record<string, string> }
/** Reads the opening tags in one pass over the text, so a broken page costs no more than a good one. */
function tagsOf(html: string, small: string): Tag[] {
  const out: Tag[] = [], opening = /<([a-z][a-z\d-]*)((?:[^<>"']|"[^"]*"|'[^']*')*)>/gi;
  for (let found = opening.exec(html); found && out.length < 60_000; found = opening.exec(html)) {
    const has: Record<string, string> = {}, name = found[1]!.toLowerCase();
    for (const part of found[2]!.matchAll(/([^\s=/"'>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) has[part[1]!.toLowerCase()] ??= unescape(part[2] ?? part[3] ?? part[4] ?? '');
    out.push({ name, at: found.index, end: opening.lastIndex, has });
    if (name === 'script' || name === 'style' || name === 'template') { const close = small.indexOf(`</${name}`, opening.lastIndex); if (close < 0) break; opening.lastIndex = close; }
  }
  return out;
}
/** The page without what is never shown as text. */
function withoutHidden(html: string, tags: readonly Tag[], small: string): string {
  let out = '', from = 0;
  for (const tag of tags) if (tag.at >= from && /^(?:script|style|template|noscript)$/.test(tag.name)) { out += html.slice(from, tag.at) + ' '; const close = small.indexOf(`</${tag.name}`, tag.end); if (close < 0) return out; from = close; }
  return out + html.slice(from);
}
/** Whether robots.txt lets one crawler read an address: the group that names it, else the one for all, and the longest rule wins. */
export function robotsAllow(robots: string, agent: string, path: string): boolean {
  const groups: Array<{ agents: string[]; rules: Array<[boolean, string]> }> = [];
  let naming = false;
  for (const raw of robots.split(/\r?\n/)) {
    const line = /^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i.exec(raw.replace(/#.*$/, ''));
    if (!line) continue;
    const field = line[1]!.toLowerCase(), value = line[2]!;
    if (field === 'user-agent') { if (!naming) groups.push({ agents: [], rules: [] }); groups.at(-1)!.agents.push(value.toLowerCase()); naming = true; }
    else { naming = false; if ((field === 'allow' || field === 'disallow') && groups.length && value) groups.at(-1)!.rules.push([field === 'allow', value]); }
  }
  const own = groups.filter((group) => group.agents.some((name) => name !== '*' && agent.toLowerCase().includes(name))), rules = (own.length ? own : groups.filter((group) => group.agents.includes('*'))).flatMap((group) => group.rules);
  const fits = (rule: string) => { const parts = rule.replace(/\$$/, '').split('*').slice(0, 20); let at = 0; for (const [index, part] of parts.entries()) { const next = index ? path.indexOf(part, at) : path.startsWith(part) ? 0 : -1; if (next < 0) return false; at = next + part.length; } return !rule.endsWith('$') || at === path.length || (parts.at(-1) === '' && parts.length > 1); };
  const best = rules.filter(([, rule]) => fits(rule)).sort((a, b) => b[1].length - a[1].length || Number(b[0]) - Number(a[0]))[0];
  return best ? best[0] : true;
}

export function auditPage(input: SiteInput) {
  const html = withoutComments(input.html.slice(0, 3_000_000)), small = lowered(html), tags = tagsOf(html, small), all = (name: string) => tags.filter((tag) => tag.name === name), url = new URL(input.url), findings: SiteFinding[] = [];
  const say = (area: SiteFinding['area'], level: SiteFinding['level'], what: string, fix: string) => { findings.push({ area, level, what, fix }); };
  const inner = (tag: Tag) => { const close = small.slice(tag.end, tag.end + 20_000).indexOf(`</${tag.name}`); return close < 0 ? '' : html.slice(tag.end, tag.end + close); };
  const meta = (name: string) => all('meta').find((tag) => [tag.has.name, tag.has.property, tag.has['http-equiv']].some((one) => one?.toLowerCase() === name))?.has.content?.trim();
  const link = (rel: string) => all('link').filter((tag) => tag.has.rel?.toLowerCase().split(/\s+/).includes(rel));
  // Found by search.
  const title = all('title')[0] ? plain(inner(all('title')[0]!)) : '', description = meta('description') ?? '', robotsMeta = `${meta('robots') ?? ''},${meta('googlebot') ?? ''}`.toLowerCase();
  if (!title) say('found', 'serious', 'The page has no title.', 'Add a <title> that says what this page is, with the most telling words first.');
  else if ([...title].length > 65) say('found', 'better', `The title has ${[...title].length} characters, so search results cut it off.`, 'Bring it under about 60 characters.');
  if (!description) say('found', 'better', 'There is no description for search results.', 'Add <meta name="description"> with one or two sentences on what a visitor finds here.');
  if (/noindex|none/.test(robotsMeta)) say('found', 'serious', 'The page tells search engines to leave it out (noindex).', 'Remove noindex if this page should be found.');
  if (input.robots && !robotsAllow(input.robots, 'googlebot', url.pathname)) say('found', 'serious', 'robots.txt keeps Google from reading this page.', 'Allow this path in robots.txt if it should be found.');
  const canonical = link('canonical');
  if (canonical.length > 1) say('found', 'serious', 'The page names more than one main address (canonical).', 'Keep one.');
  else if (canonical[0]) { try { const to = new URL(canonical[0].has.href ?? '', url); if (to.host.replace(/^www\./, '') !== url.host.replace(/^www\./, '')) say('found', 'serious', `The page says its main address is on another site, ${to.host}.`, 'Point canonical to this site unless the page is a copy.'); else if (url.pathname !== '/' && to.pathname === '/') say('found', 'serious', 'The page says its main address is the home page, so it will not be listed itself.', 'Point canonical to this page.'); } catch { say('found', 'better', 'The main address (canonical) cannot be read.', 'Write a full https address.'); } }
  const headings = tags.filter((tag) => /^h[1-6]$/.test(tag.name)).map((tag) => ({ level: Number(tag.name[1]), text: plain(inner(tag)) }));
  if (!headings.some((heading) => heading.level === 1)) say('found', 'better', 'There is no main heading (h1).', 'Put what the page is about in one <h1>.');
  const jump = headings.find((heading, index) => index > 0 && heading.level > headings[index - 1]!.level + 1);
  if (jump) say('reading', 'better', `The headings skip a level at “${jump.text.slice(0, 60)}”.`, 'Go down one level at a time.');
  const vague = all('a').filter((tag) => /^(?:click here|here|read more|more|learn more|link|this|यहाँ क्लिक करें|mehr|hier|aquí|leer más|ici|en savoir plus|اضغط هنا|المزيد)$/iu.test(plain(inner(tag)))).length;
  if (vague) say('found', 'better', `${vague} links say only “here”, “read more” or the like.`, 'Name what the link opens.');
  const dead = all('a').filter((tag) => /^javascript:/i.test(tag.has.href ?? '') || (tag.has.href === undefined && tag.has.onclick !== undefined)).length;
  if (dead) say('found', 'better', `${dead} links work only through a script, so search engines cannot follow them.`, 'Give each a real address in href.');
  const kinds: string[] = [];
  let broken = 0;
  for (const tag of all('script')) if (/^application\/ld\+json$/i.test(tag.has.type ?? '')) try { const read = (value: unknown): void => { if (Array.isArray(value)) value.slice(0, 50).forEach(read); else if (value && typeof value === 'object') { const one = value as Record<string, unknown>; if (one['@type']) kinds.push(String(one['@type'])); if (one['@graph']) read(one['@graph']); } }; read(JSON.parse(html.slice(tag.end, small.indexOf('</script', tag.end)))); } catch { broken += 1; }
  if (broken) say('found', 'serious', 'Structured data (JSON-LD) on the page is not valid JSON, so search engines ignore it.', 'Correct it.');
  else if (!kinds.length) say('found', 'better', 'There is no structured data.', 'Describe what the page is (Organization, Product, Article, FAQPage, LocalBusiness …) in JSON-LD, using only facts shown on the page.');
  for (const tag of link('alternate')) if (tag.has.hreflang && !/^(?:x-default|[a-z]{2,3}(?:-[a-z]{4})?(?:-(?:[a-z]{2}|\d{3}))?)$/i.test(tag.has.hreflang)) { say('found', 'better', `“${tag.has.hreflang}” is not a language code (hreflang).`, 'Write codes such as en, ur or pt-BR.'); break; }
  if (input.sitemap === false) say('found', 'better', 'No sitemap was found at /sitemap.xml or in robots.txt.', 'Publish one and name it in robots.txt.');
  // Read by everyone.
  const lang = all('html')[0]?.has.lang;
  if (!lang) say('reading', 'serious', 'The page does not say its language, so screen readers may use the wrong voice.', 'Write it on the first tag, such as <html lang="en">.');
  const viewport = meta('viewport');
  if (!viewport) say('reading', 'serious', 'There is no viewport tag, so phones show the page shrunk.', 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.');
  else if (/user-scalable\s*=\s*(?:no|0)|maximum-scale\s*=\s*[01](?:\.\d+)?(?:\D|$)/i.test(viewport)) say('reading', 'serious', 'The page stops people from zooming in.', 'Remove user-scalable=no and maximum-scale.');
  const pictures = all('img'), silent = pictures.filter((tag) => tag.has.alt === undefined && tag.has.role !== 'presentation' && tag.has['aria-hidden'] !== 'true');
  if (silent.length) say('reading', 'serious', `${silent.length} of ${pictures.length} pictures have no description (alt).`, 'Say what each shows; write alt="" for a pure decoration.');
  const labels = new Set(all('label').map((tag) => tag.has.for).filter(Boolean)), inLabel = (tag: Tag) => { const before = small.slice(Math.max(0, tag.at - 5_000), tag.at), open = before.lastIndexOf('<label'); return open >= 0 && open > before.lastIndexOf('</label'); };
  const nameless = tags.filter((tag) => (tag.name === 'select' || tag.name === 'textarea' || (tag.name === 'input' && !/^(?:hidden|submit|button|reset|image)$/i.test(tag.has.type ?? ''))) && !tag.has['aria-label'] && !tag.has['aria-labelledby'] && !tag.has.title && !labels.has(tag.has.id ?? '\u0000') && !inLabel(tag));
  if (nameless.length) say('reading', 'serious', `${nameless.length} form fields have no label.`, 'Join a <label for="…"> to each field; a placeholder disappears while typing.');
  const empty = tags.filter((tag) => (tag.name === 'button' || (tag.name === 'a' && tag.has.href !== undefined)) && !tag.has['aria-label'] && !tag.has['aria-labelledby'] && !tag.has.title).filter((tag) => { const body = inner(tag); return !plain(body) && !/<img\b[^>]*\salt\s*=\s*["'][^"']+|<title\b|aria-label\s*=/i.test(body); }).length;
  if (empty) say('reading', 'serious', `${empty} buttons or links have no name, so a screen reader says only “button” or “link”.`, 'Add text or an aria-label.');
  // Quick to open.
  const head = all('body')[0]?.at ?? html.length, blocking = all('script').filter((tag) => tag.at < head && tag.has.src && tag.has.async === undefined && tag.has.defer === undefined && !/module/i.test(tag.has.type ?? '')).length;
  if (blocking) say('speed', 'serious', `${blocking} scripts in the head hold the page back until they have loaded.`, 'Add defer, or async where the order does not matter.');
  const noSize = pictures.filter((tag) => !(tag.has.width && tag.has.height) && !/aspect-ratio|height/i.test(tag.has.style ?? '')).length;
  if (noSize) say('speed', 'better', `${noSize} pictures have no width and height, so the page can jump while it loads.`, 'Write both on each <img>.');
  if (pictures.length > 6 && !pictures.some((tag) => tag.has.loading === 'lazy')) say('speed', 'better', `All ${pictures.length} pictures load at once.`, 'Add loading="lazy" to those further down, but not to the first large one.');
  if (pictures[0]?.has.loading === 'lazy') say('speed', 'better', 'The first picture waits to load, though it is probably the largest thing seen.', 'Remove loading="lazy" from it and add fetchpriority="high".');
  // The same library twice, from two addresses or in two versions.
  const loaded = new Map<string, Set<string>>();
  for (const tag of all('script')) if (tag.has.src) {
    const file = tag.has.src.split(/[?#]/)[0]!.split('/').pop()!.toLowerCase(), name = file.replace(/\.m?js$/, '').replace(/[.-](?:min|slim|umd|esm|production|development|bundle)(?=$|[.-])/g, '').replace(/[.@-]v?\d+(?:\.\d+)*$/, '');
    if (name.length > 2 && !/^(?:index|main|app|bundle|script|chunk|vendor|client|runtime|loader|sdk|api|analytics|widget)$/.test(name)) (loaded.get(name) ?? loaded.set(name, new Set()).get(name)!).add(tag.has.src);
  }
  const twice = [...loaded].filter(([, sources]) => sources.size > 1).map(([name]) => name);
  if (twice.length) say('speed', 'better', `The same library seems to be loaded more than once: ${twice.slice(0, 5).join(', ')}.`, 'Keep one version and load it once.');
  // Style rules for classes and ids the page does not have. Only judged when no script could add them later.
  if (!all('script').some((tag) => !/ld\+json/i.test(tag.has.type ?? ''))) {
    const styles = all('style').map((tag) => { const close = small.indexOf('</style', tag.end); return close < 0 ? '' : html.slice(tag.end, close); }).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
    const used = new Set(tags.flatMap((tag) => [...(tag.has.class ?? '').split(/\s+/).map((one) => `.${one}`), `#${tag.has.id ?? ''}`]));
    let unused = 0, rules = 0;
    for (const found of styles.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
      const names = found[1]!.split(',').map((one) => one.replace(/\[[^\]]*\]|::?[\w-]+\([^)]*\)|::?[\w-]+/g, '').match(/[.#][A-Za-z_][\w-]*/g) ?? []);
      rules += 1;
      if (names.every((list) => list.some((name) => !used.has(name)))) unused += 1;
    }
    if (unused >= 10 && unused > rules / 3) say('speed', 'better', `${unused} of ${rules} style rules match nothing on this page.`, 'Remove them, or keep shared styles in a file that is cached.');
  }
  const size = input.bytes ?? Buffer.byteLength(html);
  if (size > 500_000) say('speed', 'better', `The page itself is ${Math.round(size / 1024).toLocaleString('en-US')} KB before pictures and scripts.`, 'Move data and inline pictures out of the HTML.');
  // Shared and safe.
  const missing = ['og:title', 'og:description', 'og:image'].filter((name) => !meta(name));
  if (missing.length) say('sharing', 'better', `A shared link has no ${missing.map((name) => name.slice(3)).join(', ')} of its own.`, `Add ${missing.join(', ')}.`);
  const mixed = tags.filter((tag) => /^http:\/\//i.test((tag.name === 'link' && !/stylesheet|icon/i.test(tag.has.rel ?? '') ? '' : tag.has.src ?? (tag.name === 'link' ? tag.has.href : tag.name === 'form' ? tag.has.action : '')) ?? '')).length;
  if (mixed) say('safety', 'serious', `${mixed} files or forms use http, which browsers block or warn about.`, 'Use https addresses.');
  const text = plain(withoutHidden(html, tags, small));
  // Used by AI agents.
  if (text.length < 200 && all('script').some((tag) => tag.has.src || !tag.has.type || /javascript|module/i.test(tag.has.type))) say('agents', 'serious', 'Without running scripts the page has almost no text, so AI assistants and some search engines see nothing.', 'Send the main text from the server.');
  const bots = ['GPTBot', 'OAI-SearchBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended'], shut = input.robots ? bots.filter((bot) => !robotsAllow(input.robots!, bot, url.pathname)) : [];
  if (shut.length) say('agents', 'better', `robots.txt keeps out these AI readers: ${shut.join(', ')}.`, 'Leave it so if that is wanted; otherwise the page is not quoted in their answers.');
  if (input.llms === null) say('agents', 'better', 'There is no /llms.txt.', 'Optional: a short text file that tells AI assistants what the site is and which pages matter. Few of them read it yet.');
  else if (input.llms && !/^#\s+\S/m.test(input.llms)) say('agents', 'better', '/llms.txt has no heading.', 'Begin with “# Name of the site”, then a summary and links.');
  // Forms that say what they do, for agents that fill them in (WebMCP, still new).
  const forms = all('form').filter((tag) => (tag.has.role ?? '') !== 'search'), told = forms.filter((tag) => tag.has.toolname), half = told.filter((tag) => !tag.has.tooldescription);
  if (half.length) say('agents', 'better', `${half.length} forms name themselves for AI agents (toolname) but do not say what they do.`, 'Add tooldescription in one plain sentence.');
  else if (forms.length && !told.length) say('agents', 'better', `${forms.length} forms do not say to AI agents what they do.`, 'Optional and still new: add toolname and tooldescription to a form an assistant may fill in, never to one that pays or deletes without asking.');
  const own = tags.filter((tag) => tag.name === 'input' && /^(?:email|tel|password)$/i.test(tag.has.type ?? '') && !tag.has.autocomplete).length;
  if (own) say('reading', 'better', `${own} fields for an e-mail, phone or password do not say so (autocomplete), so browsers cannot fill them in.`, 'Add autocomplete, such as email, tel, current-password or new-password.');
  if (tags.some((tag) => tag.name === 'input' && /return\s+false|preventDefault/.test(tag.has.onpaste ?? ''))) say('safety', 'serious', 'A field refuses pasted text, which keeps people from using a password manager.', 'Allow pasting.');
  const order = { serious: 0, better: 1 };
  return {
    url: input.url, title, description, language: lang ?? null, words: text ? text.split(' ').length : 0, headings: headings.slice(0, 30), structured: [...new Set(kinds)], counts: { pictures: pictures.length, links: all('a').length, scripts: all('script').length, forms: all('form').length },
    serious: findings.filter((one) => one.level === 'serious').length, findings: findings.sort((a, b) => order[a.level] - order[b.level]),
    notChecked: ['loading time and how it feels to use (nothing was run)', 'colours and layout', 'what scripts add later', 'response headers and cookies', ...(input.robots === undefined ? ['robots.txt'] : []), 'other pages of the site'],
  };
}
