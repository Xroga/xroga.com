'use client';

import { useEffect, useState, useRef } from 'react';
import { ActivityTimeline } from '@/components/activity/ActivityTimeline';
import type { ActivityTimelineModel } from '@/lib/terminal/activityTimeline';
import type { StreamEntry } from '@/lib/terminal/processingStream';
import { withoutLongDashes } from '@/lib/longDashes';
import { inPlainWords } from '@/lib/browserBuilder/summary';
import { lineChanges } from '@/lib/browserBuilder/lineChanges';
import { asAdded } from '@/components/code/DiffView';
import type { BuildSession } from '@/lib/browserBuilder/loop';
import { changedFiles, doingNow, phaseWhy } from '@/lib/browserBuilder/cardNotes';

const LOOKED = {
  web: ['research', 'Searched the web for'], docs: ['research', 'Read the documentation for'], open: ['research', 'Opened'],
  read: ['read', 'Read'], search: ['read', 'Searched the code for'], app: ['connected', 'Read from the connected app:'], skill: ['read', 'Read the working rules for'],
} as const;
/** The look-ups that read the person's own project, not published documentation. */
const OWN: Array<[RegExp, string]> = [
  [/^(github )?checks$/i, 'Read the checks on GitHub'], [/^database logs?\b.*/i, 'Read the errors and health of the database'],
  [/^database function (.+)$/i, 'Read the database function $1'], [/^database$/i, 'Read the tables of the database'],
];
const lookedText = (kind: string, said: string, what: string) => {
  const own = kind === 'docs' ? OWN.find(([form]) => form.test(what)) : undefined;
  return own ? what.replace(own[0], own[1]) : `${said} ${what}`;
};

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
function timing(id: string, running: boolean, sawItRun: boolean): { start: number; end?: number } | undefined {
  try {
    const key = 'xroga-build-time2:' + id;
    let time = JSON.parse(localStorage.getItem(key) ?? 'null') as { start: number; end?: number } | null;
    if (running && (!time || time.end)) time = { start: time?.start ?? Date.now() };
    // Only the moment the work is seen to finish is its end. Opened later, the length is unknown and not named.
    else if (!running && sawItRun && time && !time.end) time = { ...time, end: Date.now() };
    if (time) localStorage.setItem(key, JSON.stringify(time));
    return time ?? undefined;
  } catch { return undefined; }
}

/** A build's work in the Workspace's own thinking line: the same component and rows every reply uses. */
export default function BuildThinking({ session, running }: { session: BuildSession; running: boolean }) {
  const [mounted] = useState(() => Date.now());
  const [time, setTime] = useState<{ start: number; end?: number }>();
  const ran = useRef('');
  useEffect(() => {
    if (running) ran.current = session.id;
    setTime(timing(session.id, running, ran.current === session.id));
  }, [session.id, running]);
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
  // What the builder looked up comes first, as it did: each search, page, document, file or connected app it read, with
  // what came back behind the row (as the OpenHands search and file views do).
  (session.lookups ?? []).forEach((lookup, index) => lookup.asked.forEach((line, row) => {
    const [kind, ...rest] = line.split(': ');
    const what = rest.join(': ');
    const said = LOOKED[kind as keyof typeof LOOKED] ?? LOOKED.web;
    stream.push({ type: 'step', id: `look:${index}:${row}`, family: said[0], state: 'done', text: lookedText(kind!, said[1], what), evidence: { notes: lookup.found || 'Nothing was found.' } });
  }));
  // Short updates between the rows, saying what the rows under each one are for.
  const say = (id: string, text: string) => stream.push({ type: 'note', id: 'say:' + id, text });
  // The updates stay in the order they happened, so the whole story can be read back.
  const changedNames = changedFiles(session);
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
    // What the model has written of the file so far can be opened while it is still being written.
    const soFar = session.live?.[name];
    stream.push({ type: 'step', loose: true, id: 'writing:' + name, family: 'write', state: 'live', text: `${session.files[name] === undefined ? 'Writing' : 'Fixing'} ${name}`,
      ...(soFar ? { detail: `+${soFar.replace(/\n$/, '').split('\n').length}`, evidence: { diff: asAdded(soFar) } } : {}) });
  }
  // Files and checks are shown as the rows they are; no scripted sentence stands between them.
  session.check?.checked.forEach((text, index) => stream.push({ type: 'step', id: 'check:' + index, family: 'verify', state: 'done', text, evidence: { notes: found(text, session) } }));
  // What went wrong is said in everyday words; the raw message stays in the terminal for whoever wants it.
  // While the build is still working, what a check found is being fixed and is not shown: only a problem that is left is.
  if (!running) [...new Set(session.check?.failures.map(inPlainWords))].filter(Boolean).forEach((text, index) => stream.push({ type: 'step', loose: true, id: 'fail:' + index, family: 'issue', state: 'failed', text }));
  const doing = session.after ? 'Waiting for the change before this one' : doingNow(session);
  // One line for the phase now running, read from the session's own state. Planning has no event to report yet, so it says nothing.
  const why = running && session.after ? 'I start on this as soon as the change before it is finished, so that both are in the result.' : phaseWhy(session, running);
  // A file being written already has its own row, under the headline that names it. Saying it twice more read as the
  // same work being done three times over.
  const shown = session.status === 'writing' && stream.some((entry) => entry.id.startsWith('writing:'));
  if (why && !shown) say('now', why);
  if (running && doing && !shown) stream.push({ type: 'step', id: 'now', family: session.status === 'checking' ? 'verify' : session.status === 'planning' ? 'other' : 'write', state: 'live', text: doing });

  // The finished build's counts are in the header above and in the one summary below; a third copy here repeated them.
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
