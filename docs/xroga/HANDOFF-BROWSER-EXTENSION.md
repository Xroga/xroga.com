# Xroga Browser Extension: handoff for a new session (2026-12-02)

Read this file first, then stop reading the repository broadly. It tells you what exists, where, how to run it, what is open, and what you must not rebuild.

## 1. What it is and the vision

The Xroga Browser Operator is a Chrome (Manifest V3) extension that drives the person's real browser for any task, for any kind of user: lead hunting, ads, Shopify and Amazon seller work, DevOps consoles, research, documents, video and picture work, job search, forms, dashboards. The owner's vision, which every decision follows:

- **Universal and adaptive.** One operator that works on any site and any task; skills help it, they never limit it ("skills are help, not a limit"; no per-topic keyword lists; change defaults and principles, not topic lists).
- **No artificial limits.** No harsh caps on input, output, steps, time or size (the turn cap is effectively unlimited; waits and tool timeouts go up to an hour; media up to hours and gigabytes; tables to a million rows). A limit is only a safety rule with a stated reason.
- **Fast without losing quality.** Speed and adaptivity first, never by weakening photo, map, video, chart, search or build quality.
- **Honest.** No fake completion: fixtures and simulations are labelled, a missing credential is BLOCKED not mocked, results are verified against the page.
- **Safe.** The backend/approval gate is the authority; consequential actions (send, delete, pay, publish, install, egress of private data) need the person's approval; secrets never pass through the model; third-party text (pages, skills, servers) is data inside an untrusted boundary and grants nothing.
- **Runs on the person's computer**, never the Xroga cloud; reuse lawful open source with a licence check first.

## 2. Where everything is

- Extension source: `C:\xr-final\apps\xroga-browser-extension` (git worktree of the monorepo; local branch `ops-integrated`, push target **`claude/ops-integrated-20261112`**; never merge to main, never deploy production, leave Codex's release line alone).
- Layers: `src/agent` (the agent loop `loop.ts`, tool definitions and rules `tools.ts`, skills, pools, all pure logic and its tests in `src/agent/__tests__`), `src/browser-control` (page control layer: probe `probe/source.ts`, tools in `core/tools`, diagnostics, page data), `src/extension` (run manager `run-manager.ts` that wires tools and storage, offscreen renderers: image, video, OCR, embeddings, PDF), `entrypoints/offscreen/main.ts` (the offscreen document: OCR, transformers.js models, media), `src/background/scenarios` (real-browser scenarios, ids `S1..S8-*`).
- Donor repositories (read-only study copies): `C:\xr-donors` (72 repos). Ledger: `docs/xroga/OSS-REUSE-LEDGER.md` (source of truth `oss-capability-ledger.json`; rows edited by small scripts, see the memory note). Study records: `docs/xroga/donor-study/BATCH-01..07-*.md`. Project rules: repository `AGENTS.md` (storage cleanup, invariants INV-01..12, release rules).
- Memory notes of the previous sessions (loaded automatically): `donor-batches-state`, `browser-operator-state`, `owner-vision-and-donor-repos`, `operator-is-universal-never-limited`, `stay-on-the-extension-leave-codex-alone`.

## 3. What is built (do not rebuild; extend)

All 72 donor repositories were read and integrated in 7 batches (rows in the ledger say what was taken and what was refused and why).

**Operator core:** Nanobrowser-based loop with role/name semantic targets, batch/menu_path/site_action/script console, plans with verification, human-control guard, approvals gate, injection scanning, payment/delete classification, memory, parallel workers, macros (`macro`, including `http_get` and `session_get` routines with expected-shape check), `record_demo` (clicks, typing, double and right click, file choice, shortcuts, page address per step) and `export_workflow` (guide, Playwright, DevTools Recorder, Agent Skill).

**Reading the web:** page data (JSON-LD, meta, contacts incl. hidden emails), article reader, `read format images` (picture inventory), `diagnostics` (network, `fetch` same-site GET, `places` = clean Google Maps business rows from the result batches), site API roadmap (129 apps, 2,319 operations, shown by `find_skill`), PDF/Office/file readers, OCR with fallback (worker restart + 2.5x scale), screen parsing and canvas actions.

**Skills and knowledge:** local skill catalog + AAS pool (2,800) + Browser Harness guides + extra pool (marketing, Amazon seller, Remotion) + site-published skills (`/.well-known/agent-skills`, including archives, digest verified) + optional online registries (skills.sh, browse.sh, SkillsHub blocked). `knowledge` (on-device repositories, words + meaning via MiniLM), `known_sites` (address book with search templates + 39 careers pages), `mcp` (remote MCP servers that need no key), `table` (durable named tables), `data_ops`.

**Making things:** `make_document` (xlsx, docx, pptx with pictures and drawn charts), `convert_image` (sharp-like operations, convolve, SVG trace with presets, any-factor AI upscale with alpha kept), `compose_video` (layers, 46 transitions, grades, LUTs, masks, speed curves, plots, counters, self-drawing shapes, written text, subtitles, GIF), `convert_media`, `transcribe`, `chapters`, media analysis, screen recording, `browser_data` (history, bookmarks, tabs, `downloads_list`).

## 4. Tests and how to run them on this PC

- Unit: `npx vitest run` in the extension folder (2,377 tests pass). Types: `npx tsc --noEmit -p .`.
- Chromium scenarios (real extension, real internet, never localhost fixtures for new work): needs `SWC_NATIVE_BINDING_CACHE=C:\Users\hp\xr-swc-cache` and `CHROME_PATH` set to the Playwright chromium; run `node fixtures/autorun.mjs scenarios --args '{"ids":["S8-..."]}' --timeout 800` from the extension folder (Bash with the sandbox override). Full suite: `C:\tmp\run-all.ps1` (about 45 minutes; the log is UTF-16: strip NULs before grepping; ends with `EXIT n`); never run scenarios while it runs (port 8787).
- Last full suite (388 scenarios): 386 passed, 2 failed (see 5).

## 4b. Checkpoint of the unattended session (2026-12-02, commit 29843eeed on ops-integrated)

Finished and verified (unit tests 2,393 pass, `tsc` clean; targeted Chromium scenarios S4-parse-screen, S4-complex-workflow, S5-convert, S4-read-file, S4-read-docx-notes, S6-make-document, S6-make-xlsx-chart all PASS):

- **Cause of the `S4-complex-workflow` full-run failure (two layers).** (1) A worn OCR worker could return lines that were all below the confidence bar (30); the retry in `recognizeImage` only fired on an empty read, so junk was trusted. Fix: `src/agent/ocr-quality.ts` scores a read by its trustworthy text and `src/extension/ocr.ts` retries on a fresh worker, then at 2.5x scale, and returns the best read. (2) The real product bug, shown by the new per-line confidence output of the scenario: a `screenshot` with `region` always draws a coordinate grid with fraction labels, and `parse_screen` read its words from that picture, so grid lines cut small words and the labels (`0.28`, `0.33` ...) were read as text. Fix: `screenshot grid: false` keeps the picture clean (`observe.ts`), and `parse_screen` (`loop.ts`) and the scenario use it for the OCR picture. After this the scenario labels 4 of 4 regions with words (before: 2 of 4 even when it passed).
- **Cause found for the `S5-convert` flake.** The media library throws "not available synchronously for this track" when a sync track property (`codec`, `numberOfChannels`, `sampleRate`, `codedWidth` ...) is read before the track header has loaded, which happens under load. Fix: `src/agent/track-props.ts` reads the async getter first; used in the media `info` action, GIF conversion and compose.
- **New: Word footnotes and endnotes** are read (`[^n]` markers in the body, `## Footnotes` / `## Endnotes` sections). Unit test `docx-footnotes.test.ts`, fixture `fixtures/pages/docs/market-review.docx`, scenario `S4-read-docx-notes`.
- **New: native Excel charts** in `make_document` xlsx: sheet `chart: column|bar|line|pie`, `chartTitle?`. Live series pointing at the sheet's own cells (`src/agent/xlsx-chart.ts`). Unit test `xlsx-chart.test.ts`, scenario `S6-make-xlsx-chart` (real Wikipedia data, browser-packed zip). All parts were parsed with Python's XML parser and every relationship target exists; the file was NOT opened in Excel itself, so open one once to confirm it does not ask to repair it.
- **Full Chromium suite** (`C:\tmp\run-all2.ps1`, 390 scenarios incl. 2 new, 67 minutes) on commit 29843eeed, before the grid fix: 388 passed, 2 failed: `S4-complex-workflow` (the grid cause above, fixed afterwards) and `A4-large-table` (`snapshot` returned no data: `Cannot read properties of undefined (reading 'notices')`; it passes alone and passed in every earlier full run, so it looks like a one-off timing flake, but its cause is NOT established). `S5-convert` passed in this full run. After the grid fix the S4 chain, `A4-large-table` and `MARKS-1` pass in a targeted run; the full suite was then re-run on the final code (commit 00f7c73fe, 61 min, quiet machine): **389 of 390 passed**. `S4-complex-workflow`, `A4-large-table` and `S5-convert` all passed. The one failure was `S6-maps-places` (live Google Maps: `Network.getResponseBody` gave no answer within 30 s, so 0 businesses); run alone it passed in 5 s, so it looks like a live-site timing flake under a long run (cause not proven, no code change). If it recurs, add a retry around the response-body read in `diagnostics places`.
- The full suite hit its own 3000 s limit in one earlier run (no report is written until the end, so a slow machine loses everything). It now runs with `--timeout 5400` and must not share the machine with unit tests or builds. It takes about 67 minutes now.
- Registers were regenerated in the reused scratch worktree `C:\b9reg` (no new folder was created).

## 5. Open items, honestly

1. **`S4-complex-workflow` fails in full runs and passes alone** (3 full runs). The text reader now finds 8 lines in the failing run, so it is no longer the reader finding nothing; the parse step puts no words on the marks (`0 with words, 4 icons`) when the picture is 1600x653. Next step: reproduce by running the S4 scenarios in order (`S5-record-screen`, `S4-infinite-scroll`, `S4-ocr-picture`, `S4-find-image-and-language`, `S4-pool-bundle`, `S4-read-pdf`, `S4-parse-screen`, `S4-complex-workflow`) and compare the region/line coordinates in `parse-screen`.
2. `S5-convert` failed once under load with a Chromium audio-API deprecation message ('numberOfChannels' ... use getNumberOfChannels()); it passes alone; look at the media track usage if it recurs.
3. Not built, on purpose: scheduler/recurring tasks (the Workspace owns them: INV-02), authenticated MCP servers (a token would pass through the model), SkillsHub (server answers 402), per-app handlers of FSB, speaker notes in WRITTEN pptx files (reading them already works; footnotes are now read and charts in .xlsx are now written), Real-ESRGAN weights (no browser build), face enhancement, Transform morphs and LaTeX in video layers.
4. Outside the extension and needing the owner's approval: the production deploy of the batch-3 `http_get` backend change; a live authenticated end-to-end run with the real model on staging (recipe in the memory note); store release of the extension.
5. Lint is not clean at baseline (agent files use the `chrome` global); not a gate.
6. Leftover folders to delete by hand: `C:\b5reg`, `C:\b6reg`, `C:\b7reg`, `C:\b8reg`, `C:\Users\hp\xr-swc-cache` (junction removal is blocked for the assistant).

## 6. Rules for the next session

- Do not re-read the whole repository: use this file, the ledger rows and the study records; grep for the one area you work on. Check for an existing implementation before building ("duplication" is the main risk): search `src/agent` and the scenario list for the capability first.
- Read donor repos in full only when the owner asks for a new batch; real files and real sites for tests; no subagents; answer in English unless the owner writes Hindi.
- After a source change: unit tests, the scenario for it, then regenerate the governance registers on a committed HEAD (new worktree path each time; memory note has the recipe), commit, push to `claude/ops-integrated-20261112` only.
- Tool descriptions are single-quoted TypeScript strings (no raw apostrophes) and the tool catalogue has a size budget (`compact-schema.test.ts`): keep new arguments short. Write regex or backslash-heavy files with the Write/Edit tools, not shell heredocs.
- Preserve unrelated work; small reversible changes; declare auth/tenant/approval/credential/egress/cost impact in anything new (INV-03..08, INV-12).
