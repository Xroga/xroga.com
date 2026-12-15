# Batch 4 close-out: first real signed-in builds (2026-12-15)

Until today every batch 4 feature (DuckDB SQL, Redis, Workers, REST/GraphQL, dbt models, keys proxy, data helpers) had been proven only by unit tests and headless Chrome **without** Xroga's own page policy. The earlier notes say "No signed-in real build has been run on it". This pass ran real builds on https://xroga.com/workspace, signed in, and read what the reader sees.

## What the live run found

| # | Fault found in the live preview | Cause | Fix | Proof |
| --- | --- | --- | --- | --- |
| 1 | A build that uses the SQL engine (or any page that loads an engine from a public package source, or builds code at run time) showed "That query didn't run. Evaluating a string as JavaScript violates the following Content Security Policy directive" | The preview frame for a built page is a `srcdoc` frame. It inherits Xroga's own strict page policy: no `unsafe-eval`, no package CDN. Headless tests never used that policy. | `needsEngineFrame(page)` in `frontend/src/lib/isolatedPreview.ts`. A page that loads from `cdn.jsdelivr.net` or `esm.sh`, or uses `new Function` or `eval`, is shown in the existing run frame (`/run-frame.html`, which allows only the pinned engine sources and has no origin of its own) in `BrowserBuilder.tsx`, `DevWorkspacePanel.tsx` and in the builder's own page check (`browserCheck.ts`). Unit test `engineFrame.test.ts`. | Live: the policy error is gone (web deploy `xrogaai-6qsdmues9`). |
| 2 | After fix 1 the page showed "Cannot read properties of undefined (reading '0')" | The model wrote `res.rows[0]` (the shape of other database tools). The `xroga-sql` helper returned a plain array. | `db.query()` still returns the list of rows, and the list also answers to `.rows` and `.columns` (non-enumerable, so JSON output is unchanged). `helpers.ts`. The builder prompt now says what `query` returns. | Live re-test: see result section. |
| 3 | The builder's own check said "Passed: tried 11 controls" while the page was showing an error | The check only saw uncaught script errors and rejections. The page caught the error and printed it. | The page check also fails a control when a new visible `role="alert"` message appears after using it (not for submit buttons, because form validation is legitimate). The builder is told to put `role="alert"` on error messages. `previewCheck.ts`, `builderSkills.ts`. | Tests pass; live proof needs the API release that carries the prompt text. |

## Still honest gaps after this pass

- `docker compose up` for the generated `compose.yaml` was not run (Docker is not used on this PC any more).
- Single-page and 404 fallbacks of Worker static assets: not run live.
- `syncRows` beyond a basic load, Redis streams in the browser preview and dbt incremental models: unit and headless proof only; no signed-in build exercised them yet.
- Redis and ClickHouse engine code was read only at the guide level; nothing in them runs in a browser.
- Whether the model uses each helper well on varied real requests is only measured by the builds listed in this file.

## Process note

The session's write guard allows writing only inside its own worktree, so this work continues on branch `claude/workspace-batch4-20261215`, cut from `claude/workspace-batch2-20261213` at `9322f8531`. Three commits made from the other worktree (`95d8a5827`, the helper fix, `9322f8531`) are on both branches.
