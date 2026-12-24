/**
 * Every file Xroga made, saved or was told about on the person's computer, so a later message, a reload or a restart
 * goes straight to it instead of searching the disk (the artifact record of Tusk and AgentMem, kept in this browser).
 * It belongs to the account, not to one chat: a new chat finds the same files.
 */
type Store = Pick<Storage, 'getItem' | 'setItem'>;
export interface KnownFile { path: string; at: number }
const KEPT = 200;
let kept: { key: string; store: Store } | undefined;

export function setFilesOwner(user: string, store: Store = localStorage): void { kept = user ? { key: `xroga_files_v1:${user}`, store } : undefined; }
const load = (): KnownFile[] => { try { const list = JSON.parse((kept && kept.store.getItem(kept.key)) || '[]') as unknown; return Array.isArray(list) ? (list as KnownFile[]).filter(file => typeof file?.path === 'string') : []; } catch { return []; } };

const ABSOLUTE = /^(?:[A-Za-z]:\\|\/(?:home|Users|mnt|media|Volumes|srv|opt)\/)/;
/** A path inside a sentence: it ends before a closing bracket, a size, or the full stop that ends the sentence. */
const IN_TEXT = /(?:[A-Za-z]:\\|\/(?:home|Users|mnt|media|Volumes)\/)[^"'<>|*?\r\n]*?(?=$|["'<>|*?\r\n]|\s\(|\.\s|\.$|,\s|;\s)/gm;

/** What one successful action shows to exist: the file it wrote or moved, and the paths Xroga's own tools report. */
export function filesIn(tool: string, args: Record<string, unknown>, result: unknown): string[] {
  const made = ['write', 'edit', 'move', 'copy', 'mkdir', 'save_build'].includes(tool) ? [args.to ?? args.path] : [];
  const output = typeof result === 'string' ? result : String((result as { output?: unknown } | null)?.output ?? '');
  const reported = output.split(/\r?\n/).filter(line => /^\s*(?:\d\d:\d\d:\d\d )?(SAVED|DONE|CREATED|WROTE|DOWNLOADED|OK)\b/.test(line)).flatMap(line => line.match(IN_TEXT) ?? []);
  return [...made, ...reported].filter((path): path is string => typeof path === 'string' && ABSOLUTE.test(path) && path.length < 400).map(path => path.trim());
}

export function rememberFiles(paths: string[], at = Date.now()): void {
  if (!kept || !paths.length) return;
  const added = [...new Set(paths)].map(path => ({ path, at }));
  const rest = load().filter(file => !added.some(one => one.path.toLowerCase() === file.path.toLowerCase()));
  try { kept.store.setItem(kept.key, JSON.stringify([...added, ...rest].slice(0, KEPT))); } catch { /* storage may be full */ }
}

/** The files a finished or cut-off run's steps show, taken as each step is saved. */
export function rememberTurns(turns: ReadonlyArray<{ tool: string; args: Record<string, unknown>; result: string }>): void {
  rememberFiles(turns.filter(turn => !/^Failed:|"exit(?:Code)?":\s*-?[1-9]/.test(turn.result)).flatMap(turn => {
    let result: unknown = turn.result;
    try { result = JSON.parse(turn.result.split('\n[')[0]!); } catch { /* plain text, or cut short */ }
    return filesIn(turn.tool, turn.args, result);
  }).reverse());
}

/** The part of the computer's description that saves a search. Newest first, as many as fit. */
/** What the model is told about the computer, in the same words for a whole task. It stands before the history, so one changed
 *  character there (the free space of a disk, every ten seconds) makes the provider read, and the person pay for, all of the
 *  history again: 42% of the input was reused on 2026-12-23. A drive that comes or goes, or another connection, is told. */
export function steadily(): (now: string, tell: () => string) => string {
  let key: string | undefined, said = '';
  return (now, tell) => {
    const next = now.replace(/"free\w*":\s*\d+/gi, '').replace(/"now":\{[^}]*\}/, '');
    if (key !== next) { key = next; said = tell(); }
    return said;
  };
}

export function describeFiles(room = 1_200): string {
  const head = 'Files Xroga already made or saved here. Use these paths (Test-Path or ls confirms one); never search the disk for them:';
  const lines: string[] = [];
  let used = head.length;
  for (const file of load()) {
    if ((used += file.path.length + 1) > room) continue;
    lines.push(file.path);
  }
  const find = 'Finding any other file: look in the likely folder first; then ask the system index, which answers at once (Windows Search through ADODB Provider=Search.CollatorDSO, macOS mdfind, Linux locate). Never recurse through a whole user folder or drive.';
  return [lines.length ? `${head}\n${lines.join('\n')}` : '', find].filter(Boolean).join('\n');
}
