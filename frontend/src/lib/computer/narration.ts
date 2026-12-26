/**
 * Short words for the thinking view, like a colleague narrating: one small line while a step runs, one small line
 * once it is done, and a one-line count at the end ("Ran 9 commands, read 2 items"). The exact action, with every
 * argument, is still what the person approves; these lines are only for following the work.
 */
import { appNamed } from '../terminal/stepLogos';
import { lineChanges } from '../browserBuilder/lineChanges';
import { iconForCommand, iconForFile, iconForTarget, type StepIconKey } from '../terminal/stepIcons';

export type StepKind = 'read' | 'check' | 'command' | 'look' | 'change' | 'drive' | 'browser' | 'app' | 'make' | 'build' | 'other';
export interface StepLabel { doing: string; did: string; kind: StepKind; icon: StepIconKey }
export type Progress =
  | { phase: 'thinking'; /** A long reply is being written, such as a whole scene. */ writing?: boolean }
  /** A plan for a complex task: what will be done, in order, one short line each. */
  | { phase: 'plan'; items: string[] }
  /** The 1-based plan step the next action belongs to; earlier steps are finished. */
  | { phase: 'planStep'; index: number }
  | { phase: 'planEnd'; complete: boolean }
  /** Waiting, with no model call, for the computer or the connection to come back. */
  | { phase: 'waiting'; what: 'computer' | 'connection' }
  /** The model's own line about what it is doing now; it stays in the history. */
  | { phase: 'say'; text: string }
  | ({ phase: 'doing'; id?: number } & StepLabel)
  | ({ phase: 'did'; ok: boolean; id?: number; evidence?: StepEvidence } & StepLabel);

/** What a step really ran or wrote, shown when its line is opened. Redacted again where it is drawn. */
export interface StepEvidence { command?: string; output?: string; exitCode?: number; diff?: string; file?: string; added?: number; removed?: number }

const added = (text: unknown, mark: '+' | '-') => String(text ?? '').replace(/\n$/, '').split('\n').map(line => mark + line).join('\n');

export function stepEvidence(tool: string, args: Record<string, unknown>, result?: unknown, error?: string): StepEvidence | undefined {
  const got = (result && typeof result === 'object' ? result : {}) as { output?: unknown; exitCode?: unknown };
  if (tool === 'run' || tool === 'output' || tool === 'input') {
    const output = error ?? (typeof result === 'string' ? result : typeof got.output === 'string' ? got.output : '');
    const command = tool === 'run' ? String(args.command ?? '') : tool === 'input' ? String(args.text ?? '') : '';
    return { command: command.slice(0, 1_000) || undefined, output: output.slice(-6_000) || undefined, exitCode: typeof got.exitCode === 'number' ? got.exitCode : undefined };
  }
  // A file change is shown only once the computer says it happened.
  if (error) return { output: error.slice(-2_000) };
  const file = String(args.path ?? '').slice(0, 400);
  // The counts are of the whole change, even when only its start is shown.
  if (tool === 'write') return { file, diff: added(args.text, '+').slice(0, 4_000), added: String(args.text ?? '').replace(/\n$/, '').split('\n').length, removed: 0 };
  if (tool === 'edit') {
    const change = lineChanges(String(args.old ?? ''), String(args.new ?? ''));
    return { file, diff: change.lines.map(line => line.mark + line.text).join('\n').slice(0, 4_000), added: change.added, removed: change.removed };
  }
  return undefined;
}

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
    case 'computers': label = { doing: 'Checking your computers', did: 'Checked your computers', kind: 'read', icon: 'hard-drive' }; break;
    case 'list': label = { doing: `Opening ${target}`, did: `Looked in ${target}`, kind: 'read', icon: 'folder-open' }; break;
    case 'read': label = { doing: `Reading ${target}`, did: `Read ${target}`, kind: 'read', icon: iconForFile(String(args.path ?? '')) }; break;
    case 'search': label = { doing: `Searching ${target}`, did: `Searched ${target}`, kind: 'read', icon: 'file-search' }; break;
    case 'largest': label = { doing: `Measuring ${target}`, did: `Measured ${target}`, kind: 'read', icon: 'hard-drive' }; break;
    case 'duplicates': label = { doing: `Looking for duplicates in ${target}`, did: `Checked ${target} for duplicates`, kind: 'read', icon: 'copy' }; break;
    case 'info': case 'selfcheck': case 'processes': case 'registry': case 'displays':
      label = { doing: 'Checking this computer', did: 'Checked this computer', kind: 'check', icon: tool === 'processes' ? 'activity' : tool === 'registry' ? 'sliders' : tool === 'displays' ? 'monitor' : tool === 'selfcheck' ? 'shield' : 'cpu' }; break;
    case 'run': {
      const command = clip(String(args.command ?? ''), 48);
      label = { doing: command ? `Running ${command}` : 'Running a command', did: command ? `Ran ${command}` : 'Ran a command', kind: 'command', icon: iconForCommand(String(args.command ?? '')) }; break;
    }
    case 'open': label = { doing: `Opening ${target}`, did: `Opened ${target}`, kind: 'command', icon: iconForTarget(String(args.target ?? '')) }; break;
    case 'endprocess': label = { doing: `Stopping ${clip(String(args.name ?? 'a program'), 40)}`, did: `Stopped ${clip(String(args.name ?? 'a program'), 40)}`, kind: 'command', icon: 'power' }; break;
    case 'write': case 'edit': label = { doing: `Writing ${target}`, did: `Wrote ${target}`, kind: 'change', icon: 'file-pen' }; break;
    case 'mkdir': label = { doing: `Making the folder ${target}`, did: `Made the folder ${target}`, kind: 'change', icon: 'folder-plus' }; break;
    case 'copy': label = { doing: `Copying ${target}`, did: `Copied ${target}`, kind: 'change', icon: 'copy' }; break;
    case 'move': label = { doing: `Moving ${target}`, did: `Moved ${target}`, kind: 'change', icon: 'move' }; break;
    case 'zip': label = { doing: `Zipping ${target}`, did: `Zipped ${target}`, kind: 'change', icon: 'archive' }; break;
    case 'unzip': label = { doing: `Unzipping ${target}`, did: `Unzipped ${target}`, kind: 'change', icon: 'unarchive' }; break;
    case 'delete': label = { doing: `Deleting ${target}`, did: `Deleted ${target}`, kind: 'change', icon: 'trash' }; break;
    case 'undo': label = { doing: 'Putting a change back', did: 'Put a change back', kind: 'change', icon: 'file-pen' }; break;
    case 'cover': label = { doing: 'Covering part of the screen', did: 'Covered part of the screen', kind: 'change', icon: 'cog' }; break;
    case 'share': label = { doing: 'Sharing to your other device', did: 'Shared to your other device', kind: 'change', icon: 'cog' }; break;
    case 'transfer': { const receiving = args.send === undefined; label = { doing: receiving ? 'Getting a file sent from your other computer' : 'Sending a file to your other computer', did: receiving ? 'Checked files sent from your other computer' : 'Sent a file to your other computer', kind: 'change', icon: 'cog' }; break; }
    case 'layout': label = { doing: 'Arranging windows', did: 'Arranged windows', kind: 'drive', icon: 'cog' }; break;
    case 'save_attached': { const file = base(args.name); label = { doing: `Putting ${file} on this computer`, did: `Put ${file} on this computer`, kind: 'change', icon: 'folder-down' }; break; }
    case 'see': case 'table': case 'screen': case 'windows': case 'ocr': case 'look': case 'record':
      label = { doing: 'Looking at the screen', did: 'Looked at the screen', kind: 'look', icon: tool === 'ocr' || tool === 'look' ? 'scan-text' : tool === 'record' ? 'video' : tool === 'see' ? 'camera' : tool === 'windows' ? 'app-window' : 'monitor' }; break;
    case 'click': case 'type': case 'keys': case 'mouse': case 'window': case 'clipboard': case 'input': case 'wait':
      label = { doing: 'Working in the window', did: 'Worked in the window', kind: 'drive', icon: tool === 'type' || tool === 'keys' || tool === 'input' ? 'keyboard' : tool === 'clipboard' ? 'clipboard' : tool === 'window' || tool === 'wait' ? 'app-window' : 'pointer' }; break;
    case 'browser': label = { doing: 'Handing a web job to the browser', did: 'Browser did the web job', kind: 'browser', icon: 'globe' }; break;
    case 'app': { const named = appNamed(String(args.task ?? '')) ?? 'your apps'; label = { doing: `Using ${named}`, did: `Used ${named}`, kind: 'app', icon: 'plug' }; break; }
    case 'build': label = { doing: 'Building it', did: 'Built it', kind: 'make', icon: 'code' }; break;
    case 'skill': label = [args.ask].flat().some(line => /^\s*web\s*:/i.test(String(line ?? ''))) ? { doing: 'Searching the web', did: 'Searched the web', kind: 'read', icon: 'search' } : args.ask ? { doing: 'Looking up current documentation', did: 'Looked up current documentation', kind: 'read', icon: 'file-text' } : { doing: 'Reading a published method', did: 'Read a published method', kind: 'read', icon: 'file-text' }; break;
    case 'pdf': label = { doing: 'Working on the PDF', did: 'Worked on the PDF', kind: 'change', icon: 'file-text' }; break;
    case 'media': label = Array.isArray(args.jobs) && args.jobs.length ? { doing: 'Editing the video, sound or pictures', did: 'Edited the video, sound or pictures', kind: 'change', icon: 'video' } : { doing: 'Watching the video', did: 'Watched the video', kind: 'look', icon: 'video' }; break;
    case 'model': label = args.name || args.keep ? { doing: 'Working on the 3D model', did: 'Worked on the 3D model', kind: 'change', icon: 'cog' } : { doing: 'Measuring the 3D model', did: 'Measured the 3D model', kind: 'read', icon: 'cog' }; break;
    case 'github': { const project = base(args.from); label = { doing: `Preparing ${project} for your GitHub`, did: `Prepared ${project} for your GitHub`, kind: 'build', icon: 'folder-down' }; break; }
    case 'save_build': label = { doing: 'Saving the project on this computer', did: 'Saved the project on this computer', kind: 'build', icon: 'folder-down' }; break;
    case 'output': label = { doing: 'Waiting for the command to finish', did: 'Read the command output', kind: 'command', icon: 'cog' }; break;
    default: label = { doing: `Working (${tool})`, did: `Worked (${tool})`, kind: 'other', icon: 'cog' };
  }
  if (tool === 'see' && args.path) label = { doing: `Looking at ${target}`, did: `Looked at ${target}`, kind: 'look', icon: 'camera' };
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
  ['app', n => `used your apps${n > 1 ? ` ${n} times` : ''}`],
  ['make', n => `built ${n === 1 ? 'the project' : `${n} projects`}`],
  ['build', () => 'saved the project'],
  ['other', n => `did ${n} other ${n === 1 ? 'step' : 'steps'}`],
];

/** "Ran 9 commands, read 2 places" - empty when nothing was done. */
export function summarizeSteps(kinds: StepKind[]): string {
  const parts = WORDS.flatMap(([kind, say]) => { const n = kinds.filter(item => item === kind).length; return n ? [say(n)] : []; });
  const text = parts.join(', ');
  return text ? text[0]!.toUpperCase() + text.slice(1) : '';
}
