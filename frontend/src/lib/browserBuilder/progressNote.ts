import type { BuildSession } from './loop';

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const DOING = { planning: 'planning', writing: 'writing the files', checking: 'testing it', repairing: 'fixing what failed' } as const;

/** What a build has just reached, from the session itself, in one or two short sentences. */
export function progressNote(session: BuildSession): string | undefined {
  const names = Object.keys(session.files);
  const steps = session.plan.length - 1;
  if (session.status === 'writing') {
    if (session.parts) return `The plan has ${count(steps, 'step')}. Writing ${count(session.parts.flat().length, 'file')} in ${session.parts.length} parts at the same time.`;
    if (session.written?.length) return `${count(session.written.length, 'file')} written so far. Continuing with the rest.`;
    return `The plan has ${count(steps, 'step')}. Writing the files now.`;
  }
  if (session.status === 'checking') {
    if (session.repairs) return `Fix ${session.repairs} is in. Testing it again.`;
    const lines = names.reduce((sum, name) => sum + session.files[name]!.replace(/\n$/, '').split('\n').length, 0);
    return `Wrote ${count(names.length, 'file')}, ${count(lines, 'line')}. Now testing it in your browser.`;
  }
  if (session.status === 'repairing') {
    const failures = session.check?.failures ?? [];
    if (failures.length) return `The test found ${count(failures.length, 'problem')}. Fixing: ${failures[0]!.slice(0, 160)}`;
  }
}

/** Said during a long wait, so silence is never mistaken for a stall. */
export function stillWorking(session: BuildSession, minutes: number): string | undefined {
  const doing = DOING[session.status as keyof typeof DOING];
  return doing && minutes > 0 ? `Still ${doing}, ${count(minutes, 'minute')} so far.` : undefined;
}
