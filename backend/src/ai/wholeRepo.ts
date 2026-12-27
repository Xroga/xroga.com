import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';

/** A whole repository read in one go: its archive is downloaded once and every text file is given to the model,
 *  the ones that say how it works first. What is beyond the room is named, so it can be opened next. */
export const WHOLE_ROOM = { download: 60_000_000, unpacked: 250_000_000, text: 1_200_000, each: 120_000 };

const UNREADABLE = /\.(png|jpe?g|gif|webp|avif|ico|bmp|tiff?|mp[34]|m4a|wav|ogg|webm|mov|woff2?|ttf|otf|eot|zip|gz|tgz|7z|rar|pdf|wasm|bin|exe|dll|so|dylib|glb|gltf|fbx|blend|psd|ktx2?|hdr|exr|map|lock|snap|csv|parquet|onnx|pt)$|(^|\/)(package-lock\.json|pnpm-lock\.yaml|\.env(\.(?!example|sample)[^/]*)?)$|\.min\.(js|css)$|(^|\/)(node_modules|dist|build|vendor|\.git)\//i;

/** Skills and guides, then manifests, then the code, with tests, translations and generated data last. */
const worth = (path: string): number => /(^|\/)(SKILL|AGENTS|CLAUDE|README|ARCHITECTURE|CONTRIBUTING)[^/]*\.mdx?$/i.test(path) ? 0
  : /(^|\/)(package\.json|pyproject\.toml|go\.mod|Cargo\.toml|composer\.json|requirements\.txt|\.env\.(example|sample))$/i.test(path) ? 1
  : /(\.test\.|\.spec\.|(^|\/)(__tests__|tests?|fixtures|__mocks__|locales?|i18n|migrations)\/)/i.test(path) ? 4
  : /\.(json|ya?ml|xml|svg|txt)$/i.test(path) ? 3 : 2;

/** The files of a tar archive, without the one folder every repository archive puts them in. */
export function tarFiles(tar: Buffer): Array<{ path: string; body: Buffer }> {
  const files: Array<{ path: string; body: Buffer }> = [];
  const text = (at: number, length: number) => tar.toString('utf8', at, at + length).replace(/\0[\s\S]*$/, '');
  let long: string | undefined;
  for (let at = 0; at + 512 <= tar.length;) {
    const name = text(at, 100);
    if (!name) break;
    const size = parseInt(text(at + 124, 12).trim() || '0', 8) || 0, kind = text(at + 156, 1), prefix = text(at + 345, 155);
    const body = tar.subarray(at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
    if (kind === 'x') { long = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(body.toString('utf8'))?.[1]; continue; }
    if (kind === 'L') { long = body.toString('utf8').replace(/\0[\s\S]*$/, ''); continue; }
    if (kind === 'g') continue;
    const path = (long ?? (prefix ? `${prefix}/${name}` : name)).split('/').slice(1).join('/');
    long = undefined;
    if (path && (kind === '' || kind === '0')) files.push({ path, body });
  }
  return files;
}

export async function wholeRepository(get: typeof fetch, address: string, label: string, folder = '', clean: (text: string) => string = (text) => text): Promise<string> {
  let tar: Buffer;
  try {
    const response = await get(address, { signal: AbortSignal.timeout(90_000), headers: { 'user-agent': 'xroga' } });
    if (!response.ok) return `${label} could not be downloaded whole. Open it with "open: owner/name" instead.`;
    if (Number(response.headers.get('content-length') ?? 0) > WHOLE_ROOM.download) return `${label} is too large to download whole; open its folders one by one.`;
    // Counted as it arrives: an archive sent without its length must not fill the server's memory first.
    const pieces: Uint8Array[] = [];
    let size = 0;
    for await (const piece of response.body ?? []) {
      if ((size += piece.length) > WHOLE_ROOM.download) return `${label} is too large to download whole; open its folders one by one.`;
      pieces.push(piece);
    }
    const packed = Buffer.concat(pieces);
    tar = await promisify(gunzip)(packed, { maxOutputLength: WHOLE_ROOM.unpacked });
  } catch {
    return `${label} could not be downloaded whole; open its folders one by one.`;
  }
  const inside = folder ? `${folder.replace(/\/+$/, '')}/` : '';
  const all = tarFiles(tar).filter((file) => file.path.startsWith(inside));
  const readable = all.filter((file) => !UNREADABLE.test(file.path) && !file.body.subarray(0, 4_000).includes(0))
    .sort((a, b) => worth(a.path) - worth(b.path) || a.path.localeCompare(b.path));
  const shown: string[] = [], left: string[] = [];
  let used = 0;
  for (const file of readable) {
    const body = clean(file.body.toString('utf8'));
    const part = body.slice(0, WHOLE_ROOM.each);
    if (used + part.length > WHOLE_ROOM.text) { left.push(file.path); continue; }
    used += part.length;
    shown.push(`--- ${file.path}${part.length < body.length ? ` (first ${part.length} of ${body.length} characters)` : ''} ---\n${part}`);
  }
  const head = `${label}: ${shown.length} of its ${readable.length} text files are below in full${left.length ? '' : ', which is all of them'} (${all.length - readable.length} pictures, lock files and built files are left out).`;
  const rest = left.length ? `\nNot below, because this is all one step can hold; open these folders or files next: ${left.slice(0, 200).join(', ')}${left.length > 200 ? ` and ${left.length - 200} more` : ''}` : '';
  return [head, ...shown].join('\n\n') + rest;
}
