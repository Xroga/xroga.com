# RFC: durable sub-agent orchestration (extension of the task graph, not a new orchestrator)

Status: live since release 6e22f557 (routes under /api/swarm/subagents; table sub_agent_runs applied). Control migration and the /dashboard/agents page follow in the next release.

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

## Status after the control migration

Applied to production: `20261219120000_sub_agent_control` (additive columns and four service-role functions).

- Cancellation is a database epoch (`cancel_generation`). Any instance can raise it; the instance working the run reads it on a one-second beat, aborts running tasks, skips pending ones, and records an acknowledgement. The API answers `cancellation_requested` until that acknowledgement exists. Sub-agent tasks only make model calls, so there is no external side effect to undo; a future tool-using task must declare its own compensation.
- A worker claim (`worker_id`, `heartbeat_at`) fences stale writers. A worker that loses the claim aborts its tasks and cannot save again. A claim older than 20 seconds can be taken over by a resume.
- A provider wait is stored as `wait_state = waiting_for_provider` with `wait_until` and shown on the sub-agent page.
- The page `/dashboard/agents` shows the stored tasks as a graph and as a Black Hole view. Nodes and lines are the stored tasks and relations only.

Proven by tests: two runner instances sharing one row (protocol test, not a real two-process Postgres test). Still to prove live: cancel from a second request while a run is in flight.

## Not done
1. Automatic delegation from Normal Chat (the page and the route exist; chat does not yet call them).
2. A streamed progress feed (the page polls the stored state every 1.5 s).
3. Compensation hooks for future tool-using sub-agent tasks.
