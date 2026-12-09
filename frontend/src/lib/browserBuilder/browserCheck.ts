/**
 * Runs a built site in the reader's browser, in the sealed check frame, and turns what happened into the loop's
 * result. Only what was really tried is listed as checked.
 */
import { CHECK_SANDBOX, previewCheckDocument, readPreviewCheckReport, type PreviewCheckReport } from '@/lib/previewCheck';
import { RUN_FRAME } from '@/lib/runPreview';
import { withMemoryStorage } from '@/lib/isolatedPreview';
import { buildInlinePreviewDocument } from '@/lib/landingPreview';
import type { BuildFiles, CheckResult } from './loop';
import { CHECKS_FILE, checksDocument, programDocument, projectKind, syntaxDocument, syntaxFiles, triedFor } from './programs';

const SILENCE_MS = 20_000;
const NOT_TRIED = ['How it looks (no screenshot is taken yet)', 'Outside services, sign-in and saved data on a server'];

/** The home page with every stylesheet and script of the project, in name order. */
export function pageFromFiles(files: BuildFiles): { html: string; css: string; js: string } | undefined {
  const names = Object.keys(files).sort();
  const home = files['index.html'] ?? files[names.find((name) => /\.html?$/i.test(name) && !/test/i.test(name)) ?? ''];
  if (!home) return;
  const joined = (kind: RegExp, between: string) => names.filter((name) => kind.test(name) && !/\.config\.|\.test\./i.test(name)).map((name) => files[name]).join(between);
  // The files are put into the page itself, so their own links are removed rather than fetched.
  const html = home.replace(/<link\b[^>]*href=["'](?!https?:|\/\/)[^"']*\.css["'][^>]*>/gi, '').replace(/<script\b[^>]*src=["'](?!https?:|\/\/)[^"']*["'][^>]*>\s*<\/script>/gi, '');
  return { html, css: joined(/\.css$/i, '\n'), js: joined(/\.js$/i, '\n;\n') };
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

export function checkFromReport(report: PreviewCheckReport | undefined): CheckResult {
  if (!report) return { failures: ['The page stopped answering while it was being tried.'], checked: [], unchecked: NOT_TRIED };
  return {
    failures: [
      ...report.loadErrors.map((error) => `While the page opened: ${error}`),
      ...report.failed.map((item) => `Using “${item.name}” raised: ${item.error}`),
    ],
    checked: ['Opened the page', `Tried ${report.pressed} ${report.pressed === 1 ? 'control' : 'controls'}`],
    unchecked: [...(report.quiet.length ? [`No visible change from: ${report.quiet.join(', ')}`] : []), ...NOT_TRIED],
  };
}

/** A first run downloads the runtime, so it is given longer than a plain page. */
const PROGRAM_MS = 90_000;

/** Runs a document that reports for itself, in a sealed frame: a program in the run frame, or a page's own checks. */
async function runSealed(files: BuildFiles, document: string, nonce: string, runFrame: boolean, signal: AbortSignal | undefined, page: Document, tried = triedFor(files)): Promise<CheckResult> {
  const frame = page.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;left:-12000px;top:0;width:390px;height:780px;border:0;pointer-events:none';
  const view = page.defaultView!;
  const notRun: CheckResult = { failures: [], checked: [], unchecked: ['The runtime could not be loaded, so it was not run. Check the connection and try again.'] };
  let timer = 0;
  let heard: (event: MessageEvent) => void = () => {};
  let stop = () => {};
  try {
    return await new Promise<CheckResult>((resolve, reject) => {
      heard = (event) => {
        if (event.source !== frame.contentWindow || event.data?.xrogaProgram !== nonce) return;
        const problems = Array.isArray(event.data.problems) ? event.data.problems.filter((item: unknown): item is string => typeof item === 'string').slice(0, 12) : [];
        const shot = typeof event.data.shot === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(event.data.shot) && event.data.shot.length < 900_000 ? event.data.shot : undefined;
        resolve(!event.data.engine ? notRun : { failures: problems, ...tried, ...(shot ? { picture: shot } : {}) });
      };
      stop = () => reject(new Error('Cancelled'));
      if (signal?.aborted) return stop();
      signal?.addEventListener('abort', stop, { once: true });
      view.addEventListener('message', heard);
      timer = view.setTimeout(() => resolve({ failures: [], checked: [], unchecked: ['It was still running after 90 seconds, so the result was not seen.'] }), PROGRAM_MS);
      if (runFrame) {
        frame.addEventListener('load', () => frame.contentWindow?.postMessage({ xrogaRun: document }, '*'), { once: true });
        frame.src = RUN_FRAME;
      } else frame.srcdoc = document;
      page.body.appendChild(frame);
    });
  } finally {
    view.clearTimeout(timer);
    view.removeEventListener('message', heard);
    signal?.removeEventListener('abort', stop);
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

export async function checkInBrowser(files: BuildFiles, signal?: AbortSignal, page: Document = document): Promise<CheckResult> {
  const kind = projectKind(files);
  if (kind === 'react' || kind === 'python') {
    const nonce = Math.random().toString(36).slice(2);
    return runSealed(files, programDocument(files, nonce)!, nonce, true, signal, page);
  }
  // A server, command-line or other project has no page to open; asking for one would never end.
  if (kind === 'other' && !pageFromFiles(files) && (files['package.json'] !== undefined || !Object.keys(files).some((name) => /\.(?:css|js)$/i.test(name)))) return checkSyntax(files, signal, page);
  const opened = await checkSite(files, signal, page);
  const site = pageFromFiles(files);
  if (opened.failures.length || !site) return opened;
  const nonce = Math.random().toString(36).slice(2);
  const tried = await runSealed(files, checksDocument(withMemoryStorage(buildInlinePreviewDocument(site.html, site.css, site.js)), files[CHECKS_FILE] ?? '', nonce), nonce, false, signal, page);
  return tried.checked.length ? { ...opened, ...(tried.picture ? { picture: tried.picture } : {}), failures: tried.failures, checked: [...opened.checked, 'Checked the layout at phone width', ...(files[CHECKS_FILE] ? ['Ran the checks written for it'] : [])] } : opened;
}

async function checkSite(files: BuildFiles, signal: AbortSignal | undefined, page: Document): Promise<CheckResult> {
  const missing = missingFiles(files);
  if (missing.length) return { failures: missing, checked: ['Looked for every file the pages point to'], unchecked: NOT_TRIED };
  const site = pageFromFiles(files);
  if (!site) return { failures: ['There is no page to open: index.html is missing.'], checked: [], unchecked: NOT_TRIED };
  const nonce = Math.random().toString(36).slice(2);
  const frame = page.createElement('iframe');
  frame.setAttribute('sandbox', CHECK_SANDBOX);
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;left:-12000px;top:0;width:1024px;height:768px;border:0;pointer-events:none';
  const view = page.defaultView!;
  let timer = 0;
  let heard: (event: MessageEvent) => void = () => {};
  let stop = () => {};
  try {
    return await new Promise<CheckResult>((resolve, reject) => {
      let steps = 0;
      const wait = () => { view.clearTimeout(timer); timer = view.setTimeout(() => resolve(checkFromReport(undefined)), SILENCE_MS); };
      heard = (event) => {
        if (event.source !== frame.contentWindow || event.data?.xrogaCheck !== nonce) return;
        const report = readPreviewCheckReport(event.data.report);
        if (report) resolve(checkFromReport(report));
        else if (typeof event.data.step === 'number' && event.data.step > steps && event.data.step <= 40) { steps = event.data.step; wait(); }
      };
      stop = () => reject(new Error('Cancelled'));
      if (signal?.aborted) return stop();
      signal?.addEventListener('abort', stop, { once: true });
      view.addEventListener('message', heard);
      wait();
      frame.srcdoc = previewCheckDocument(site.html, site.css, site.js, nonce);
      page.body.appendChild(frame);
    });
  } finally {
    view.clearTimeout(timer);
    view.removeEventListener('message', heard);
    signal?.removeEventListener('abort', stop);
    frame.remove();
  }
}
