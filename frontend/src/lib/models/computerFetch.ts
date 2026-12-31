/**
 * A file a web page is refused (the publisher sends no cross-site permission) is fetched by the person's own computer,
 * through the connection the Computer Agent already uses. The computer asks the publisher directly, keeps the file in
 * Documents/Xroga/assets and hands the bytes to this page. Nothing passes through Xroga, and nothing new is installed.
 *
 * It runs without asking only when the person has chosen that everyday steps need no question ("Approve for me" or
 * "Full access"). The command is fixed here: only the file's name and address change, and both are checked.
 */
import type { ModelChoice } from './sources';

export interface Computer { url: string; key: string; system: 'windows' | 'unix' }

export const ASSETS = 'Documents/Xroga/assets';
/** Sources whose files a page may not read and a computer may. */
const ADDRESS = /^https:\/\/grab3d\.com\/dl\/[a-z0-9-]+\/[a-z0-9-]+\.glb$/;
const LONGEST_WAIT = 160_000;

async function connected(): Promise<Computer | undefined> {
  const { computer, pairingKey, systemOf, HELPER } = await import('@/lib/computer/store');
  if (!computer.paired()) return;
  await computer.loadMode();
  const { mode, modeKnown } = computer.state();
  const system = systemOf(navigator.userAgent);
  if (!modeKnown || mode === 'ask' || system === 'phone' || !(await computer.check())) return;
  return { url: HELPER, key: pairingKey(), system };
}

/** The one command: fetch into a part file, then give it its name. A whole copy already there is not fetched again. */
export function fetchCommand(system: Computer['system'], choice: ModelChoice, most: number): string {
  if (!ADDRESS.test(choice.url) || !/^[a-z0-9-]+\.glb$/.test(choice.file)) throw new Error('not-allowed');
  const size = Number.isSafeInteger(choice.bytes) ? choice.bytes! : 0;
  const folder = `${ASSETS}/${choice.source.toLowerCase()}`;
  if (system === 'windows') {
    return [
      `$d = Join-Path $env:USERPROFILE '${folder.replace(/\//g, '\\')}'`,
      '$null = New-Item -ItemType Directory -Force -Path $d',
      `$f = Join-Path $d '${choice.file}'`,
      `if (-not (Test-Path -LiteralPath $f)${size ? ` -or (Get-Item -LiteralPath $f).Length -ne ${size}` : ''}) {`,
      `  & "$env:SystemRoot\\System32\\curl.exe" -sS --fail --proto '=https' --max-filesize ${most} -o "$f.part" '${choice.url}'`,
      '  if ($LASTEXITCODE) { Remove-Item -LiteralPath "$f.part" -ErrorAction SilentlyContinue; exit $LASTEXITCODE }',
      '  Move-Item -Force -LiteralPath "$f.part" -Destination $f',
      '}',
    ].join('\n');
  }
  return [
    `d="$HOME/${folder}"; mkdir -p "$d"; f="$d/${choice.file}"`,
    `if [ ! -f "$f" ]${size ? ` || [ "$(wc -c < "$f")" -ne ${size} ]` : ''}; then`,
    `  curl -sS --fail --proto '=https' --max-filesize ${most} -o "$f.part" '${choice.url}' && mv -f "$f.part" "$f" || { rm -f "$f.part"; exit 1; }`,
    'fi',
  ].join('\n');
}

interface Answer { ok: boolean; error?: string; result?: unknown }
interface Job { id?: number; running?: boolean; exitCode?: number | null; output?: string }
interface Piece { base64?: string; next?: number; more?: boolean; bytes?: number }

async function tool(computer: Computer, name: 'run' | 'output' | 'read' | 'write', args: Record<string, unknown>): Promise<unknown> {
  const response = await fetch(`${computer.url}/tool`, {
    method: 'POST', cache: 'no-store', credentials: 'omit',
    headers: { authorization: `Bearer ${computer.key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ tool: name, args, approved: true }),
  });
  const answer = await response.json() as Answer;
  if (!answer.ok) throw new Error(answer.error ?? 'the computer did not do it');
  return answer.result;
}

export const sha256 = async (bytes: ArrayBuffer) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) => b.toString(16).padStart(2, '0')).join('');

/** The file's bytes, fetched by the computer; undefined when no computer may be used for it. */
export async function fetchOnComputer(choice: ModelChoice, most: number, reach: () => Promise<Computer | undefined> = connected): Promise<ArrayBuffer | undefined> {
  if (!ADDRESS.test(choice.url)) return;
  const computer = await reach();
  if (!computer) return;
  const started = Date.now();
  let job = await tool(computer, 'run', { command: fetchCommand(computer.system, choice, most), waitMs: 25_000 }) as Job;
  while (job.running && job.id !== undefined && Date.now() - started < LONGEST_WAIT) job = await tool(computer, 'output', { id: job.id, waitMs: 25_000 }) as Job;
  if (job.running || job.exitCode !== 0) throw new Error('the computer could not download it');

  const path = `${ASSETS}/${choice.source.toLowerCase()}/${choice.file}`;
  let bytes = new Uint8Array(0), at = 0;
  for (;;) {
    const piece = await tool(computer, 'read', { path, base64: true, from: at }) as Piece;
    if (!piece.base64 || piece.next === undefined || !piece.bytes || piece.bytes > most || piece.next <= at || piece.next > piece.bytes) throw new Error('the computer could not hand the file over');
    if (!at) bytes = new Uint8Array(piece.bytes);
    const part = atob(piece.base64);
    for (let i = 0; i < part.length; i++) bytes[at + i] = part.charCodeAt(i);
    at = piece.next;
    if (!piece.more) break;
  }
  if (at !== bytes.length) throw new Error('the computer could not hand the file over');

  // Beside the file, what it is and where it came from. Failing to write this note does not lose the model.
  const { name, url, source, licence, credit } = choice;
  await tool(computer, 'write', { path: `${path}.json`, text: JSON.stringify({ name, url, source, licence, credit, bytes: at, sha256: await sha256(bytes.buffer), savedAt: new Date().toISOString() }, null, 1) }).catch(() => undefined);
  return bytes.buffer;
}
