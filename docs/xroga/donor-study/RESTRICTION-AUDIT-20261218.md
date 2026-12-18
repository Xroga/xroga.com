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
