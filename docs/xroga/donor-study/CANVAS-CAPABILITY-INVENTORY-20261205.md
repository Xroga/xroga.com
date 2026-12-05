# Canvas capability inventory (2026-12-05)

Scope: the ten repositories named for unfamiliar canvas software (TraceDraw first). One row per repository: what it provides, what was integrated or built, where it is
connected, how it was tested, what remains. "Read" says how deeply the source was actually read in this pass; nothing below is claimed beyond that.
Licences were read from the GitHub API on 2026-12-04.

| Repo | Licence | Read in this pass |
|---|---|---|
| browserbase/stagehand | MIT | `packages/extension` act path (cached deterministic action, `selfHeal` retry) |
| OpenAdaptAI/OpenAdapt | MIT | README, CAPABILITIES.md, obligations and fact-ledger modules read (2026-12-05) |
| microsoft/OmniParser | CC-BY-4.0 (repo); detector weights have their own licence, unchecked | idea only (already in Xroga as `parse_screen`) |
| bytedance/UI-TARS-desktop | Apache-2.0, archived | not read in depth |
| Skyvern-AI/skyvern | AGPL-3.0 | study only, no code may be taken |
| ServiceNow/BrowserGym | none declared | not read in depth; treated as study only |
| Hassan-Naeem-code/Browser-Operating-Agent | none | read fully: 226 lines, a board-game bot (iframe offset + pixel board reading) |
| showlab/computer_use_ootb | Apache-2.0 | README, loop, planner/actor split and screen scaling read (2026-12-05) |
| ntegrals/openbrowser | MIT | its `browser_macro` idea is already in Xroga as `macro` (see macro-tool.ts header) |
| psmux/browserglass | Apache-2.0 | cloned; drag tests located; pointer layer compared with Xroga's |

## What exists in Xroga and where

| Capability | Where | Origin | Tested |
|---|---|---|---|
| Smooth drag with drag interception, hover-before-press | `browser-control/core/interaction/pointer.ts` `dispatchDrag` | earlier work | pointer-stress tests |
| Freehand / multi-point stroke | `pointer.ts` `dispatchPath`, `canvas` action `path` (points in pixels) | built 2026-12-05 | `interaction/__tests__/path.test.ts` (press once, moves held through every point, one release) |
| Compound steps: tool key + drag + colour, select-then-move, painted field | `core/tools/canvas.ts` | earlier work | `canvas-compound.test.ts` |
| Shapes stay inside the page, squares square | `core/tools/canvas-fit.ts`, `square` / `within` | built 2026-12-04 | `canvas-fit.test.ts` |
| Surface discovery: canvases, SVGs, same-origin iframes, shadow roots, frame offsets, buffer scale | `core/tools/canvas-surfaces.ts`, `canvas` action `map` | built 2026-12-05 (idea: Browser-Operating-Agent frame offsets) | `canvas-surfaces.test.ts`; the same probe ran in a real browser on excalidraw.com (2 canvases + 1 SVG found, buffer 767x777 vs 614x622 detected) |
| Structured state without a picture: painted words (object names, status bar), active controls | `canvas map` output (`words`, `active`) | built 2026-12-05 | compiled and unit-covered only; **not yet run live** |
| Repeated successful drags refused (action ledger with EXECUTING / VERIFIED / NO_EFFECT) | `agent/pointer-ledger.ts`, wired in `agent/loop.ts` | built 2026-12-04 | `pointer-ledger.test.ts`; not yet seen refusing in a live run |
| Dead-spot refusal for clicks that did nothing | `agent/dead-spots.ts` | earlier work | existing tests |
| Numbered marks / OCR / region parse (OmniParser idea) | `browser-control/core/tools/marks.ts`, `agent/screen-parse.ts` (`parse_screen`) | earlier work | existing tests |
| Saved verified flows replayed with new values (openbrowser `browser_macro` idea) | `agent/macro-tool.ts` (`macro`), `save_skill` / `find_skill` | earlier work | existing tests |
| Remembered controls per app (what changed the picture) | `agent/app-memory.ts` | earlier work | existing tests |
| Deterministic command-surface runner (script console, palette) | `agent/command-surface.ts`, `run_script_console` | earlier work | existing tests |
| `wait` that returns the numbered picture in the same call; networkIdle accepted on pages that never go quiet | `core/tools/wait.ts` (`look`) | built 2026-12-04 | `wait-loaded.test.ts`, `wait-screenshot.test.ts` |
| TraceDraw by hand (no scripts, no docs) playbook | `agent/skills.ts` `canvas-editor-by-hand` | built 2026-12-04 | `skills-script-console.test.ts`; live run 44 produced the right picture |
| Real-extension canvas benchmark judged from the editor's own state | `fixtures/canvas-bench.mjs` (Excalidraw x2, tldraw) | built 2026-12-05 | see "Benchmark status" |

## Per repository

**Stagehand.** Provides observe / act / extract and a deterministic action cache with a self-heal retry. In Xroga the model loop is the planner, so the transferable
part is the cache + self-heal: `macro` / `save_skill` replay a proven flow, and a failed replay returns to the model. Built 2026-12-05: `agent/task-memory.ts`, a
per-site record of the steps of every run that ended in success, offered once for the next similar request (guidance the model re-plans from, not a script, so the
self-heal is the model itself). Canvas steps keep where they were aimed as fractions of the picture (never pixels) with tool key, key press, colour and fill, and a batch is stored as its own steps, so a repeat drawing can be planned as one batch. Not built: an observe() that returns candidate actions with stable selectors for every page.

**OpenAdapt.** Record, compile, replay, verify. Covered in part by `macro`, `export_workflow`, `app-memory`. Not built: automatic recording of every verified
step into a replayable workflow and silent-error checks per step. Built 2026-12-05: the automatic recording (task-memory.ts, steps kept by intent, typed text and query
strings never stored). Its read-back obligations and fact ledger were read and compared: Xroga already refuses success on open verification debt, conflicting facts,
an unfinished batch list, a contradicted claim, ungrounded values and, on longer runs, a task judge. Not taken: compiled programs, shadow mining, desktop and Citrix surfaces.

**OmniParser.** Screen parsing into numbered, labelled regions. Already present (`marks.ts`, `parse_screen`). No learned icon detector is bundled (weights have a
separate licence and a GPU/WASM cost). Remaining: icon captioning.

**UI-TARS-desktop.** Coordinate-predicting vision model plus GUI actions. Xroga aims by marks, pixels and fractions through the model's own vision. A dedicated
grounding model was not integrated: it needs a hosted model, and the product's own model already reads the picture, the numbered marks and zoomed crops. Decision: not
adopted; revisit only if a measured canvas failure is traced to aiming error rather than to planning.

**Skyvern.** AGPL: no code taken. Its ideas (vision planning, adaptive unfamiliar layouts) are covered by marks, `canvas map`, the ledger and the hand-drawing
playbook only to the extent measured below.

**BrowserGym.** Evaluation environments. Replaced by `fixtures/canvas-bench.mjs` (real extension, real editors, verdict from editor state). Only three tasks so far;
diagrams.net and Penpot not covered.

**Browser-Operating-Agent.** Tiny; its useful ideas (nested iframe offset, pixel reading) are in `canvas map` and `marks.ts`. Nothing further to take.

**Computer Use OOTB.** Planner (large model) plus actor (small grounding model) over screenshots, with scaling to API resolutions. Read 2026-12-05. Xroga has the same
loop shape and screenshot scaling; the actor needs a hosted grounding model, so nothing is taken. Nothing remaining.

**OpenBrowser.** `macro` already derived from it. Other modules not compared.

**BrowserGlass.** Real-Chrome pointer control and human takeover. Xroga's `dispatchDrag` already matches (move before press, interpolated path, release at the end);
`dispatchPath` adds the multi-point stroke. Canvas zoom and pan by wheel (Ctrl for pinch) are canvas actions (`canvas-view.ts`, built 2026-12-05).

## Measured 2026-12-05 (real extension, real sites, verdict from the page or the agent's own answer)

Canvas editors (run time, not harness time): Excalidraw two shapes 220 s / 26 turns, Excalidraw move and text 204 s / 20 turns, tldraw two shapes 182 s / 25 turns, all PASS.
Real services, all PASS: Wikipedia 41 s, GitHub 73 s, Supabase docs 17 s, Hacker News 9 s, Google Maps 95 s, YouTube 41 s, npm 17 s, Amazon.ae 27 s (1 to 13 turns each).
Canvas time is model time: about 10 s a turn over 20 or more turns. Not measured: signed-in accounts (Supabase dashboard, Ads, Meta), video editors, diagrams.net, Penpot.

## Benchmark status (earlier runs, kept for the record)

`fixtures/canvas-bench.mjs` was run twice on 2026-12-04/05.
- Run 1 was invalid: the panel was not signed in when the task was typed, and the tool counts came from an older conversation. Both harness faults are fixed
  (the harness now waits for sign-in and counts only the conversation that holds its task).
- Run 2 started all three tasks correctly and then the Xroga staging entitlement refused every turn ("Your Xroga usage allowance is used up for now"). No task
  ran. Result: **0 of 3 measured, because no model turn was allowed**, not 0 of 3 failed by the extension.
- The only end-to-end TraceDraw evidence is earlier: run 40 (7m50s) and run 44 (about 8 min) produced all four requested items, inside the page, apart.
  The 5-minute target is not met.

Live canvas tests resume when the staging allowance renews. Nothing was changed in the entitlement ledger.
