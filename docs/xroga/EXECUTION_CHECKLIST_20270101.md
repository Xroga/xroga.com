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
| 3 Local-first data | OPEN | Plan only (`MIGRATION_PLAN_AND_REPORT.md`). No data moved, no code written. |
| 4 Background execution | PART | Wired in the branch: the Workspace hands a running task to the Windows or Mac/Linux connection when the tab closes and collects it on return. Proven on this PC with a real headless Chromium, the real Windows connection and a stand-in site and model (`scripts/xroga/check-handover-browser.mjs`); Linux routes checked in WSL. NOT proven: the signed-in Workspace with the real API and model, Mac, and the other nine device scenarios. Pauses for approvals, page-only tools and an expired sign-in (about an hour at most). Not deployed. |
| 5 Zurelay delegated keys | Investigated | No documented programmatic per-customer key. Gateway stays. Question to Zurelay not sent. |
| 6 Repository capability extraction | OPEN | Nothing extracted under this order. |
| 7 Keep-alive fix | DONE | In the live API (the Computer Agent's release merged it). |
| 9 Governance records | PART | Inventory and ledger checks pass. The strict egress audit FAILS: the new network calls have no review records yet, which need the owner's yes. No mission manifest added for this order. |
| 9 Lint, frontend tests | DONE | Lint and typecheck pass; 3442 of 3442 frontend tests pass with two test files at a time (some timing tests fail under full parallel load and pass alone). |
| 9 Baseline, browser, device, multi-user tests | OPEN | Not run. |

## Next, in order
1. Background execution: security review records, deploy (needs approval), then real signed-in and real device tests.
2. Local-first chat history with count and SHA-256 verification, old rows kept.
3. Repository register, one capability at a time, built and proven.
4. Load-balancer replacement tests.

## Waiting for the owner
Push and merge of this branch; removing old tags; applying retention; any deploy.
