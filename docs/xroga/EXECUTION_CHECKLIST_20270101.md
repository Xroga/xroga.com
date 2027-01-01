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
| 3 Local-first data | PART | Settings, Data & AI: 'Keep all chats on this device' copies every saved chat, reads it back and compares counts and SHA-256; changes nothing on the server (`lib/chatDeviceCopy.ts`, 4 tests; 15,000 messages checked in a real browser). Not deployed, not run on real data. Projects, files, media, memory and run records are not covered. No server data removed. |
| 4 Background execution | PART | Computer Agent tasks: the connection takes over when the tab closes, crashes or the browser is killed, with its own revocable task-only key (never the sign-in), picks up after its own restart, waits out a lost connection, and refuses late actions from that page. Proven on this PC with real Chromium, the real Windows connection and a stand-in site and model; takeover, restart and refusal also checked on Linux (WSL). NOT proven: the signed-in Workspace with the real API, Mac, sleep, and the runtime download on Mac/Linux. The Windows runtime download was run for real with no Node visible (86 MB, pinned hash matched, a task ran on it: `scripts/xroga/check-runtime-download.mjs`). Tasks needing approval or page-only tools still wait. Builder runs are NOT handed over. Needs the API and website deployed. |
| 5 Zurelay delegated keys | Investigated | No documented programmatic per-customer key. Gateway stays. Question to Zurelay not sent. |
| 6 Repository capability extraction | OPEN | Nothing extracted under this order. |
| 7 Keep-alive fix | DONE | In the live API (the Computer Agent's release merged it). |
| 9 Governance records | PART | Inventory and ledger checks pass. The strict egress audit FAILS: the new network calls have no review records yet, which need the owner's yes. No mission manifest added for this order. |
| 9 Lint, frontend tests | DONE | Lint and both typechecks pass; 3451 of 3451 frontend tests pass with two files at a time. |
| 9 Baseline, browser, device, multi-user tests | OPEN | Not run. |

## Next, in order
1. Background execution: security review records, Builder hand-over, deploy (needs approval), real signed-in and device tests.
2. Local-first chat history with count and SHA-256 verification, old rows kept.
3. Repository register, one capability at a time, built and proven.
4. Load-balancer replacement tests.

## Waiting for the owner
Push and merge of this branch; removing old tags; applying retention; any deploy.
