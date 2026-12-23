/**
 * What the steps of a task show, read by code rather than by the model, so an answer cannot claim work that never ran.
 */
type Turn = { tool: string; args: Record<string, unknown>; result: string };

const CHANGES = ['write', 'edit', 'mkdir', 'move', 'copy', 'zip', 'unzip', 'delete', 'record', 'save_build', 'undo'];
/** These can change files without saying which, so nothing is stated about a task that used one. */
const MAY_CHANGE = ['run', 'input', 'kill', 'open', 'click', 'type', 'keys', 'mouse', 'window', 'clipboard', 'endprocess', 'browser'];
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

/** What the last measurement of each thing still names. Xroga's checkers close with "CHECK RESULT chair.blend: 3 open"; a later
 *  measurement of the same thing replaces the earlier one. On 2026-12-23 a chair whose back hung in the air was called complete. */
export function unsettled(turns: Turn[]): string[] {
  const last = new Map<string, number>();
  for (const turn of turns) {
    if (turn.tool === 'info') continue;
    for (const [, name, count] of turn.result.matchAll(/CHECK RESULT ([^\n\r"]{1,200}?): (\d+|nothing) open/g)) {
      // Measured inside the script before it was saved, a scene has no name yet; the saved file is the same scene.
      if (/\.blend$/i.test(name)) last.delete('scene');
      last.set(name, Number(count) || 0);
    }
  }
  return [...last].filter(([, count]) => count > 0).map(([name, count]) => `${name} (${count})`);
}

/** These say by themselves whether they worked. What a window, a website, another worker or a picture shows is for the model to read. */
const SAYS_SO = [...CHANGES, 'run', 'output', 'open', 'info', 'list', 'read', 'search', 'largest', 'duplicates', 'processes'];
/** Errors that a command prints and still ends well with: the marks PowerShell and Python put there in every language. */
const PRINTED_ERROR = /FullyQualifiedErrorId|CategoryInfo\s*:|Traceback \(most recent call last\)/;

/** Whether the steps of one reply prove an answer the model wrote before they ran, so that it need not be asked again only
 *  to repeat it. A command proves nothing by itself: the file it was to make has to be on the disk (`made`). */
export function provenAhead(answer: string, steps: Turn[], made: boolean): boolean {
  const ran = steps.filter(turn => turn.tool !== 'info' || !turn.result.startsWith('Failed:'));
  return ran.length === steps.length && ran.every(turn => SAYS_SO.includes(turn.tool) && !turn.result.startsWith('Failed:') && !PRINTED_ERROR.test(turn.result)
      && !/"exit(?:Code)?":\s*(?:-?[1-9]|null)|"running":true|"verified":false|"changed":\[\]|"alreadyDone"/.test(turn.result))
    && ran.some(turn => CHANGES.includes(turn.tool) || turn.tool === 'run') && (made || !ran.some(turn => turn.tool === 'run' || turn.tool === 'output'))
    && !/\{\{[^{}]*\}\}/.test(answer);
}

export const NOTHING_CHANGED = '{shield} Xroga’s own record: No file was saved or changed on your computer in this task.';
