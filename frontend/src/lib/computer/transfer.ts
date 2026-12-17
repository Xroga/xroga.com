/**
 * The `transfer` tool: the server gives a short-lived address, the computer's own helper uploads or downloads with it
 * as an ordinary command, so its approval rules apply. The address is never shown to the model or kept in the chat.
 */
import type { ToolAnswer } from './agent';

export interface TransferDeps {
  /** POST /api/computer/transfer */
  api(body: Record<string, unknown>): Promise<Record<string, unknown>>;
  /** Runs one command on the computer through the helper. */
  run(command: string, approved: boolean): Promise<ToolAnswer>;
  windows: boolean;
}

type Ran = { id?: number; running?: boolean; exitCode?: number | null; output?: string; note?: string };
const ps = (text: string) => `'${text.replace(/['‘’‚‛]/g, '$&$&')}'`;
const sh = (text: string) => `'${text.replace(/'/g, `'\\''`)}'`;
const clean = (text: string) => text.replace(/https:\/\/\S+/g, '[address]');

const sizeCommand = (path: string, windows: boolean) => windows
  ? `$f = Get-Item -LiteralPath (${ps(path)} -replace '^~', $env:USERPROFILE) -ErrorAction Stop; if ($f.PSIsContainer) { throw 'That is a folder: zip it first, then send the zip.' }; 'SIZE ' + $f.Length; 'FILE ' + $f.FullName`
  : `f=${sh(path)}; f="\${f/#\\~/$HOME}"; [ -f "$f" ] || { echo 'Not a file. A folder is zipped first, then the zip is sent.'; exit 1; }; echo "SIZE $(wc -c < "$f" | tr -d ' ')"; echo "FILE $f"`;

const uploadCommand = (file: string, url: string, windows: boolean) => windows
  ? `curl.exe -sS --fail -g -H 'Content-Type: application/octet-stream' -T ${ps(file)} ${ps(url)}; if ($LASTEXITCODE -eq 0) { 'SENT' } else { exit $LASTEXITCODE }`
  : `curl -sS --fail -g -H 'Content-Type: application/octet-stream' -T ${sh(file)} ${sh(url)} && echo SENT`;

/** Never replaces a file that is already there: the new one gets a number. */
const downloadCommand = (name: string, to: string, url: string, windows: boolean) => windows
  ? `$d = ${to ? `${ps(to)} -replace '^~', $env:USERPROFILE` : "Join-Path $env:USERPROFILE 'Downloads'"}; New-Item -ItemType Directory -Force -Path $d | Out-Null; $n = ${ps(name)}; $t = Join-Path $d $n; $i = 1; while (Test-Path -LiteralPath $t) { $i++; $t = Join-Path $d ([IO.Path]::GetFileNameWithoutExtension($n) + " ($i)" + [IO.Path]::GetExtension($n)) }; curl.exe -sS --fail -g -o $t ${ps(url)}; if ($LASTEXITCODE -eq 0) { 'SAVED ' + $t } else { Remove-Item -LiteralPath $t -ErrorAction SilentlyContinue; exit 1 }`
  : `d=${to ? sh(to) : '"$HOME/Downloads"'}; d="\${d/#\\~/$HOME}"; mkdir -p "$d" || exit 1; n=${sh(name)}; t="$d/$n"; i=1; while [ -e "$t" ]; do i=$((i+1)); t="$d/$i $n"; done; if curl -sS --fail -g -o "$t" ${sh(url)}; then echo "SAVED $t"; else rm -f "$t"; exit 1; fi`;

const failed = (ran: Ran) => ran.exitCode !== undefined && ran.exitCode !== null && ran.exitCode !== 0;

export async function runTransfer(args: Record<string, unknown>, approved: boolean, deps: TransferDeps): Promise<ToolAnswer> {
  const run = async (command: string): Promise<{ answer: ToolAnswer; ran: Ran }> => {
    const answer = await deps.run(command, approved);
    return { answer, ran: (answer.result ?? {}) as Ran };
  };
  const after = (ran: Ran, done: string, mark: string, extra: Record<string, unknown>): ToolAnswer => {
    const output = clean(ran.output ?? '');
    if (ran.running) return { ok: true, result: { ...extra, id: ran.id, running: true, note: `Still going. Check with output {id} until it prints ${mark}.` } };
    if (failed(ran) || !output.includes(mark)) return { ok: false, error: output.trim() || ran.note || 'The transfer did not finish.' };
    return { ok: true, result: { ...extra, [done]: true, output: output.trim() } };
  };
  try {
    if (args.list === true) return { ok: true, result: await deps.api({ action: 'list' }) };
    if (typeof args.remove === 'string') return { ok: true, result: await deps.api({ action: 'remove', name: args.remove }) };
    if (typeof args.send === 'string') {
      const { answer, ran } = await run(sizeCommand(args.send, deps.windows));
      if (!answer.ok) return answer;
      const size = Number(/^SIZE (\d+)/m.exec(ran.output ?? '')?.[1]);
      const file = /^FILE (.+?)\r?$/m.exec(ran.output ?? '')?.[1];
      if (!size || !file) return { ok: false, error: (ran.output ?? '').trim() || 'That file was not found or is empty.' };
      const place = await deps.api({ action: 'send', name: file, size });
      const sent = await run(uploadCommand(file, String(place.url), deps.windows));
      if (!sent.answer.ok) return sent.answer;
      return after(sent.ran, 'sent', 'SENT', { name: place.name, bytes: size, waitsFor: '24 hours', next: `On the other computer, signed in to the same Xroga account and connected, ask Xroga to get ${String(place.name)}.` });
    }
    if (typeof args.get === 'string') {
      const place = await deps.api({ action: 'get', name: args.get });
      const got = await run(downloadCommand(String(place.name), typeof args.to === 'string' ? args.to : '', String(place.url), deps.windows));
      if (!got.answer.ok) return got.answer;
      return after(got.ran, 'saved', 'SAVED', { name: place.name, bytes: place.bytes });
    }
    return { ok: false, error: 'transfer needs one of: send (a file path), list, get (a file name) or remove (a file name).' };
  } catch (error) {
    return { ok: false, error: clean(error instanceof Error ? error.message : 'The transfer did not work.') };
  }
}
