# Donor batch 2026-12-12: browser and spreadsheet repos (first part)

39 of the listed repos were not in the reuse ledger. 38 are cloned shallow in C:\xr-donors\d12 (browseros-ai/BrowserOS failed to clone). Cloned is not read.

| Repo | Commit | Licence | Read so far | Outcome |
|---|---|---|---|---|
| silbercue/public-browser | 060b7cf | MIT | plan-executor.ts, click.ts (main path) | Multi-step runs, click by text, new-tab notice and stale-ref candidates already exist here. Auto-picking a lone namesake not adopted: it skips a check the run makes on purpose. |
| atc07/sheets-mcp | d38745b | MIT | error-value handling in server.ts only | Adapted: read_sheet names cells that show an error. |
| yoselabs/a2db | 3c33b3e | Apache | mcp_server, schema, executor, formatter, sql | Ideas in the database playbook: several queries answered at once, read the column list on a wrong name. |
| benedya/octoquery | 12b8012 | MIT | SQL Server read check | Playbook: a second T-SQL statement needs no semicolon. |
| corebasehq/coremcp | 1514895 | Apache | security.go (main validator) | Playbook: SELECT INTO writes. |
| YawLabs/postgres-mcp | 66eb13a | MIT | searched api.ts and schemas.ts only | Playbook: read the schema in one query. |

Not read: kappa90/dinobase, geek-fun/data-studio-agent, microsoft/postgres-mcp, googleapis/mcp-toolbox, duckdb, sqlctx, nlqueries.

Not tried: connecting any of these servers to the extension's MCP client.

Not read yet: every other cloned repo.

Licences that rule out copying code: sidequery/sqlctx (AGPL), nlqueries/nlqueries (Business Source), run-autosheet/autosheet-mcp (Talarian), K021/agentbrowser, alanhoff/sheets-mcp, brunogcar/agent (no licence file found). kappa90/dinobase: licence not determined.

## Browser repos, second pass

Looked at: ofershap/real-browser-mcp (click by text), hangwin/mcp-chrome (searched its waits), browsercash/drivecdp (README), public-browser (above). Found: a control could not be asked for by name when the app adds a shortcut hint ("Bold (Ctrl+B)"); fixed with a unique-match fallback in resolve.ts (our own code). Page-settle waits here are already capped at 1.5 s and were left alone. DriveCDP is a Python client for driving Chrome from outside, not usable inside an extension.

Still not read: browsermcp/mcp, unclecode/crawl4ai, steel-dev/steel-browser, agentrhq/webcmd, microsoft/playwright-cli, SawyerHood/dev-browser, K021/agentbrowser, BrowserOS (clone failed).

## Browser repos, third pass (key files only, not whole repositories)

| Repo | Read | Already here | Taken |
|---|---|---|---|
| K021/agentbrowser (no licence) | actions.ts, click and type paths | click near a label (`within`), form submit, waits | nothing |
| SawyerHood/dev-browser | snapshot.ts, parts of inpage.ts | pointer-cursor controls (perception/layout.ts) | nothing |
| microsoft/playwright-cli | start of the skill file | find, refs, tabs, storage reads | nothing |
| browsermcp/mcp | file listing only: the repository holds no browser-side source to compare | - | nothing |
| agentrhq/webcmd | snapshot budget (start), site memory notes | snapshot limits, macro and knowledge memory | nothing |
| unclecode/crawl4ai | PruningContentFilter | http_get already drops scripts, styles and drawings | nothing; dropping menus and footers by text density is a candidate once measured |
| steel-dev/steel-browser | where it uses Defuddle | the same trim | nothing |
| browseros-ai/BrowserOS (now cloned) | nudge-tools.ts, names of the compaction functions | history elision | nothing |

## Spreadsheet agent repos (13th donor set, key files only)

| Repo (commit, licence) | Read | Built from it | Left out and why |
|---|---|---|---|
| BraveGroup/SheetCopilot 09d3870, GPL-3.0 | agent state machine outline | idea only, own code: write_grid reads the written range back and names wrong cells; read_sheet names a cause for each error | no code copied (GPL) |
| Ai-Quill/aisheeter 03437fe, MIT | file layout, where the formula catalogue lives | nothing | the Apps Script catalogue would add prompt size for functions the model already knows |
| mastra-ai/mastra 59e0e724, spreadsheet-agent skill | the whole skill | header and column-type check, ask when two sheets could be meant, a receipt with skips and read-back | builder-agent template parts |
| Spreadsheet-RL 389be8c, CC-BY-SA-4.0 | cell comparison in reward/eval.py | idea only: compare numbers by value, not by their text | no code copied; no benchmark built yet |
| Schlaflied/excel-ops d2c716f, MIT | ambiguity and delivery modules, shared rules | data_ops reconcile: a key that fits several records is ambiguous, never guessed | workbook delivery pipeline (Python, local files) |

## Benchmark and pivot tables (written fresh; no GPL or CC-BY-SA code)

- `apps/xroga-browser-extension/live/sheet-bench.ts`: 8 spreadsheet tasks run through the real agent loop, prompt, playbooks and tools on an in-memory sheet; passed only if the final cells match; step log kept per task. Run: `npx vitest run -c vitest.live.config.mts live/sheet-bench` with `ZURELAY_API_KEY` set for a real-model score.
- Not yet run with the real model, so there is no success rate.
- `sheets_requests` op `pivot` builds a Google Sheets pivot table.
- Excel Online still has no read-back check.

## 14th donor set (spreadsheet skills, key files only, not whole repositories)

| Repo (licence) | Read | Built into the extension | Not taken |
|---|---|---|---|
| sheetxl/skills (MIT) | main skill, start of analysis.md, section list of financial-models.md | `sheet-audit.ts`: typed-over formula, odd formula, short total, error cells; in read_attachment for xlsx and `read_sheet audit:true` | the SheetXL engine (separate product); financial-model guide not yet adapted |
| tmustier/pi-for-excel (MIT) | workbook overview, write guard, blueprint cache | write_grid refuses to replace data without `overwrite` (Google Sheets); audit lists tabs, sizes, headers | Office.js tools: only an Excel add-in can call them |
| duckdb (MIT), dinobase (idea) | earlier reading | data_ops: sum/avg/min/max per group, join | DuckDB-WASM for very large files: not built |
| googleworkspace/cli (Apache-2.0) | sheets skill list, append skill | nothing: connected Sheets app already does these | CLI needs a terminal |
| run-autosheet/AutosheetBench (Apache-2.0) | file layout | nothing yet | its tasks need Excel files and a scorer |
| dream-num/skills (Apache-2.0) | file list | nothing | guides for embedding the Univer engine, not for operating a sheet |
| EnvCommons/SpreadsheetBench, sheetxl/benchmarks-spreadsheetbench | file list | two audit tasks added to our benchmark (written fresh) | official dataset not run |

Not cloned or read in this set: univer, nocodb, sheetjs, firecrawl. Crawlee, Stagehand, browser-use, Playwright, Crawl4AI and database repos were handled in earlier batches (see their notes).

## 15th donor set: built fresh where a repo cannot be copied or plugged in

| Capability | Why not from the repo | Where |
|---|---|---|
| Excel on SharePoint/work OneDrive: read, audit, trace, read-back of writes | pi-for-excel uses Office.js, which only an add-in has | `sheet-read.ts` downloads the open file with the user's session |
| Trace a cell's sources and users | same | `traceCell`, `read_sheet trace` |
| Old `.xls` files (values) | SheetJS would change the dependency lock | `xls-read.ts` |
| Financial-model guidance | own wording, after SheetXL's guide headings | `financial-model` playbook |

Looked at by file listing only, nothing built from them: dream-num/univer (a spreadsheet engine to embed), nocodb (database UI and MCP), firecrawl (AGPL; crawl and map are already covered by our own `site_map` and `site_scan`). SheetJS: repository listing only. Personal OneDrive Excel is not covered. None of this has run on a real SharePoint file.

### Real-model results (DeepSeek V4.1 Flash, effort none, simulated sheet)

- First run 8/10 (short-total and typed-over failed, partly gaps in the simulator).
- After fixes 10/10, 477 s in total for the ten tasks. typed-over passed but ran to the turn limit re-checking.
- With the audit naming the fix, typed-over alone took 7 turns, 65 s (before 13 turns, 133 s).
- One run each, so not a stable rate, and not a real Google or Excel page.

### 2026-12-15: Univer, SheetJS, Firecrawl (extension session)

Read from the clones in `C:\xr-donors\d15`; no code copied (Firecrawl is AGPL; Univer and SheetJS are Apache, their ideas were rewritten here).

| Repo | Idea taken | Built in | Verified |
|---|---|---|---|
| SheetJS (SSF number formats) and Univer (number formatter) | A cell shows what its number format says (25%, $1,200.00, 1.5M); a saved workbook is read the way the sheet shows it, with the stored number beside it when different | `src/agent/numfmt.ts`, used in `office-read.ts`; the audit reads the stored number | unit tests and a generated xlsx read back; not a workbook made by real Excel |
| Firecrawl change tracking | New / same / changed against the last check, as lines added and removed | `src/agent/page-changes.ts`, tool `page_changes` | unit tests; not run on a live site |
| NocoDB (earlier) | filter operators in/between and date comparisons | `data-ops.ts` | unit tests |

Not taken, with the reason: SheetJS formats with fractions, scientific notation or elapsed time keep the raw number (not guessed). Univer's formula engine and collaborative editing are not needed: the live sheet computes its own formulas. Firecrawl's hosted crawl queue and LLM extraction duplicate `site_map`, `site_scan` and the model itself.
