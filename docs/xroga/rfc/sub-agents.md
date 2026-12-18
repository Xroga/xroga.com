# RFC: durable sub-agent orchestration (extension of the task graph, not a new orchestrator)

Status: live since release 6e22f557 (routes under /api/swarm/subagents; table sub_agent_runs applied). Not yet shown in the UI.

## Decision (INV-01 / INV-02)
No new scheduler. `backend/src/ai/taskGraph.ts` and `taskGraphRunner.ts` already hold the persisted snapshot, task states, `dependsOn` edges, `recoverGraph`, `propagateBlocked`, `CheckpointStore`. `backend/src/ai/subAgents.ts` adds only what a parent agent needs on top of them. Evidence of the call path: `taskGraphRunner` had no production caller before this change (only tests), so there is no second live control plane to collide with. Wiring it into the Swarm route is the next step and needs its own review.

## What it does
- Children are added while the run is going (`ctx.spawn`), each with its own id, prompt and dependencies. A join task may depend on all children and receives their results.
- A task starts the moment its dependencies have succeeded. There is no round size and no maximum child count (a test runs 40 at once).
- Guards: unknown dependency, duplicate id, dependency cycle, a child repeating an ancestor's own request, and nesting deeper than 32. A rejected spawn adds nothing.
- Cancel reaches the task, everything it spawned and everything waiting on it: running work is aborted, pending work is recorded as skipped.
- Every state change is checkpointed. After a restart, a task found `running` goes back to `pending`, keeps its attempt count, and finished work is not repeated.
- A failed child blocks only what depends on it.

## Boundaries
- The executor supplied by the caller must make model calls through `withTenantModelReservation`; nothing here reaches a provider (INV-07).
- Tenant and user come from the verified server identity of the run, never from the task list or model text (INV-03/05).
- Results are model output and carry no authority; completion needs evidence, as in the existing runner (INV-04, INV-10).

## Not done
1. A durable `CheckpointStore` backed by the database. Migration `supabase/migrations/20261219000000_sub_agent_runs.sql` is written and unapplied (additive table, tenant-scoped, RLS on).
2. Wiring into the Swarm route and the pipeline, and a live end-to-end run.
3. Progress events to the UI.
Rollback: nothing is wired, so removing the two files restores the previous state.
