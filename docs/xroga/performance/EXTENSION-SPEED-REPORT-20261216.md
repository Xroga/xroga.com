# Extension speed audit, 2026-12-16

Model unchanged: `deepseek-v4.1-flash-1017` on Zurelay. NanoBrowser unchanged as the foundation. No new dependency, framework or service added.

## What was slow, measured

| Cause | Where (`apps/xroga-browser-extension/` unless said) | Before | After | State |
|---|---|---|---|---|
| Server cut a normal browser turn to 2,048 output tokens | `backend/src/routes/localBrowser.ts` (turn policy) | 2,048 | 16,384 | Live |
| Opening a page waited for total network silence, or 5 s | `src/browser-control/core/tools/navigate.ts` | Amazon 5.0 s, YouTube 5.4 s, Booking 5.8 s, GitHub 5.1 s | 2.9 s, 2.8 s, 3.4 s, 4.1 s | In the extension |
| A short task on a web page made an extra model call first | `src/agent/loop.ts` `#chatFirst` | +2.0 to 2.6 s per task | none on web pages | In the extension |
| A cut-off reply threw away all its tool calls | `src/agent/loop.ts` `#runBatch` | every call asked again | only the last one | In the extension |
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

| Level | Time |
|---|---|
| Tiny request straight to Zurelay | about 2 s |
| Full extension request (90 KB, 31 tools), greeting | 3.2 to 4.3 s |
| Same, in the benchmark's cached runs | 2.9 s median |
| Whole task | 13.0 s median |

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
| Model stall before a retry (`loop.ts:367`) | 240 s | Kept |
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
| modelcontextprotocol/typescript-sdk | custom | licence only | `src/agent/mcp-client.ts` already covers the client side |
| openai/openai-node | Apache-2.0 | licence only | Not read in depth |
| ChromeDevTools/chrome-devtools-mcp | BSD-3 | licence only | Not used; raw timing was measured with the extension's own checks |
| ServiceNow/BrowserGym | custom | licence only | Not run; it is a Python evaluation environment |
| comet-ml/opik | Apache-2.0 | licence only | Not added; needs its own server |
| langchain-ai/langgraphjs | MIT | licence only | Not added; would be a second orchestrator |
| mastra-ai/mastra | custom | licence only | Not added; same reason |

"Licence only" means the source was not studied. The earlier 89-repository ledger is in `EXTENSION-REPO-WIRING-20261216.md`.

## Still open

1. Inspecting very large pages (6 s, repeated).
2. BBC and CNN navigation still takes the full 5 s budget.
3. A comparison with DeepSeek's website, and timings from your own signed-in Chrome.
4. Per-repository checks of runtime use, overhead and duplication across the 89.
5. `backend/src/ai/universal/safeApi.ts` is used only by its test.

## Tests and release
