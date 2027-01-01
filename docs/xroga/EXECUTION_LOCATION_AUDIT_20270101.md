# Execution location audit (2027-01-01)

Read-only source audit, starting at `backend/src/index.ts`. No costs or savings are estimated. Nothing was run: no deployed configuration, logs or database rows were checked, so "unused" means "no caller found in `frontend/src`, `apps/xroga-browser-extension`, `chrome-extension` or `frontend/public/connect`". Large files were read by section, not line by line.

Classes: **LOCAL** = ALREADY_LOCAL, **REMOTE** = REMOTE_CUSTOMER_COMPUTE, **CENTRAL** = ESSENTIAL_CENTRAL, **UNNEC** = UNNECESSARY.

Paths are under `backend/src/` unless they start with `frontend/` or `apps/`.

## A constraint on every REMOTE row

The product lets work continue after the browser is closed (`lib/stayAwake.ts`, turn rejoin in `routes/phase1ChatProgress.ts`). A calculation moved into the tab stops when the tab stops. Each move therefore needs a server fallback, or must happen before the request is sent (as attachment reading can).

## REMOTE_CUSTOMER_COMPUTE

| # | Operation group | Heavy work | Client side that could take it over | Must not change | Uncertain |
|---|---|---|---|---|---|
| R1 | Chat and Builder attachment reading (PDF, Office) for files below the browser-read threshold | `ai/attachments.ts:217` `prepareAttachments`, `ai/documentText.ts:24` `pdfText`; used by `routes/phase1.ts`, `ai/pipeline.ts`, `routes/browserBuilder.ts:148` | `frontend/src/lib/documents.ts:177` `readDocument` already runs for files over the threshold (`frontend/src/lib/chatUploads.ts:14,137,153`) | Page marks, "no readable text" notes, scanned-page pictures, saved-answer behaviour, secret-file filtering | Whether the two readers give equal text. Linked files and connected-app files (`services/integrations/appFiles.ts:208`) still need the server |
| R2 | Extension document reading, `POST /api/browser/local/documents` (25 MB file, 36 MB body) | `routes/localBrowser.ts:657`, `routes/browserDocuments.ts:92` (pdfjs, ExcelJS, zip) | Extension has no PDF or Office library in its `package.json`; the web app's `documents.ts` is a starting point | Same `[Page N]` / `[Sheet: ...]` text, `DOC_*` error codes, size limits, device auth and revocation | Bundle size in the extension; old installed extensions keep calling the route |
| R3 | Data-file queries in chat (spreadsheet, CSV, JSON loaded into SQLite) | `ai/dataFiles.ts:88` forks `ai/dataEngine.ts:286` (384 MB heap limit) | The browser already packs tables (`documents.ts:30` `packedTable`) and runs code in Web Workers (`frontend/src/lib/runPreview.ts:95`); no SQL engine for this exists there yet | Exact results, linked data and Google Sheets, answers that finish with the tab closed | Needs a round trip inside a model turn; SQL functions registered in `dataEngine.ts` must be reproduced |
| R4 | "Work" tools (calculation jobs) in chat and computer steps | `ai/work/run.ts:49` (worker thread, 192 MB limit); `ai/computerWork.ts:52` | Pure TypeScript tools could run in a Web Worker; computer steps already have the person's machine | Same job results; tools that fetch pages; background completion | Which tools depend on server-only data was not checked |
| R5 | Extension `repo-run` and `repo-change`: runs public repository code | `routes/localBrowser.ts:764`, `sandbox/repoRun.ts:177,196`, `existingSource/change/publicRepoChange.ts:56` | Computer helper (`frontend/public/connect/taskrunner.mjs`) when one is connected; a browser cannot do it | No network during the run, no secrets, nothing kept, licence review, works without an installed helper | Moving untrusted code onto the customer's machine is a security change, not only a relocation |
| R6 | Extension `public-get` (server fetches a public page, up to 400 kB) | `routes/localBrowser.ts:742` | Extension holds `<all_urls>` (`apps/xroga-browser-extension/wxt.config.ts:78`); caller `apps/xroga-browser-extension/src/xroga/plugins.ts` | No cookies sent, private-address refusal, paging by offset, cache and retry | Request then comes from the user's address. Light on CPU; low value |
| R7 | Builder repository search and repository-wide rename (`/look`, `/across`): up to 600 files / 8 MB held and searched in memory | `routes/browserBuilder.ts:526-539`, `/across` at `:594` | `frontend/src/lib/browserBuilder/runner.ts` already holds the project files and calls both | Secret files never shown to the model, GitHub token stays server side, ZIP projects, partial-read notes | Server still has to read the repository (token). Moving only the search means sending up to 8 MB to the browser |
| R8 | Existing Source: code index, ZIP import, change runs with tests | `routes/existingSource.ts:185,193,107`, `existingSource/intelligence/service.ts:112`, `scripts/runCanonicalWorker.ts:51-55`, `existingSource/change/testRunner.ts` | ZIP is already on the user's device; computer helper could run tests | Durable change records, evidence, delivery to branch or PR, runs with the tab closed | Live only with `XROGA_EXISTING_SOURCE=1` (`routes/existingSource.ts:42`); production value not checked |
| R9 | Server live preview of a user's app (`/api/project-runtime`, preview gateway) | `routes/projectRuntime.ts:167,213`, `middleware/runtimePreviewGateway.ts:456,552` | In-browser preview of the current builder (`frontend/src/lib/browserBuilder`, `runPreview.ts`) | Existing saved server projects still open; signed preview URLs; logs | New server projects seem to come only from the switched-off path (U5). Existing rows and traffic not checked |
| R10 | Server ZIP of a saved project | `routes/delivery.ts:124,166`, `routes/builderPhase2.ts:131` | `jszip` is already in the frontend | Same contents, size limit message, ownership check | Only reached for saved server projects (`frontend/src/components/terminal/DevWorkspacePanel.tsx:783`) |

## UNNECESSARY (or idle)

| # | Item | Proof | What takes over | Must not change | Uncertain |
|---|---|---|---|---|---|
| U1 | Client still uploads images and files, base64, to retired `/api/media/upload` | `routes/media.ts` is a 410 stub; `frontend/src/lib/api.ts:1613` calls it and falls back to a data URL; callers `TerminalChatBar.tsx:434`, `lib/shareImage.ts:15` | The fallback already used | Same data URL result; share flow keeps returning the original URL | None found |
| U2 | Retired stub mounts: `/chat`, `/api/chat`, `/api/v1`, `/api/tasks`, `/api/marketplace`, `/api/token-distribution`, `/api/influencer`, `/api/analytics`, `/api/media`, `/api/debug`, `/api/wellbeing` | Each is `createRetiredRouter` (`routes/retiredSurface.ts`) | Nothing | 410 versus 404 for old clients | Client code still names several. `TasksView`, `CommunityView`, `AnalyticsView` had no importer in the search; `InfluencerPanel` is imported by other views. No compute is saved |
| U3 | `/api/capabilities` | No caller found (`index.ts` mount; `routes/capabilities.ts:175,191`) | Nothing | `/` still advertises it | External callers unknown |
| U4 | Server browser automation: `/api/browser/runs`, `/internal/browser` | UI hidden unless `NEXT_PUBLIC_XROGA_BROWSER_RUNS=1` (`frontend/src/components/automations/BrowserStudio.tsx:103-104`); answers 503 when unconfigured (`routes/browserRuns.ts`) | Browser extension and computer helper | `/api/browser/local` (extension) is separate and stays | Production env and the recover scheduler job were not checked |
| U5 | Legacy server build: `/api/swarm/execute`, its compile step, server browser checks | `frontend/src/context/TerminalChatContext.tsx:3629` `runSwarmBuild = false`; the only `streamSwarmExecute` call is inside that branch (`:3977`). Work: `routes/swarm.ts:51`, `ai/pipeline.ts:4017,4203`, `ai/compileValidate.ts:148`, `synthesis/playwrightDriver.ts:140,326` | Builder in the browser (`/api/browser-builder/step`) | `/api/swarm/subagents` and run history are live and stay; `runCanonicalWorker.ts` also runs Existing Source changes; AGENTS.md INV-01 names this as the canonical path, so removal needs an RFC | Old tabs, API users, resumable runs |
| U6 | Old server Builder (`/api/builder`): create, preview restart, QA, verify-and-repair | Project creation is called from `lib/builderChat.ts` only via `resolveBuilderProject` in the switched-off branch; in-process QA is off in production unless `XROGA_BUILDER_INPROCESS_QA=1` (`builder/phase2Bridge.ts:46`, browser at `builder/qa/playwrightQaDriver.ts:86`) | Current browser builder | Reading, export, GitHub, Supabase and Vercel actions for existing projects (`BuilderProjectPanel` is still mounted) | Other creators via `/intent` not traced; existing project count not checked |

## ALREADY_LOCAL (server relays or persists)

| # | Operation group | Note |
|---|---|---|
| L1 | `/api/computer/devices`, `/api/computer/agent`, `/api/computer/history` | Job relay to the user's computer and records |
| L2 | `/api/browser/local` runs, events, content upload, operations, extend, resume, finish, session | Extension does the browsing; server keeps run state |
| L3 | `/api/terminal-sessions` | Saved conversation state |
| L4 | `/api/build-runs` | Records of builds made in the browser |
| L5 | `/api/work` leases | Which tab or device holds a piece of work |

## ESSENTIAL_CENTRAL

| # | Operation group | Why |
|---|---|---|
| C1 | `/api/billing/webhook`, `/api/billing`, dashboard tokens and quota, `/api/phase1` usage routes | Billing and accounting authority |
| C2 | Model gateway: `/api/phase1/plan` and `/chat` (with progress, stop, rejoin), `/api/browser-builder/step`, `/api/computer/step`, `/api/browser/local/runs/:id/turn`, `/api/guest`, `/api/swarm/subagents`, `/api/voice`, `/api/native-openui` | Model keys and metering. Subagents are orchestrated server side (`routes/swarm.ts:515`); `native-openui` serves an evaluation page |
| C3 | Web search and lookups: `/api/computer/skill`, `/browser/local/.../web-search`, `/browser-builder/packages` | Search keys and plan counting |
| C4 | Connected services holding tokens: `/api/github`, `/api/vercel`, `/api/supabase`, `/api/integrations`, plugin routes, `/api/publish`, `/api/delivery/:id/publish`, `/api/showcase`, `/api/computer/github`, builder delivery routes, `/auth/github` | Credential custody and approval boundary |
| C5 | Composio webhook, `/api/phase1` business apps, actions, workflows, automations, scheduled tasks, `/internal/business-automations` | Must run while the user's devices are off |
| C6 | `/api/drive`, `/api/computer/transfer`, `/api/projects`, `/api/app-files`, `/api/message-shares`, `/internal/storage` | Storage, ownership, private links |
| C7 | `/api/profile`, `/api/memory`, `/api/teams`, `/api/community`, `/api/referrals`, `/api/notifications`, `/api/dashboard`, `/api/operations`, `/api/growth`, `/api/admin`, `/metrics`, `/`, `/health`, `/ready`, `/api/health`, `/api/config` | Shared data, authority, health |
| C8 | `/internal/canonical-dispatch` and run records, heartbeats, reconciler, shutdown handling | Durable run ownership (worker load itself is in R8 and U5) |

## Background workers and startup services

| Worker | Class | Note |
|---|---|---|
| Automation scheduler, in-process 60 s timer (`services/integrations/businessAutomations.ts:231`) or cloud tick | CENTRAL | Only one of the two runs (`XROGA_AUTOMATION_SCHEDULER_MODE`) |
| Storage clean-up and reconcile | CENTRAL | |
| `stayAwake` held request | CENTRAL | Needed while unfinished work runs on the server; moving work off shortens it |
| Memory report (`lib/memoryReport.ts`, 10 min timer plus heap sampling) | CENTRAL | Diagnostic |
| Provider health hydration, run reconciler, credential vault start | CENTRAL | |
| Remote and Fly sandbox registration (`index.ts` listen block) | CENTRAL while R5 and R8 exist | Code says inert without its env values |
| Cloud Run Job `scripts/runCanonicalWorker.ts` | REMOTE (R8) and UNNEC (U5) | |
| Runtime preview HTTP and WebSocket gateway | REMOTE (R9) | |

## Counts

REMOTE 10, UNNECESSARY 6, ALREADY_LOCAL 5, ESSENTIAL_CENTRAL 8 (rows R, U, L, C; background workers not counted again).

## First candidates, in order

1. **U1**: stop posting files to the retired upload route. The result the user sees is already the fallback.
2. **R1**: read all PDF and Office attachments in the browser, keeping server reading as fallback. Compare both readers on the same files first.
3. **R2**: read documents inside the extension, keeping the route until old versions are gone.
4. **U5 and U6**: check production traffic and rows, then retire the switched-off server build, compile and QA paths (RFC needed for U5).
5. **U4**: confirm the production env and scheduler job, then remove or leave switched off.
6. **R9 and R10**: after step 4, decide what saved server projects still need.
7. **R3 and R4**: move calculations to the browser with a server fallback for closed tabs.
8. **U3 and U2**: tidy-up only.

R5 to R8 should wait: they involve untrusted code, tokens or durable background runs.
