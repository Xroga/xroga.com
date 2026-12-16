# Extension speed audit, 2026-12-16

Model unchanged: `deepseek-v4.1-flash-1017` on Zurelay. NanoBrowser unchanged as the foundation. No new dependency, framework or service added.

## What was slow, measured

| Cause | Where (`apps/xroga-browser-extension/` unless said) | Before | After | State |
|---|---|---|---|---|
| Server cut a normal browser turn to 2,048 output tokens | `backend/src/routes/localBrowser.ts` (turn policy) | 2,048 | 16,384 | Live |
| Opening a page waited for total network silence, or 5 s | `src/browser-control/core/tools/navigate.ts` | Amazon 5.0 s, YouTube 5.4 s, Booking 5.8 s, GitHub 5.1 s | 2.9 s, 2.8 s, 3.4 s, 4.1 s | In the extension |
| A short task on a web page made an extra model call first | `src/agent/loop.ts` `#chatFirst` | +2.0 to 2.6 s per task | none on web pages | In the extension |
| A cut-off reply threw away all its tool calls | `src/agent/loop.ts` `#runBatch` | every call asked again | only the last one | In the extension |
| A long reply with no visible text (reasoning, a big tool call) was aborted as hung after 240 s, then asked again and aborted again | `src/agent/loop.ts` stall timer, `src/llm/stream.ts` | cut at 240 s | resets on any data | In the extension |
| A text answer cut by the output limit ended the run as a success | `src/agent/loop.ts` `finishTurn` | reported complete | asked to continue | In the extension |
| Stop did not cancel an MCP request in flight | `src/agent/loop.ts`, `mcp_server` | waited for its timeout | cancelled | In the extension |
| A page that keeps requesting after `load` held navigation for 5 s | `navigate.ts` `AFTER_LOAD_MS` | Three rounds: Forbes 4.4, 3.9, 1.9 s; GitHub 4.8, 5.1, 5.1 s | Forbes 2.0, 2.1, 2.0 s; GitHub 4.0, 4.0, 4.8 s (BBC and CNN unchanged) | In the extension |
| A confirmed form was submitted again after a reload | `src/agent/loop.ts`, `prompt.ts` | sent twice | held back once | In the extension |
| Stop did nothing while a tool call was not returning | `src/agent/loop.ts` | run never ended (unit test timed out) | ends after a 2 s grace | In the extension |
| `python_repl`, `memory` and other state-keeping calls in one reply ran at once | `src/agent/loop.ts` | one overwrote the other | run in order | In the extension |
| Tool definitions repeated the same target schema | `src/llm/lean-schema.ts` | 44 KB a request | 39 KB | In the extension |

A three-step loop (A, B, C, A, B, C) is now named to the model (`src/agent/guards.ts`). Before, only one- and two-call loops were.

## The delays you listed

- **50 s page inspection.** Not reproduced on twelve real sites in a headless Chromium on this PC. The slowest was a very long Wikipedia article: 6.6 s. Its accessibility tree has 37,788 nodes; Chrome alone needs 3.7 to 4.0 s for it, plus 2.1 to 2.3 s for the layout snapshot. It costs 6 s again when nothing has changed. **Still open.**
- **10 s after opening a page.** Matched by the navigation wait above (up to 11 s on NYTimes in one run, 1.9 s in the next). Fixed for most sites; BBC (5.4 s) and CNN (5.2 s) still use the whole budget.
- **60 s sending to Cursor, 7 s back.** There is no connection to the Cursor editor in the extension or the server. "Cursor" appears only as a product name on website pages. Nothing to fix until you tell me where you saw it.
- **2 minutes of thinking.** Not reproduced in the extension. Zurelay has bad spells: during this session one benchmark task took 339 s for 13 turns, and reruns took 4 turns in 32 to 46 s.

## Benchmarks

Ten spreadsheet tasks, real model, five trials each (the sheet is simulated, so this excludes real page time):

| | Result |
|---|---|
| Passed | 50 of 50 |
| Task time | median 13.0 s, p95 20.5 s |
| Model turns per task | median 4 |
| One model request (217 requests) | first byte median 2.3 s, p95 3.5 s; complete median 2.9 s, p95 4.6 s |
| Prompt tokens served from cache | 95% |

There is no five-trial run from before today's changes, so these are not a before/after comparison.

Model call only, same model and settings, three prompts, seven trials each (21 per row), streamed:

| Level | First token median / p95 | Complete median / p95 |
|---|---|---|
| 1. DeepSeek through Zurelay, prompt only | 2.2 / 2.9 s | 2.4 / 3.7 s |
| 2. With Xroga's instructions (35 KB) | 3.1 / 3.3 s | 3.4 / 4.1 s |
| 3. With instructions and 31 tools (48 KB) | 3.5 / 4.3 s | 3.9 / 4.8 s |

Xroga's payload costs about 1.5 s per model call. It was not trimmed: the instructions carry the working playbooks, and removing them risks answer quality.

End to end: the real loop, real Chromium and the real model (reasoning low), 12 tasks (page questions, search, forms, mail reply, multi-page jobs, a slow page), three trials each:

| | Result |
|---|---|
| Succeeded | 35 of 36 |
| Task time | median 13.9 s, p95 68.5 s |
| Model turns / tool calls per task | median 3 / 2.5 |
| Where a turn's time goes | almost all model (first trial's first task: 3.9 s model, under 0.1 s for everything else) |

The one failure saved a form a second time after reloading the page. Fixed: an identical form already submitted on that page is now held back once (`src/agent/loop.ts`). Before these trials, `search-leads` failed at its 25-turn limit (158 s); the cause was the test fixture's result links, not the product, and it now passes in 5 to 8 turns.

Not measured: DeepSeek's own website (it needs your sign-in), and the signed-in server path in your Chrome.

## Limits checked

| Limit | Value | Verdict |
|---|---|---|
| Server turns per run (`localBrowser.ts` `MAX_TURNS`, `SEGMENT_TURNS`) | 2,000, renewed every 96 | Kept |
| Server spend ceiling per turn (`TURN_CEILING_MICROS`) | 3,000 micros | Kept, cost protection |
| Extension turn cap (`src/store/settings.ts:47`) | 100,000 | Kept |
| Tools per request (`src/agent/loop.ts:158`) | 128 (31 sent) | Kept |
| Tool result size (`loop.ts:123`, `:161`) | 250,000 and 45,000 characters | Kept |
| Recent messages before compaction (`src/agent/compaction.ts:360`) | 60 | Kept |
| Model stall before a retry (`loop.ts:367`) | 240 s of silence | Fixed: it counted silence of visible text only |
| Transport retries (`src/llm/stream.ts:82`) | 3 | Kept |
| Keyword tool gating (`src/agent/tool-selection.ts:53`) | off | Already removed |
| Loop guards (`src/agent/guards.ts`) | notes to the model; a run is ended only when the server refuses the same write twice, or finishes after three ignored revisit warnings | Kept |
| Wait after an action that showed no change (`loop.ts:128`) | 1.2 s | Kept |

Parallel reads already run together (`loop.ts`, `Promise.all` over consecutive reads). Zurelay accepts tool rounds without `reasoning_content`, so none is sent back.

## The listed repositories

Nothing was installed. The extension already had its own version of most of what they do.

| Repository | Licence | Looked at | Used |
|---|---|---|---|
| vercel/ai | custom (Apache-2.0 text) | how Xroga calls `streamText` | Already the foundation; one step per request, Xroga dispatches tools |
| nextbridgehq/agent-loop-guard | MIT | `src/loop-guard.js` options | Idea: longer cycle detection, written our way |
| microsoft/playwright | Apache-2.0 | not re-read | Actionability waits already exist (`core/interaction/actionability.ts`) |
| mozilla/readability | Apache-2.0 | already vendored | `core/vendor/readability-source.ts` |
| agentskills/agentskills | Apache-2.0 | file list; code already cites its client guide | Progressive skill loading already exists (`find_skill`, `read_skill`) |
| sindresorhus/p-queue | MIT | file list | Not needed; `src/llm/limiter.ts` covers the model slot |
| serversideup/webext-bridge | MIT | file list | Not needed; `side-panel/client.ts` reconnects its port |
| open-telemetry/opentelemetry-js | Apache-2.0 | licence only | Not added; `src/agent/timing.ts` already times each stage on the device |
| modelcontextprotocol/typescript-sdk | custom | `shared/protocol.ts` cancellation and timeouts | Idea: Stop cancels the request |
| openai/openai-node | Apache-2.0 | `lib/ChatCompletionStream.ts` | Idea: a `length` finish is not a finished reply |
| ChromeDevTools/chrome-devtools-mcp | BSD-3 | `utils/WaitForHelper.ts` | Idea: do not wait for a page that never goes quiet |
| ServiceNow/BrowserGym | custom | `experiments/loop.py` step statistics | Not run; it is a Python environment. The extension's own scenario suite is the regression test |
| comet-ml/opik | Apache-2.0 | licence only | Not added; needs its own server |
| langchain-ai/langgraphjs | MIT | `prebuilt/tool_node.ts` (tools in parallel, errors returned to the model) | Already how the loop works; not added |
| mastra-ai/mastra | custom | licence only | Not added; same reason |

"Licence only" means the source was not studied. The earlier 89-repository ledger is in `EXTENSION-REPO-WIRING-20261216.md`.

## Still open

1. Inspecting very large pages (6 s, repeated). Chrome's own work; reusing an old view risks acting on a stale page.
1a. On the signed-in server path a turn is not streamed and is limited to 300 s (`backend/src/routes/localBrowser.ts`), so nothing shows until the reply is complete and a reply above roughly 11,000 tokens would fail. Changing it touches billed turns.
2. BBC and CNN navigation still takes 5 s or more; their `load` event is itself late.
2a. Fixed by the server session, not by this audit: about 1 reply in 10 was cut in production (`MODEL_DESTINATION_DENIED`) because Zurelay sends the usage chunk twice. Live in `0ee573bf`; their retest showed no rejections.
3. A comparison with DeepSeek's website, and timings from your own signed-in Chrome.
4. Per-repository checks of runtime use, overhead and duplication across the 89.
5. `backend/src/ai/universal/safeApi.ts` is used only by its test.

## Tests and release

| Check | Result |
|---|---|
| Unit tests (all of `src`, final code) | 2,712 passed, 6 skipped |
| Type check | clean |
| Full real-Chromium scenario suite (before the last two fixes) | passed (55 minutes) |
| Lint, changed files | 11 style errors on lines this audit did not add |
| Real-model end to end | 35 of 36, then one fix; see Benchmarks |

One of 21 repeats of a three-page form task hung past its time limit and sent no report. It never reproduced, so its cause is unproven; the Stop defect above would produce exactly that, and evaluation runs now log each step.

The extension changes are on branch `claude/extension-finish-20261215`; they reach a person's browser only when their local copy is updated and reloaded. Nothing here is published to the Chrome store. No server change from this audit is waiting for release.
