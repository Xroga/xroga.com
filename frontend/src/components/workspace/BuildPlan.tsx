'use client';

import { Circle, CircleCheck, CircleX, ListChecks, LoaderCircle } from 'lucide-react';
import { withoutLongDashes } from '@/lib/longDashes';
import type { BuildSession } from '@/lib/browserBuilder/loop';

/** Plans longer than this are work worth showing; a small job is just done. The check step is not counted. */
const PLAN_WORTH_SHOWING = 3;
const MARK = { active: LoaderCircle, done: CircleCheck, failed: CircleX } as const;

/** The build's plan, in a card of its own beside the thinking history, not inside it. Always shown, ticked as the work goes. */
export default function BuildPlan({ session, running }: { session: BuildSession; running: boolean }) {
  if (session.plan.length - 1 <= PLAN_WORTH_SHOWING) return null;
  const done = session.plan.filter((step) => step.status === 'done').length;
  return <section className="xv-plan" aria-label="Plan">
    <p className="xv-plan-head">
      <ListChecks aria-hidden="true" /><span>Plan</span><em>{done} of {session.plan.length} done</em>
    </p>
    <i className="xv-plan-bar" aria-hidden="true"><b style={{ width: `${Math.round((done / session.plan.length) * 100)}%` }} /></i>
    <ol>{session.plan.map((step) => {
      // A check that found problems is a failed step, not one still waiting.
      const status = !running && step.id === 'check' && session.check?.failures.length ? 'failed' : !running && step.status === 'active' ? 'pending' : step.status;
      const Icon = MARK[status as keyof typeof MARK] ?? Circle;
      return <li key={step.id} data-status={status} dir="auto"><Icon aria-hidden="true" /><span>{withoutLongDashes(step.title)}</span></li>;
    })}</ol>
  </section>;
}
