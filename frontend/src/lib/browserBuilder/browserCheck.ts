/**
 * Runs a built site in the reader's browser, in the sealed check frame, and turns what happened into the loop's
 * result. Only what was really tried is listed as checked.
 */
import { sqlBranch, sqlBranchDocument } from './sqlBranch';
import { CHECK_SANDBOX, previewCheckOf, readPreviewCheckReport, type PreviewCheckReport } from '@/lib/previewCheck';
import { RUN_FRAME } from '@/lib/runPreview';
import { needsEngineFrame } from '@/lib/isolatedPreview';
import { modelAnswerer } from '@/lib/models/previewBridge';
import { PLACES, markInline, sourceMark } from './places';
import { showTest } from './testStage';
import { withMemoryStorage } from '@/lib/isolatedPreview';
import type { BuildFiles, CheckResult } from './loop';
import { CHECKS_FILE, checksDocument, programDocument, projectKind, syntaxDocument, syntaxFiles, triedFor } from './programs';

const SILENCE_MS = 20_000;
const NOT_TRIED = ['Outside services, sign-in and saved data on a server'];
const BLANK_CANVAS = 'A canvas on the page draws nothing at all. Make it draw what it is there for, or remove it.';

/** The pages of a site, the home page first. */
export function sitePages(files: BuildFiles): string[] {
  const names = Object.keys(files).filter((name) => /\.html?$/i.test(name) && !/test/i.test(name)).sort();
  return files['index.html'] === undefined ? names : ['index.html', ...names.filter((name) => name !== 'index.html')];
}

/** The project file an address on a page points to; outside addresses and places within the page are not files. */
export function localName(address: string, from: string): string | undefined {
  if (!address || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\?)/i.test(address)) return;
  try { return decodeURIComponent(new URL(address, 'http://site/' + from).pathname.slice(1)) || 'index.html'; } catch { return; }
}

const attribute = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)?.slice(1).find((value) => value !== undefined) ?? '';
const inline = (code: string, module: boolean, mark = '') => `<script${module ? ' type="module"' : ''}>\n${code.replace(/<\/script/gi, '<\\/script')}${mark}\n</script>`;

/** A file written as a JavaScript module: run as a plain script, its first `import` or `export` ends the whole page. */
const MODULE_CODE = /^[ \t]*(?:export\s+(?:default\b|const\b|let\b|var\b|function\b|class\b|async\b|\{|\*)|import\s*(?:[\w*{][^'"\n;]*?\bfrom\s*)?['"])/m;
/** `from './x.js'`, `import './x.js'` and `import('./x.js')`, with the quoted address. */
const IMPORTED = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{0,2}\/[^'"\n]+)\2/g;

/** The project's own files a piece of code imports. */
const importsOf = (code: string, from: string, files: BuildFiles) => [...code.matchAll(IMPORTED)].map((match) => localName(match[3]!, from)).filter((file): file is string => file !== undefined && files[file] !== undefined && /\.m?js$/i.test(file));
const pointedAtModules = (code: string, from: string, modules: ReadonlySet<string>) => code.replace(IMPORTED, (all, lead: string, quote: string, address: string) => {
  const file = localName(address, from);
  return file && modules.has(file) ? `${lead}${quote}@xroga/${file}${quote}` : all;
});

/** Which of the project's scripts have to be loaded as modules: those written as one, and everything those import. */
function moduleFiles(files: BuildFiles, page: string, name: string): Set<string> {
  const scripts = Object.keys(files).filter((file) => /\.m?js$/i.test(file) && !/\.config\.|\.test\./i.test(file));
  const linked = [...page.matchAll(/<script\b[^>]*>/gi)].filter(([tag]) => /\stype\s*=\s*["']?module/i.test(tag)).map(([tag]) => localName(attribute(tag, 'src'), name));
  const inlineImports = [...page.matchAll(/<script\b[^>]*type\s*=\s*["']?module[^>]*>([\s\S]*?)<\/script>/gi)].flatMap((match) => importsOf(match[1]!, name, files));
  const wanted = [...scripts.filter((file) => MODULE_CODE.test(files[file]!)), ...inlineImports, ...linked.filter((file): file is string => file !== undefined && files[file] !== undefined && importsOf(files[file]!, file, files).length > 0)];
  const found = new Set<string>();
  while (wanted.length) {
    const file = wanted.pop()!;
    if (found.has(file)) continue;
    found.add(file);
    wanted.push(...importsOf(files[file]!, file, files));
  }
  return found;
}

/**
 * The frame has no server, so `./zoo.js` cannot be fetched. Each module is given an address made in the page itself and
 * an import map says which is which, so a project of many module files runs as it was written.
 */
function moduleMap(files: BuildFiles, modules: ReadonlySet<string>, own: Record<string, string>, mark: (file: string) => string): string {
  const code = JSON.stringify(Object.fromEntries([...modules].sort().map((file) => [`@xroga/${file}`, pointedAtModules(files[file]!, file, modules) + mark(file)]))).replace(/</g, '\\u003c');
  return `<script data-xroga-modules>(function(){var code=${code},imports=${JSON.stringify(own).replace(/</g, '\\u003c')};`
    + `for(var name in code)imports[name]=URL.createObjectURL(new Blob([code[name]],{type:'text/javascript'}));`
    + `document.write('<script type="importmap">'+JSON.stringify({imports:imports})+'<\\/script>')})()</script>`;
}

/**
 * One page as it was written, so its head, its body's attributes and its direction stay, with the project's own
 * stylesheets and scripts put where the page links them. The sealed frame has no server to fetch them from.
 * `traced` names every script after its file, so an error can say where it happened; a page to download is left without.
 */
/** A picture the build wrote, as an address the page can load without a server. */
const pictureAddress = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg).replace(/['()]/g, (mark) => `%${mark.charCodeAt(0).toString(16)}`)}`;

/**
 * A preview is one page with no server behind it, so a picture file the build wrote would not load there, though it
 * does once published. Where the page names the file, its contents take its place; where code puts the name together
 * while running, the picture is given the contents when the name fails to load.
 */
function withPictures(page: string, files: BuildFiles): string {
  const pictures = Object.keys(files).filter((file) => /\.svg$/i.test(file));
  if (!pictures.length) return page;
  let shown = page;
  for (const file of pictures) {
    const named = new RegExp(`(["'\`(])(?:\\.{0,2}/)*${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=["'\`)])`, 'g');
    shown = shown.replace(named, (_all, open: string) => open + pictureAddress(files[file]!));
  }
  if (!/\.svg/i.test(shown.replace(/data:image\/svg\+xml[^"'\`)]*/g, ''))) return shown;
  const all = JSON.stringify(Object.fromEntries(pictures.map((file) => [file, pictureAddress(files[file]!)]))).replace(/</g, '\\u003c');
  const late = `<script>(function(){var all=${all};window.addEventListener('error',function(e){var t=e.target;if(!t||t.tagName!=='IMG')return;var found=all[(t.getAttribute('src')||'').replace(/^(\\.{0,2}\\/)+/,'')];if(found){e.stopImmediatePropagation();t.src=found}},true)})()</script>`;
  return shown.replace(/<head(?:\s[^>]*)?>/i, (tag) => tag + late);
}

export function sitePage(files: BuildFiles, name: string | undefined = sitePages(files)[0], traced = false): string | undefined {
  const source = name === undefined ? undefined : files[name];
  if (name === undefined || source === undefined) return;
  const used = new Set<string>();
  const late: string[] = [], placed = new Set<string>();
  const mark = (file: string) => (traced ? sourceMark(file) : '');
  const modules = moduleFiles(files, source, name);
  let page = (traced ? markInline(source, name) : source).replace(/<link\b[^>]*>/gi, (tag) => {
    const file = /\srel\s*=\s*["']?stylesheet/i.test(tag) ? localName(attribute(tag, 'href'), name) : undefined;
    if (!file || !/\.css$/i.test(file)) return tag;
    used.add(file);
    return files[file] === undefined ? '' : `<style>\n${files[file]}\n</style>`;
  }).replace(/<script\b[^>]*>\s*<\/script>/gi, (tag) => {
    const file = localName(attribute(tag, 'src'), name);
    if (!file) return tag;
    used.add(file);
    if (files[file] === undefined) return '';
    if (modules.has(file)) return `<script type="module">import '@xroga/${file}';</script>`;
    const isModule = /\stype\s*=\s*["']?module/i.test(tag);
    const script = inline(files[file]!, isModule, mark(file));
    // A deferred script runs once the page is there; an inline one would not wait, so it is moved to the end.
    if (!isModule && !/\sdefer\b/i.test(tag)) return script;
    late.push(script);
    return '';
  });
  if (!/<head[\s>]/i.test(page)) page = /<html[^>]*>/i.test(page) ? page.replace(/<html[^>]*>/i, (tag) => `${tag}<head></head>`)
    : `<!DOCTYPE html>\n<html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>${/<body[\s>]/i.test(page) ? page : `<body>\n${page}\n</body>`}</html>`;
  if (!/<body[\s>]/i.test(page)) page = page.replace(/<\/head>/i, () => '</head><body>') + '</body>';
  // A site with one page also gets the files that page forgot to link.
  const forgotten = sitePages(files).length > 1 ? [] : Object.keys(files).sort().filter((file) => !used.has(file) && !modules.has(file) && !/\.config\.|\.test\.|^vendor\//i.test(file));
  const styles = forgotten.filter((file) => /\.css$/i.test(file)).map((file) => `<style>\n${files[file]}\n</style>`).join('\n');
  late.push(...forgotten.filter((file) => /\.js$/i.test(file)).map((file) => inline(files[file]!, false, mark(file))));
  if (styles) page = page.replace(/<\/head>/i, () => `${styles}</head>`);
  if (traced) page = page.replace(/<head(?:\s[^>]*)?>/i, (tag) => tag + PLACES);
  if (modules.size) {
    // The page's own map is folded into ours, which has to come before the first module.
    let own: Record<string, string> = {};
    page = page.replace(/<script\b[^>]*type\s*=\s*["']?importmap["']?[^>]*>([\s\S]*?)<\/script>/gi, (tag, body: string) => {
      try { own = { ...own, ...(JSON.parse(body) as { imports?: Record<string, string> }).imports }; return ''; } catch { return tag; }
    }).replace(/(<script\b[^>]*type\s*=\s*["']?module[^>]*>)([\s\S]*?)(<\/script>)/gi, (_all, open: string, body: string, close: string) => open + pointedAtModules(body, name, modules) + close);
    // Left out of `late` so a page with no script of its own still starts: a module nothing links is the way in.
    const imported = new Set([...modules].flatMap((file) => importsOf(files[file]!, file, files)));
    const unlinked = [...modules].filter((file) => !used.has(file) && !imported.has(file) && !page.includes(`@xroga/${file}`));
    late.push(...unlinked.sort().map((file) => `<script type="module">import '@xroga/${file}';</script>`));
    const map = moduleMap(files, modules, own, mark);
    page = page.replace(/<head(?:\s[^>]*)?>/i, (tag) => tag + map);
  }
  if (!late.length) return withPictures(page, files);
  const end = page.toLowerCase().lastIndexOf('</body>');
  return withPictures(end < 0 ? page + late.join('\n') : page.slice(0, end) + late.join('\n') + page.slice(end), files);
}

/** Files a page points to inside the project but that were never written: the run alone does not show these. */
export function missingFiles(files: BuildFiles): string[] {
  const have = new Set(Object.keys(files));
  const missing = new Set<string>();
  for (const [page, body] of Object.entries(files)) {
    if (!/\.html?$/i.test(page)) continue;
    const markup = body.replace(/<!--[\s\S]*?-->/g, '').replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, '$1');
    for (const [, address] of markup.matchAll(/<(?:link|script|img|source|a)\b[^>]*?\s(?:href|src)\s*=\s*["']([^"']*)["']/gi)) {
      if (!address || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\?)/i.test(address)) continue;
      const name = address.split(/[?#]/)[0]!.replace(/^(?:\.?\/)+/, '');
      if (/\.(?:css|m?js|html?|png|jpe?g|gif|webp|svg|ico|mp4|webm|mp3)$/i.test(name) && !have.has(name)) missing.add(name);
    }
  }
  return [...missing].map((name) => `The page points to “${name}”, which was never written. Write it, or remove the reference.`);
}

/**
 * Faults that running a page does not show, read from the markup alone (the checks Lighthouse, Apache-2.0, makes, written here).
 * `failures` break the page for a reader and are repaired; `notes` are said to the person and cost no repair.
 */
export function pageFaults(files: BuildFiles): { failures: string[]; notes: string[] } {
  const failures: string[] = [];
  const notes: string[] = [];
  const pages = sitePages(files);
  const code = Object.entries(files).filter(([name]) => /\.[cm]?[jt]sx?$/i.test(name) && name !== CHECKS_FILE).map(([, body]) => body).join('\n');
  for (const name of pages) {
    const markup = files[name]!.replace(/<!--[\s\S]*?-->/g, '').replace(/(<(script|style|template)\b[^>]*>)[\s\S]*?<\/\2>/gi, '$1');
    const on = pages.length > 1 ? `${name}: ` : '';
    if (/<head[\s>]/i.test(markup) && !/<meta\b[^>]*name\s*=\s*["']?viewport/i.test(markup)) failures.push(`${on}There is no viewport tag, so a phone shows the page shrunk. Add <meta name="viewport" content="width=device-width, initial-scale=1">.`);
    const ids = [...markup.matchAll(/<[a-z][^>]*?\sid\s*=\s*["']([^"'{}$]+)["']/gi)].map((match) => match[1]!);
    const twice = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))];
    if (twice.length) failures.push(`${on}The id ${twice.slice(0, 5).map((id) => `“${id}”`).join(', ')} is used more than once, so scripts and links reach only the first. Give each element its own id.`);
    // A part that a script makes later is not missing: its name is then somewhere in the code.
    const nowhere = [...new Set([...markup.matchAll(/<a\b[^>]*?\shref\s*=\s*["']#([^"'?/!{}$]+)["']/gi)].map((match) => match[1]!))]
      .filter((id) => id !== 'top' && !ids.includes(id) && !new RegExp(`\\sname\\s*=\\s*["']${id.replace(/[^\w-]/g, '')}["']`, 'i').test(markup) && !code.includes(id));
    if (nowhere.length) failures.push(`${on}Links point to ${nowhere.slice(0, 5).map((id) => `“#${id}”`).join(', ')}, and no part of the page has that id, so pressing them does nothing.`);
    const bare = (markup.match(/<img\b[^>]*>/gi) ?? []).filter((tag) => !/\salt\s*=/i.test(tag)).length;
    if (bare) notes.push(`${on}${bare} ${bare === 1 ? 'picture has' : 'pictures have'} no description (alt) for screen readers`);
  }
  return { failures, notes };
}

export function checkFromReport(report: PreviewCheckReport | undefined): CheckResult {
  if (!report) return { failures: ['The page stopped answering while it was being tried.'], checked: [], unchecked: NOT_TRIED };
  // A canvas whose answer to a key or a pointer cannot be read is still watched for whether it draws.
  const unread = !report.responded && report.canvas === true;
  const blank = unread && report.drawn === false;
  return {
    ...(blank ? { improve: [BLANK_CANVAS] } : {}),
    failures: [
      ...report.loadErrors.map((error) => `While the page opened: ${error}`),
      ...report.failed.map((item) => `Using “${item.name}” raised: ${item.error}`),
      ...report.quiet.map((name) => `Nothing happens when “${name}” is used. Make it do what its label says, or remove it.`),
    ],
    checked: ['Opened the page', ...(report.pressed > 0 ? [`Tried ${report.pressed} ${report.pressed === 1 ? 'control' : 'controls'}`] : []), ...(report.responded ? ['Used the keyboard and the pointer on the screen, and it responded'] : []), ...(unread && report.drawn ? ['Watched the drawing on the canvas while it was used: it draws and raised no errors'] : [])],
    unchecked: [...(blank ? [BLANK_CANVAS] : []), ...(unread && report.drawn === undefined ? ['Used the keyboard and the pointer on the screen, but a drawing on a canvas cannot be read, so its response was not seen'] : []), ...NOT_TRIED],
  };
}

/**
 * Gives up only after this much time with the tab in view and nothing heard. A browser slows a hidden tab's timers to as
 * little as one a minute, so a plain time limit ended a test that was only waiting its turn, and the build was then
 * finished without ever having been seen to run. `most` also ends a test that keeps reporting and never finishes: a
 * check left waiting for something that never comes held a small app at "Testing" for over an hour (2026-12-30).
 */
export function patience(view: Window, page: Document, ms: number, gaveUp: () => void, most = Infinity): { heard: () => void; stop: () => void } {
  let waited = 0, total = 0, timer = 0;
  const tick = () => {
    if (page.visibilityState !== 'hidden') { waited += 1_000; total += 1_000; }
    if (waited >= ms || total >= most) gaveUp(); else timer = view.setTimeout(tick, 1_000);
  };
  timer = view.setTimeout(tick, 1_000);
  return { heard: () => { waited = 0; }, stop: () => view.clearTimeout(timer) };
}

/** A first run downloads the runtime, so it is given longer than a plain page. */
const PROGRAM_MS = 90_000;
/** A page is already loaded and each of its checks reports in and is over within seconds, so silence means it hung. */
const PAGE_CHECKS_MS = 15_000;
/** Twelve checks of five seconds and a first download of a runtime fit well inside this. */
const WHOLE_TEST_MS = 240_000;

/** Runs a document that reports for itself, in a sealed frame: a program in the run frame, or a page's own checks. */
async function runSealed(files: BuildFiles, document: string, nonce: string, runFrame: boolean, signal: AbortSignal | undefined, page: Document, tried = triedFor(files), silence = PROGRAM_MS, wide = 0): Promise<CheckResult> {
  const frame = page.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  const view = page.defaultView!;
  const hide = showTest(frame, wide || 390, wide ? Math.round(wide * 0.625) : 780, view);
  const notRun: CheckResult = { failures: [], checked: [], unchecked: ['The runtime could not be loaded, so it was not run. Check the connection and try again.'] };
  let clock: ReturnType<typeof patience> | undefined;
  let heard: (event: MessageEvent) => void = () => {};
  // The test sees the same downloaded models the person will.
  const models = modelAnswerer();
  let stop = () => {};
  try {
    return await new Promise<CheckResult>((resolve, reject) => {
      heard = (event) => {
        if (event.source === frame.contentWindow) void models(event);
        if (event.source !== frame.contentWindow || event.data?.xrogaProgram !== nonce) return;
        if (event.data.beat) return void clock?.heard();
        const problems = Array.isArray(event.data.problems) ? event.data.problems.filter((item: unknown): item is string => typeof item === 'string').slice(0, 12) : [];
        const shot = typeof event.data.shot === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(event.data.shot) && event.data.shot.length < (wide ? 4_000_000 : 900_000) ? event.data.shot : undefined;
        const notes: string[] = Array.isArray(event.data.notes) ? event.data.notes.filter((item: unknown): item is string => typeof item === 'string').slice(0, 5).map((item: string) => item.slice(0, 300)) : [];
        // A note saying the page could not be read is not a fault of the page; the others are.
        const improve = notes.filter((item) => !/could not be checked/.test(item));
        const frameMs = typeof event.data.pace === 'number' && event.data.pace > 0 && event.data.pace < 60_000 ? event.data.pace : undefined;
        resolve(!event.data.engine ? notRun : { failures: problems, ...tried, unchecked: [...notes, ...tried.unchecked], ...(improve.length ? { improve } : {}), ...(shot ? { picture: shot } : {}), ...(frameMs ? { frameMs } : {}) });
      };
      stop = () => reject(new Error('Cancelled'));
      if (signal?.aborted) return stop();
      signal?.addEventListener('abort', stop, { once: true });
      view.addEventListener('message', heard);
      clock = patience(view, page, silence, () => resolve({ failures: [], checked: [], unchecked: ['It stopped responding during the test, so the result was not seen.'] }), WHOLE_TEST_MS);
      if (runFrame) {
        frame.addEventListener('load', () => frame.contentWindow?.postMessage({ xrogaRun: document }, '*'), { once: true });
        frame.src = RUN_FRAME;
      } else frame.srcdoc = document;
      page.body.appendChild(frame);
    });
  } finally {
    clock?.stop();
    view.removeEventListener('message', heard);
    signal?.removeEventListener('abort', stop);
    hide();
    frame.remove();
  }
}

export const NOT_RUN = 'This project has its own build or run step, which can’t run in the browser yet, so it was not run.';

/** For a project that cannot be run here: a mistake in the syntax is still found and repaired. */
export async function checkSyntax(files: BuildFiles, signal?: AbortSignal, page: Document = document): Promise<CheckResult> {
  const readable = syntaxFiles(files);
  const count = Object.keys(readable).length;
  if (!count) return { failures: [], checked: [], unchecked: [NOT_RUN] };
  const nonce = Math.random().toString(36).slice(2);
  const tried = { checked: [`Checked the syntax of ${count} ${count === 1 ? 'file' : 'files'}`], unchecked: [NOT_RUN] };
  const found = await runSealed(readable, syntaxDocument(readable, nonce), nonce, true, signal, page, tried);
  return found.checked.length ? found : { ...found, unchecked: [NOT_RUN, ...found.unchecked] };
}

/** What the database engine said about exactly these files. A repair of the page does not run the same SQL again. */
const triedDatabases = new Map<string, CheckResult>();

/** The build's database changes, tried on a throwaway copy first. */
export async function checkDatabase(files: BuildFiles, base: BuildFiles = {}, signal?: AbortSignal, page: Document = document): Promise<CheckResult | undefined> {
  const plan = sqlBranch(files, base);
  if (!plan) return;
  const nonce = Math.random().toString(36).slice(2);
  const count = plan.after.length;
  const tried = { checked: [`Ran ${count} database ${count === 1 ? 'file' : 'files'} on a throwaway ${plan.engine === 'postgres' ? 'Postgres' : 'SQLite'} database`], unchecked: [] };
  const same = JSON.stringify(plan);
  const held = triedDatabases.get(same);
  if (held) return { failures: [...held.failures], checked: [...held.checked], unchecked: [...held.unchecked] };
  const result = await runSealed(files, sqlBranchDocument(plan, nonce), nonce, true, signal, page, tried);
  // Only a real result is held: a run that could not start, or gave no answer, is tried again.
  if (result.checked.length) {
    triedDatabases.set(same, { failures: [...result.failures], checked: [...result.checked], unchecked: [...result.unchecked] });
    if (triedDatabases.size > 20) triedDatabases.delete(triedDatabases.keys().next().value!);
  }
  return result;
}

/** Code that reaches a server, signs people in or saves their data somewhere else. */
const NEEDS_SERVER = /fetch\(\s*["'`]\/(?!\/)|supabase|firebase|WebSocket|XMLHttpRequest|<form[^>]*\baction=|type=["']password|method\s*:\s*["'`](?:post|put|patch|delete)|\b(?:sign|log)[ -]?in\b/i;

/** What a check could not try is listed only where the project has such a thing: nothing else is left "not checked". */
export function leftToTry(unchecked: readonly string[], files: BuildFiles): string[] {
  const own = Object.entries(files).filter(([name]) => !/(^|\/)xroga-/.test(name));
  const text = own.map(([, body]) => body).join('\n');
  return unchecked.filter((item) => (/^Outside services, sign-in/.test(item) ? NEEDS_SERVER.test(text)
    : item === 'Types were not checked' ? own.some(([name]) => /\.tsx?$/.test(name))
      : item === 'Its forms were not filled in' ? /<(?:form|input|textarea|select)\b/i.test(text) : true));
}

export async function checkInBrowser(files: BuildFiles, signal?: AbortSignal, page: Document = document): Promise<CheckResult> {
  const result = await tryIt(files, signal, page);
  return { ...result, unchecked: leftToTry(result.unchecked, files) };
}

async function tryIt(files: BuildFiles, signal: AbortSignal | undefined, page: Document): Promise<CheckResult> {
  const kind = projectKind(files);
  // One program in another language is run when the reader opens Preview; its output is theirs to judge.
  if (kind === 'program') return { failures: [], checked: [], unchecked: ['It was not run automatically: open Preview to run it'] };
  if (kind === 'react' || kind === 'python' || kind === 'server') {
    const nonce = Math.random().toString(36).slice(2);
    return runSealed(files, programDocument(files, nonce)!, nonce, true, signal, page);
  }
  // A server, command-line or other project has no page to open; asking for one would never end.
  if (kind === 'other' && !sitePage(files) && (files['package.json'] !== undefined || !Object.keys(files).some((name) => /\.(?:css|js)$/i.test(name)))) return checkSyntax(files, signal, page);
  const faults = pageFaults(files);
  const run = await checkSite(files, signal, page);
  const opened = { ...run, failures: [...run.failures, ...faults.failures], unchecked: [...faults.notes, ...run.unchecked], improve: [...faults.notes, ...(run.improve ?? [])] };
  const home = sitePage(files);
  if (opened.failures.length || !home) return opened;
  // Each page that has checks of its own is opened with them; the home page is always looked at.
  const tests = files[CHECKS_FILE] ?? '';
  const checkedPages = sitePages(files).filter((name, index) => index === 0 || tests.includes(`'${name}'`) || tests.includes(`"${name}"`));
  const failures: string[] = [];
  const notes = new Set<string>(), better = new Set<string>();
  let picture: string | undefined;
  for (const name of checkedPages) {
    const runPage = () => {
      const nonce = Math.random().toString(36).slice(2);
      return runSealed(files, checksDocument(withMemoryStorage(sitePage(files, name, true)!), tests, nonce, name), nonce, needsEngineFrame(sitePage(files, name)!), signal, page, undefined, needsEngineFrame(sitePage(files, name)!) ? PROGRAM_MS : PAGE_CHECKS_MS);
    };
    let tried = await runPage();
    // A run that gave no answer is tried once more before anything is called unchecked.
    if (!tried.checked.length) tried = await runPage();
    // Checks that never reported are said to have not run, never passed over.
    if (!tried.checked.length) return { ...opened, unchecked: [...(tests ? ['The checks written for it did not finish, so they are not counted'] : []), ...opened.unchecked] };
    for (const said of tried.unchecked) if (!NOT_TRIED.includes(said) && !triedFor(files).unchecked.includes(said)) notes.add(said);
    for (const said of tried.improve ?? []) better.add(said);
    // Checks share one page, so what one leaves behind (a saved booking) can fail the next. A failed check is tried
    // again alone on a fresh page, and only what fails there too is a fault of the app.
    // The reruns are independent fresh pages, so they are run side by side.
    const real = (await Promise.all(tried.failures.map(async (failure) => {
      const only = /^The check “([\s\S]*?)” failed: /.exec(failure)?.[1];
      if (!only) return [failure];
      const again = Math.random().toString(36).slice(2);
      const alone = await runSealed(files, checksDocument(withMemoryStorage(sitePage(files, name, true)!), tests, again, name, only), again, needsEngineFrame(sitePage(files, name)!), signal, page, undefined, needsEngineFrame(sitePage(files, name)!) ? PROGRAM_MS : PAGE_CHECKS_MS);
      return alone.checked.length ? alone.failures.filter((other) => other.startsWith(`The check “${only}” failed: `)) : [failure];
    }))).flat();
    failures.push(...real.map((failure) => (checkedPages.length > 1 ? `${name}: ${failure}` : failure)));
    picture ??= tried.picture;
  }
  return { ...opened, unchecked: [...notes, ...opened.unchecked], improve: [...new Set([...better, ...opened.improve])], ...(picture ? { picture } : {}), failures: [...opened.failures, ...failures], checked: [...opened.checked, 'Checked the layout at phone width', 'Looked for missing names, pale text and controls the keyboard cannot reach', ...(tests ? ['Ran the checks written for it'] : [])] };
}

/** How a finished build looks on a computer screen, for a video or poster about it. */
export async function pictureOfBuild(files: BuildFiles, signal?: AbortSignal, page: Document = document): Promise<string | undefined> {
  return shoot(files, '', signal, page);
}

/**
 * A picture is taken once what the page asked for has arrived: a 3D model of twelve megabytes took longer than the three
 * seconds once waited, so a working car was reported missing and "repaired" again and again (seen live 2027-01-02).
 */
export const SETTLE = 'var __busy=0,__asked=window.fetch&&window.fetch.bind(window);'
  + 'if(__asked)window.fetch=function(){__busy++;var over=function(){__busy--};var got=__asked.apply(null,arguments);got.then(function(r){try{r.clone().arrayBuffer().then(over,over)}catch(e){over()}},over);return got};'
  + 'window.__settled=function(least,most){var from=Date.now(),quiet=from;return new Promise(function(done){(function look(){var now=Date.now();if(__busy>0)quiet=now;window.__beat&&__beat();'
  + 'if(now-from>=most||now-from>=least&&now-quiet>=1200)return done();setTimeout(look,200)})()})};';

/**
 * Plays a little before the picture: through the title menu, then the usual movement keys, so what is judged is the
 * running game and not its menu or loading screen. Escape and P are left out, since they pause. Only a button of the
 * page is ever pressed, never a link or a download.
 */
export const PLAY = 'var __frame=window.requestAnimationFrame.bind(window),__stopped={};'
  // Off screen the browser draws no frames for a sealed page, so a timer gives them and the game still runs.
  + 'window.requestAnimationFrame=function(cb){var done=false,id;var run=function(){if(done||__stopped[id])return;done=true;clearTimeout(id);window.__frameRun?__frameRun(cb):cb(performance.now())};id=setTimeout(run,50);__frame(run);return id};'
  + 'window.cancelAnimationFrame=function(id){__stopped[id]=1;clearTimeout(id)};'
  + 'window.__before=async function(){var wait=function(ms){return new Promise(function(done){setTimeout(function(){window.__beat&&__beat();done()},ms)})};'
  + 'var at=function(){return document.querySelector("canvas")||document.body};'
  + 'var send=function(type,key,code,n){var e=new KeyboardEvent(type,{key:key,code:code,bubbles:true,cancelable:true});Object.defineProperty(e,"keyCode",{get:function(){return n}});Object.defineProperty(e,"which",{get:function(){return n}});at().dispatchEvent(e)};'
  + 'var hold=async function(key,code,n,ms){send("keydown",key,code,n);await wait(ms);send("keyup",key,code,n)};'
  + 'var pressed=[],starter=function(){return [].filter.call(document.querySelectorAll("button,[role=button],input[type=button],input[type=submit]"),function(b){'
  + 'if(pressed.indexOf(b)>=0||b.disabled||!b.getClientRects().length||(b.closest&&b.closest("a,[download]")))return false;var look=getComputedStyle(b);if(look.visibility==="hidden"||look.pointerEvents==="none"||look.opacity==="0")return false;'
  + 'var t=String(b.textContent||b.value||"").replace(/\\s+/g," ").trim();return t.length<30&&/\\b(play|start|begin|go|sail|hunt|drive|fight|enter|race|new game)\\b/i.test(t)&&!/how|help|setting|option|download|share|full ?screen/i.test(t)})[0]};'
  + 'await (window.__settled?window.__settled(2500,20000):wait(2500));'
  // A game still loading shows its button late, and a menu is often followed by a second one.
  + 'for(var round=0;round<3;round++){var start=starter();for(var i=0;!start&&!round&&i<12;i++){await wait(500);start=starter()}if(!start)break;pressed.push(start);start.click();await wait(1200)}'
  + 'var c=document.querySelector("canvas");if(c){var r=c.getBoundingClientRect(),o={bubbles:true,clientX:r.left+r.width/2,clientY:r.top+r.height/2,button:0};["pointerdown","mousedown","pointerup","mouseup","click"].forEach(function(t){c.dispatchEvent(new(t.charAt(0)==="p"?PointerEvent:MouseEvent)(t,o))})}'
  + 'await hold("Enter","Enter",13,100);await hold(" ","Space",32,100);await wait(500);'
  + 'await hold("w","KeyW",87,900);await hold("ArrowUp","ArrowUp",38,900);await hold("d","KeyD",68,300);await hold("ArrowRight","ArrowRight",39,300);'
  + 'await hold("a","KeyA",65,300);await hold("ArrowLeft","ArrowLeft",37,300);await hold(" ","Space",32,150);await wait(1200)};';

/** After PLAY, what a player does in the thick of it, so the picture shows the fighting, shooting and abilities: the mouse
 * pressed in the view, the usual action keys, and running while doing it. */
export const ACT = 'var __played=window.__before;window.__before=async function(){await __played();'
  + 'var wait=function(ms){return new Promise(function(done){setTimeout(function(){window.__beat&&__beat();done()},ms)})};'
  + 'var at=document.querySelector("canvas")||document.body,r=at.getBoundingClientRect(),o={bubbles:true,clientX:r.left+r.width*0.55,clientY:r.top+r.height/2,button:0};'
  + 'var mouse=function(t){at.dispatchEvent(new(t.charAt(0)==="p"?PointerEvent:MouseEvent)(t,o))};'
  + 'var send=function(type,key,code,n){var e=new KeyboardEvent(type,{key:key,code:code,bubbles:true,cancelable:true});Object.defineProperty(e,"keyCode",{get:function(){return n}});Object.defineProperty(e,"which",{get:function(){return n}});at.dispatchEvent(e)};'
  + 'send("keydown","w","KeyW",87);send("keydown","Shift","ShiftLeft",16);'
  + 'var keys=[["j","KeyJ",74],["e","KeyE",69],["f","KeyF",70],["q","KeyQ",81],[" ","Space",32]];'
  + 'for(var i=0;i<keys.length;i++){mouse("pointerdown");mouse("mousedown");send("keydown",keys[i][0],keys[i][1],keys[i][2]);await wait(220);send("keyup",keys[i][0],keys[i][1],keys[i][2]);mouse("pointerup");mouse("mouseup");mouse("click");await wait(160)}'
  + 'send("keydown","j","KeyJ",74);mouse("pointerdown");mouse("mousedown");await wait(120)};';

/**
 * After PLAY, what one frame of the running game costs on this computer. The frames of this sealed page come from a timer,
 * so a rate counted here would be the timer's: each frame is timed instead, and the graphics card is made to finish it by
 * reading one dot back. A game whose loop is one function has one entry; several loops add up.
 */
export const PACE = 'var __get=HTMLCanvasElement.prototype.getContext,__cards=[],__loops=new Map(),__dot=new Uint8Array(4),__timing=false;'
  + 'HTMLCanvasElement.prototype.getContext=function(kind){var got=__get.apply(this,arguments);if(got&&/webgl/.test(kind)&&__cards.indexOf(got)<0)__cards.push(got);return got};'
  + 'var __finish=function(gl){var held=gl.getParameter(gl.FRAMEBUFFER_BINDING);if(held)gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,__dot);if(held)gl.bindFramebuffer(gl.FRAMEBUFFER,held)};'
  + 'window.__frameRun=function(cb){if(!__timing)return cb(performance.now());var from=performance.now();cb(from);__cards.forEach(__finish);var same=String(cb),took=__loops.get(same);if(!took)__loops.set(same,took=[]);took.push(performance.now()-from)};'
  + 'var __shown=window.__before;window.__before=async function(){await __shown();var wait=function(ms){return new Promise(function(done){setTimeout(function(){window.__beat&&__beat();done()},ms)})};'
  + '__timing=true;for(var i=0;i<8;i++)await wait(500);__timing=false;'
  // The middle time of each loop that kept running: one slow first frame is not how it plays.
  + 'var ms=0;__loops.forEach(function(took){if(took.length<4)return;took.sort(function(a,b){return a-b});ms+=took[took.length>>1]});window.__paceMs=Math.round(ms)};';

/** Three moments of a build on a desktop screen, one under the other: how it opens, how it is after being played, and in
 * the middle of its action, for the look-over. */
export async function lookAtGame(files: BuildFiles, signal?: AbortSignal, page: Document = document, timed?: (frameMs: number) => void): Promise<string | undefined> {
  const [opened, acting, models] = await Promise.all([
    shoot(files, 'window.__before=function(){return window.__settled(3000,20000)};window.__quality=0.8;', signal, page),
    shoot(files, PLAY + ACT + 'window.__quality=0.8;', signal, page),
    shoot(files, PLAY + SHEET + 'window.__quality=0.85;', signal, page),
  ]);
  // By itself, so the other runs of the same game do not slow the frames that are timed.
  const played = await shoot(files, PLAY + PACE + 'window.__quality=0.8;', signal, page, timed);
  const moments = [opened, played, acting, models].filter((picture): picture is string => Boolean(picture));
  const both = moments.length > 1 ? await stacked(moments, page).catch(() => undefined) : undefined;
  // The server takes no larger a picture than this.
  return [both, played, opened].find((picture) => picture && picture.length < MOST_PICTURE);
}

const MOST_PICTURE = 900_000;

/** Pictures of one width, one under the other, as one JPEG no larger than the server takes. */
async function stacked(pictures: string[], page: Document): Promise<string | undefined> {
  const images = await Promise.all(pictures.map((source) => new Promise<HTMLImageElement>((done, failed) => {
    const image = page.createElement('img');
    image.onload = () => done(image); image.onerror = () => failed(new Error('picture'));
    image.src = source;
  })));
  const canvas = page.createElement('canvas');
  canvas.width = Math.max(...images.map((image) => image.naturalWidth));
  canvas.height = images.reduce((sum, image) => sum + image.naturalHeight + 8, -8);
  const paint = canvas.getContext('2d');
  if (!paint) return;
  paint.fillStyle = '#ff00ff'; paint.fillRect(0, 0, canvas.width, canvas.height);
  images.reduce((top, image) => { paint.drawImage(image, 0, top); return top + image.naturalHeight + 8; }, 0);
  for (const quality of [0.8, 0.6, 0.45]) {
    const joined = canvas.toDataURL('image/jpeg', quality);
    if (joined.length < MOST_PICTURE) return joined;
  }
}

/** Then close views of every creature and character the kits made, when there are any; nothing otherwise. */
export const SHEET = 'var __moved=window.__before;window.__before=async function(){await __moved();if(!window.__xrogaSheet||!window.__xrogaSheet())window.__empty=1};';

async function shoot(files: BuildFiles, before: string, signal: AbortSignal | undefined, page: Document, timed?: (frameMs: number) => void): Promise<string | undefined> {
  const kind = projectKind(files), wide = 1280, nonce = Math.random().toString(36).slice(2), home = kind === 'site' ? sitePage(files) : undefined;
  const document = home ? checksDocument(withMemoryStorage(home), '', nonce) : kind === 'react' ? programDocument({ ...files, [CHECKS_FILE]: ' ' }, nonce) : undefined;
  if (!document) return;
  // The page is only looked at here: its controls are not all tried, and its own checks are not run.
  const looked = document.replace(/<head[^>]*>/i, (tag) => `${tag}<script>window.__wide=${wide};Object.defineProperty(window,'__press',{get:function(){},set:function(){}});${SETTLE}${before}</script>`);
  const seen = await runSealed(files, looked, nonce, kind === 'react' || needsEngineFrame(home!), signal, page, undefined, undefined, wide);
  if (seen.frameMs) timed?.(seen.frameMs);
  return seen.picture;
}

/** How many pages of one site are opened side by side; every page is opened, however many the site has. */
const PAGES = 6;

/** Every page is tried, a few at a time, so none is left unchecked and a large site does not open all at once. */
async function inTurns<T, R>(items: readonly T[], run: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let at = 0; at < items.length; at += PAGES) out.push(...await Promise.all(items.slice(at, at + PAGES).map(run)));
  return out;
}

/** Every page is opened and its controls tried; a problem says which page it was met on. */
async function checkSite(files: BuildFiles, signal: AbortSignal | undefined, page: Document): Promise<CheckResult> {
  const missing = missingFiles(files);
  if (missing.length) return { failures: missing, checked: ['Looked for every file the pages point to'], unchecked: NOT_TRIED };
  const pages = sitePages(files);
  if (!pages.length || files['index.html'] === undefined && !sitePage(files)) return { failures: ['There is no page to open: index.html is missing.'], checked: [], unchecked: NOT_TRIED };
  const all: PreviewCheckReport = { pressed: 0, failed: [], quiet: [], loadErrors: [], responded: false, canvas: false };
  // Desktop, further pages and the phone width are independent, so they are tried side by side.
  const [reports, phone] = await Promise.all([
    inTurns(pages, (name) => tryPage(sitePage(files, name, true)!, signal, page)),
    // The home page is used again at phone width, where a menu button is what the reader taps.
    tryPage(sitePage(files)!, signal, page, 390, 780),
  ]);
  for (const [index, name] of pages.entries()) {
    const report = reports[index];
    const on = pages.length > 1 ? `${name}: ` : '';
    if (!report) return checkFromReport(undefined);
    all.pressed += report.pressed;
    all.responded = all.responded || report.responded === true;
    all.canvas = all.canvas || report.canvas === true;
    if (report.drawn !== undefined) all.drawn = all.drawn === true || report.drawn;
    all.failed.push(...report.failed.map((item) => ({ ...item, name: on + item.name })));
    all.quiet.push(...report.quiet.map((item) => on + item));
    all.loadErrors.push(...report.loadErrors.map((error) => on + error));
  }
  if (phone) {
    all.loadErrors.push(...phone.loadErrors.filter((error) => /wider than the \d+px screen/.test(error)).map((error) => `On a phone: ${error}`));
    all.failed.push(...phone.failed.filter((item) => !all.failed.some((met) => met.name.endsWith(item.name))).map((item) => ({ ...item, name: `${item.name} (on a phone)` })));
    all.quiet.push(...phone.quiet.filter((item) => !all.quiet.some((met) => met.endsWith(item))).map((item) => `${item} (on a phone)`));
  }
  const result = checkFromReport(all);
  if (pages.length === 1) return result;
  return { ...result, checked: [`Opened ${pages.length} pages`, ...result.checked.slice(1)] };
}

async function tryPage(document: string, signal: AbortSignal | undefined, page: Document, width = 1024, height = 768): Promise<PreviewCheckReport | undefined> {
  const nonce = Math.random().toString(36).slice(2);
  const frame = page.createElement('iframe');
  frame.setAttribute('sandbox', CHECK_SANDBOX);
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  const view = page.defaultView!;
  const hide = showTest(frame, width, height, view);
  let clock: ReturnType<typeof patience> | undefined;
  let heard: (event: MessageEvent) => void = () => {};
  // The test sees the same downloaded models the person will.
  const models = modelAnswerer();
  let stop = () => {};
  try {
    return await new Promise<PreviewCheckReport | undefined>((resolve, reject) => {
      let steps = 0;
      heard = (event) => {
        if (event.source === frame.contentWindow) void models(event);
        if (event.source !== frame.contentWindow || event.data?.xrogaCheck !== nonce) return;
        const report = readPreviewCheckReport(event.data.report);
        if (report) resolve(report);
        else if (typeof event.data.step === 'number' && event.data.step > steps && event.data.step <= 40) { steps = event.data.step; clock?.heard(); }
      };
      stop = () => reject(new Error('Cancelled'));
      if (signal?.aborted) return stop();
      signal?.addEventListener('abort', stop, { once: true });
      view.addEventListener('message', heard);
      clock = patience(view, page, SILENCE_MS, () => resolve(undefined));
      // A page that loads an engine is tried in the run frame, the same place the reader sees it.
      if (needsEngineFrame(document)) {
        frame.addEventListener('load', () => frame.contentWindow?.postMessage({ xrogaRun: previewCheckOf(document, nonce) }, '*'), { once: true });
        frame.src = RUN_FRAME;
      } else frame.srcdoc = previewCheckOf(document, nonce);
      page.body.appendChild(frame);
    });
  } finally {
    clock?.stop();
    view.removeEventListener('message', heard);
    signal?.removeEventListener('abort', stop);
    hide();
    frame.remove();
  }
}
