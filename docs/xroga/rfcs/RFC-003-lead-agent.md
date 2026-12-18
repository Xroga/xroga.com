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

## Without a computer

The planner already names what a message needs. When it needs both software and a connected app, the page hands the
message to the lead with `No computer is connected.`; the server then sends short specialist-only instructions. No
extra model call is made to decide this, and every other message keeps its usual path.

With only the browser extension connected, every message reaches the lead first (as with a computer). It hands back
anything that needs no work on a website and at most one other specialist, and a first answer of its own is handed back by
the server too, so ordinary answers keep their search and presentation.

## Handover rules

- A worker's result is its receipt. The lead does not read, list, open or rebuild to check it.
- A known next step travels with the current call (`next`); parts that do not need each other run beside it (`also`).
- A specialist job that succeeded is never run again in the same task; its receipt is returned instead.
- Three failed steps in a row tell the model to change method or worker, or stop and say why. No extra model call
  watches the work.

## Taken from open-source agents (2026-12-10)

Ideas only, written fresh in TypeScript. No code copied and no dependency added. Targeted reading of the code named
below, not of whole repositories.

| Source (licence) | Read | Taken | Not taken, and why |
| --- | --- | --- | --- |
| Microsoft Agent Framework (MIT) | Magentic progress ledger and stall counts | Stop on lack of progress, counted in code | A model-written ledger every turn: slow, and it is the rechecking loop the owner does not want |
| AgentLedger, Temporal (Apache, MIT) | Tool idempotency, retry policy | A finished job is not run twice; final errors are not retried (already so) | Temporal server: a second engine |
| LangGraph (MIT) | Parallel step runner | Run independent workers together and keep each one's result | The graph runtime |
| Google ADK, OpenAI Agents SDK (Apache, MIT) | Agent transfer, handoff history, tool batches | One short brief per worker; approvals one at a time | Passing the conversation on |
| A2A (Apache) | Task states and skills | A worker says done, failed or waiting for the person | The protocol itself: our workers are in one product |
| CAMEL (Apache) | Failure strategies | Retry, then another method or worker | A model call that scores each result |
| Agno (Apache) | Team modes | A one-specialist request goes straight to it (already so) | Broadcast to every agent |
| AgentScope, PydanticAI, Hovborg multi-agent (Apache, MIT, MIT) | File lists only | Nothing | Not read in depth |
| Phoenix (Elastic 2.0), Promptfoo (MIT) | Licences and file lists only | Nothing yet | Tracing and eval are separate work; Phoenix code may not be reused in a hosted service |

## Impact

Auth, tenant, credentials, billing: unchanged. Egress: no new network caller or destination. Cost: a lead task that
builds adds the lead's own model steps to the builder's, from the same plan balance. Schema: none.

## Rollback

Return to the previous release. `XROGA_COMPUTER_CONNECT=off` closes the lead; builds and answers keep working.
