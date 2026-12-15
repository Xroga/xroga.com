# Batch 4 close-out: first real signed-in builds (2026-12-15)

Until today every batch 4 feature (DuckDB SQL, Redis, Workers, REST/GraphQL, dbt models, keys proxy, data helpers) had been proven only by unit tests and headless Chrome **without** Xroga's own page policy. The earlier notes say "No signed-in real build has been run on it". This pass ran real builds on https://xroga.com/workspace, signed in, and read what the reader sees.

## What the live run found

| # | Fault found in the live preview | Cause | Fix | Proof |
| --- | --- | --- | --- | --- |
| 1 | A build that uses the SQL engine (or any page that loads an engine from a public package source, or builds code at run time) showed "That query didn't run. Evaluating a string as JavaScript violates the following Content Security Policy directive" | The preview frame for a built page is a `srcdoc` frame. It inherits Xroga's own strict page policy: no `unsafe-eval`, no package CDN. Headless tests never used that policy. | `needsEngineFrame(page)` in `frontend/src/lib/isolatedPreview.ts`. A page that loads from `cdn.jsdelivr.net` or `esm.sh`, or uses `new Function` or `eval`, is shown in the existing run frame (`/run-frame.html`, which allows only the pinned engine sources and has no origin of its own) in `BrowserBuilder.tsx`, `DevWorkspacePanel.tsx` and in the builder's own page check (`browserCheck.ts`). Unit test `engineFrame.test.ts`. | Live: the policy error is gone (web deploy `xrogaai-6qsdmues9`). |
| 2 | After fix 1 the page showed "Cannot read properties of undefined (reading '0')" | The model wrote `res.rows[0]` (the shape of other database tools). The `xroga-sql` helper returned a plain array. | `db.query()` still returns the list of rows, and the list also answers to `.rows` and `.columns` (non-enumerable, so JSON output is unchanged). `helpers.ts`. The builder prompt now says what `query` returns. | Live re-test: see the result section. |
| 3 | The builder's own check said "Passed: tried 11 controls" while the page was showing an error | The check only saw uncaught script errors and rejections. The page caught the error and printed it. | The page check also fails a control when a new visible `role="alert"` message appears after using it (not for submit buttons, because form validation is legitimate). The builder is told to put `role="alert"` on error messages. `previewCheck.ts`, `builderSkills.ts`. | Tests pass; live proof needs the API release that carries the prompt text. |

## Result of the live re-test (same day)

| Step | Result |
| --- | --- |
| Request: "Build a small web app for exploring a table of 30 sample employees ... type a SQL query, press Run, see the result table and a bar chart" | The model chose sql.js (SQLite in WebAssembly) from a package CDN, not `xroga-sql`. That proves the fix is general: any page that loads an engine from a pinned public source runs, not only our own helper. |
| Builder checks | Opened the page, tried 9 controls, phone layout, the checks the builder wrote for itself: **all passed**. Before the fix the builder's own checks reported "did not work yet" on this kind of page, because they ran in the plain frame. The new error-message check also caught real failures during the run (it flagged "Pressing X caused an error" until the page worked). |
| Preview | Query Desk page opened; the starting query shows "Result 5 rows, 2 columns" and a bar chart. |
| Time | The first build took 23 minutes because of two repair rounds and model stalls. Not measured against a baseline; not improved by this pass. |

Cause of the third fix (found by this re-test): the checks the builder writes for a page were run with `runFrame=false`. They now use the run frame when the page loads an engine (`browserCheck.ts`).

## Built our own way (not copyable)

| From | Feature | Why it is ours | Proof |
| --- | --- | --- | --- |
| hasura/graphql-engine (Apache-2.0 core, but a server product) | `remote` fields in `graphqlApi`: a field answered by another GraphQL service, with named arguments, a fixed selection, https only, server-held headers and the same row permission | Hasura stitches whole remote schemas inside its engine; Xroga's version is a small helper that sends one request per field | `remoteSchema.test.ts` (3 tests) |

## Still honest gaps after this pass

- Neon restore-to-a-time and read replicas, Redis server features and Infisical's hosted vault stay not built: they are features of a database or secrets service Xroga does not host, and a throwaway preview database has no history to restore.
- `docker compose up` for the generated `compose.yaml` was not run (Docker is not used on this PC any more).
- Single-page and 404 fallbacks of Worker static assets: not run live.
- `syncRows` beyond a basic load, Redis streams in the browser preview and dbt incremental models: unit and headless proof only; no signed-in build exercised them yet.
- Redis and ClickHouse engine code was read only at the guide level; nothing in them runs in a browser.
- Whether the model uses each helper well on varied real requests is only measured by the builds listed in this file.

## Process note

The session's write guard allows writing only inside its own worktree, so this work continues on branch `claude/workspace-batch4-20261215`, cut from `claude/workspace-batch2-20261213` at `9322f8531`. Three commits made from the other worktree (`95d8a5827`, the helper fix, `9322f8531`) are on both branches.

## Addendum, evening of 2026-12-15 (API fa495d4ff, web 36)

- Progress no longer shows failure text while a build repairs itself; only a problem still present at the end is listed.
- The page check now also uses keys and the pointer on the screen, flags an empty screen, and the "no screenshot" caveat is gone.
- Builder prompt: a game shows a Start button and one line on how to play. A 3D game built live rendered at once and moved with the arrow keys (4m35s, no repair).
- Live SQL build found a real hang: a first repair with no time cap ran to the 15-minute server limit and the build failed after 19m56s. Fixed in web 36: the first try of any repair is asked again after four minutes. Retest result is in the tracker.
- Still open: docker compose up, Worker asset fallbacks live, Neon PITR, hosted vault.

## Final live results, 2026-12-16 (API 66b72257, web 37)

- Owner direction applied: no rules that limit the model. The file-length rule was removed from the write and repair prompts. What stays is wiring only: skills, checks, retry of a stuck call.
- A React project now keeps the stylesheet its index.html links to (the SQL preview had been left unstyled).
- SQL app (200 orders, in-browser SQL, table and chart): 5m53s, 1 repair, styled, all checks passed.
- REST app (Express to-do API and page): 6m05s, no repair, server run in a stand-in, all checks passed.
- 3D game: 4m35s, renders at once, moves with the arrow keys.
- Batch 4 is closed on the Workspace side. Open and not run: docker compose up, Worker asset fallbacks live, Neon PITR, hosted vault.
