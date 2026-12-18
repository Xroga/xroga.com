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

1. Loop core with tests, using injected model, check and save functions. Done.
2. Server route for builder model steps using the canonical tenant reservation. Done, off unless the server names one
   account in `XROGA_BROWSER_BUILDER_OWNER`; the caller must also pass the founder check (confirmed founder address,
   owner role, second factor), before the call and again just before dispatch.
3. Browser runner: sealed frame, error capture and control checks, with browser session storage. Done, without
   screenshots.
4. Workspace screen, the browser call to the model route (with its network caller review) and durable server
   sessions. Not started.
5. On 2026-12-07 the repository owner ruled that builder mode, like every Workspace mode, is for all signed-in users,
   not a founder preview. The route is open to any verified account, paid from its own plan balance, with the same
   tenant reservation and settlement; `XROGA_BROWSER_BUILDER=off` closes it. This replaces the one-account rule in
   step 2. The screen is `/workspace/builder`. Comparison with the current builder on real requests is still open.

Sub-agents, applications that need a server, WordPress, Shopify and connected apps are later phases.

## Security impact

- The loop, runner and browser storage have no screen that calls them, and no browser code calls the route.
- The route is absent (404) until the server names an account. It takes no effort, spend limit, model or identity from
  the request. Spending uses the existing reservation and settlement against the account's plan balance, and the
  provider call is cancelled when the caller leaves.
- Generated sites run in a sealed frame without an origin; their replies are read field by field.
- Browser-stored sessions are a convenience, not durable evidence (INV-09); step 4 still needs its own review of
  durable storage and tenant scope.

## Rollout and rollback

The new builder stays behind a server switch that is off by default. Rollback is turning it off; the current builder
remains until the new one passes phase 4. This change is removed by reverting it.

## 2026-12-08: release decision

The repository owner asked for the new builder to be the only builder, started from the chat prompt, and to release it.
This replaces the rules above where they differ:

- Every chat build request goes to the browser builder; `/workspace/builder` was never released. The earlier engine's
  code remains, unused by the chat, until it is removed.
- It also changes a selected GitHub repository, runs React, TypeScript and Python builds on pinned open runtimes in the
  sealed run frame, prepares a new private repository through the existing GitHub approval, and fills Supabase
  placeholders on the reader's device.
- Open gap against INV-09: sessions are kept in the reader's browser only. Durable server records, which this RFC
  required before release, are not built. A build is not durable evidence and the answer makes no such claim.
- Rollback is returning to the previous release; `XROGA_BROWSER_BUILDER=off` closes the model route.
