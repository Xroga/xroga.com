import type { BuildSession } from './loop';
import { inPlainWords } from './summary';

/** The files whose text differs from the build this one changes: what was really written or edited. */
export function changedFiles(session: Pick<BuildSession, 'files' | 'base'>): string[] {
  return Object.keys(session.files).sort().filter((name) => session.base?.[name] !== session.files[name]);
}

/** The model's own first sentence about what it made, cut at a word and never longer than `max`. */
export function firstSentence(text: string | undefined, max = 160): string | undefined {
  const flat = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!flat) return undefined;
  const sentence = /^.*?[.!?](?=\s|$)/.exec(flat)?.[0] ?? flat;
  if (sentence.length <= max) return sentence;
  const cut = sentence.slice(0, max);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), 1)).replace(/[,;:\s]+$/, '') + '…';
}

/** A title or sentence quoted inside another sentence keeps one full stop, the outer one. */
const quoted = (text: string): string => `“${text.replace(/[.!?。।\s]+$/u, '')}”`;

/**
 * One short line saying what is happening now and why, read only from the session's own state: the files the model has
 * started, the failure being repaired, the model's own report. Where the state holds nothing to say (planning has no event
 * before the plan arrives) nothing is said, rather than a sentence that fits every build.
 */
export function phaseWhy(session: BuildSession, running: boolean): string | undefined {
  if (!running) return undefined;
  if (session.status === 'writing') {
    const current = session.writing?.at(-1);
    const step = session.plan.find((item) => item.status === 'active' && item.title && !/^(Build|Fixing|Checking)/.test(item.title));
    if (current) return step ? `Writing ${current}, for ${quoted(step.title)}.` : undefined;
    // No file has started yet: say what the server has really reported about the thinking so far.
    const thinking = session.reasoning;
    if (thinking && (thinking.characters > 0 || thinking.effort)) return `${thinking.again ? 'The first try thought for a long time and wrote nothing, so it was started again. ' : ''}Thinking it through${thinking.effort && thinking.effort !== 'none' ? ` at ${thinking.effort} effort` : ''}${thinking.characters > 0 ? `: ${thinking.characters.toLocaleString('en-US')} characters of reasoning so far` : ''}. The first file shows here as soon as it is started.`;
    return step ? `Writing the code for ${quoted(step.title)}.` : undefined;
  }
  if (session.status === 'checking') {
    const tried = session.check?.checked.length;
    const said = firstSentence(session.report, 140);
    return `Opening the app and trying it${said ? `, to confirm what the model reported: “${said}”` : ', to catch what does not work before you see it'}${tried ? ` (${tried} ${tried === 1 ? 'check' : 'checks'} done so far)` : ''}.`.replace(/\.”\.$/, '”.');
  }
  if (session.status === 'repairing') {
    const failure = (session.check?.failures ?? []).find((text) => text && !/^On screen when it failed/.test(text));
    if (!failure) return undefined;
    const named = /^Traceback/.test(failure) ? failure.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).at(-1) ?? failure : failure;
    const reason = inPlainWords(named).replace(/\s+/g, ' ').trim();
    return `Fixing what the last run showed: ${reason.length > 180 ? reason.slice(0, 177).replace(/\s+\S*$/, '') + '…' : reason}`;
  }
  return undefined;
}

/**
 * The live headline: the file, step and counts this build is really on, so that two builds never read alike and a
 * build that is moving can be told from one that is not.
 */
export function doingNow(session: BuildSession): string | undefined {
  const steps = session.plan.filter((item) => item.title && !/^(Fixing|Checking)/.test(item.title));
  const at = steps.findIndex((item) => item.status === 'active');
  const step = at >= 0 && steps.length > 1 ? `Step ${at + 1} of ${steps.length}: ${steps[at]!.title}` : undefined;
  const made = changedFiles(session).length;
  const so = made ? ` · ${plural(made, 'file')} so far` : '';
  const short = (text: string) => (text.length > 110 ? text.slice(0, 109).replace(/\s+\S*$/, '') + '…' : text);
  if (session.status === 'planning') return short(`Planning: ${(session.request ?? '').replace(/\s+/g, ' ').trim()}`);
  if (session.status === 'writing') {
    const file = session.writing?.at(-1);
    return file ? `Writing ${file}${so}` : short(step ?? `Working out the code${so}`);
  }
  if (session.status === 'checking') return `Testing ${made ? plural(made, 'file') + ' just written' : 'the app'} in your browser`;
  if (session.status === 'repairing') {
    const left = (session.check?.failures ?? []).filter((text) => text && !/^On screen when it failed/.test(text)).length;
    const file = session.writing?.at(-1);
    return `Fixing ${left ? plural(left, 'problem') + ' the test found' : 'what failed'}${file ? ` · ${file}` : ''}`;
  }
  return undefined;
}

const seconds = (ms: number) => {
  const total = Math.max(1, Math.round(ms / 1000));
  return total < 60 ? `${total}s` : `${Math.floor(total / 60)}m ${String(total % 60).padStart(2, '0')}s`;
};
const plural = (count: number, one: string, many = one + 's') => `${count} ${count === 1 ? one : many}`;

/**
 * The closing line, with counts taken from the finished session. A part that did not happen is left out, and the time is
 * named only when it was seen start and finish on this device.
 */
export function closingSummary(session: BuildSession, workedMs?: number): string | undefined {
  const files = changedFiles(session).length;
  const checks = session.check?.checked.length ?? 0;
  const parts = [
    files ? `wrote ${plural(files, 'file')}` : '',
    checks ? `ran ${plural(checks, 'check')}` : '',
    session.repairs ? `repaired ${session.repairs === 1 ? 'once' : `${session.repairs} times`}` : '',
    workedMs && workedMs > 0 ? `took ${seconds(workedMs)}` : '',
  ].filter(Boolean);
  if (!parts.length) return undefined;
  const text = parts.join(', ');
  return text[0]!.toUpperCase() + text.slice(1) + '.';
}
