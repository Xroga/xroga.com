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
- Full backend suite in test mode: 6,132 tests, 6,117 pass, 1 fail, 14 skipped. The failure is the private-storage rule named
  below.
- Full frontend suite: 2,269 tests, 2,268 pass, 1 fail. The table test needs its maintenance runner and passes through it.
- No source file was changed during those runs, and both type checks pass on the same code. One more test, which pinned the old planning log line, failed in that run; it was updated afterwards and run again on its own, and is counted as a pass above.
- `browserReadOnlyTransport.security.test.ts` failed about one run in three: its proxy did not handle a reset on a
  connection it had refused. Fixed in the test; 12 of 12 runs pass. No check was removed.
- `scripts/security`: five files fail, in the same way on the original commit `c2b3566e8`: `audit-tenant-policies` and
  `source-lifetime-bindings` (out-of-date review records), `evaluate-phase-three` (a missing proof marker),
  `proxy-origin-fixture` (needs openssl) and `tenant-rls.database`. `check-runtime-config.mjs` also fails
  (`VERCEL_DEPLOYMENT_ID` undocumented), a gap that was there before.

## Entries 21–40: status in Xroga

Two kinds of work come out of the review: behaviour of Xroga itself, and know-how the builder applies to the apps
it makes for people (`backend/src/ai/builderSkills.ts`, read only when the planner picks the skill).

| # | Source | In Xroga itself | In the builder's skills |
|---|--------|-----------------|-------------------------|
| 21 | webhook claim and cleanup | **Defect found and fixed:** a server that died after saving a Whop receipt left every retry answered 503 forever, so a paid plan might never be applied. The receipt is now taken over after five minutes, by one delivery only, with a growing claim number; a handler that lost its claim cannot change the outcome (`routes/billingWebhook.ts`, `billingWebhookClaim.test.ts`). | Done (`payments-and-billing`). |
| 22 | media artifacts and jobs | No provider webhook for media exists in Xroga, so there is nothing to make idempotent. Builder revisions already carry a content hash and revision number, and delivery checks them. **Correction:** this table said that a late membership event no longer undid a newer one; it still could. It is fixed now, see 26. | Done (`files-and-background-work`, `payments-and-billing`). |
| 23 | accounting events | Already met: one reservation per user and idempotency key, exact settlement evidence checked. A reused key whose stored details differ is refused by the caller, not by the database function. | Already covered (append-only ledger). |
| 24 | billing sweeps | Done (owner decision 2026-12-22): a model call's budget hold left by a dead server, or by a call with no evidence of cost, is charged for what was sent after two hours and the rest is returned. Web and voice holds still wait for the cycle to end. **Defect found and fixed:** 1,000 web or voice holds in front would have kept every model hold behind them locked. | Already covered (check pending payments on a schedule, stable pages). |
| 25 | usage and price | Already met: a model without a price is refused, and a cut reply is settled with a figure marked `estimate:`. | Done: unknown cost shown as unknown (`ai-features`). |
| 26 | refunds and ownership | Xroga issues no refunds itself; refund events from Whop go through the same claimed webhook as payments. **Gap closed:** a membership event now makes Xroga read the membership from Whop itself, so events in any order end at what Whop holds. If that read fails, the event is used as before. **Two faults found and fixed on the way:** a failed payment's own status was saved as the membership's, and Whop's newer names for the billing period were not read (`services/whopCheckoutOwnership.ts`). | Done: refund once per job (`payments-and-billing`). |
| 27 | NexusAI (replaced as reference) | Done: no 20-message window. `frontend/src/lib/browserBuilder/recall.ts` keeps the first, the latest and any older message or request that shares the new request's distinctive words (`recall.test.ts`: a requirement 30 turns back is recalled). No duration rule; no fake streaming (`latencyGuard.test.ts`). | n/a |
| 28 | buildproven | Done in the Whop path: see 21. | Done: receipt vs applied states, outbox, retry applies a receipt saved before a crash (`payments-and-billing`). |
| 29 | saasaloy | Capability registry with neutral contract and lazy load (first pass). | Already covered (`payments-and-billing` adapters with stand-ins). |
| 30 | supabase | Done: Builder can ask what the connected database holds (tables, columns, keys, access rules, functions, storage, migration history). Missing, unreadable and empty are said apart, and open tables or bypassing views are pointed out (`builder/data/databaseReport.ts`). Run on a real Postgres engine, not yet on a live Supabase project. | Already covered (`accounts-and-database`: RLS, two-account proof, migrations). |
| 31 | neon | Already met for Builder in the chat: a build's database changes run on a throwaway Postgres or SQLite with a row in each table before the reader sees them (`browserBuilder/sqlBranch.ts`). No paid provider branch is made per preview. | Already covered (preview gets its own branch or copy of data). |
| 32 | redis | Already met, now proven: the existing queue saves the result behind a generation fence, and a repeated delivery is acknowledged, not run again. Its migration was run twice on a throwaway PostgreSQL 17.5 and 22 of 22 checks passed. One connection was used, so true simultaneous claims were not tried. The age of waiting deliveries and the number of repeats are not measured. | Done: save result before acknowledging, claim generation number, reclaimed job checks receipts (`files-and-background-work`). |
| 33 | hasura | Already met: `GET /api/swarm/runs/:id` returns current status and output on every poll plus events after the cursor, and says when older events were dropped; sign-in and owner are checked. Browser builds are read from local storage at once by a new view. | Done: snapshot on (re)connect, no repeated completion, re-check on role change (`live-updates-and-chat`). |
| 34 | duckdb | n/a | Done: DuckDB-WASM for large CSV/Parquet, first rows early, cancel, totals checked (`charts-and-reports`, `files-and-background-work`). |
| 35 | clickhouse | **Gap closed:** the planning call and every Builder step are timed as well as the answer. Process-local P50/P90/P95 in the capability registry; no analytics store added (not justified by volume yet). | n/a |
| 36 | airbyte | n/a | Done: shared position only after every stream writes; reset only the changed stream (`files-and-background-work`). |
| 37 | dbt | Builder lookups already add dependent files (`dependentNotes`). **Gap closed:** the dependent files Builder is told about now include apps that import a shared package by its name, and the whole chain, not two steps (`ai/codeMap.ts`). Whether unchanged work is reused is left to the person's own build tool; Builder keeps no artifact cache. | Done: new `monorepo-and-incremental-builds`. |
| 38 | infisical | Existing vault and secret-file filtering kept. A credential is bound to its owner and revision and read again before use; a rotated or revoked one is refused (`oauthPkceStore.ts`). | Done: new `secrets-and-config`. |
| 39 | docker compose | Deploy check waits for a real HTML answer with backoff (`deployVerify.ts`). **Fixed:** a live preview is first checked again after 100 ms, not 500 ms; a server slow to start listening gets 30 s instead of about 12 s, and one that is up but compiling 135 s. The cost: a preview that crashes at start is reported after 30 s, not 12 s, because the runtime does not say that it exited. A change that fails shows its real fault, and the version before it is one Undo away (tested). | Already covered (`server-and-api` compose with health-ordered start). |
| 40 | workers-sdk | **Four defects found and fixed** in publishing to Vercel; see "One release, and the real reason". **Gap closed:** when a release goes live but its pages do not answer, Builder's hosting names the last version verified live. Publishing that one again builds nothing and does not touch the database (tested against a stand-in). | Done: new `deploy-and-hosting` (dry run never publishes, release id, verify the live version, reconcile a lost reply, rollback separate from migrations). |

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
A reconnect or a Stop that reaches another server is covered by the shared turn below. Tests: `backend/src/routes/phase1ChatResume.test.ts` (5), `frontend/src/lib/chatTurnReconnect.test.ts` (4).

The latency guard now also fails on these inherited defaults: `maxDuration` exports, `smoothStream`, small fixed
step counts, small `recursionLimit`, `useSmooth`.

## One chat, several products

**Defect found and fixed.** Builder always edited the newest build of a chat, so "make a game" after a website started inside the website's files. Builds are now grouped into projects. The request's own words pick the likely project, and the model may answer that another project, or a new one, is meant. Files of one project enter another only when asked. Changes to one product no longer push another product's saved build out of storage. The computer agent's own notes still name only the newest build.

## One answer, any server

A running turn is also reported to the database (`ai/turnStore.ts`, table `xroga_chat_turns`), in the background, every
two seconds. A reconnect says it is one (`?rejoin=1`); only then does the server look there, so a first request never
waits for it. Another server then shows the draft, what is added, and the one reply, with no second model call. Stop
from another server is heard at the next report. If the first server has been silent for 20 seconds the request runs
again. The text is sealed with a key made from the turn id, and the table keeps only a hash of that id. Rows are gone
after ten minutes. Without the table everything works as before. Tests: `backend/src/ai/turnStore.test.ts` (9). The
migration's exact statements were also run, twice in a row, on a throwaway PostgreSQL 17.5 (PGlite 0.3.14): draft kept,
finished answer not overwritten, Stop heard once, a silent server seen as gone, expiry and sweep, a malformed id refused,
another user sees and stops nothing, rows gone with the user, and `anon` and `authenticated` refused on the table and all
four functions. It has **not** been applied to a Supabase project, and two servers writing at once were not tried there.

## Plan budget left locked by a dead server

`ai/staleProviderHolds.ts` ends holds older than two hours, on the existing maintenance tick, through the existing
settle and release functions. The owner chose on 2026-12-22 to charge what was sent and return the rest, so that is
the default once this is released; `XROGA_STALE_HOLD_POLICY` can say `release` (return all) or `hold` (off).

Checking this before turning it on found that Builder, the computer agent and web research record their input in bytes, a
deliberate ceiling, where chat records tokens. Pricing the recorded figure would have charged about four times what was
sent. A quarter of it is priced instead: never too much, and too little for a chat hold. Holds of web and voice calls have
no model price and stay locked until the cycle ends, as before. The first run also ends older holds that are already
there, at most 1,000 a run; up to 5,000 refused ones are passed over to reach the rest. Tests: 9.

## Xroga's own delay, measured offline

`npx tsx --tsconfig backend/tsconfig.json scripts/xroga/measure-chat-delay.mts` runs the real chat route, handler,
prompt, budget and model transport against a stand-in model and a stand-in database that takes 25 ms a trip. It is not
a live speed test.

| Median of 25 turns | Before | After |
|---|---|---|
| Request to model call | 138.8 ms | 105.6 ms |
| Model's first word to the reader | 1.2 ms | 1.4 ms |
| Model's last word to the finished reply | 102.5 ms | 102.7 ms |

The quota check, the saved notes and the saved answer style were read one after another and are now read together. Files,
repositories and research keep their second quota check. The style read is switched off in test mode, so its saving is
not in these numbers. What is left before the model is asked is the credential lookup and the budget reservation, which
stay in order because the reservation is what allows spending. The accounting after the last word is unchanged.

## A second subscription is refused

Reading 22 `billing.py` showed a real gap: Xroga let someone with a running Pro plan open another checkout, which would
have been a second subscription charging every month. `routes/billing.ts` now refuses it (409, `already_subscribed`) when
the checkout is prepared and again when it is confirmed. A plan that ended, was cancelled or is set to end can be bought.
Two purchases confirmed at the same moment in two tabs can still both get a link; each still needs payment on Whop.
The other files added nothing Xroga lacks: a price table that returns zero for an unknown model (25) is weaker than the
refusal here, duplicate tool names (24) are already refused by the capability registry, and the settlement sweep (24)
is the stale hold recovery above.

## One release, and the real reason

Re-checking entries 39 and 40 against `lib/vercel.ts`, `lib/netlify.ts` and `githubDeploy.ts` found:

- A build that failed or was cancelled returned its address as if it were usable and was reported as "failed verification".
  It now stops at once with the provider's own reason (left out if it holds a secret).
- One dropped status check ended the whole publish as a failure, and Xroga then published a second, managed copy. A missed
  or unreadable answer is now asked again.
- When the reply to "create this release" was lost, nothing looked for the release it had made. Each release now carries a
  random mark, and Vercel is asked for that mark before anything else is published. If Vercel cannot say, no second copy
  is published and the person is told to look at their project.
- The public address was returned when the build finished, even if it still served the release before. It is now returned
  once Vercel says it has moved; after 30 s the release's own address is given instead.

Also: checks start 250 ms apart instead of a fixed interval; a Next or Vite build is followed for ten minutes, not four; a
request to Vercel whose answer was never used is gone; Netlify files upload eight at a time; repository files are read
eight at a time after the first; "deploy to my own Vercel" no longer publishes a managed copy it would then reject.
Builder's own hosting (`builder/hosting/service.ts`) also tolerates a missed status check.

### One preview per approval

- Builder's own hosting: each preview now carries the id of the approved operation that made it. When the reply is lost,
  Vercel is asked for that id before the operation gives up; if Vercel cannot be asked, a retry of the same approval looks
  again first and creates a preview only when there is none. A retry also continues a preview that was still building
  instead of starting another; one that failed to build is built again. A project made in the same attempt has no earlier
  preview, so the first publish asks nothing extra.
- The lookup is a new read in `builder/hosting/authority.ts`, allowed only while an approved preview runs, for that
  operation's own id and project. Anything else is refused before it is sent.
- Netlify: a step whose reply was lost, or that failed on Netlify's side, is sent again for up to ten seconds. Every step
  is safe to repeat: a taken site name is looked up by its exact name, and deploys and uploads are named by file hashes.
  A refusal is never repeated.

The lookup by mark needed one new entry in the fixed list of provider addresses (`publishingProviderRequest.ts`): a read of
`/v6/deployments` that is refused without a valid mark and with any other filter. The author's own review found two weak
spots in the first version, both fixed: an unreadable create reply and an unreadable list. It also removed a second publish
without a mark, which could never run. This is not an independent
review. The mark filter was tried against a stand-in only, not live. Tests: `lib/releaseReconcile.test.ts`.

## The author's security pass over the whole branch

Read again as one change: payments, budget holds, chat turn sharing and its migration, the Supabase reader, Builder
publishing, the model transport and the two service-role entries. One fault was found and fixed: the `[turn-timing]` log
line printed the turn id, and the text of a shared answer is sealed with a key made from that id, so someone with both the
logs and the database could have read an answer for up to ten minutes. The log now holds a short hash instead.
Seen and not changed, because it is a business rule that was there before: a refund or dispute event is only logged, and
does not end the plan by itself. This was the author's own reading, not an independent review.

## A second reader's security review, and what it changed

A separate AI session that had not written the code reviewed `c2b3566e8..94e82495a` without changing anything. It found no
release-blocking security problem, two medium faults and seven low ones. It is not a human sign-off. The author checked
each against the code:

- **Fixed (medium).** A dropped connection still ended a web-researched answer, and the reconnect ran and charged it again.
  An answer that can be rejoined now ends only on Stop. As with every other answer, one left behind is written to its end.
- **Fixed (medium).** One failed database write ended the sharing of that answer for good. A failed or hanging report is now
  only a missed one, and the finished answer is offered up to five times.
- **Fixed.** The check against buying the plan twice let people through when the membership could not be read, and looked at
  one membership only. It now refuses with "try again" and reads them all.
- **Fixed.** A model call had no overall end, only a silence limit. It now ends after 60 minutes in all, half the age at which
  a hold counts as abandoned.
- **Fixed.** Ending abandoned holds ran before waiting deliveries. It now runs last, for at most 20 seconds a step.
- **Fixed.** Expired chat rows were removed only with Google deliveries on. They now go on every cloud scheduler tick.
- **Fixed.** A turn given up after five silent minutes left its model call running. The call now ends with it, and a turn is
  not given up while its own connection is open.
- **Fixed.** The wait for a Vercel build was counted in checks, not time. It is ten minutes at most, and an interrupted
  operation is taken over after 30 minutes instead of 20, which covers the remote tests as well.
- **Fixed afterwards.** A membership event that arrived after a newer one could show an older status. The membership is now
  read from Whop itself, see 26.

## The same reader's second review

The same AI session then reviewed `94e82495a..0f144fa49`, again without changing anything. It found no blocker, two
medium and six low findings. Each was checked in the code, and all eight led to a change:

- **Release order.** The website sends `X-Xroga-Turn` with chat and planning, and an API from before this branch refuses
  it from another address. The API goes first and the website is rolled back first; the mission said "any order".
- **Two membership events at once.** The slower one could save an older status. A save now counts only when nobody saved
  since that delivery last looked; otherwise it asks Whop again (`BillingService.syncMembership`).
- **A failed payment saved as a membership.** It is no longer saved, and an old row of that kind (`pay_…`) no longer
  stops a new purchase.
- **A Whop record that holds little** no longer erases what the event says, and a field neither mentions keeps its stored
  value. A record of **another account or plan** is refused instead of replaced by the event.
- **Giving up while someone who rejoined is waiting.** They count as watching, for 65 silent minutes at most, which is
  longer than one model call may run.
- **One failed first look at another server's answer** ran the request again. The look is repeated within its three seconds.
- **A failed lookup of the last working release** could hide a failed publish. The failure is recorded without the
  suggestion. "Last" now follows when a release was verified, not when it was prepared.

One limit stays: a person who rejoined through **another** server is not seen by the server that writes the answer, so
five silent minutes still end it there. These latest changes were tested, but not reviewed again.

## Second study of the source, 2026-12-23: what the review had not named

The owner asked for the repositories themselves to be studied, not only the parts the review names. The gaps below were
found that way and built in the Workspace's own chat and Builder. No donor code was copied and nothing was installed.

| From | What the Workspace can do now | Where |
|------|-------------------------------|-------|
| 34 DuckDB (header and delimiter detection), 35 ClickHouse (AI agent tools, one reading statement only) | **Exact answers over attached data.** Excel, CSV, TSV, JSON and JSON Lines are opened as tables and the model writes the query, sees the result and corrects a failed one. Totals come from every row, not from the part that fits in a prompt. **Fault fixed:** an attached Excel file was dropped without a word. | `ai/dataEngine.ts`, `ai/dataFiles.ts`, `ai/attachments.ts` |
| 35 ClickHouse (AI functions over rows, call limits, one shared budget) | **Meaning of every row.** "What do people complain about?" has each different text read and labelled in batches at the same time, then counted by query. Only offered labels are kept, a skipped text is asked again once, and a refused budget stops all of it. At most 2,000 different texts for one question, because each is paid from the reader's plan. | `ai/dataFiles.ts` (`labelTexts`) |
| 36 Airbyte (sources by address) | **Data from a link.** A CSV, Excel or JSON address, a file on GitHub or a public Google Sheet in the message is read as a table, through the existing guarded fetch. A private sheet is said to be private. | `dataLinks` in `ai/dataFiles.ts` |
| 34 DuckDB, 36 Airbyte | **Whole tables in built apps.** Builder adds every row of an attached table to the app as a ready file. The model sees its columns and never retypes or shortens the data. A table too large to ship leads to an app that opens the file instead. | `ai/builderTables.ts`, `lib/browserBuilder/modelSteps.ts` |
| 30 Supabase (28 advisor rules) | **More of the advisor's checks** in the database report: write rules that are always true, rules that trust data a person can edit, private columns left open, links without an index, tables without a primary key, sign-in checks repeated per row. | `builder/data/databaseReport.ts` |

| 25 saas-genai-starter (page kept with each piece of a document) | **Page numbers in PDFs.** Each page's text is named, so an answer can say where something stands. | `ai/attachments.ts` |
| 24 velobase (support agent), 25 and 32 Redis (filtered search by meaning) | Builder knows how to make an assistant whose changes are saved proposals a person approves once, and how to keep and check search by meaning. | `ai-features` in `ai/builderSkills.ts` |
| 23 agentflowing (funnel, visit collector) | Builder knows how to count visitors and conversion from real records, without keeping private values. | new skill `visitors-and-funnels` |
| 36 Airbyte, 37 dbt | Builder knows how to load data from other systems and turn it into tested report tables. Rewritten from the source in the third pass below. | new skill `data-pipelines` |
| 40 workers-sdk (configuration difference and secret checks before a deploy) | Builder reads the settings a host holds now before it replaces a release. The two files read only hand over to a helper package that was not downloaded. | `deploy-and-hosting` |

Limits: 16 MB for a file and 60 MB unpacked, 2.5 million cells, because the API server has 1 GB of memory. The queries run in a
separate process with an empty environment. The new query for links without an index has not run on a real Postgres.
No live model was used: how well a real model writes the queries and labels is not measured.

Read at source in this pass, in the parts named: 21 (outbound webhooks), 23 (funnel, collector), 24 (support agent and its
tools), 25 (document search and chat agent), 29 (start of the benchmark scoring), 30, 31 (query insights), 32 (vector set guide), 33
(event trigger guide), 34, 35, 36, 38 (address rules of its agent vault, which is under a commercial licence and gives ideas
only). Also read: 22 (image jobs, file ownership), 26 (image provider, storage), 28 (path safety, retry), 39 (waiting for a dependency), 40 (deploy
checks). Nothing there was missing in Xroga beyond the rows above. 27 and 37 were read in the third pass below.

Not built, with the reason: a list of the slowest queries of a connected database (31). The statement store can hold raw
text, passwords included, and there is no Supabase project here to prove that it is read safely.

## Third pass, 2026-12-23: the parts not downloaded before

| From | What the Workspace can do now | Where |
|------|-------------------------------|-------|
| 27 NexusAI (project ZIP reading) | **A whole project from a ZIP.** The chat reads its source and names every file; Builder starts from it, asks for files it was not shown, and hands back the person's own ZIP with only the changed files replaced. A ZIP of documents becomes those documents. Packages, build output, lock files and secret files are left out on the person's own computer. What comes out is counted while it is unpacked, which the donor does only afterwards. Source files can also be attached one by one. | `frontend/src/lib/uploadedProject.ts`, `chatUploads.ts`, `browserBuilder/runner.ts`, `projectZip.ts` |
| 40 workers-sdk (framework detection in workspaces) | A project whose website and server sit in separate folders says how to start each. | `browserBuilder/runPlan.ts` |
| 36 Airbyte (resuming, GitHub source rules), 37 dbt (state reuse, grouped tests) | Builder's rules for data pipelines now come from the source: save the place after storing, write by id, tell a rate limit from a refusal, rebuild a table only when its query, settings or inputs changed, test a table in one query. | `data-pipelines` in `ai/builderSkills.ts` |
| 30 Supabase (ready blocks) | Safe return address after sign-in, long lists that load on, live cursors, sending again only the failed files. | same file |
| 38 Infisical (key rotation; ideas only, commercial licence) | Checks before a new key is issued, one worker at a time. | `secrets-and-config` |
| 40 workers-sdk (workflow steps and their undo) | Steps that are not repeated after a restart, undone from last to first. | `files-and-background-work` |

Read and rejected in this pass: 33 Hasura's security guide (its limits and allow lists are for a GraphQL server; Xroga's own rules
for public addresses already hold limits per caller), 31 Neon's compute tools and 35 ClickHouse's storage engine (they run a database, not a workspace), 39 Compose's
file list (starting containers belongs to the computer agent), 40's deploy helpers beyond the settings comparison (they publish to one provider with its own keys), 36's
readers for Parquet, fixed-width and binary Excel files (each needs a new package; CSV, Excel, JSON and ZIP are covered).

The large repositories (30, 33, 35, 36, 37, 38) are still not read file by file; what is named here and above was.

Limits: 60 MB of source text or 300 MB of documents out of one ZIP. An opened project lives in the page: after a reload the ZIP must be attached again
before a full download or a save to GitHub, and the app says so. How well a real model works on an uploaded project is not measured.

## Not done, stated plainly

- No live P50/P90/P95 before/after numbers: they need the running API with real model credentials. Nothing
  here claims a measured production speedup.
- Trace: one turn id now joins the browser's marks (`lib/turnTiming.ts`) and the server's (`ai/turnTrace.ts`) for the answer request. The planning call has an id of its own, and the answer's log line names it by the same short hash. A Builder step is logged under its attempt id, and the browser marks each build's plan, first file, files written and check. A build's own browser marks and its server lines do not share one id, and file storage and publishing are not traced.
- The parts of each upstream repository that the review names were read at a pinned commit for entries 21–40, not every file. The last five files the review names were read on this pass: 22 `billing.py`, 24 `ai-chat/tools.ts` and `billing-settlement.ts`, 25 `resolver.py` and `pricing.py`.
- Stop now reaches the server (`POST /api/phase1/chat/stop`, owner-scoped by the same turn key). The model call in
  flight is cancelled and no further call is admitted, all through the one model transport. A streamed reply is
  settled on what had actually streamed, as any cut reply already was. Limits: a buffered (non-streaming) call
  that was already sent may still be billed by the provider for the whole reply; non-model work already running
  (a web read, an app action) finishes. Not proven live.
- Found and fixed while doing that: the earlier rejoin commit sent an `X-Xroga-Turn` header that the API's CORS
  list did not allow, so a cross-origin browser would have had its streamed chat request refused at preflight.
- Runtime items that need real infrastructure to prove: the database report on a live Supabase project (30), webhook crash-after-receipt test on the live billing path (28).
- Reading a membership needs the Whop key to have `member:basic:read`. Whether the live key has it was not checked; without it Xroga works from the event, as before, and logs a warning.
- The multi-project acceptance test covers the Builder steps (`projects.test.ts`). Its research step and its computer-agent step with a real device receipt are not covered.
- Deploy order: the API goes first (see the second review). For the `projects` list alone the order does not matter: when an older API refuses the `projects` list, the website asks again without it.
- `mission-check.mjs` passes. Two older missions named `frontend/src/lib/onboarding.test.ts`, which commit `adf7ca21b` had deleted on purpose; that reference was removed from both.
- `privateR2DependencyReachability.test.ts` fails because `routes/computer.ts` (computer agent, commit `7bfafc5d5`) builds its own private-storage client. The allow list is a security control, so its owner should review it; it was not changed here.
- The recorded security reviews of `billingWebhook.ts` and `providerTransports.ts` describe earlier versions, and `routes/billing.ts`, `pipeline.ts` and two new service-role entries (`chat_turn_sweep`, `stale_provider_hold_recovery`) changed here. The author read them again and found one fault, fixed (a finished server failure was replayed across servers). An independent review is still needed before release; no record was signed here.
- Nothing pushed or deployed.

## Combined with Batches 4, 5 and 6, the storage fix and connected apps, 2026-12-23

Merged locally in this order: Batch 4 (`f49950b81`), storage fix (`592d294fd`), Batch 5 (`9fc5037a4`), Batch 6 (`7806cbf62`),
connected apps (`3522cf539`). Where two sides changed the same thing, both were kept. Decisions worth knowing:

- Batch 6 shows the model a mark in place of a secret key; Batch 4 lets it give a rewrite rule for files it was not shown. A mark in
  such a rule is now turned back into the key (`restoreReply` in `ai/builderKeys.ts`), or the mark itself would have been written into the person's files.
- Builder reads up to 6 connected apps in one lookup, each request up to 1,000 characters. What does not fit is still named and asked for again.
- The package check, the page check, the database check and the search for removed names run at the same time.
- The custom API branch was merged afterwards; see the next section.
- The storage fix changes the computer agent's `routes/computer.ts`, and connected apps changes `routes/localBrowser.ts` (length limits). Their developers should look them over.

Checked on the combined code (`d86309760`): 8,676 tests, 8,661 pass, 14 skipped, 1 fails only because it must run inside the local
maintenance runner, where it passes. Both type checks, lint (warnings only), the mission check, the capability check and both production
builds pass. Not checked: signed-in use, live models and a real browser session on the combined code.

## Custom API merged, 2026-12-23

`claude/custom-api-connect-isolated` (`6d2a879bb`) is merged; it holds everything of `claude/custom-api-connect`. The feature stays off until
`XROGA_CUSTOM_API=on` and its table (`20261223120000_custom_api_connections.sql`) are in place. Fixed while merging, each with a test:

- An API connected without a description ran every create or change as an everyday edit, so `POST /refunds` could run without asking.
  Its class now comes from each exact call: payments are refused, every change asks, and the card names the address.
- Calls counted at the same moment could be refused as "daily limit of null". Without a limit nothing is counted now.
- The plan of every chat message loaded each API's whole description; it now reads only the names. The search for a matching operation runs beside the app search.
- When the app a person named was not connected, an unrelated API of theirs could be used instead. It no longer can.

## Newer Batch 4, 5 and 6 work merged, 2026-12-24

Merged locally: Batch 6 (`a6fd9fdef`), Batch 4 (`4e40978bb`), Batch 5 (`54370e974`). Where two sides changed the same thing, both were kept. Fixed while merging, each with a test:

- Batch 4 can edit a file of which only a part was shown. A mark standing for a secret key in such an edit is now turned back into the key, and the
  part itself shows the mark instead of leaving the key out, so a key in a long file can be found and taken out.
- The ready libraries (`xroga-….js`) were listed three times by hand, and each batch had to add its own to every list. They are now found from the one list of libraries.
- "Make a video game" was taken for a request to make a video.
- Batch 5's on-device AI runner (`frontend/public/local-ai`) is unfinished and nothing loads it; see `LOCAL_AI_HANDOVER.md`. Its own browser rule covers only its worker file.

Checked at `298753d69`: 8,830 tests, 8,814 passed, 14 skipped, 2 failed. One failure was a new test of this merge with a wrong expectation
(`xroga-graphql` needs a package, so it is not added to a plain page); corrected, and its file passes. The other is the table test, which passes in its own runner.
Types, lint (no errors), mission and capability checks and both production builds pass. Not checked: signed in, with a live model, or in a real browser.
Batch 6's later commit `64dadc1d7` is not in this merge.
