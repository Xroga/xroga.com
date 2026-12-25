/**
 * What the steps of a task show, read by code rather than by the model, so an answer cannot claim work that never ran.
 */
type Turn = { tool: string; args: Record<string, unknown>; result: string };

const CHANGES = ['write', 'edit', 'mkdir', 'move', 'copy', 'zip', 'unzip', 'delete', 'record', 'save_build', 'undo'];
/** These can change files without saying which, so nothing is stated about a task that used one. */
const MAY_CHANGE = ['run', 'input', 'kill', 'open', 'click', 'type', 'keys', 'mouse', 'window', 'clipboard', 'endprocess', 'browser', 'pdf'];
const ONLY_READ = ['info', 'list', 'read', 'search', 'largest', 'duplicates', 'output', 'windows', 'screen', 'look', 'see', 'ocr', 'displays', 'selfcheck', 'registry', 'document', 'processes', 'wait'];
const PATH = /(?:\b[A-Za-z]:\\|~[\\/])[^\s`'"<>|*?,;()]+/g;

// Reading a table is a look; setting a cell is typing.
const done = (turns: Turn[]) => turns.filter(turn => !turn.result.startsWith('Failed:'))
  .map(turn => turn.tool === 'table' ? { ...turn, tool: turn.args.row === undefined ? 'screen' : 'type' } : turn);
const plain = (text: string) => text.toLowerCase().replace(/\\+/g, '/');

/** Paths the answer names that appear in no successful step. */
export function unproven(answer: string, turns: Turn[]): string[] {
  const seen = plain(done(turns).map(turn => `${JSON.stringify(turn.args)} ${turn.result}`).join(' '));
  return [...new Set(answer.match(PATH) ?? [])]
    .map(path => path.replace(/[.:!\\/]+$/, ''))
    .filter(path => { const name = plain(path).split('/').pop()!; return name.length > 1 && !seen.includes(name); });
}

/** True when no file was certainly changed and the answer could be read as if one had been: the task did more than
 *  look, or the answer names a file or folder. The second holds in any language, so "saved" after only looking is
 *  never left standing alone. */
export function unchanged(turns: Turn[], answer = ''): boolean {
  const ran = done(turns);
  return !ran.some(turn => CHANGES.includes(turn.tool) || MAY_CHANGE.includes(turn.tool))
    && (ran.some(turn => !ONLY_READ.includes(turn.tool)) || answer.search(PATH) >= 0);
}

/** True when something was typed into a program and nothing afterwards read it back. */
export function unread(turns: Turn[]): boolean {
  const ran = turns.filter(turn => !turn.result.startsWith('Failed:'));
  const entry = ran.findLastIndex(turn => (turn.tool === 'type' || (turn.tool === 'table' && turn.args.row !== undefined)) && !turn.result.includes('"verified":true'));
  return entry >= 0 && !ran.slice(entry + 1).some(turn => ['screen', 'look', 'see', 'ocr', 'read', 'search', 'document', 'browser', 'app'].includes(turn.tool) || (turn.tool === 'table' && turn.args.row === undefined));
}

export const NOTHING_CHANGED = '{shield} Xroga’s own record: No file was saved or changed on your computer in this task.';
