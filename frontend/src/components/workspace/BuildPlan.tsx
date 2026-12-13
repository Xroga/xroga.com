'use client';

import { useState } from 'react';
import { ChevronDown, Circle, CircleCheck, CircleX, ListChecks, LoaderCircle } from 'lucide-react';
import { withoutLongDashes } from '@/lib/longDashes';
import type { BuildSession } from '@/lib/browserBuilder/loop';

/** Plans longer than this are work worth showing; a small job is just done. The check step is not counted. */
const PLAN_WORTH_SHOWING = 3;
const MARK = { active: LoaderCircle, done: CircleCheck, failed: CircleX } as const;

// Kept outside the component, so a chat that is drawn again keeps the reader's choice.
const CHOSEN = new Map<string, boolean>();

/** The build's plan, in a card of its own beside the thinking history, not inside it. Open while it is being worked. */
export default function BuildPlan({ session, running }: { session: BuildSession; running: boolean }) {
  const [chosen, setChosen] = useState<boolean | undefined>(() => CHOSEN.get(session.id));
  const setOpen = (value: boolean) => { CHOSEN.set(session.id, value); setChosen(value); };
  if (session.plan.length - 1 <= PLAN_WORTH_SHOWING) return null;
  const done = session.plan.filter((step) => step.status === 'done').length;
  const open = chosen ?? running;
  return <section className="xv-plan" aria-label="Plan">
    <button type="button" className="xv-plan-head" aria-expanded={open} onClick={() => setOpen(!open)}>
      <ListChecks aria-hidden="true" /><span>Plan</span><em>{done} of {session.plan.length} done</em><ChevronDown aria-hidden="true" />
    </button>
    <i className="xv-plan-bar" aria-hidden="true"><b style={{ width: `${Math.round((done / session.plan.length) * 100)}%` }} /></i>
    {open ? <ol>{session.plan.map((step) => {
      // A check that found problems is a failed step, not one still waiting.
      const status = !running && step.id === 'check' && session.check?.failures.length ? 'failed' : !running && step.status === 'active' ? 'pending' : step.status;
      const Icon = MARK[status as keyof typeof MARK] ?? Circle;
      return <li key={step.id} data-status={status} dir="auto"><Icon aria-hidden="true" /><span>{withoutLongDashes(step.title)}</span></li>;
    })}</ol> : null}
  </section>;
}
