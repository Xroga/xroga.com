# RFC-003: One lead agent over the builder, the computer and the browser

Status: direction approved by the repository owner on 2026-12-10 ("Yes, one lead agent"). Not released.
This record is required by INV-01 and INV-02 because the computer task loop takes on a wider role.

## Problem

The builder, the computer connection and the browser extension each work alone. A request that needs two of them
("build this and save it on my PC") fails: the builder never tells the computer agent what it made, and nothing
registers the browser extension as a worker.

## Decision

The task loop of RFC-002 (`runTask` in the page, one billed model step per turn on the server) becomes the lead. It
is not a new engine: the same loop, route, reservation and permission modes. It calls the other parts as tools.

| Worker | Tool | Where it runs | Offered when |
| --- | --- | --- | --- |
| Browser builder (RFC-001), keeps its own plan, run and repair loop | `build` | The reader's browser | Always inside a lead task |
| Computer helper | file, command and window tools; `save_build` | The reader's computer | A computer is connected |
| Connected apps, through the same planner and chat route as a message | `app` | The server, with the person's approvals | Always inside a lead task |
| Browser extension, keeps its own loop | `browser` | The reader's Chrome | The extension is connected |

Rules:

- A question, or a request only to build, does not go through the lead's steps: it replies `workspace` and the
  faster existing path answers or builds.
- Workers hand over through the structured checkpoint, never by resending the conversation.
- App work keeps chat's approvals. A connect, choose or approve card goes to the person; the model never gets its
  link and is told nothing was done.
- The lead grants nothing. `build` runs in the browser and writes nothing outside it; every write on the computer or
  a website keeps its own approval.

## Order of work

1. `build` as a lead tool, and `save_build` saves what the browser builder made. (This change.)
2. Merge the browser backend, register the extension as the `browser` worker, and run the lead when only the
   extension is connected.
3. Connected apps as a lead tool (done), then as builder tools.

## Impact

Auth, tenant, credentials, billing: unchanged. Egress: no new network caller or destination. Cost: a lead task that
builds adds the lead's own model steps to the builder's, from the same plan balance. Schema: none.

## Rollback

Return to the previous release. `XROGA_COMPUTER_CONNECT=off` closes the lead; builds and answers keep working.
