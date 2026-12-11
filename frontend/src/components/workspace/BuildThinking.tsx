'use client';

import { useEffect, useState } from 'react';
import { ActivityTimeline } from '@/components/activity/ActivityTimeline';
import type { ActivityTimelineModel } from '@/lib/terminal/activityTimeline';
import type { StreamEntry } from '@/lib/terminal/processingStream';
import { withoutLongDashes } from '@/lib/longDashes';
import { lineChanges } from '@/lib/browserBuilder/lineChanges';
import { asAdded } from '@/components/code/DiffView';
import { progressNote, stillWorking } from '@/lib/browserBuilder/progressNote';
import type { BuildSession } from '@/lib/browserBuilder/loop';

/** Plans longer than this are work worth showing; a small job is just done. The check step is not counted. */
const PLAN_WORTH_SHOWING = 3;
const NOW_DOING = { planning: 'Thinking', writing: 'Writing the files', checking: 'Running and checking it', repairing: 'Fixing what failed' } as const;
const MARK = { pending: 'pending', active: 'active', done: 'done', failed: 'failed' } as const;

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

/** The notes of each build, kept while the page is open so leaving a chat and coming back does not lose them. */
const NOTES = new Map<string, string[]>();

/** A build's work in the Workspace's own thinking line: the same component, rows and plan card every reply uses. */
export default function BuildThinking({ session, running }: { session: BuildSession; running: boolean }) {
  const [startedAt] = useState(() => Date.now());
  const [now, setNow] = useState(startedAt);
  useEffect(() => {
    if (!running) return;
    const clock = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(clock);
  }, [running]);

  const minutes = Math.floor((now - startedAt) / 60_000);
  const notes = NOTES.get(session.id) ?? [];
  const reached = running ? progressNote(session) : undefined;
  const waiting = running ? stillWorking(session, minutes) : undefined;
  for (const note of [reached, waiting]) if (note && !notes.includes(note)) notes.push(note);
  if (notes.length) NOTES.set(session.id, notes);

  const stream: StreamEntry[] = [];
  if (session.plan.length - 1 > PLAN_WORTH_SHOWING) session.plan.forEach((step, index) => stream.push(
    { type: 'note', id: step.id, text: withoutLongDashes(step.title), plan: true, planNumber: index + 1, planStatus: MARK[step.status as keyof typeof MARK] ?? 'pending' }));
  for (const name of Object.keys(session.files).sort()) {
    const before = session.base?.[name];
    const now_ = session.files[name]!;
    if (before === now_) continue;
    const change = before === undefined ? undefined : lineChanges(before, now_);
    stream.push({ type: 'step', loose: true, id: 'file:' + name, family: 'write', state: 'done', text: `${change ? 'Edited' : 'Wrote'} ${name}`,
      detail: change ? `+${change.added} −${change.removed}` : `+${now_.replace(/\n$/, '').split('\n').length}`,
      // Opening the row shows what was written, as opening a command shows what it printed.
      evidence: { diff: change ? change.lines : asAdded(now_) } });
  }
  session.check?.checked.forEach((text, index) => stream.push({ type: 'step', loose: true, id: 'check:' + index, family: 'verify', state: 'done', text, evidence: { notes: found(text, session) } }));
  session.check?.failures.forEach((text, index) => stream.push({ type: 'step', loose: true, id: 'fail:' + index, family: 'issue', state: 'failed', text, evidence: { notes: text } }));
  // A quick small job needs no commentary; a planned or slow one says where it has got to.
  if (session.plan.length - 1 > PLAN_WORTH_SHOWING || minutes > 0) notes.forEach((text, index) => stream.push({ type: 'note', id: 'note:' + index, text: withoutLongDashes(text) }));
  const doing = NOW_DOING[session.status as keyof typeof NOW_DOING];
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
  return <ActivityTimeline model={model} now={now} runStartedAt={startedAt} pendingLabel={doing ?? 'Working'} stream={stream} memoryKey={`build:${session.request}`} startOpen />;
}
