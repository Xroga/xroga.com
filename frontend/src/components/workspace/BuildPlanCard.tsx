'use client';

import { ProcessingStream, useOpenRows } from '@/components/activity/ProcessingStream';
import type { PlanStep } from '@/lib/browserBuilder/loop';

/** A build's plan on the same card every other answer uses for its plan, each step marked from the build itself. */
export default function BuildPlanCard({ plan }: { plan: readonly PlanStep[] }) {
  const rows = useOpenRows();
  return <ProcessingStream rows={rows} entries={plan.map((step, index) => (
    { type: 'note' as const, id: step.id, text: step.title, plan: true, planNumber: index + 1, planStatus: step.status }
  ))} />;
}
