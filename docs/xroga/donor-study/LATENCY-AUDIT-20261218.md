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
