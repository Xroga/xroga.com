# Workspace restriction audit, 2026-12-18 (source-verified; nothing here is live until a release is promoted)

| Component | Previous restriction | New behaviour | Source verified | Runtime tested |
| --- | --- | --- | --- | --- |
| Black Hole runtime (`agentRuntime.ts`) | 200-step ceiling, `maxSteps` required | `maxSteps` optional; Xroga adds no count. Ends on completion, cancel, deadline, cost budget, or diagnosed no progress (two steps with `madeProgress:false`, or the same report 4 times) | Yes | Yes: unit test runs 650 progressing steps; a repeated-report loop stops in under 10 |
| Goal contract (`pipeline.ts`) | 16,384 output tokens | 393,216 (model capacity) | Yes | No (unit-level only; no live call) |
| Semantic planner | 8,192 output tokens | 393,216 | Yes | Tests updated and pass; no live call |
| Black Hole gateway default | 4,096 | 393,216 | Yes | No |
| Default `max_tokens` in `openaiCompat` | 8,192 | 393,216 | Yes | No |
| Software agent (`@cline/sdk`) | 60, then 1,000 iterations | No `maxIterations` (SDK runs until done or aborted); `maxParallelToolCalls` 8 (SDK default) -> 1,000 | Yes (SDK source read) | Source-level test only |
| Planner history | 12 / 2,000 / 16,000 | 40 / 12,000 / 120,000 | Yes | Yes (unit) |
| Chat history merge, research history | 12 | 400, 60 | Yes | Yes (unit) |
| Computer step output | 12,000 | 393,216 | Yes | No |
| QA, coherent bundle, per-file, manifest, repair context | 8k-32k | 393,216 / 400,000 chars | Yes | Unit only |
| Builder skills per build | 3-4 | 12 | Yes | Unit only |
| Builder failure context | 40 failures x 1,000 chars | 400 x 12,000 | Yes | No |
| Tool dispatch | Unknown | Computer agent already ran batches with `Promise.all`; software agent now allows parallel calls | Yes | No live run |

## Limits found and kept, with reason
- Provider: 1M context, 384K output, Zurelay concurrency (32 by default, 429 + retry-after), key budgets (`x-zurelay-stopped`). Real, external.
- Money and safety: per-task cost reservations (INV-07), run deadline, tenant quotas, guest preview allowance, approvals for deletion, payment, communication, publishing.
- Input guards that protect the server: upload and file-size limits (`MAX_PART_BYTES` 64 MiB, `nativeOpenUi` 200,000 chars, `compileValidate` 80 files / 200 KB, `projectMemory` 120,000 chars per file), run event log (1,000 events/run, 40 runs/user), user memory (200 items).
- Display only: `MAX_PUBLIC_COMMAND_OUTPUT` 4,000 (public log text).

## Found and still unresolved (not changed here)
- Repository chat evidence (24 files, 160 KB), `compileValidate` limits, `userMemory` block 1,500: these bound what goes into one prompt; they should become relevance-ranked rather than fixed, which needs its own change and tests.
- Other long-tail constants in `frontend/src` and `backend/src/routes` were not individually reviewed; the search covered `backend/src/ai`, computer and builder routes and libs only.
- Counts: about 45 limit constants listed in the searched folders; 14 removed or lifted, 12 kept for external or safety reasons, 6 unresolved above, the rest display-only or test data.

## Skills (what was duplicated model knowledge)
Removed as redundant: builder `three-d` showcase text, `blender-and-3d-files`, `from-photo-or-video-to-scene`, `systems-and-performance`, `change-an-existing-repository`, `prove-it-works`, `design-files-and-posters`, the motion merge; computer `web-3d-and-motion-project` and `game-project`. Kept as optional tool knowledge: computer `blender-render` (headless CLI flags, install paths), `video-and-media` (ffmpeg/ffprobe commands), `image-and-design-tools` (ImageMagick/Inkscape commands). Nothing gates on a skill: they are looked up by the model or by words, and the model can ask for any by id.

## Ledger of limits read in the live request paths (2026-12-18, V7)
This lists only what was opened and read while tracing chat, research, Builder and Computer Agent. It is not a complete repo-wide inventory; the earlier regex scan (about 71 limit-style constants) still has entries that are not dispositioned.

| Limit | Where | Kind | Disposition |
|---|---|---|---|
| Plan request cancelled at 12 s and asked again | `frontend/src/context/TerminalChatContext.tsx` | Xroga timer | Replaced by a hedged request: first request kept, second sent at the 90th percentile of recent replies, first reply wins (0a4d399cd) |
| 90 s maximum wait for the model-request gate, then a busy error | `backend/src/ai/providerPacing.ts` | Xroga timer | Removed: waits until granted or cancelled (c9f115075, in 7c45ba4d) |
| 600 ms gap between model-call starts, 8 in flight per key | `xroga_model_request_capacity` row | Provider-protection setting (saved Zurelay limit, 120 per minute) | Removed from the request path on 2026-12-19; replaced by reacting to provider 429/Retry-After |
| 2 model calls in flight per user | same row, `max_per_user` | Xroga fairness setting | Kept; limits parallel agents and sub-agents; widening needs the provider's concurrency limit |
| Planner route timeout 28 s, planner total timeout | `semanticRequestPlanner.ts` | Xroga timer | Kept; the live planner took up to 15 s, so it is not the binding limit today; revisit if the provider slows |
| SDK call timeout 310 s | `openaiCompat.ts` (`MODEL_PROVIDER_TIMEOUT_MS`) | Xroga timer | Kept; includes gate wait, so a queue longer than about 5 minutes still fails |
| Computer step answer timeout 330 s and retry waits | `frontend/src/lib/computer/agent.ts` (`STEP_MS`, `STEP_WAITS`) | Xroga timer | Not changed; not measured |
| Command and file polling at 1 s then 5 s | same file | Fixed polling | Not changed; needs a blocking wait in the local helper |
| Computer history kept 300 turns, results 59,000 characters | same file | Context bound | Not changed |
| Item/page lookup `AbortSignal.timeout(4000)` in answer enrichment | `backend/src/ai/pipeline.ts` | Xroga timer | Not changed; enrichment now follows the shown text instead of delaying it |
| Early-answer start is skipped when the prompt contains words such as "search" or a web address | `frontend/src/lib/writeWhilePlanning.ts` (`ASKS_FOR_THE_WEB`) | Prompt-text hint | Not changed: it only skips a speculative call; the plan still decides every capability. Removing it adds a call and about 0.6 s of gate wait to web turns |
| Output caps 12,000 to 393,216, step ceilings, memory and repository budgets | many files | Xroga caps | Lifted earlier; see MIGRATION-1214-20261218.md |
