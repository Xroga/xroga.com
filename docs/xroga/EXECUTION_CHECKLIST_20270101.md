# Execution checklist (order of 2027-01-01). Branch `claude/execute-0101`, local, not pushed or deployed.

States: DONE (tested), PART (some of it works and is tested), OPEN (not done).

| Item | State | Evidence / what is left |
|---|---|---|
| 2 Request-based billing, zero minimum, release gate | DONE in branch | 20 guard and gate tests pass; `no-always-on.mjs repo` passes. Live template read today: throttled, min 0. |
| 2 CI protection | PART | `.github/workflows/cloud-run-cost-guard.yml` written; it runs only after a push and merge. It is not a required check. |
| 2 Old always-on tagged revisions | OPEN | 105 found earlier today, none serving. Removing tags changes production: needs approval. |
| 2 Load balancer | OPEN | Route tests on a replacement not started. |
| 2 Artifact and upload retention | PART | Policies in `infra/google/retention`, not applied: needs approval. |
| 2 Secrets and KMS | OPEN | Consumer map not done. Nothing deleted or rotated. |
| 2 Polling and preflights | PART | Earlier commit "let the API sleep between requests"; saving not measured. |
| 3 Local-first data | PART | Saved chats are now copied to the device by themselves for a signed-in account (first all, then only what changed), read back and matched by count and SHA-256; the server is unchanged. Also a button in Settings. Not deployed or run on real data. Memory, summaries, projects, revisions, files, media, terminal and agent histories, browser state are NOT moved. |
| 4 Background execution | PART | Takeover after tab close, crash or browser kill (real Chromium, real Windows connection, stand-in site and model). Task-only key: no expiry, revocable, listed and removable in Settings, not offered as a computer. Connection starts again at sign-in (Windows Run entry, Linux autostart tested; Mac LaunchAgent written, untested) until Disconnect. Runtime download run for real on Windows. NOT proven: real reboot, sleep, signed-in Workspace with real API and model, Mac. No short-lived/renewal token pair: one narrow key. Builder runs and approval or page-only steps are not carried on. Needs API and website deployed. |
| 5 Zurelay delegated keys | Investigated | No documented programmatic per-customer key. Gateway stays. Question to Zurelay not sent. |
| 6 Repository capability extraction | OPEN | Nothing extracted under this order. |
| 7 Keep-alive fix | DONE | In the live API (the Computer Agent's release merged it). |
| 9 Governance records | PART | Inventory and ledger checks pass. The strict egress audit FAILS: the new network calls have no review records yet, which need the owner's yes. No mission manifest added for this order. |
| 9 Lint, frontend tests | DONE | See the run recorded for this head. Backend: 7159 tests; the 31 files reported failing under forced exit (a libuv crash at exit on Windows) all pass run one by one. Security tests: 103 of 107; the 4 others fail the same way at the starting commit 06e721252. Network-call audit 267 of 267. |
| 9 Baseline, browser, device, multi-user tests | OPEN | Not run. |

## Next, in order
1. Background execution: security review records, Builder hand-over, deploy (needs approval), real signed-in and device tests.
2. Local-first chat history with count and SHA-256 verification, old rows kept.
3. Repository register, one capability at a time, built and proven.
4. Load-balancer replacement tests.

## Waiting for the owner
Push and merge of this branch; removing old tags; applying retention; any deploy.
