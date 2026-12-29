// The run's plan as a checklist. Every state comes from the loop (observed results and verified checks), never from the model's own words:
// verified = the milestone's check was seen on the page; reported = the model says it is done and nothing independent confirms it.
import { Circle, CircleAlert, CircleCheck, CircleHelp, LoaderCircle, Pause, RotateCw } from 'lucide-react';
import type { ToolRow } from '@src/ui/protocol';
import styles from './plan-card.module.css';
import type { Milestone, MilestoneStatus, PlanSnapshot } from '@src/agent/task-plan';

const LABEL: Record<MilestoneStatus, string> = {
  pending: 'Pending',
  working: 'Working',
  verified: 'Completed and verified',
  reported: 'Reported done, not verified',
  recovering: 'Recovering',
  waiting: 'Waiting for you',
  blocked: 'Blocked',
};

/** The newest plan in a run's rows, or undefined when the run has none (a simple task shows no checklist). */
export function latestPlan(rows: ToolRow[]): PlanSnapshot | undefined {
  for (const row of [...rows].reverse()) {
    if (row.tool !== 'plan') continue;
    const plan = (row.result as { data?: { plan?: PlanSnapshot } } | undefined)?.data?.plan;
    if (plan && Array.isArray(plan.milestones) && plan.milestones.length) return plan;
  }
  return undefined;
}

/** The look of each state: the Workspace's marks (a spinner for the step running now, a tick when done, a number for steps to come). */
function stateOf(status: MilestoneStatus): 'pending' | 'active' | 'done' | 'unverified' | 'recovering' | 'waiting' | 'blocked' {
  switch (status) {
    case 'working': return 'active';
    case 'verified': return 'done';
    case 'reported': return 'unverified';
    default: return status;
  }
}

function Mark({ status }: { status: MilestoneStatus; index?: number }) {
  const state = stateOf(status);
  // Steps to come show an empty circle, not a number: the list is kept up to date as the run learns more, and a number would go stale.
  if (state === 'pending') return <span className={styles.mark} aria-hidden="true"><Circle className={styles.icon} strokeWidth={1.6} /></span>;
  const Icon = state === 'active' ? LoaderCircle : state === 'done' ? CircleCheck : state === 'unverified' ? CircleHelp : state === 'recovering' ? RotateCw : state === 'waiting' ? Pause : CircleAlert;
  return <span className={styles.mark} aria-hidden="true"><Icon className={styles.icon} strokeWidth={state === 'done' ? 2.6 : 2} /></span>;
}

function Item({ m, index }: { m: Milestone; index: number }) {
  return (
    <li className={styles.step} data-status={m.status} data-state={stateOf(m.status)}>
      <Mark status={m.status} index={index} />
      <span className={styles.text}>
        <span className={m.status === 'working' || m.status === 'recovering' ? 'font-medium' : ''}>{m.title}</span>
        <span className="sr-only">{`: ${LABEL[m.status]}`}</span>
        {m.status === 'recovering' || m.status === 'waiting' || m.status === 'blocked' || m.status === 'reported' ? <span className="ml-1 text-xs opacity-80">{`(${LABEL[m.status]})`}</span> : null}
        {m.note ? <span className={styles.note}>{m.note}</span> : null}
      </span>
    </li>
  );
}

/** A run that is not working now has no step in progress: a step it left working or recovering is shown as not finished, never with a spinner. */
export function settledPlan(plan: PlanSnapshot): PlanSnapshot {
  return {
    ...plan,
    milestones: plan.milestones.map(m => (m.status === 'working' || m.status === 'recovering' ? { ...m, status: 'pending' as MilestoneStatus, note: 'Not finished: the run stopped before this step' } : m)),
  };
}

export function PlanChecklist({ plan: shown, live = true }: { plan: PlanSnapshot; live?: boolean }) {
  const plan = live ? shown : settledPlan(shown);
  const done = plan.milestones.filter(m => m.status === 'verified' || m.status === 'reported').length;
  return (
    <section aria-label="Task plan" data-role="plan" className={styles.card}>
      <h3 className={styles.title}>
        <span>Plan</span>
        <span className={styles.count}>{`${done} of ${plan.milestones.length}`}</span>
      </h3>
      <ol className={styles.list}>
        {plan.milestones.map((m, index) => <Item key={m.id} m={m} index={index} />)}
      </ol>
    </section>
  );
}
