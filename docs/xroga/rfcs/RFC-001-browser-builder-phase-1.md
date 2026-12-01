# RFC-001: Browser-run builder, phase 1 (websites)

Status: design approved by the repository owner on 2026-12-01; the owner asked the same day to start phase 1.
This record is required by INV-01 and INV-02 because the new builder replaces a control plane.

## Problem

The current builder writes files in one pass, reviews their text and never runs the product. On 2026-12-01 a live
build shipped a script that could not run, and only a browser check found it. The owner requires that the builder
run what it builds, fix what fails, and say what was and was not checked, on the reader's own computer.

## Replacement

One loop: understand, plan, write, run, check, repair, report.

| Part | Where it runs | Authority |
| --- | --- | --- |
| Loop state, files, running and checking the site | The reader's browser | None: results are reported as checked in the browser |
| Model steps, usage reservation and settlement | The server, existing tenant dispatch | Server only (INV-03, INV-07) |
| Saved sessions | Browser first; durable server records before release | Server for any durable claim (INV-09) |
| GitHub, publishing, connected apps | Server, existing approval boundary | Unchanged (INV-06) |

Rules of the loop:

- Reasoning effort is `none` for a first attempt and `high` for a repair after a failed check.
- A build is `done` only when the checks of its latest files pass.
- It stops and asks the reader when the same failure returns with unchanged files, when a model step is refused, or
  after the reader cancels. It never loops silently and never reports unchecked work as done.
- State is saved after every step, so a closed tab continues from the last saved step.
- No step count, time or per-step length cap is added. Spending is bounded by the account's plan balance.

## Phase 1 scope and order

1. Loop core with tests, using injected model, check and save functions. **Done in this change. Not reachable.**
2. A server endpoint for builder model steps using the canonical tenant reservation, off behind a server flag.
3. Browser runner: sealed frame, console and error capture, control checks, then screenshots.
4. Workspace screen and durable saved sessions.
5. Switch on for the owner account only; compare with the current builder on real requests.

Sub-agents, applications that need a server, WordPress, Shopify and connected apps are later phases.

## Security impact of this change

None at run time: the added module has no caller, no network access and no credential access. Steps 2 and 4 need
their own review of authentication, tenant scope, cost and data handling before they are enabled.

## Rollout and rollback

The new builder stays behind a server switch that is off by default. Rollback is turning it off; the current builder
remains until the new one passes phase 4. This change is removed by reverting it.
