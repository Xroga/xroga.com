/**
 * The `pdf` tool: PDFs and pictures on the person's computer are worked on by the page's own document engine, so nothing
 * has to be installed and nothing is uploaded. The helper encodes the files into temporary text, `read` brings it here in
 * pieces, a checksum proves it arrived whole, and the results are written under new names: an original is never replaced.
 */
import type { ToolAnswer } from './agent';
import { numbered, PICTURE } from './paperCall';
import { CHUNK_BYTES, toBase64 } from './saveBuild';

export interface PaperDeps {
  /** One call to the computer's helper. */
  call(tool: string, args: Record<string, unknown>, approved: boolean): Promise<ToolAnswer>;
  windows: boolean;
  signal?: AbortSignal;
  /** The engine, given by tests that have no page. */
  engine?: { run: typeof import('../papers/make').runPaperRequest; index: typeof import('../papers/make').paperIndex };
}
type Ran = { id?: number; running?: boolean; exitCode?: number | null; output?: string };

const MOST_FILES = 30, MOST_BYTES = 60 * 1024 * 1024, SHOWN = 45_000;
const ps = (text: string) => `'${text.replace(/['‘’‚‛]/g, '$&$&')}'`;
const sh = (text: string) => `'${text.replace(/'/g, `'\\''`)}'`;
const fail = (error: string): ToolAnswer => ({ ok: false, error });
const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path;

/** Names in any script come back as they are. */
const UTF8 = 'try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { }; ';
const encodeCommand = (paths: string[], mark: string, windows: boolean) => windows
  ? `${UTF8}$n = 0; foreach ($p in @(${paths.map(ps).join(', ')})) { $n++; $f = Get-Item -LiteralPath ($p -replace '^~', $env:USERPROFILE) -ErrorAction Stop; if ($f.PSIsContainer -or $f.Length -gt ${MOST_BYTES}) { throw ($f.Name + ' is a folder or larger than 60 MB.') }; $b = [IO.File]::ReadAllBytes($f.FullName); $t = Join-Path ([IO.Path]::GetTempPath()) (${ps(mark)} + "-$n.txt"); [IO.File]::WriteAllText($t, [Convert]::ToBase64String($b)); 'SUM ' + [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($b)).Replace('-', '').ToLower(); 'TEXT ' + $t; 'FILE ' + $f.FullName }`
  : `n=0; for p in ${paths.map(sh).join(' ')}; do n=$((n+1)); f="\${p/#\\~/$HOME}"; [ -f "$f" ] || { echo "Not a file: $f"; exit 1; }; [ "$(wc -c < "$f")" -le ${MOST_BYTES} ] || { echo "Larger than 60 MB: $f"; exit 1; }; t="\${TMPDIR:-/tmp}"; t="\${t%/}/${mark}-$n.txt"; (umask 077; base64 < "$f" | tr -d '\\n' > "$t") || exit 1; echo "SUM $( (sha256sum "$f" 2>/dev/null || shasum -a 256 "$f") | cut -d' ' -f1)"; echo "TEXT $t"; echo "FILE $f"; done`;

/** The temporary text goes, and every new file gets a name that is still free. */
const placeCommand = (texts: string[], targets: string[], windows: boolean) => windows
  ? `${UTF8}${texts.length ? `Remove-Item -LiteralPath ${texts.map(ps).join(', ')} -Force -ErrorAction SilentlyContinue; ` : ''}foreach ($p in @(${targets.map(ps).join(', ')})) { $t = $p -replace '^~', $env:USERPROFILE; $d = Split-Path -Parent $t; $s = [IO.Path]::GetFileNameWithoutExtension($t); $x = [IO.Path]::GetExtension($t); $i = 1; while (Test-Path -LiteralPath $t) { $i++; $t = Join-Path $d "$s $i$x" }; 'TO ' + $t }; exit 0`
  : `${texts.length ? `rm -f -- ${texts.map(sh).join(' ')}; ` : ''}for p in ${targets.length ? targets.map(sh).join(' ') : "''"}; do [ -n "$p" ] || continue; t="\${p/#\\~/$HOME}"; b="\${t%.*}"; x="\${t##*.}"; i=1; while [ -e "$t" ]; do i=$((i+1)); t="$b $i.$x"; done; echo "TO $t"; done`;

async function engineOf(deps: PaperDeps) {
  if (deps.engine) return deps.engine;
  const make = await import('../papers/make');
  return { run: make.runPaperRequest, index: make.paperIndex };
}

/** `pdf {files}` tells what the files are and say; with `job` it makes new files from them. */
export async function runPaperTool(args: Record<string, unknown>, approved: boolean, deps: PaperDeps): Promise<ToolAnswer> {
  const files = numbered(args.files ?? args.path), ids = Object.keys(files);
  if (!ids.length) return fail('Say which files: pdf needs {files:["full path", ...]}.');
  if (ids.length > MOST_FILES) return fail(`At most ${MOST_FILES} files go into one pdf step. Do a folder in several steps.`);
  for (const [id, path] of Object.entries(files)) {
    if (!/^[FP]\d{1,3}$/.test(id)) return fail(`"${id}" is not an id: documents are F1, F2 and pictures P1, P2.`);
    // Only documents and pictures are read this way, never any other file.
    if (!/\.pdf$/i.test(path) && !PICTURE.test(path)) return fail(`${baseName(path)} is not a PDF, PNG or JPEG file.`);
  }
  const { readPaperRequests } = await import('../papers/requests');
  const asked = args.job === undefined ? undefined : readPaperRequests(`\`\`\`xroga-paper\n${JSON.stringify(args.job)}\n\`\`\``);
  if (asked && (asked.refused.length || !asked.requests.length)) return fail(`The job cannot be read: ${asked.refused.join('; ') || 'it asks for no file'}.`);

  const run = async (command: string): Promise<{ answer: ToolAnswer; output: string }> => {
    let answer = await deps.call('run', { command }, approved);
    let ran = (answer.result ?? {}) as Ran;
    while (answer.ok && ran.running && ran.id !== undefined) {
      deps.signal?.throwIfAborted();
      answer = await deps.call('output', { id: ran.id, waitMs: 5_000 }, approved);
      ran = (answer.result ?? {}) as Ran;
    }
    const output = ran.output ?? '';
    return { answer: answer.ok && ran.exitCode ? fail(output.trim().slice(0, 1_000) || 'The files could not be read.') : answer, output };
  };
  const all = (output: string, mark: string) => [...output.matchAll(new RegExp(`^${mark} (.+?)\\r?$`, 'gm'))].map((found) => found[1]!);

  const encoded = await run(encodeCommand(Object.values(files), `xroga-pdf-${globalThis.crypto.randomUUID()}`, deps.windows));
  const texts = all(encoded.output, 'TEXT'), sums = all(encoded.output, 'SUM'), paths = all(encoded.output, 'FILE');
  const tidy = () => (texts.length ? run(placeCommand(texts, [], deps.windows)).catch(() => undefined) : undefined);
  if (!encoded.answer.ok) { await tidy(); return encoded.answer; }
  if (texts.length !== ids.length || sums.length !== ids.length) { await tidy(); return fail(encoded.output.trim().slice(0, 1_000) || 'The files could not be read.'); }
  try {
    const given: Record<string, Uint8Array> = {};
    for (const [at, id] of ids.entries()) {
      const pieces: string[] = [];
      for (let from = 0, more = true; more;) {
        deps.signal?.throwIfAborted();
        const answer = await deps.call('read', { path: texts[at], from }, approved);
        if (!answer.ok) return answer;
        const piece = answer.result as { text?: string; more?: boolean };
        if (piece.text) pieces.push(piece.text);
        from += piece.text?.length ?? 0;
        more = piece.more === true && Boolean(piece.text);
      }
      let bytes: Uint8Array<ArrayBuffer>;
      try { bytes = Uint8Array.from(atob(pieces.join('')), (letter) => letter.charCodeAt(0)); } catch { bytes = new Uint8Array(); }
      const sum = [...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
      if (sum !== sums[at]!.toLowerCase()) return fail(`${baseName(paths[at] ?? files[id]!)} did not arrive whole. Nothing was made; try once more.`);
      given[id] = bytes;
    }
    const engine = await engineOf(deps);
    if (!asked) {
      const papers = ids.filter((id) => id.startsWith('F')).map((id) => ({ id, file: new File([given[id]! as BlobPart], baseName(paths[ids.indexOf(id)]!)) }));
      const about = await engine.index(papers, ids.filter((id) => id.startsWith('P')).map((id) => ({ id, name: baseName(paths[ids.indexOf(id)]!) })));
      const room = Math.floor((SHOWN - Math.min(about.length, 15_000)) / Math.max(1, papers.length));
      const words = await Promise.all(papers.map(async ({ id, file }) => {
        const text = await engine.run({ name: 'words.md', format: 'md', job: { parts: [{ file: id }] } }, given).then((made) => String(made[0]?.data ?? ''), (error: unknown) => `[${error instanceof Error ? error.message : 'its words could not be read'}]`);
        return `${id} "${file.name}" says:\n${text.length > room ? `${text.slice(0, room)}\n[${text.length - room} more characters. Use a job that makes a .txt or .xlsx file to have all of it.]` : text}`;
      }));
      return { ok: true, result: { about: about.slice(0, 15_000), text: words.join('\n\n') } };
    }

    const made: Array<{ path: string; data: Blob; pages?: number }> = [], notes: string[] = [];
    const windowsPath = deps.windows, to = String(args.to ?? '').trim(), first = paths[0]!, slash = windowsPath ? '\\' : '/';
    const isFile = /\.(?:pdf|xlsx|csv|docx|md|txt|png|jpe?g)$/i.test(to);
    const folder = (isFile ? to.replace(/[\\/][^\\/]*$/, '') : to.replace(/[\\/]+$/, '')) || first.replace(/[\\/][^\\/]*$/, '');
    for (const request of asked.requests) {
      deps.signal?.throwIfAborted();
      // A file named in "to" is the name wanted, and its ending the kind.
      const outputs = await engine.run(isFile && asked.requests.length === 1 && request.name.split('.').pop()!.toLowerCase() === to.split('.').pop()!.toLowerCase() ? { ...request, name: baseName(to) } : request, given);
      for (const file of outputs) { made.push({ path: `${folder}${slash}${file.name}`, data: new Blob([file.data]), pages: file.pages }); notes.push(...file.notes); }
    }
    const used = new Map<string, number>();
    const targets = made.map(({ path }) => { const count = (used.get(path.toLowerCase()) ?? 0) + 1; used.set(path.toLowerCase(), count); return count === 1 ? path : path.replace(/(\.\w+)$/, ` (${count})$1`); });
    const placed = await run(placeCommand(texts, targets, deps.windows));
    if (!placed.answer.ok) return placed.answer;
    texts.length = 0;
    const free = all(placed.output, 'TO');
    if (free.length !== made.length) return fail('A free name for the new file could not be found. Nothing was written.');
    const saved: Array<{ path: string; bytes: number; pages?: number }> = [];
    for (const [i, file] of made.entries()) {
      let wrote: ToolAnswer = fail('The new file is empty.');
      for (let at = 0; at < file.data.size; at += CHUNK_BYTES) {
        deps.signal?.throwIfAborted();
        wrote = await deps.call('write', { path: free[i], base64: await toBase64(file.data.slice(at, at + CHUNK_BYTES)), ...(at ? { append: true } : {}) }, approved);
        if (!wrote.ok) break;
      }
      const bytes = Number((wrote.result as { bytes?: unknown } | undefined)?.bytes);
      if (!wrote.ok || (Number.isFinite(bytes) && bytes !== file.data.size)) return fail(`${baseName(free[i]!)} was not written whole: ${wrote.error ?? 'its size is wrong'}.${saved.length ? ` Already saved: ${saved.map((one) => one.path).join(', ')}` : ''}`);
      saved.push({ path: free[i]!, bytes: file.data.size, ...(file.pages ? { pages: file.pages } : {}) });
    }
    return { ok: true, result: { output: saved.map((one) => `SAVED ${one.path}`).join('\n'), files: saved, ...(notes.length ? { notes } : {}), originals: 'unchanged' } };
  } catch (error) {
    deps.signal?.throwIfAborted();
    return fail(`The PDF work could not be done: ${error instanceof Error ? error.message : 'unknown reason'}.`);
  } finally { await tidy(); }
}
