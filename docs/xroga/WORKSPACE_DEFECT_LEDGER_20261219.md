# Workspace defect ledger — 2026-12-19

Scope: Builder Mode and Normal Chat reliability work done on 2026-12-19. Every row says what was measured, not what was hoped.
"Live" means serving at xroga.com / api.xroga.com and exercised by a real signed-in run. "Unit" means tests only.

## Defects

| # | Symptom | Root cause (evidence) | Fix | Regression test | State |
|---|---|---|---|---|---|
| 1 | Builder card showed "Wrote N files for this request / improved the code once" for every build | Three scripted sentences in `BuildThinking.tsx`, not tied to events | Removed; rows show real files and checks | `cardNotes`, `summary` tests | Live |
| 2 | Summary opened "Built N files for your request" and always listed "outside services not checked" | Fixed fallback string; note was unconditional | Names the real files; note only when code uses network/sign-in/forms | `summary.test.ts` | Live. Python builds still show the note from `programs.ts` (open) |
| 3 | Reply lost after leaving the chat ("This turn ended without an AI response") | (a) server stored into `terminal_sessions`, frozen since 12-01; live chats are in `xroga_sidebar_chats`; (b) server saved only when it saw the client disconnect, which Cloud Run does not show; (c) browser autosave dropped the empty placeholder before checking for the stored reply | Store regardless of apparent connection; swap stored reply in before placeholders are dropped | `chatReplyPersistence.test.ts`, `sidebarOrganization.test.ts` | Live; verified with a signed-in leave-and-return |
| 4 | Healthy build steps aborted and re-asked | Quiet limit 25 s was shorter than the provider's 20–24 s response-header delay | First-piece window 90 s, later gaps 25 s | `stall.test.ts` | Live |
| 5 | Advanced dashboard reasoned 4+ min (87,649 chars) / 25 min with no file | Start level High from the word "advanced"; reasoning deltas kept the watchdog satisfied, so nothing treated "thinking, no answer" as no progress | Wording no longer sets effort; structural complexity does. A step that has reasoned 120 s with no answer written is re-asked with thinking off | `reasoningPolicy.test.ts` (policy). The 120 s recovery path has no automated test | Live; one real run of the same prompt finished in 3m21s, 4 files, 4 passed checks, 1 repair. Why the model keeps reasoning instead of writing is not traced |
| 6 | Stop on a browser build showed "Restoring the build connection" | `stop()` looked for a server run id; browser builds have none. `builds.stopAll()` still stopped the build, so only the message was wrong | `stop()` stops the running browser build directly | none yet | Committed, not released |
| 7 | Slow builds could not be explained | No shared id across steps | `X-Xroga-Trace` header + `[task-trace]` log line per builder step | `taskTrace.test.ts` | Live (builder only) |
| 8 | Parallel tool calls in the Black Hole agent ran one by one; reasoning store capped at 4,000 entries and keyed by provider id | `agentRuntime.ts` awaited calls in a loop; global capped store | Concurrent calls through `ToolResourceLock`; run-scoped, checkpoint-persisted store | `capabilityAgentRuntime.test.ts`, `runReasoningStore.test.ts` | Unit only; no live provider or resume check |

## Provider facts measured today (deepseek-v4.1-flash-1214 via Zurelay)

- Response headers arrive about 20–24 s after a request on every call; the first token follows 4–9 s later.
- `none` is sent as `thinking: {type: 'disabled'}` (not `reasoning_effort: 'none'`, which Zurelay held for 40 s+ on 2026-12-11). `high` and `max` are sent as `reasoning_effort`. Read from `openaiCompat.ts`; no wire capture taken.
- Usage logs show `reasoningTokens: 0` at none, consistent with thinking being off.
- Not verified: continuation state, structured-output constraints, native parallel tool calls, cancellation at the provider.

## Not done from the 2026-12-19 specification

Capability registry audit; durable task record and event replay for builds; backend-authoritative task state machine for Builder; per-tool-call lifecycle records; dynamic agent concurrency scheduler beyond the merged Black Hole work; trace IDs outside the builder; before/after benchmarks; load and tenancy tests; the 12-test regression matrix.
