# Donor batch 2026-12-12: browser and spreadsheet repos (first part)

39 of the listed repos were not in the reuse ledger. 38 are cloned shallow in C:\xr-donors\d12 (browseros-ai/BrowserOS failed to clone). Cloned is not read.

| Repo | Commit | Licence | Read so far | Outcome |
|---|---|---|---|---|
| silbercue/public-browser | 060b7cf | MIT | plan-executor.ts, click.ts (main path) | Multi-step runs, click by text, new-tab notice and stale-ref candidates already exist here. Auto-picking a lone namesake not adopted: it skips a check the run makes on purpose. |
| atc07/sheets-mcp | d38745b | MIT | error-value handling in server.ts only | Adapted: read_sheet names cells that show an error. |

Not read yet: every other cloned repo.

Licences that rule out copying code: sidequery/sqlctx (AGPL), nlqueries/nlqueries (Business Source), run-autosheet/autosheet-mcp (Talarian), K021/agentbrowser, alanhoff/sheets-mcp, brunogcar/agent (no licence file found). kappa90/dinobase: licence not determined.
