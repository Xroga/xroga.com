'use client';

import { useEffect, useState } from 'react';
import { ActivityTimeline } from '@/components/activity/ActivityTimeline';
import type { ActivityTimelineModel } from '@/lib/terminal/activityTimeline';
import type { StreamEntry } from '@/lib/terminal/processingStream';
import { withoutLongDashes } from '@/lib/longDashes';
import { lineChanges } from '@/lib/browserBuilder/lineChanges';
import type { BuildSession } from '@/lib/browserBuilder/loop';

/** Plans longer than this are work worth showing; a small job is just done. The check step is not counted. */
const PLAN_WORTH_SHOWING = 3;
const NOW_DOING = { planning: 'Thinking', writing: 'Writing the files', checking: 'Running and checking it', repairing: 'Fixing what failed' } as const;
const MARK = { pending: 'pending', active: 'active', done: 'done', failed: 'failed' } as const;

/** A build's work in the Workspace's own thinking line: the same component, rows and plan card every reply uses. */
export default function BuildThinking({ session, running }: { session: BuildSession; running: boolean }) {
  const [startedAt] = useState(() => Date.now());
  const [now, setNow] = useState(startedAt);
  useEffect(() => {
    if (!running) return;
    const clock = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(clock);
  }, [running]);

  const stream: StreamEntry[] = [];
  if (session.plan.length - 1 > PLAN_WORTH_SHOWING) session.plan.forEach((step, index) => stream.push(
    { type: 'note', id: step.id, text: withoutLongDashes(step.title), plan: true, planNumber: index + 1, planStatus: MARK[step.status as keyof typeof MARK] ?? 'pending' }));
  for (const name of Object.keys(session.files).sort()) {
    const before = session.base?.[name];
    const now_ = session.files[name]!;
    if (before === now_) continue;
    const change = before === undefined ? undefined : lineChanges(before, now_);
    stream.push({ type: 'step', id: 'file:' + name, family: 'write', state: 'done', text: `${change ? 'Edited' : 'Wrote'} ${name}`,
      detail: change ? `+${change.added} −${change.removed}` : `+${now_.replace(/\n$/, '').split('\n').length}`,
      // Opening the row shows what was written, as opening a command shows what it printed.
      evidence: { notes: change ? change.lines.map((line) => `${line.mark} ${line.text}`).join('\n') : now_ } });
  }
  session.check?.checked.forEach((text, index) => stream.push({ type: 'step', id: 'check:' + index, family: 'verify', state: 'done', text }));
  session.check?.failures.forEach((text, index) => stream.push({ type: 'step', id: 'fail:' + index, family: 'issue', state: 'failed', text }));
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
  return <ActivityTimeline model={model} now={now} runStartedAt={startedAt} pendingLabel={doing ?? 'Working'} stream={stream} startOpen />;
}
