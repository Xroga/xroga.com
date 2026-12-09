/**
 * Short words for the thinking view, like a colleague narrating: one small line while a step runs, one small line
 * once it is done, and a one-line count at the end ("Ran 9 commands, read 2 items"). The exact action, with every
 * argument, is still what the person approves; these lines are only for following the work.
 */
export type StepKind = 'read' | 'check' | 'command' | 'look' | 'change' | 'drive' | 'browser' | 'build' | 'other';
export interface StepLabel { doing: string; did: string; kind: StepKind }
export type Progress =
  | { phase: 'thinking' }
  /** A plan for a complex task: what will be done, in order, one short line each. */
  | { phase: 'plan'; items: string[] }
  /** The 1-based plan step the next action belongs to; earlier steps are finished. */
  | { phase: 'planStep'; index: number }
  | { phase: 'planEnd'; complete: boolean }
  | ({ phase: 'doing' } & StepLabel)
  | ({ phase: 'did'; ok: boolean } & StepLabel);

const base = (value: unknown): string => {
  const text = String(value ?? '').replace(/[\\/]+$/, '');
  const last = text.split(/[\\/]/).pop() ?? '';
  return (last || text || 'this folder').slice(0, 60);
};
const clip = (text: string, length: number) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > length ? `${flat.slice(0, length - 1).trimEnd()}…` : flat;
};

export function stepLabel(tool: string, args: Record<string, unknown>, say?: string): StepLabel {
  const target = base(args.path ?? args.target);
  let label: StepLabel;
  switch (tool) {
    case 'list': label = { doing: `Opening ${target}`, did: `Looked in ${target}`, kind: 'read' }; break;
    case 'read': label = { doing: `Reading ${target}`, did: `Read ${target}`, kind: 'read' }; break;
    case 'search': label = { doing: `Searching ${target}`, did: `Searched ${target}`, kind: 'read' }; break;
    case 'largest': label = { doing: `Measuring ${target}`, did: `Measured ${target}`, kind: 'read' }; break;
    case 'duplicates': label = { doing: `Looking for duplicates in ${target}`, did: `Checked ${target} for duplicates`, kind: 'read' }; break;
    case 'info': case 'selfcheck': case 'processes': case 'registry': case 'displays':
      label = { doing: 'Checking this computer', did: 'Checked this computer', kind: 'check' }; break;
    case 'run': {
      const command = clip(String(args.command ?? ''), 48);
      label = { doing: command ? `Running ${command}` : 'Running a command', did: command ? `Ran ${command}` : 'Ran a command', kind: 'command' }; break;
    }
    case 'open': label = { doing: `Opening ${target}`, did: `Opened ${target}`, kind: 'command' }; break;
    case 'endprocess': label = { doing: `Stopping ${clip(String(args.name ?? 'a program'), 40)}`, did: `Stopped ${clip(String(args.name ?? 'a program'), 40)}`, kind: 'command' }; break;
    case 'write': case 'edit': label = { doing: `Writing ${target}`, did: `Wrote ${target}`, kind: 'change' }; break;
    case 'mkdir': label = { doing: `Making the folder ${target}`, did: `Made the folder ${target}`, kind: 'change' }; break;
    case 'copy': label = { doing: `Copying ${target}`, did: `Copied ${target}`, kind: 'change' }; break;
    case 'move': label = { doing: `Moving ${target}`, did: `Moved ${target}`, kind: 'change' }; break;
    case 'zip': label = { doing: `Zipping ${target}`, did: `Zipped ${target}`, kind: 'change' }; break;
    case 'unzip': label = { doing: `Unzipping ${target}`, did: `Unzipped ${target}`, kind: 'change' }; break;
    case 'delete': label = { doing: `Deleting ${target}`, did: `Deleted ${target}`, kind: 'change' }; break;
    case 'see': case 'screen': case 'windows': case 'ocr': case 'look': case 'record':
      label = { doing: 'Looking at the screen', did: 'Looked at the screen', kind: 'look' }; break;
    case 'click': case 'type': case 'keys': case 'mouse': case 'window': case 'clipboard': case 'input': case 'wait':
      label = { doing: 'Working in the window', did: 'Worked in the window', kind: 'drive' }; break;
    case 'browser': label = { doing: 'Handing a web job to the browser', did: 'Browser did the web job', kind: 'browser' }; break;
    case 'save_build': label = { doing: 'Saving the project on this computer', did: 'Saved the project on this computer', kind: 'build' }; break;
    default: label = { doing: `Working (${tool})`, did: `Worked (${tool})`, kind: 'other' };
  }
  // The model's own short line says it best while the step runs; a long one is left to the answer.
  const spoken = (say ?? '').replace(/\s+/g, ' ').trim().replace(/[.:]$/, '');
  return spoken && spoken.length <= 80 ? { ...label, doing: spoken } : label;
}

const WORDS: Array<[StepKind, (n: number) => string]> = [
  ['command', n => `ran ${n} ${n === 1 ? 'command' : 'commands'}`],
  ['read', n => `read ${n} ${n === 1 ? 'place' : 'places'}`],
  ['check', n => `checked the computer${n > 1 ? ` ${n} times` : ''}`],
  ['change', n => `changed ${n} ${n === 1 ? 'item' : 'items'}`],
  ['look', n => `looked at the screen${n > 1 ? ` ${n} times` : ''}`],
  ['drive', n => `worked in a window ${n} ${n === 1 ? 'time' : 'times'}`],
  ['browser', n => `handed ${n} web ${n === 1 ? 'job' : 'jobs'} to the browser`],
  ['build', () => 'saved the project'],
  ['other', n => `did ${n} other ${n === 1 ? 'step' : 'steps'}`],
];

/** "Ran 9 commands, read 2 places" - empty when nothing was done. */
export function summarizeSteps(kinds: StepKind[]): string {
  const parts = WORDS.flatMap(([kind, say]) => { const n = kinds.filter(item => item === kind).length; return n ? [say(n)] : []; });
  const text = parts.join(', ');
  return text ? text[0]!.toUpperCase() + text.slice(1) : '';
}
