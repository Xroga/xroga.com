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
