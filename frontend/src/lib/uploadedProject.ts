/**
 * A ZIP attached in the chat. A software project becomes its source text, for answers and for Builder to change; any
 * other ZIP becomes the documents and pictures inside it. It is opened on the reader's own computer: what is left out
 * (installed packages, built output, secrets, pictures of a project) never leaves it.
 */
import { recallWords } from './browserBuilder/recall';

type Files = Record<string, string>;
type Zip = import('jszip');
type Entry = import('jszip').JSZipObject;

export interface UploadedProject {
  id: string;
  name: string;
  /** The one folder everything was in, such as `shop-main/`; paths here are without it. */
  root: string;
  /** The ZIP itself, so a download still has its pictures and everything else that was not read. */
  archive: Blob;
  /** What Builder starts from. */
  files: Files;
  /** The other source files, which Builder can ask for. */
  rest: Files;
  outline: string;
  /** Files left out, for the note to the reader and the model. */
  left: number;
}

/** What the server takes for one file and for one build. */
const FILE_CHARS = 400_000;
const BUILD_CHARS = 400_000;
const BUILD_FILES = 100;
/** A small ZIP can unpack to more than a computer holds, so what comes out is counted while it comes out. */
const TEXT_BYTES = 60 * 1024 * 1024;
const CONTENT_BYTES = 300 * 1024 * 1024;

const INSTALLED = /(^|\/)(node_modules|bower_components|\.git|\.svn|\.hg|\.next|\.nuxt|\.svelte-kit|\.turbo|\.cache|\.gradle|\.idea|\.venv|venv|__pycache__|__MACOSX|dist|build|out|target|vendor|coverage|Pods)\/|(^|\/)(\.DS_Store|Thumbs\.db)$/i;
const MADE = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|composer\.lock|Cargo\.lock|poetry\.lock|uv\.lock|Gemfile\.lock|go\.sum)$|\.min\.(js|css)$|\.map$|\.svg$/i;
const SECRET = /(^|\/)(\.env(\.(?!example|sample)[^/]*)?|\.npmrc|\.netrc|\.pypirc|id_(rsa|dsa|ecdsa|ed25519)|credentials\.json|service[-_]?account[^/]*\.json)$|\.(pem|key|p12|pfx|jks|keystore)$/i;
/** The server's own rule for a path it takes. */
const SAFE = /^[A-Za-z0-9_.@[(][A-Za-z0-9_ .@()[\]+\-/]{0,190}$/;
/** Source code, by its file name. Attached on its own it is read as text. */
export const SOURCE_FILE = /\.(tsx?|jsx?|mjs|cjs|mts|cts|vue|svelte|astro|html?|css|scss|sass|less|py|ipynb|rb|php|java|kts?|swift|go|rs|c|cc|cpp|h|hpp|cs|dart|lua|r|scala|exs?|sql|sh|ps1|tf|gradle|graphql|proto|sol|ya?ml|toml|ini|xml|svg)$/i;
const PROJECT_FILE = /\.(tsx?|jsx?|mjs|cjs|vue|svelte|astro|html?|css|scss|py|ipynb|rb|php|java|kts?|swift|go|rs|c|cc|cpp|h|hpp|cs|dart|lua|r|scala|exs?|sql|sh|ps1|tf|gradle|sol)$|(^|\/)(package\.json|requirements\.txt|pyproject\.toml|Dockerfile|Makefile)$/i;
const CONTENT_FILE = /\.(pdf|docx|xlsx|pptx|csv|tsv|jsonl?|ndjson|txt|md|log|png|jpe?g|webp|gif)$/i;
const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf', txt: 'text/plain', md: 'text/markdown', log: 'text/plain', csv: 'text/csv' };

export const isZip = (file: Pick<File, 'type' | 'name'>): boolean => /\.zip$/i.test(file.name) || /^application\/(x-)?zip(-compressed)?$/i.test(file.type);

/** One file out of the archive, or nothing once it is larger than `most`. */
function unpack(entry: Entry, most: number): Promise<Uint8Array | undefined> {
  // JSZip hands out pieces through this; its other calls hold the whole file before its size can be known.
  const stream = (entry as unknown as { internalStream(type: 'uint8array'): { on(event: string, tell: (value: never) => void): unknown; resume(): void; pause(): void } }).internalStream('uint8array');
  return new Promise((resolve, reject) => {
    const parts: Uint8Array[] = [];
    let size = 0, over = false;
    stream.on('data', ((part: Uint8Array) => {
      if (over) return;
      size += part.length;
      if (size > most) { over = true; parts.length = 0; stream.pause(); resolve(undefined); } else parts.push(part);
    }) as (value: never) => void);
    stream.on('error', reject as (value: never) => void);
    stream.on('end', () => {
      if (over) return;
      const whole = new Uint8Array(size);
      let at = 0;
      for (const part of parts) { whole.set(part, at); at += part.length; }
      resolve(whole);
    });
    stream.resume();
  });
}

const DEFINITION = /^[ \t]*(?:export\s+(?:default\s+)?)?(?:(?:public|private|protected|internal|static|final|abstract|async|pub)\s+)*(?:function|class|interface|type|enum|const|def|func|fn|struct|trait|module|record)\s+[A-Za-z_$][\w$]*[^\n]*/gm;

/** Names of the files Builder was not given and what they define, as for a repository. */
export function outlineOf(files: Files, limit = 20_000): string {
  let outline = '';
  for (const [path, body] of Object.entries(files)) {
    const defined = Array.from(body.matchAll(DEFINITION), ([line]) => '  ' + line.trim().replace(/\s*[{=:]\s*$/, '').slice(0, 120)).slice(0, 8);
    const entry = ['- ' + path, ...defined].join('\n') + '\n';
    if (outline.length + entry.length > limit) break;
    outline += entry;
  }
  return outline.trimEnd();
}

/** What the request is about comes first, then what explains the project, then files near its top. */
function inOrder(paths: string[], request: string): string[] {
  const asked = recallWords(request);
  const rank = (path: string) => {
    const words = path.toLowerCase();
    const named = [...asked].filter((word) => words.includes(word)).length;
    const explains = /(^|\/)(AGENTS|CLAUDE|CONVENTIONS|README)\.md$|(^|\/)(package\.json|pyproject\.toml|requirements\.txt|\.cursorrules)$/i.test(path);
    return -named * 100 - (explains ? 50 : 0) + path.split('/').length;
  };
  return [...paths].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** Either a project, or the files that were inside. */
export async function openZip(file: File, request = '', room = 24): Promise<{ project: UploadedProject; text: Files } | { contents: File[]; left: string[] }> {
  const { default: JSZip } = await import('jszip');
  let zip: Zip;
  try { zip = await JSZip.loadAsync(await file.arrayBuffer()); } catch (error) {
    throw new Error(`${file.name} could not be opened because ${/encrypted/i.test(String(error)) ? 'it is protected with a password' : 'it appears to be damaged'}.`);
  }
  const entries = Object.values(zip.files).filter((entry) => !entry.dir && !INSTALLED.test(entry.name) && !entry.name.split('/').includes('..'));
  if (!entries.length) throw new Error(`${file.name} has nothing in it that can be read.`);
  if (!entries.some((entry) => PROJECT_FILE.test(entry.name))) return contentsOf(file, entries, room);

  const top = entries[0]!.name.split('/')[0] + '/';
  const root = entries.every((entry) => entry.name.startsWith(top)) ? top : '';
  const byPath = new Map(entries.map((entry) => [entry.name.slice(root.length), entry]));
  const wanted = inOrder([...byPath.keys()].filter((path) => !SECRET.test(path) && !MADE.test(path) && !/\.(png|jpe?g|webp|gif|ico|avif|mp4|webm|mov|mp3|wav|woff2?|ttf|otf|eot|zip|gz|jar|exe|dll|so|wasm|pdf|docx|xlsx|pptx|sqlite|db)$/i.test(path)), request);
  const text: Files = {};
  let left = TEXT_BYTES;
  for (const path of wanted) {
    if (left <= 0) break;
    const bytes = await unpack(byPath.get(path)!, Math.min(left, FILE_CHARS * 4)).catch(() => undefined);
    if (!bytes) continue;
    left -= bytes.length;
    // A zero byte near the start means it is not text.
    if (bytes.subarray(0, 8_000).includes(0)) continue;
    const body = new TextDecoder().decode(bytes);
    if (body.length <= FILE_CHARS) text[path] = body;
  }
  if (!Object.keys(text).length) throw new Error(`${file.name} has no source files that can be read.`);
  const files: Files = {}, rest: Files = {};
  let used = 0;
  for (const [path, body] of Object.entries(text)) {
    if (!SAFE.test(path)) continue;
    if (used + body.length > BUILD_CHARS || Object.keys(files).length >= BUILD_FILES) { rest[path] = body; continue; }
    files[path] = body;
    used += body.length;
  }
  return { text, project: { id: crypto.randomUUID(), name: file.name, root, archive: file, files, rest, outline: outlineOf(rest), left: entries.length - Object.keys(text).length } };
}

async function contentsOf(file: File, entries: Entry[], room: number): Promise<{ contents: File[]; left: string[] }> {
  const contents: File[] = [], left: string[] = [];
  let bytesLeft = CONTENT_BYTES;
  for (const entry of entries) {
    const bytes = CONTENT_FILE.test(entry.name) && !SECRET.test(entry.name) && contents.length < room && bytesLeft > 0
      ? await unpack(entry, bytesLeft).catch(() => undefined) : undefined;
    if (!bytes) { left.push(entry.name); continue; }
    bytesLeft -= bytes.length;
    contents.push(new File([bytes as BlobPart], entry.name, { type: TYPES[entry.name.split('.').pop()!.toLowerCase()] ?? '' }));
  }
  if (!contents.length) throw new Error(`${file.name} has no documents, pictures or source files that can be read.`);
  return { contents, left };
}

/** The project as one document: every file named, then their text with the place of each line easy to give. */
export function projectText(project: UploadedProject, text: Files, limit: number): string {
  const paths = Object.keys(text);
  const shown: string[] = [], named: string[] = [];
  let used = 0;
  for (const path of paths) {
    const body = text[path]!, part = `===== ${path} (${body.split('\n').length} lines) =====\n${body}`;
    if (used + part.length > limit) { named.push(path); continue; }
    shown.push(part);
    used += part.length;
  }
  return [
    `Software project from ${project.name}: ${paths.length} source files.${project.left ? ` ${project.left} other files (pictures, lock files, secret settings and the like) were left out.` : ''} When you speak about code, name its file.`,
    named.length ? `These files did not fit and have not been read, so say so if the answer depends on them:\n${named.slice(0, 500).join('\n')}` : '',
    ...shown,
  ].filter(Boolean).join('\n\n');
}

const SEEN_CHARS = 150_000;

/** The files Builder asked to see: by name, or by what they define and then by what they mention. */
export function lookInProject(files: Files, read: readonly string[], search: readonly string[]): Files {
  const wanted = read.filter((path) => files[path] !== undefined);
  for (const text of search) {
    const low = text.toLowerCase();
    const defines = Object.keys(files).filter((path) => Array.from(files[path]!.matchAll(DEFINITION)).some(([line]) => line.toLowerCase().includes(low)));
    const mentions = Object.keys(files).filter((path) => path.toLowerCase().includes(low) || files[path]!.toLowerCase().includes(low));
    wanted.push(...[...new Set([...defines, ...mentions])].slice(0, 5));
  }
  const found: Files = {};
  let used = 0;
  for (const path of new Set(wanted)) {
    if (used + files[path]!.length > SEEN_CHARS) continue;
    found[path] = files[path]!;
    used += files[path]!.length;
  }
  return found;
}

/** Projects opened in this page. Nothing is stored: after a reload the ZIP has to be attached again. */
const opened = new Map<string, UploadedProject>();
const sent = new WeakMap<object, UploadedProject>();
const byMessage = new Map<string, string>();
const KEPT = 10;

export function keepProject(attachment: object, project: UploadedProject): void {
  sent.set(attachment, project);
  opened.set(project.id, project);
  if (opened.size > KEPT) opened.delete(opened.keys().next().value!);
}
export const openedProject = (id: string | undefined): UploadedProject | undefined => (id ? opened.get(id) : undefined);
export const attachedProject = (attachments: readonly object[] | undefined): UploadedProject | undefined => attachments?.map((item) => sent.get(item)).find(Boolean);
export const isProject = (attachment: object): boolean => sent.has(attachment);

export function rememberProject(messageId: string, attachments: readonly object[] | undefined): void {
  const project = attachedProject(attachments);
  if (project) byMessage.set(messageId, project.id);
}
/** The project attached since the chat's last build: a later "now add a dark mode" is about it. */
export function projectSinceBuild(messages: ReadonlyArray<{ id: string; role: string; content?: string }>): UploadedProject | undefined {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const project = openedProject(byMessage.get(messages[i]!.id));
    if (project) return project;
    if (messages[i]!.role === 'assistant' && messages[i]!.content?.startsWith('```xroga-build')) return undefined;
  }
}

/** The person's own ZIP with the changed files put in, so its pictures and settings are still there. */
export async function changedArchive(project: UploadedProject, files: Files): Promise<Uint8Array> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(await project.archive.arrayBuffer());
  for (const [path, body] of Object.entries(files)) if (project.files[path] !== body && project.rest[path] !== body) zip.file(project.root + path, body);
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
