# Workspace latency audit — 2026-12-18 (V6)

Evidence source: production Cloud Run logs for `xroga-api` (revision `xroga-api-build-7b0b9b74`) and two real signed-in chats in the in-app browser. Nothing here is a benchmark; sample sizes are small and stated.

## Live identity (verified)
- API: `https://api.xroga.com/health` → release `7b0b9b745bd68ae0f331ac548447625a9bb94a8b`, revision `xroga-api-build-7b0b9b74` at 100% traffic, release fence = same SHA.
- Web: `https://xroga.com/api/release` → deployment `dpl_Eqx5nmBnqR6rPX8EmkCxAG1PqnwG` (the build promoted from `rel-7b0b9b74`). The `release` field of that endpoint reads "unavailable", so the web build's commit SHA is not exposed by the site; the deployment ID is the only proof.
- Model identity: `verifyZurelayResponse` (`backend/src/ai/zurelayWire.ts`) rejects any response whose `x-zurelay-model` is not the pinned `deepseek-v4.1-flash-1214`, or that carries `x-zurelay-routed-from`. Both live chats completed, so each model call in them passed that check. No request ID or model string is written to logs, so this is an inference from enforcement code plus success, not a logged value.

## Where a Normal Chat turn spends its time (3 live samples)
| Stage | Measured |
|---|---|
| `/plan` total | 6.6 s, 7.8 s, 9.5 s |
| planner model call (`modelMs`) | 4.2 s, 6.2 s, 7.0 s for 56–198 output tokens, ~19.7k-character prompt |
| budget reservation before the planner (`reserveMs`) | 0.64–0.71 s |
| answer call, start of writing → first text | 5.3 s, 6.5 s (reasoning mode none) |
| answer finished writing | 6.7 s, 8.3 s |
| shown to user after writing | +0.6–0.7 s |
| web-research turn (Node.js question) | searched 6.5 s, first text 9.8 s, shown 11.3 s; UI showed "Thought for 22s" |

CORRECTION (found later the same day): the stage times above are NOT additive. The frontend already starts the answer while the plan runs (`frontend/src/lib/writeWhilePlanning.ts`; the answer carries `HAND_ON_RULE` so the model itself hands on to the plan when words are not the whole job). The log lines confirm it: the planner stage and the answer stage end within 0.3 s of each other. For an ordinary prompt the critical path is therefore about max(planner, answer) = 7–9 s, not 14–17 s. The planner still runs and is paid for on every turn, and it still gates whether the early answer is shown. The first-token wait of 5–6 s is inside the answer call itself (reservation, lease, provider first token), and the split between those is what `[model-timing]` (live since ae5f8f76) measures. Caveat: `writeWhilePlanning.ts` also contains a keyword regex (`ASKS_FOR_THE_WEB`) that decides whether to start early, which V7 asks to remove.

## Root causes found
1. **Database is in Tokyo, API is in Virginia.** Production Supabase project `xroga-ai` is in `ap-northeast-1`; Cloud Run `xroga-api` is in `us-east4`. A trivial authenticated request (`GET /unread-count`, `GET /`) takes about 650 ms while an unauthenticated OPTIONS takes 0.1 ms. Each sequential query pays the cross-Pacific round trip. Every model call goes through several sequential database steps (request lease `acquireModelRequestLease`, reservation `beforeDispatch`, settlement, release), and each costs about 0.65 s here. A chat turn makes two model calls, so this overhead is paid twice.
2. **Planner-first architecture.** `routes/phase1.ts` runs `planSemanticRequest` (a full model call with its own lease and reservation) before the answer call. This doubles the provider and database overhead of every non-trivial prompt. Only a few literal patterns skip it (`planProtocolSocialTurn`, the "reply with only the word" case).
3. **Provider time to first token.** The answer's first text arrives 5–6 s after writing starts with thinking disabled. This includes the lease and reservation above; the split between them and Zurelay's own first-token time is not logged. No direct-Zurelay baseline exists yet.
4. **Cold starts and CPU throttling.** The service has `minScale=0` and `cpu-throttling=true`. The first request after idle pays a cold start. Changing this costs money and needs the owner's approval.
5. **Buffered web-research answers.** In `ai/pipeline.ts` (`onDelta` is undefined when public web research ran) the research answer is not streamed token by token; the user sees nothing until it is complete.
6. **Computer Agent / operator loops** (observed in the same window, not Workspace-owned code paths I changed): `POST /take` long-polls at ~30 s intervals, and `POST /step` takes 4.6–14.5 s each. Steps are dominated by the model call plus the same lease/reservation/settlement round trips.

## What is NOT yet done
- Planner removal / unified model-led path: not implemented. It touches the goal contract, capability choice and approvals, and needs a before/after benchmark on live traffic.
- Round-trip reduction (batching lease + reservation + settlement, running independent database reads in parallel): not implemented.
- Region move (API next to the database, or database next to the API): an infrastructure move, needs owner approval.
- No P50/P90/P95: only 3 chat samples; not enough for percentiles.
- No live Builder, Computer Agent, Black Hole, subagent or creative run was performed in this pass.
- One suspect citation in the Node.js answer (a support date attributed to an unrelated source) is not investigated.

## Live `[model-timing]` evidence (release ae5f8f76, 2026-12-18 15:34–15:45 UTC, 5 provider calls from 3 signed-in chats)
Every call logged `model: deepseek-v4.1-flash-1214`, provider `zurelay`, with a request ID (shape `req_…`). This is the first logged proof of the returned model; it came through `verifyZurelayResponse`, which rejects any other value.

| Call | leaseMs (lease + reservation bind, DB) | headersMs (Zurelay first byte / full body for the non-streamed planner) | Planner `reserveMs` |
|---|---|---|---|
| planner, TCP/UDP chat | n/a | n/a (modelMs 4.35 s, 172 tokens) | 0.28 s |
| haiku planner | 256 | 2,275 | 650 |
| haiku answer | 1,251 | 2,666 | n/a |
| answer, third chat | 631 | 5,355 | n/a |
| planner, third chat (40 output tokens) | 648 | 12,196 | 643 |

Reading (5 samples; not percentiles): our own database-bound steps cost 0.3–1.3 s of lease plus 0.3–0.7 s of reservation per call. Zurelay's time to first byte varied from 2.3 s to 12.2 s for similar small outputs. A 40-token planner reply took 12.2 s once and 2.3 s another time, so provider-side variance, not application orchestration, is the largest and least stable component in these samples. We cannot separate Zurelay's gateway from DeepSeek's own queue without a direct baseline, which needs credentials we have not used.

Open levers that stay inside the application (none implemented yet): fewer database round trips per call (lease + reservation + settlement), smaller planner prompt (about 20,000 characters on every turn), a stable-prefix prompt order so provider prefix caching can hit (cache hit/miss is not logged yet), and removal of the keyword regex in `writeWhilePlanning.ts`.

## Waterfalls from live runs on release ae5f8f76 (2026-12-18, one run each; not percentiles)

### Research turn: "Compare the current prices of the three most popular home espresso machines under 500 dollars and recommend one." (64.6 s from send to shown)
| t (s) | Event | Evidence |
|---|---|---|
| 0 | `/plan` request 1 and the early answer start together | `[planner-stages]`, `[answer-timing]` |
| 5.4 | Early answer hands on (`[[more]]`, nothing shown) | answer-timing: firstText 4.2 s, written 5.0 s |
| ~12 | **Client aborts plan request 1 at its fixed 12 s timer and asks again** | `frontend/src/context/TerminalChatContext.tsx` (removed in 0a4d399c) |
| 14.6 | Plan request 1 finishes on the server anyway (13.7 s model time, 132 tokens) and is paid for | `[planner-stages]` modelMs 13,730 |
| 28.0 | Plan request 2 returns (15.1 s model time, same prompt) and is the one the client uses | `[plan-timing]` 16,756 ms |
| 29.5 | `/chat` starts | derived from answer-timing |
| 36.9 | Web search finished | `searched` 7,393 ms |
| 38.7 | Answer model call dispatched (lease 0.73 s, provider first byte 3.0 s) | `writing` 9,183 ms, `[model-timing]` |
| 44.0 | First answer text | `firstText` 14,521 ms |
| 58.9 | Answer fully written | `written` 29,391 ms |
| 64.6 | Photos, links, prices added; shown | `shown` 35,099 ms |

Avoidable application waste in this run: about 13.4 s waiting for the second planner request while the first had already returned at 14.6 s. The 12 s timer fired on 2 of the 5 planner calls recorded in this session, because the planner took 12–14 s each time. Fix: hedged request (first request kept, second sent only at the 90th percentile of recent replies, first reply wins), commit 0a4d399cd; verification pending its release.
Not fixed: the web search itself (7.4 s), answer generation (15 s of streamed model output that the reader cannot see until `written`, because native answers must be parsed whole), and 5.7 s of photo/link/price/video enrichment after the text is written.

### Builder turn: "Build a single-page countdown timer web app with start, pause and reset buttons and a minutes input." (about 41 s from send to preview ready)
| t (s) | Event | Evidence |
|---|---|---|
| 0 | `/plan` and the early answer start | |
| 6.4 | Plan returns (5.3 s model time, 54 tokens) | `[planner-stages]` |
| 7.2 | Early answer returns the build marker; the builder is started from the marker, the plan is no longer waited on | `[answer-timing]` written 7,249 ms; frontend `wordsOrPlan` |
| ~10 | Builder model call dispatched (lease 0.24 s, first byte 2.6 s) | `[model-timing]` |
| ~34 | Three files written (551 lines), `/step` completes | `POST /step` |
| ~41 | Open page, try 3 controls, phone-width check passed; preview ready | UI "Ran 3 checks" |
The build's dominant cost is model output of about 550 lines (about 24 s), which is real work, not waiting. The planner is not on this critical path. Cost of the early answer that hands on: its lease waited 1.1 s behind the planner behind the 600 ms dispatch gate (below).

## Finding: the model-request gate (`xroga_model_request_capacity`), read from production
Active key row: `dispatch_interval_ms=600`, `max_in_flight=8`, `max_per_user=2` (the 120 requests-per-minute pilot in `docs/operations/zurelay-product-pacing-20261104/BROWSER-OPERATOR-120-RPM.md`; the second row, 21000/1/1, is an unused 2026-11-11 key).
- Every model call by every user starts at least 600 ms after the previous one (at most 100 starts a minute). A chat turn makes two calls (plan and early answer), so the platform serves about 50 chat turns a minute before calls queue, and under load each queued call adds 0.6 s. Observed `leaseMs` of 0.6 to 1.4 s on the second of two overlapped calls matches this.
- `max_per_user=2`: one user can have two model calls in flight. Plan plus answer already use both. Anything else from the same user waits, including parallel agents and sub-agents. This is an Xroga fairness setting, not a provider limit.
- These values were set to stay under Zurelay's saved limit for the exact key. The ops note says the gate must never exceed what the provider allows. I have not changed them because Zurelay's actual limit is not something I can verify without the key. Setting `max_per_user` higher (the table allows up to 64 with the wider-bounds migration) and shortening the interval is a one-row `UPDATE` once the provider's confirmed limit is known.

## Live percentiles, release 0a4d399c (2026-12-18 16:29–16:36 UTC; small samples, read as indications)
Six turns (translate, intervals function, current weather, Hamlet summary, Lisbon itinerary, espresso comparison), signed in, each in a fresh chat. From Cloud Run logs.

| Span | n | P50 | P90 | P95 | Max |
|---|---|---|---|---|---|
| Provider first byte (`headersMs`; whole reply for the non-streamed planner) | 15 | 4.1 s | 6.6 s | 9.6 s | 16.7 s |
| Lease and request binding (`leaseMs`, our database and the 600 ms gate) | 15 | 0.25 s | 0.65 s | 0.75 s | 0.94 s |
| Planner reservation (`reserveMs`) | 6 | 0.27 s | 0.31 s | 0.31 s | 0.31 s |
| `/plan` total | 6 | 6.8 s | 8.8 s | 9.0 s | 9.2 s |
| Chat answer shown, no web | 6 | 5.0, 6.3, 7.7, 7.8, 8.6 s and one 32.5 s | | | |
| Chat answer shown, with web search (from the `/chat` request) | 3 | 14.7, 37.5, 42.6 s | | | |

- The 32.5 s plain answer (a five-bullet Hamlet summary) is one provider stall: first byte after 16.7 s, then 14 s of output. No Xroga step explains it.
- Output speed measured on the long research answer: 906 output tokens took about 25 s, roughly 36 tokens a second. Input was 30,268 tokens; a one-line chat turn sends about 12,000 input tokens; the planner about 4,200. Prompt size and provider speed set the floor for every mode.
- `cachedInputTokens` was 0 on every call. DeepSeek reports cache use as `prompt_cache_hit_tokens`, which Xroga did not read; release 7c45ba4d logs both fields and the names of every usage field, so the next samples show whether prefix caching is working.
- After the text is written, photos, links, prices and videos can take longer than the writing: 11.6 s (itinerary), 5.0 s (espresso), 0.2 s (weather). A structured answer was not shown until that finished, because its draft was JSON. 7c45ba4d shows the checked text first.
- Per-turn extra model calls on ordinary chat: two (plan and early answer), both billed and both through the same 600 ms gate. The plan is kept because it carries the presentation plan and the goal contract; the early answer is what the reader sees.

## What changed on the strength of this evidence
| Change | Commit | Status |
|---|---|---|
| `[model-timing]` per call (request id, returned model, lease, first byte) | 58a120047 | live since ae5f8f76 |
| Hedged planner request instead of abort-and-ask-again at 12 s | 0a4d399cd | live; not exercised in the 6 turns above (no planner reply was slower than the hedge delay) |
| Gate wait has no 90 s bound (queue until granted or cancelled) | c9f115075 | in 7c45ba4d, staged |
| `[model-usage]` with provider cache fields | 4a9bb7dda, 79cb035de | in 7c45ba4d, staged |
| Checked answer text shown before enrichment | 7c45ba4d6 | in 7c45ba4d, staged |

## Not done, with the reason
- Per-user concurrency (`max_per_user=2`) and the 600 ms gate: a production configuration row tied to Zurelay's saved limit; changing it without the provider's confirmed limit risks 429s.
- Streaming of structured research answers while they are written: `openaiCompat.ts` turns partial reporting off whenever a response format is set (JSON), and no incremental JSON reader exists. Needs a streaming reader for the structured `text` field; not started.
- Provider hedging on the answer call: `executeHedgedPlannerFallback` states one admitted request, no hedge or replay, as an invariant of the reservation model. Hedging the answer would need its own admission per attempt; not started.
- Computer Agent step latency (4.6 to 14.5 s): not re-measured. The loop polls the helper every 1 s (first 10 s) then 5 s (`frontend/src/lib/computer/agent.ts`), so a finished command is noticed up to 1 to 5 s late; changing it needs the helper API, which could not be tested because no computer was connected.
- The other developer's `cc3bbbbd7` and `e56805ffd` (overlapped ownership reads and pacing claim on the model dispatch path, `tenantModelDispatch.ts`, `browserModelDispatch.ts`) are not on production; they belong to that release line and were not merged here.

## Update 2026-12-19: dispatch gate removed (release f8b5b9a7)

The 600 ms start gap, the 8-in-flight cap and the 2-per-user cap described above no longer exist in the request path. `backend/src/ai/providerPacing.ts` now follows the provider's own signals: a 429 (with Retry-After when present) pauses every caller of the shared key, then calls resume; a success clears the pause. Live `[model-timing]` after the change: `waitMs` 1 to 2 ms on all sampled calls (it was 215 to 940 ms). Reservation and budget accounting are unchanged. The table `xroga_model_request_capacity` and its RPCs remain in the database, unused; no data was changed. Not measured live: concurrent overlap across many users (covered by a 20-call mocked test), and whether Zurelay returns 429 at high rates.
