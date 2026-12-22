# Workspace Batch 2 — zero artificial latency audit (first pass)

Date: 2026-12-22. Branch: `claude/workspace-batch2-speed-20261222` (local, not pushed), cut from
`origin/claude/extension-1214` at `c2b3566e8`. The live release (`1299aca7`) is not on GitHub, so this audit
reads the newest pushed code, not exactly what is live.

## The NexusAI delay is a donor defect, not an Xroga cost

The Batch 2 review found that NexusAI (entry 27) waits for a whole completion, splits it on spaces and sleeps
20 ms per word: about 10 s added to a 500-word answer. That is a bug in the donor, used as a warning. Xroga
does not contain it (checked below), will not import it, and now has a test that fails if the pattern appears.
Per the owner's amendment, NexusAI is dropped as the reference for entry 27.

## What was checked and found

| Area | Finding | State |
|---|---|---|
| Model streaming (`backend/src/ai/openaiCompat.ts`) | Real provider streaming (`stream: true`); each delta goes to the reader with no await in the per-chunk loop | Good. Guarded by test |
| Partial relay (`backend/src/ai/progressChannel.ts` `partialReporter`) | First delta shown at once, later ones batched 150 ms apart. **Defect:** text that arrived less than 150 ms after the last send stayed hidden until the next delta, so a provider pause left the newest words invisible | **Fixed:** trailing flush. Tests added |
| Finished reply paint (`frontend/src/lib/streamText.ts`) | Already instant (one paint, no timer) | Good. Guarded |
| Word-by-word typewriter (`frontend/src/components/terminal/AgentTypewriterText.tsx`) | 22 ms per word component, imported nowhere | **Removed** |
| Greetings and small talk (`semanticRequestPlanner.ts` `planProtocolSocialTurn`) | Answered with no model call | Good |
| Builder skills (`backend/src/ai/builderSkills.ts`) and computer playbooks | Progressive disclosure: catalog line per skill, bodies only when chosen | Good |
| Capability catalog in the planner prompt (`semanticRequestPlanner.ts`) | Every registered capability was sent on every plan. Fine at 12, breaks at 500+ | **Fixed:** registry discovery (below) |
| Deploy check (`backend/src/lib/deployVerify.ts`) | Fixed 3 s pause between checks; a 200 that was not HTML yet re-requested with no pause at all | **Fixed:** 250 ms doubling to 3 s, every failed check waits, last wait stops at the deadline. Tests added |
| Plan gate (`frontend/src/context/TerminalChatContext.tsx` ~3066–3150, `lib/writeWhilePlanning.ts`) | The answer is written in parallel with the planner, but nothing is shown until the planner returns. Time to first visible text = the slower of planner and first token | **Open — needs owner decision** (see next steps) |
| Planner stall hedge (`TerminalChatContext.tsx` ~3093) | A 12 s timer aborts a stalled plan request and asks again | Open: keep until measured; a hedged parallel request would cost a second model call |
| Saved notes before planning (`backend/src/routes/phase1.ts` ~527) | Memory read awaited before the planner call. It is planner input, so it cannot simply overlap | Open: measure first |
| `SOFTWARE_AGENT_MAX_ITERATIONS = 60`, `conversationContext.ts MAX_TURNS = 4` | The second is unused code. The first is a real cap; it needs a checkpoint/resume path before it can be lifted safely | Open |
| Next.js `maxDuration` | None set in the frontend | Good |

## Capability registry (extended, not replaced)

`backend/src/ai/universal/capabilityRegistry.ts` already existed (12 capabilities). It now also has:

- optional discovery metadata per capability: `core`, `keywords`, `operations`, `tools`, `dependencies`,
  `environments`, `compatibility`, and a lazy `load()` for heavy implementations;
- a word index built once at registration, so a request only touches capabilities that share its words;
- `discover(request)`: rarity-weighted match, at least two shared words, greetings select nothing;
- `forPlanner(request)`: the full catalog while there are 40 or fewer capabilities (today's behaviour is
  unchanged), otherwise core capabilities plus the discovered ones;
- `load(id)` once per process, shared by concurrent callers, retried after a failure;
- `recordRun` / `performance(id)`: P50/P90/P95 over the last 256 runs in this process (not durable);
- `run(id)`: readiness, input/output checks, lazy load and timing in one call.

`conversation.respond`, `research.public-web` and `software.implement` are marked core.
Measured in test: 5,004 registered capabilities, a "Hello" planner list holds only `conversation.respond`, and
discovery stays under 5 ms per request (assertion bound; local runs are far below it).

## Regression guard

`backend/src/ai/latencyGuard.test.ts` runs with the normal backend tests and fails on:
split-text loops that wait on a timer (the NexusAI pattern), word-by-word typewriters over received text,
a timer in the finished-reply paint, a first delta held back (barrier test), and any await inside the model
stream's per-chunk loop.

## Second pass (same day): limits lifted and waits removed

- **Planner no longer delays the first words.** The early answer is painted as it streams
  (`writeWhilePlanning.ts` `EarlyPreview`) and retracted once only if the plan turns out to be a build or action.
- **Model time limit is now silence, not total time.** `openaiCompat.ts` `watchSilence` re-arms on every byte;
  `builderAttempt.ts` does the same in stream mode. A model that keeps writing is never cut off; one that goes
  silent still fails with `generation_timeout`. Endless output is still stopped by the output cap (cost guard).
- **Builder lookups:** no one-lookup-per-step limit (`loop.ts`); a lookup repeats while it finds new files or
  notes. The lookup route (`routes/browserBuilder.ts` `/look`) now reads the repository, web search, docs,
  connected apps and open source at the same time instead of repository first.
- **Computer agent:** no 30-action cap per batch (`computerStep.ts`). Every action still passes the same
  approval and runs in order, stopping at the first failure. The agent already had no step limit.
- **Deploy check:** backoff 250 ms → 3 s instead of fixed pauses (`deployVerify.ts`).
- **DeepSeek Harness PTC** (MIT, master `9e7a0955`) was read: `PtcCalls` admits one program per session,
  waits only for cancelled predecessors, and cancels on sandbox-mode or workspace-root change. Xroga's
  equivalent is the computer step's `also`/`next` batching (read-only looks and the other workers run side by
  side; anything that changes the computer keeps its order). No second orchestrator was added (INV-01/02).

Kept on purpose (these are genuine guards, not artificial limits): provider pacing `MODEL_PROVIDER_BUSY`,
cost reservation, output-token caps, tenant checks, approval boundaries, secret-file filtering.

## Check results

- Backend and frontend `tsc --noEmit`: clean.
- Targeted tests for every changed file pass (computer step and builder routes 80/80, builder attempt 41/41,
  model transport 39/39 and 23/23, browser builder 111/111, write-while-planning 12/12, registry 123/123).
- Full backend suite: 6,025 tests, 5,972 pass, 27 fail, 1 cancelled, 25 skipped. The failures need Python,
  Playwright browsers, a database, or Whop/OAuth/Supabase/Vercel/KMS secrets, none of which are on this
  machine. The two that were not obviously environmental (`projectRuntime`, `diagnosticCommands`) fail the
  same way on the original commit `c2b3566e8` ("Production CredentialVault KMS is not configured").

## Entries 21–40: status in Xroga

Two kinds of work come out of the review: behaviour of Xroga itself, and know-how the builder applies to the apps
it makes for people (`backend/src/ai/builderSkills.ts`, read only when the planner picks the skill).

| # | Source | In Xroga itself | In the builder's skills |
|---|--------|-----------------|-------------------------|
| 21 | webhook claim and cleanup | **Defect found and fixed:** a server that died after saving a Whop receipt left every retry answered 503 forever, so a paid plan might never be applied. The receipt is now taken over after five minutes, by one delivery only, with a growing claim number; a handler that lost its claim cannot change the outcome (`routes/billingWebhook.ts`, `billingWebhookClaim.test.ts`). | Done (`payments-and-billing`). |
| 22 | media artifacts and jobs | No provider webhook for media exists in Xroga, so there is nothing to make idempotent. Builder revisions already carry a content hash and revision number, and delivery checks them. A membership event applied late no longer undoes a newer one. | Done (`files-and-background-work`, `payments-and-billing`). |
| 23 | accounting events | Already met: one reservation per user and idempotency key, exact settlement evidence checked. | Already covered (append-only ledger). |
| 24 | billing sweeps | **Open, owner decision:** a budget hold left by a dead server, or by a call with no evidence of cost, stays held until the billing cycle ends. Giving it back or charging an estimate is a money decision. | Already covered (check pending payments on a schedule, stable pages). |
| 25 | usage and price | Already met: a model without a price is refused, and a cut reply is settled with a figure marked `estimate:`. | Done: unknown cost shown as unknown (`ai-features`). |
| 26 | refunds and ownership | Xroga issues no refunds itself; refund events from Whop go through the same claimed webhook as payments. | Done: refund once per job (`payments-and-billing`). |
| 27 | NexusAI (replaced as reference) | Done: no 20-message window. `frontend/src/lib/browserBuilder/recall.ts` keeps the first, the latest and any older message or request that shares the new request's distinctive words (`recall.test.ts`: a requirement 30 turns back is recalled). No duration rule; no fake streaming (`latencyGuard.test.ts`). | n/a |
| 28 | buildproven | Done in the Whop path: see 21. | Done: receipt vs applied states, outbox, retry applies a receipt saved before a crash (`payments-and-billing`). |
| 29 | saasaloy | Capability registry with neutral contract and lazy load (first pass). | Already covered (`payments-and-billing` adapters with stand-ins). |
| 30 | supabase | Done: Builder can ask what the connected database holds (tables, columns, keys, access rules, functions, storage, migration history). Missing, unreadable and empty are said apart, and open tables or bypassing views are pointed out (`builder/data/databaseReport.ts`). Run on a real Postgres engine, not yet on a live Supabase project. | Already covered (`accounts-and-database`: RLS, two-account proof, migrations). |
| 31 | neon | Not changed. | Already covered (preview gets its own branch or copy of data). |
| 32 | redis | Not changed. | Done: save result before acknowledging, claim generation number, reclaimed job checks receipts (`files-and-background-work`). |
| 33 | hasura | Already met: `GET /api/swarm/runs/:id` returns current status and output on every poll plus events after the cursor, and says when older events were dropped; sign-in and owner are checked. Browser builds are read from local storage at once by a new view. | Done: snapshot on (re)connect, no repeated completion, re-check on role change (`live-updates-and-chat`). |
| 34 | duckdb | n/a | Done: DuckDB-WASM for large CSV/Parquet, first rows early, cancel, totals checked (`charts-and-reports`, `files-and-background-work`). |
| 35 | clickhouse | Process-local P50/P90/P95 in the capability registry; no analytics store added (not justified by volume yet). | n/a |
| 36 | airbyte | n/a | Done: shared position only after every stream writes; reset only the changed stream (`files-and-background-work`). |
| 37 | dbt | Builder lookups already add dependent files (`dependentNotes`). | Done: new `monorepo-and-incremental-builds`. |
| 38 | infisical | Existing vault and secret-file filtering kept. | Done: new `secrets-and-config`. |
| 39 | docker compose | Deploy check waits for a real HTML answer with backoff (`deployVerify.ts`). | Already covered (`server-and-api` compose with health-ordered start). |
| 40 | workers-sdk | n/a | Done: new `deploy-and-hosting` (dry run never publishes, release id, verify the live version, reconcile a lost reply, rollback separate from migrations). |

Limits reviewed and kept, with the reason:
- `SOFTWARE_AGENT_MAX_ITERATIONS = 60` is a cost guard with its own protection test, in the older engine that is not on the chat path.
- `routes/computer.ts` `MAX_TOKENS = 12_000` and `routes/localBrowser.ts` `MAX_IMAGES_PER_TURN = 3` belong to the computer agent and browser agent, which other developers own; left for them.

Composio apps, plugins and custom MCPs in the Workspace are being done in a separate session on its own branch.

## Entry-27 references, read at source (engineering references, not runtime dependencies)

| Reference | Licence, commit read | Adopted in Xroga | Avoided (inherited limit) |
|-----------|----------------------|------------------|---------------------------|
| Vercel Chatbot | Apache-2.0, `a8989b5` | The resumable-stream idea, done for real (see below). | `export const maxDuration = 60`; `stopWhen: isStepCount(5)`; `smoothStream({ chunking: "word" })`. Its resume route `app/(chat)/api/chat/[id]/stream/route.ts` only returns 204, so its advertised resume does not work. |
| Vercel AI SDK | Apache-2.0, `c8bde59` | Confirms Xroga's design: tool calls in one step start together with results kept in order, nothing new starts after cancel or failure (`tool-call-concurrency.ts` `mapWithConcurrency`); approval decided per call (auto, ask the user, denied) before execution. | `generateText` default `stopWhen = isStepCount(1)`; `smoothStream` pacing. |
| assistant-ui | MIT, `2cbc312` | n/a (Xroga already paints text as it arrives). | `useSmooth` reveals received text frame by frame with a drain time. |
| LangGraph JS | MIT, `bb9e12c` | Interrupt-before for approval maps to Xroga's existing approval boundary; no new graph runtime (INV-01/02). | Default `recursionLimit` 25 steps. |
| Microsoft Agent Framework | MIT, `7e23e3f` | Read-only tools marked never-require-approval matches Xroga's free reads; background agents run concurrently, like the computer agent's side-by-side workers. | Agent loop `DEFAULT_MAX_ITERATIONS = 10`. |

**New: a dropped chat answer is rejoined, not lost and paid twice.** Before, when the browser connection broke
mid-answer, the server kept writing and charged for the answer (only web search stopped), but the result could
not be delivered and the person had to ask again. Now each chat request carries a turn id
(`X-Xroga-Turn`, `frontend/src/lib/api.ts` `phase1ChatWithProgress`). On a broken stream the browser reconnects
up to three times (0.3 s, 1 s, 3 s) with the same id. The server (`backend/src/ai/turnRelay.ts`, wired in
`routes/phase1ChatProgress.ts`) shows the draft and progress so far and then the rest live, or the finished reply
at once, with no second model call. Turns are keyed by the verified user from `phase1AuthMiddleware` plus the id,
so one person never reaches another's turn. Server failures (5xx) are not replayed. A turn whose handler goes
silent for 5 minutes is given up and anyone waiting is told to send again. Finished replies are kept 10 minutes.
This is process memory, not durable storage: a reconnect that reaches another server instance runs the request
again as before. Tests: `backend/src/routes/phase1ChatResume.test.ts` (5), `frontend/src/lib/chatTurnReconnect.test.ts` (4).

The latency guard now also fails on these inherited defaults: `maxDuration` exports, `smoothStream`, small fixed
step counts, small `recursionLimit`, `useSmooth`.

## One chat, several products

**Defect found and fixed.** Builder always edited the newest build of a chat, so "make a game" after a website started inside the website's files. Builds are now grouped into projects. The request's own words pick the likely project, and the model may answer that another project, or a new one, is meant. Files of one project enter another only when asked. Changes to one product no longer push another product's saved build out of storage. The computer agent's own notes still name only the newest build.
## Not done, stated plainly

- No live P50/P90/P95 before/after numbers: they need the running API with real model credentials. Nothing
  here claims a measured production speedup.
- Trace: one turn id now joins the browser's marks (`lib/turnTiming.ts`) and the server's (`ai/turnTrace.ts`) for the answer request. The planning call before it and Builder steps are not in the trace. Before this: none across UI → API → model → first delta.
- The parts of each upstream repository that the review names were read at a pinned commit for entries 21–40, not every file. Not read: LiteLLM-style price resolvers (25 `resolver.py`, `pricing.py`), 22 `billing.py`, 24 `ai-chat/tools.ts` and `billing-settlement.ts`.
- Chat turn rejoin is per server instance. Making it survive across instances needs a shared store (for example
  the existing database) and is not done.
- Stop now reaches the server (`POST /api/phase1/chat/stop`, owner-scoped by the same turn key). The model call in
  flight is cancelled and no further call is admitted, all through the one model transport. A streamed reply is
  settled on what had actually streamed, as any cut reply already was. Limits: a buffered (non-streaming) call
  that was already sent may still be billed by the provider for the whole reply; non-model work already running
  (a web read, an app action) finishes; and like rejoin, Stop is per server instance. Not proven live.
- Found and fixed while doing that: the earlier rejoin commit sent an `X-Xroga-Turn` header that the API's CORS
  list did not allow, so a cross-origin browser would have had its streamed chat request refused at preflight.
- Runtime items that need real infrastructure to prove: the database report on a live Supabase project (30), preview
  database branches (31), durable queue fence (32), webhook crash-after-receipt test on the live billing path (28).
- The multi-project acceptance test covers the Builder steps (`projects.test.ts`). Its research step and its computer-agent step with a real device receipt are not covered.
- Deploy order: the API first, then the website. The older API refuses the new `projects` field, so Builder edits would fail with 400.
- `mission-check.mjs` fails on two older missions that name `frontend/src/lib/onboarding.test.ts`, a file missing before this work. The Batch 2 mission passes the same rules on its own.
- The recorded security reviews of `billingWebhook.ts` and `providerTransports.ts` describe earlier versions and need a fresh review before release.
- Nothing pushed or deployed.
