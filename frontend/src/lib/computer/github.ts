/**
 * Hand-over from the computer to GitHub: a project folder is read by the local helper and given to Xroga's own publishing, the one Builder
 * uses. The person looks at the exact push once and approves it; only then is anything written. Packages, build leftovers and keys stay here.
 */
import type { ToolAnswer } from './agent';
import { filesWithSecrets } from '@/lib/browserBuilder/guards';

type Call = (tool: string, args: Record<string, unknown>) => Promise<ToolAnswer>;
type Prepared = { repository: string; address: string; branch?: string; review?: string };
export interface GithubDeps {
  call: Call;
  send(body: Record<string, unknown>): Promise<Prepared>;
  /** The review is shown as a card in the answer. */
  onCard?(markdown: string): void;
}
/** The helper names whole paths; a folder opened in the browser names what is in it. */
interface Entry { path?: string; folder?: boolean; bytes?: number | null; name?: string; type?: string; size?: number }

const SKIP = /^(?:node_modules|\.git|\.ssh|\.aws|\.hg|\.svn|__pycache__|\.venv|venv|\.next|\.nuxt|\.godot|\.cache|\.parcel-cache|\.turbo|target|shots|Library|Temp|Obj|\.DS_Store|Thumbs\.db|desktop\.ini)$/;
/** The names the publishing refuses, so that one of them never stops the rest. */
const KEYS = /^(?:\.env(?!\.(?:example|sample|template)$).*|.*\.(?:pem|key|p12|pfx|keystore|jks)|id_(?:rsa|dsa|ed25519|ecdsa).*|\.npmrc|\.pypirc|\.netrc|(?:(?:application_default_)?credentials|secrets)(?:\.(?:json|ya?ml|toml|ini))?)$/i;
const BINARY = /\.(?:png|jpe?g|gif|webp|avif|ico|bmp|tiff?|psd|mp[34]|m4a|wav|ogg|flac|mov|mkv|avi|webm|zip|7z|rar|gz|exe|dll|so|dylib|bin|glb|fbx|blend\d?|hdr|exr|stl|woff2?|ttf|otf|pdf|docx?|xlsx?|pptx?|sqlite|db|wasm|pck|pyc)$/i;
/** The private file store takes 20 MB; this leaves room for the way it is written down. */
const MOST = 16_000_000;

export async function githubTool(args: Record<string, unknown>, deps: GithubDeps): Promise<ToolAnswer> {
  const from = String(args.from ?? '').trim();
  if (!from) return { ok: false, error: 'Say which folder to send: github needs {from}, and a short name.' };
  const root = from.replace(/[\\/]+$/, '').replace(/^\.$/, ''), files: { path: string; content: string }[] = [], left: string[] = [];
  const name = (String(args.name ?? '').trim() || root.split(/[\\/]/).pop()!).replace(/[^\w.-]+/g, '-').replace(/^[^A-Za-z0-9]+|[-.]+$/g, '').slice(0, 60);
  if (name.length < 2) return { ok: false, error: 'Give the repository a name of letters and digits: github needs {name}.' };
  let size = 0;
  const waiting = [root];
  while (waiting.length) {
    const folder = waiting.pop()!;
    for (let seen = 0, total = 1; seen < total; seen += 500) {
      const listed = await deps.call('list', { path: folder, from: seen });
      if (!listed.ok) return listed;
      const { entries = [], total: all = 0 } = listed.result as { entries?: Entry[]; total?: number };
      total = all;
      for (const entry of entries) {
        const where = entry.path ?? (folder ? `${folder}/${entry.name}` : entry.name!), own = where.split(/[\\/]/).pop()!, path = where.slice(root.length).replace(/\\/g, '/').replace(/^\/+/, '');
        if (SKIP.test(own)) continue;
        if (entry.folder ?? entry.type === 'folder') { waiting.push(where); continue; }
        if (KEYS.test(own)) { left.push(`${path} (holds keys)`); continue; }
        if (BINARY.test(own)) { left.push(`${path} (not a text file)`); continue; }
        if ((size += entry.bytes ?? entry.size ?? 0) > MOST) return { ok: false, error: `This folder holds more than ${MOST / 1e6} MB of text, which is too much for one push here. Name the folder with only the project, or use git on this computer.` };
        let content = '', at = 0, more = true, masked = false;
        while (more) {
          const read = await deps.call('read', { path: where, from: at });
          if (!read.ok) return read;
          const piece = read.result as { text?: string; more?: boolean; next?: number; characters?: number };
          masked ||= (piece.text ?? '').includes('[hidden]');
          content += piece.text ?? '';
          // The helper says where the next piece begins: a Mac counts an emoji as one place and Windows as two.
          at = piece.next ?? at + (piece.text ?? '').length;
          more = Boolean(piece.text) && (piece.more ?? at < (piece.characters ?? 0));
        }
        if (masked) { left.push(`${path} (a key or password is written in it)`); continue; }
        if (/[\u0000\uFFFD]/.test(content)) { left.push(`${path} (not a text file)`); continue; }
        files.push({ path, content });
        if (files.length > 1000) return { ok: false, error: 'This folder holds more than 1000 files. Name the folder with only the project.' };
      }
    }
  }
  const leaked = new Set(filesWithSecrets(Object.fromEntries(files.map(file => [file.path, file.content]))));
  for (const path of leaked) left.push(`${path} (a key or password is written in it)`);
  const sent = files.filter(file => !leaked.has(file.path));
  if (!sent.length) return { ok: false, error: `Nothing in ${root} can be sent${left.length ? `: ${left.slice(0, 10).join(', ')}` : ', it is empty'}.` };
  try {
    const made = await deps.send({ name, files: sent, ...(args.repository ? { repository: String(args.repository).replace(/^https:\/\/github\.com\//, '').replace(/(?:\.git)?\/?$/, '') } : {}), ...(args.public === true ? { public: true } : {}) });
    if (made.review) deps.onCard?.(`[Review and push ${sent.length} ${sent.length === 1 ? 'file' : 'files'} to ${made.repository}](${made.review})`);
    return { ok: true, result: { repository: made.repository, address: made.address, files: sent.length, ...(left.length ? { leftOut: left.slice(0, 40) } : {}),
      ...(made.review ? { done: false, waiting: 'Nothing is on GitHub yet: the person presses the review link shown in this answer once, and then exactly these files are pushed. Do not repeat this call. Say this, and name what was left out if it matters.' } : { done: true }) } };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'GitHub could not be reached.' };
  }
}
