'use client';

import { useEffect, useState } from 'react';
import { ActivityTimeline } from '@/components/activity/ActivityTimeline';
import type { ActivityTimelineModel } from '@/lib/terminal/activityTimeline';
import type { StreamEntry } from '@/lib/terminal/processingStream';
import { withoutLongDashes } from '@/lib/longDashes';
import { inPlainWords } from '@/lib/browserBuilder/summary';
import { lineChanges } from '@/lib/browserBuilder/lineChanges';
import { asAdded } from '@/components/code/DiffView';
import type { BuildSession } from '@/lib/browserBuilder/loop';

const NOW_DOING = { planning: 'Thinking', writing: 'Writing the files', checking: 'Running and checking it', repairing: 'Fixing what failed' } as const;

/** What one check looked at and what it found, in words, from the check's own report. */
function found(check: string, session: BuildSession): string {
  const pages = Object.keys(session.files).filter((name) => /\.html?$/i.test(name));
  const unchecked = session.check?.unchecked ?? [];
  const clean = session.check?.failures.length ? 'See the failed rows for what went wrong.' : 'No errors were reported.';
  if (/^Opened/.test(check)) return `Loaded ${pages.join(', ') || 'the page'} in a sealed preview.\n${clean}`;
  if (/^Tried/.test(check)) return `${check.replace(/^Tried/, 'Pressed')} on the page.\n${unchecked.find((item) => item.startsWith('No visible change')) ?? 'Each one changed something on screen.'}`;
  if (/phone width/.test(check)) return `Laid the page out at phone width.\n${clean}`;
  if (/^Compared/.test(check)) return `Read the finished files against the request:\n${session.request}\n\nNothing was reported as missing.`;
  if (/^Looked at a picture/.test(check)) return 'A picture of the page at phone size was reviewed.\nNothing was reported as wrong.';
  return `${check}\n${clean}`;
}

/** When a build's work began and ended, kept on this device so the finished line can say how long it took. */
function timing(id: string, running: boolean): { start: number; end?: number } | undefined {
  try {
    const key = 'xroga-build-time:' + id;
    let time = JSON.parse(localStorage.getItem(key) ?? 'null') as { start: number; end?: number } | null;
    if (running && (!time || time.end)) time = { start: time?.start ?? Date.now() };
    else if (!running && time && !time.end) time = { ...time, end: Date.now() };
    if (time) localStorage.setItem(key, JSON.stringify(time));
    return time ?? undefined;
  } catch { return undefined; }
}

/** A build's work in the Workspace's own thinking line: the same component and rows every reply uses. */
export default function BuildThinking({ session, running }: { session: BuildSession; running: boolean }) {
  const [mounted] = useState(() => Date.now());
  const [time, setTime] = useState<{ start: number; end?: number }>();
  useEffect(() => { setTime(timing(session.id, running)); }, [session.id, running]);
  const startedAt = time?.start ?? mounted;
  const [now, setNow] = useState(mounted);
  useEffect(() => {
    if (!running) return;
    const clock = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(clock);
  }, [running]);

  const stream: StreamEntry[] = [];
  // The plan is the same card the computer agent shows: numbered steps, each ticked as the work reaches it.
  const planned = session.plan.filter((step) => step.title);
  if (planned.length > 1) planned.forEach((step, index) => stream.push({ type: 'note', id: 'plan:' + step.id, text: withoutLongDashes(step.title), plan: true, planNumber: index + 1,
    planStatus: step.status === 'done' ? 'done' : step.status === 'failed' ? 'failed' : step.status === 'active' ? 'active' : 'pending' }));
  // Short updates between the rows, saying what the rows under each one are for.
  const say = (id: string, text: string) => stream.push({ type: 'note', id: 'say:' + id, text });
  // The updates stay in the order they happened, so the whole story can be read back.
  const changedNames = Object.keys(session.files).sort().filter((name) => session.base?.[name] !== session.files[name]);
  if (changedNames.length) say('write', `${running && session.status === 'writing' ? 'Writing' : 'Wrote'} ${changedNames.length} ${changedNames.length === 1 ? 'file' : 'files'} for this request${session.plan.length > 4 ? ', following the plan below' : ''}.`);
  for (const name of Object.keys(session.files).sort()) {
    const before = session.base?.[name];
    const now_ = session.files[name]!;
    if (before === now_) continue;
    const change = before === undefined ? undefined : lineChanges(before, now_);
    stream.push({ type: 'step', id: 'file:' + name, family: 'write', state: 'done', text: `${change ? 'Edited' : 'Wrote'} ${name}`,
      detail: change ? `+${change.added} −${change.removed}` : `+${now_.replace(/\n$/, '').split('\n').length}`,
      change: { file: name, added: change ? change.added : now_.replace(/\n$/, '').split('\n').length, removed: change?.removed ?? 0 },
      // Opening the row shows what was written, as opening a command shows what it printed.
      evidence: { diff: change ? change.lines : asAdded(now_) } });
  }
  for (const name of session.removed ?? []) if (session.base?.[name] !== undefined && session.files[name] === undefined) {
    const lines = session.base[name]!.replace(/\n$/, '').split('\n').length;
    stream.push({ type: 'step', id: 'gone:' + name, family: 'write', state: 'done', text: `Removed ${name}`, detail: `−${lines}`, change: { file: name, added: 0, removed: lines }, evidence: { diff: lineChanges(session.base[name]!, '').lines } });
  }
  // A file shows as soon as the model starts on it, so there is always something true to read while it works.
  if (running) for (const name of session.writing ?? []) if (session.files[name] === undefined || session.status === 'repairing') {
    stream.push({ type: 'step', loose: true, id: 'writing:' + name, family: 'write', state: 'live', text: `${session.files[name] === undefined ? 'Writing' : 'Fixing'} ${name}` });
  }
  // The rows already say that files were written and checked; a sentence is added only when something had to be repaired.
  if (session.repairs && (session.check?.checked.length || session.check?.failures.length)) say('check', `Checks found problems, so I repaired the code ${session.repairs === 1 ? 'once' : `${session.repairs} times`} and ran them again.`);
  if (session.check?.checked.length) say('tried', 'The files are written, so I opened the app and tried it. These are the checks and what they found.');
  session.check?.checked.forEach((text, index) => stream.push({ type: 'step', id: 'check:' + index, family: 'verify', state: 'done', text, evidence: { notes: found(text, session) } }));
  // What went wrong is said in everyday words; the raw message stays in the terminal for whoever wants it.
  [...new Set(session.check?.failures.map(inPlainWords))].filter(Boolean).forEach((text, index) => stream.push({ type: 'step', loose: true, id: 'fail:' + index, family: 'issue', state: 'failed', text }));
  const doing = session.after ? 'Waiting for the change before this one' : NOW_DOING[session.status as keyof typeof NOW_DOING];
  // Before any file has a name, the thinking line says what is being worked out.
  // While it works, one or two plain sentences say what is happening now and why.
  if (running && session.after) say('plan', 'I start on this as soon as the change before it is finished, so that both are in the result.');
  else if (running && session.status === 'planning') say('plan', 'I am reading your request and working out the pages, the files and the design before writing any code.');
  const current = session.writing?.at(-1);
  if (running && session.status === 'writing') say('now', `I am writing the code now${current ? `, currently ${current}` : ''}. Each file appears here as soon as it is started.`);
  if (running && session.status === 'checking') say('now', 'The files are written. I am opening the app and trying it, to catch anything that does not work before you see it.');
  if (running && session.status === 'repairing') {
    const problem = session.check?.failures.map(inPlainWords).find(Boolean);
    say('now', `${problem ? `A check found a problem. ${problem} ` : ''}I am fixing it and will run the checks again.`);
  }
  if (running && doing) stream.push({ type: 'step', id: 'now', family: session.status === 'checking' ? 'verify' : session.status === 'planning' ? 'other' : 'write', state: 'live', text: doing });

  const steps = stream.filter((entry) => entry.type === 'step');
  const completed = steps.filter((entry) => entry.state === 'done').length;
  const failed = steps.filter((entry) => entry.state === 'failed').length;
  if (!running && !steps.length) return null;
  const model: ActivityTimelineModel = {
    state: running ? 'working' : 'done', active: null, otherActive: 0, total: steps.length, completed, failed, unconfirmed: 0,
    // Only the count of settled rows is read when a stream is given.
    settled: running ? [] : [{} as ActivityTimelineModel['settled'][number]],
  };
  return <ActivityTimeline model={model} now={now} runStartedAt={startedAt} pendingLabel={doing ?? 'Working'} stream={stream} memoryKey={`build:${session.id}`} startOpen={running} workedMs={time?.end ? time.end - time.start : undefined} />;
}
