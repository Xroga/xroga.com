# Handover: Xroga Workspace, state on 2026-12-22 (for the next developer)

This file is written so a new developer (or a new Claude Code session) can continue without asking anyone. Read it fully, then read in this order:
1. `AGENTS.md` (repository rules and the twelve invariants INV-01 to INV-12).
2. `docs/xroga/donor-study/HANDOVER-WORKSPACE-NEW-SESSION-20261215.md` (older hand-over: owner rules, release recipe, older traps). This file adds everything from 2026-12-15 to 2026-12-21 and corrects what changed.
3. `docs/xroga/donor-study/WORKSPACE-REPO-TRACKER.md` (the repository ledger, one row per repository, honest status).
4. The other developer's records from 12-18 to 12-21: `docs/xroga/WORKSPACE_DEFECT_LEDGER_20261219.md`, `docs/xroga/WORKSPACE_BUILDER_BENCHMARK_20261220.md`, `docs/xroga/donor-study/MIGRATION-1214-20261218.md`, `LATENCY-AUDIT-20261218.md`, `RESTRICTION-AUDIT-20261218.md`, and `docs/xroga/rfc/sub-agents.md`.
5. The newest study files in `docs/xroga/donor-study/` (`WORKSPACE-STUDY-BATCH-*`, `USB-CAPABILITY-MAP-20261214.md`, `COMPUTER-AGENT-20261213.md`).

**Your job** is the Xroga **Workspace** only: normal chat and answers, builder mode, the computer agent, orchestration and presentation. The browser extension (`apps/xroga-browser-extension`) belongs to another session (see section 2). No second orchestrator (INV-02).

## 1. Where the batches stand (the owner's list: 18 batches, 172 repositories)

The owner's list is in the tracker. "Batch N" always means the 18-batch list below, not the older `BATCH-01..07-2026112x.md` files (those are an earlier computer and extension study).

| Batch | Repositories | State |
| --- | --- | --- |
| 1 | OpenHands, software-agent-sdk, aider, mini-swe-agent, pi-mono, crewAI, langgraph, autogen, semantic-kernel, AutoGPT | Done. Edit format, rule files, repository outline, stuck-repair idea, skills format wired. Memory design shipped as Settings, Memory. |
| 2 | dyad, onlook, bolt.diy, screenshot-to-code, ToolJet, appsmith, nocobase, budibase, protovibe-studio, umbrel | Done in code with deep study files (`WORKSPACE-STUDY-BATCH-2-*`). Rest of Appsmith, ToolJet and Budibase source not fully read. |
| 3 | ten SaaS boilerplates plus supabase | Done (`WORKSPACE-STUDY-BATCH-3-20261212.md`). |
| 4 | neon, redis, hasura, duckdb, ClickHouse, airbyte, dbt-core, infisical, compose, workers-sdk | Closed 2026-12-15 (`WORKSPACE-STUDY-BATCH-4-CLOSEOUT-20261215.md`). Not built, said honestly: Neon point-in-time restore and read replicas, hosted vault, `docker compose up`, live Worker asset fallbacks. |
| 5 | open-connector, open-agent-connector, nango, fastmcp, mcp-use, inspector, github-mcp-server, supabase-mcp, executor, agent-tools-mcp-hub | Done 2026-12-17, read in depth. One fix shipped (public-apis spec-first); `docs: api` lookup built. |
| 6 | awesome-mcp-servers, awesome-mcp-connectors, openapi-directory, public-apis, repomix, codeindex, repo-to-skill, repo-radar-mcp, skillet, context7 | Done 2026-12-17. Built: `backend/src/ai/apiSpecs.ts` (OpenAPI lookup from APIs.guru, CC0). Rest already existed or is reference only. |
| 7 | ast-grep, serena, open_deep_research, gpt-researcher, paper-qa, MinerU, grobid, temporal, openwop, windmill | Read 2026-12-17 except **grobid** (clone failed twice, unread: retry). Built: Office attachments (`officeText.ts`), question-focused long files (`documentFocus.ts`). Judged and not built, with reasons, in section 6. |
| **8** | activepieces, n8n, Flowise, FLUJO, prefect, dagster, airflow, ComfyUI, cog, diffusers | **Start here.** (The owner said "continue from batch 6" when asking for this hand-over; batches 6 and 7 are in fact done as above. Confirm with the owner, but do not redo them.) |
| 9 | ControlNet, ultralytics, rembg, opencv, FFmpeg, whisper, RVC, fish-speech, so-vits-svc, Omni-IO-Skill | Not started. |
| 10 | video-db/skills, FERROVA, NexusClothes, ATELIER, RoonityShop, SpinShop-360, loqta-store, Vestro, 3d-virtual-store, AETumiApp | Not started. |
| 11 | suburbia, nimbus-configurator, product-configurator-3d, 3D-Clothing-Configurator, product_studio_3D, three.js, react-three-fiber, drei, glTF-Transform, GSAP | Not started. |
| 12 | theatre, lenis, blender, promptfoo, langfuse, posthog, helicone, semgrep, trivy, trufflehog | Not started. |
| 13 | presidio, dsh-verify, lighthouse, great_expectations, twenty, frappe/crm, espocrm, chatwoot, plane, openproject | Not started. |
| 14 | taiga, erpnext, odoo, akaunting, bigcapital, cal.com, medusa, saleor, vendure, kolibri | Not started. |
| 15 | penpot, excalidraw, appflowy, next.js, turbo, vercel/ai, aframe, Cap, openwhispr, SkillSpector | Not started. |
| 16 | toolhive, awesome-selfhosted, ai-tools-index, awesome-ai-tools | Not started. |
| 17 | railpack, dagger, mise, devcontainers/cli, scip, playwright (test framework), testcontainers, openapi-generator, judge0, paketo-buildpacks | Read in the early studies (batches 1 and 2 of the first pass: railpack, mise and playwright are wired, dagger and devcontainers read). Check the tracker rows for what is still shallow. |
| 18 | devenv, bazel, pact, graphify, devbox, codeindex (munhq), dokku, coolify, buf | Check the tracker; most are not started. |

No repository study was recorded between 12-18 and 12-21: the tracker did not change, so this table is still current. The computer agent gained playbooks for Blender, video and media, and image and design tools (`computerSkills.ts`). The Builder skills added on 12-18 were mostly removed again the same day (`dca2d9ce2`), so the count is still 33.

The tracker, `WORKSPACE-REPO-TRACKER.md`, is the source of truth for every repository row (its "Batch in list" column uses these 18 batches). Owner rules for batches: ten at a time, read the **real source files** not READMEs, check the licence first (AGPL, GPL and custom licences: ideas only, never copy code), **build** what cannot be copied instead of leaving a candidate list, delete clones afterwards (they are several GB), and record reading depth truthfully. Update the tracker after each batch. Do not claim a repository "fully extracted" if only selected files were read.

## 2. Environment, ownership and standing rules

- Repository: `C:\Users\hp\Documents\Codex\2026-10-15\hi\work\xroga.com`. Working branch `claude/workspace-batch2-20261213` (commit `3625bca60`, live) in the worktree `.claude/worktrees/silly-keller-accc47`. This updated hand-over is one commit ahead of it on `claude/workspace-batch4-20261215` (worktree `.claude/worktrees/sleepy-hertz-eb7c8e`); fast-forward to it before you start. **Not merged to main.** The release builds a directory from `git archive HEAD`, so uncommitted work is never shipped.
- Other sessions: "xroga activation" (`local_aece2aef-c09f-4979-9d05-9b63c636c2f9`) owns the browser extension and also releases the API and web. Before any release send it a **Hold** message, after it a **Done** message (messages are queued, not always read, so also check `curl https://api.xroga.com/health` before and after). The computer agent branch `claude/computer-release2-20261213`: before each release run `git log HEAD..claude/computer-release2-20261213 --oneline` and merge anything it prints.
- Hosting: API on Google Cloud Run service `xroga-api` (project `project-c40d4821-e647-4fa2-92d`, region `us-east4`), worker job `xroga-canonical-production`, web on Vercel team `xrogas-projects`, database Supabase project `nzenxdfumxrnsmybazmo` (Tokyo). Model provider is **Zurelay only, model `deepseek-v4.1-flash-1214`** (moved from `1017` on 12-18). The internal id `deepseek_v4_1_flash_1017` is kept on purpose: usage records, reservations, the allow-list and prices use it. Do not rename it.
- Owner decisions since 12-18: **no database or region move, no always-on instances, no new recurring cost** (do not ask again); wording such as "advanced" never sets the reasoning effort (only the breadth of the task, repeated failures, or an explicit maximum request do); Cloud Run CPU throttling is off (approved, instance-based billing); chat may run extra searches so every card gets a link, and may link a named page that its own site confirms.
- Owner (writes Hindi, Urdu and English): **reply in English only**, short plain words, honest reports (never say live or verified without proof).
- No restrictions, caps, size or length limits as a fix for anything; no keyword or per-topic lists (routing is universal and adaptive); skills and playbooks help the model, they never limit it ("playbooks are good, but use your own intelligence when they do not solve it"). Completion, not guards. One presentation everywhere (chat, builder, computer agent, extension).
- The workspace never asks a user to do technical work and never leaves a task half done. It does everything itself, on **the user's own computer** (never run a person's code or tasks on Cloud Run), like Claude Code.
- Speed and quality together: never faster by weakening photos, maps, charts, search or build quality. Normal chat fast; builds about 30 to 35 s as the goal (real ones are slower, see section 7).
- Never: new spending, infrastructure moves, DNS changes, destructive database operations, production test users, global Docker prune, bare `git stash`, sub-agents for builder work, typing passwords or API keys into pages (the owner signs in and adds provider keys in protected configuration). Report disk changes of 512 MiB or more. Do not edit `C:\xr-final` or `C:\xr-live`. Do not touch the Theta bot, ProjectBackups or the WSL disk.
- Mission records: `docs/xroga/missions/`, `node scripts/xroga/mission-check.mjs`. High-risk changes need a rollback and the PR evidence template.
- Technical writing traps: builder prompt strings in `backend/src/ai/builderSkills.ts` and `browserBuilderStep.ts` are single-quoted TypeScript: **no apostrophes inside**. Many files use CRLF: when editing with Python open with `newline=''` and keep the endings; run Python with `-I`. Write script changes with the Write/Edit tools, not shell heredocs (Windows Defender once blocked a long terminal command as a false positive).

## 3. How a release works (my steps verified 2026-12-17; changes since then are from the other developer's notes)

Changes since 12-17:
- The release fence is a row: `select allowed_source from public.xroga_release_fence`. It must move with the API.
- With CPU throttling off the service template has no `name:`; use the newest `release3.py` (it handles this), not an old copy.
- If `release3.py` says "live X is not contained", someone released in between: merge X, retest, restage.
- Vercel can print `Not authorized` after a deploy that is `Ready`: run `vercel inspect` before deploying again.

API (backend) and web (frontend) are separate. The API must be live **before** the web when the web sends new request fields.

API:
1. Confirm no build is running: `gcloud builds list --project project-c40d4821-e647-4fa2-92d --region us-east4 --ongoing`.
2. `git archive HEAD` into `<scratch>/apiNN/src`; copy `job-old.yaml`, `cloudbuild.yaml` and `release3.py` from the previous release folder; `sed` the previous full SHA to the new one in both files; `grep -c <new sha>` must be 2 and 1.
3. `cd apiNN/src && gcloud builds submit . --config=<cygpath -m apiNN>/cloudbuild.yaml --project ... --region us-east4` (about 3 minutes), then `python -I <cygpath -m apiNN>/release3.py` (about 5 to 8 minutes; the output must say `new <sha>`; never pipe it through `tail`, a pipe once hid its failure).
4. `gcloud run services update-traffic xroga-api --to-revisions=xroga-api-build-<sha8>=100`, then `--update-tags=voice-9f62bba5=<revision>` (takes about 2 minutes: run in the background, do not retry on timeout).
5. Verify: `curl https://api.xroga.com/health` shows the new release SHA; `curl -X POST -d '' https://api.xroga.com/api/voice/transcribe-free` answers **401** (a 404 means the voice tag or Cloudflare variables were lost).

Web: `git archive` the SHA into `<scratch>/webNN`, copy `.vercel` from an older web folder, run `vercel deploy --prod --skip-domain --archive=tgz --scope xrogas-projects --yes --meta githubCommitSha=$SHA --build-env VERCEL_GIT_COMMIT_SHA=$SHA` (about 5 minutes, in the background), then `vercel promote <url> --scope xrogas-projects --yes`. Once a deploy printed `Not authorized` and was repeated successfully: if it fails, read the log, do not assume it shipped. A pushed SHA or build is not live proof: check the promoted deployment is `READY` and `target production`.

Traps: before every web release run `cd frontend && node ../node_modules/next/dist/bin/next lint | grep Error:` (Vercel fails the build on a lint Error that local tests miss); the run-frame policy in `next.config.mjs` is cached by browsers: bump the frame version (`?v=N`) on every change; the USB scripts `frontend/public/connect/winusb.ps1` and `after-install.ps1` are served by the web app, so script changes need a **web** release, while skill and prompt changes (`computerSkills.ts`, `computerStep.ts`, `builderSkills.ts`) need an **API** release.

## 4. Live state (checked 2026-12-22)

- API: `3625bca60cae56ac0cd54609bddbb43b9b89271b`, revision `xroga-api-build-3625bca6` with 100% of traffic; `/health` and the release fence agree. The revision before it, `xroga-api-build-d5ec16fc`, still exists for rollback (`update-traffic --to-revisions=...=100`, then move the voice tag).
- Web: deployment `dpl_4teLRSRsXGkDSzUMc85eZhXMsSAZ`, commit `3625bca60`, `READY`.
- Database: the seven migrations `20261218180000` to `20261219170000` are applied (tables `run_operations`, `run_operation_events`, `sub_agent_runs`, `run_content`, `run_content_chunks`, `xroga_build_runs`; the sub-agent and chat patch functions). Rollback SQL for the chat reply store is in `docs/xroga/missions/workspace-chat-reply-survives-leaving-20261219.json`.
- Code is on `claude/workspace-batch2-20261213`; main does not contain it.
- Cloud Run holds several hundred old revisions and tags. The owner's cloud policy asks for cleanup; nothing was removed for this hand-over.

## 5. What exists, by area (so you know what NOT to rebuild)

### Chat and answers
Since 12-18: the finished reply is stored by the server in `xroga_sidebar_chats` even if the person leaves; structured answers appear section by section; trip, shopping, app and repository requests show cards whose buttons open real pages; per-topic keyword review guards were removed (do not add them back).

One written answer path (`nativeWrittenPrompt`, `drawingCatalogue`, `readingShapeRule`); add new blocks to the catalogue, never a second instruction set. The first reply starts a build when the request is a build and names the skills it wants (no planner, no word matching). Early answer shows before the plan finishes ("hand on" rule, `[[more]]` marker). Five presentation formats must stay intact. Attachments (`backend/src/ai/attachments.ts`): images, PDF (scanned PDFs become page pictures in the browser, `frontend/src/lib/documents.ts`), Word, **Excel, PowerPoint, OpenDocument (new, `officeText.ts`)**, text; an unreadable type now produces a note instead of vanishing; **files longer than the answer can read are cut around the question** with BM25 (`documentFocus.ts`) instead of at the start. The frontend upload picker and `isChatAttachment` accept the new types. User memory (Settings, Memory) is read by chat, builder and computer steps (`backend/src/ai/userMemory*.ts`).

### Builder mode (browser builder; the new builder, written from scratch)
Since 12-18: the plan card shows steps the model wrote for the request (`buildPlan.ts`); file rows open while being written; large builds write linked files in parallel with no fixed writer number; a chat can hold several builds and a follow-up can change an older one; a new standalone request starts its own build; Stop cancels the model call (`POST /api/browser-builder/cancel`); each build has a trace id (`[task-trace]` log, `X-Xroga-Trace`) and a server record without file contents (`xroga_build_runs`). The planner now decides new versus earlier build (`goalContract.buildTarget`), with `buildRef` for which one.

Files: `frontend/src/lib/browserBuilder/*` (loop, runner, run plan, server runtime, helpers, builder store), `backend/src/ai/browserBuilderStep.ts`, `builderSkills.ts`, `builderEdits.ts`, `apiSpecs.ts`, `packageDocs.ts`, `openSource.ts`, route `backend/src/routes/browserBuilder.ts`. Capabilities, all live: preview runs in the user's browser (own in-memory Express runtime, Flask and FastAPI through Pyodide, real SQLite/Postgres in preview, single Java/C/C++/Ruby/Lua/SQL programs); repository rule files and skills read first; live "Writing file" rows; point-at-a-part editing; preview errors and failed requests are fed back for repair; checks click through desktop and phone widths, dead controls and security-policy violations are failures; the builder repairs its own failures and never hands a task to the reader; a problem that survives three repairs is tried a different way each time, never a stop; a web API with no description is searched on the web; a service that now needs a key is replaced by a free one; `docs: api <provider> <topic>` reads the real OpenAPI description (APIs.guru) before the model writes a call; a new page is written first and its linked files at the same time; pages are checked side by side; saved builds live in IndexedDB (`builderStore.ts`), never localStorage and never our servers. The run frame allows scripts and forms (`allow-scripts allow-forms`), `connect-src https: wss:`, `unpkg.com` and `cdnjs.cloudflare.com`; frame version was `?v=6` on 12-17 (check `next.config.mjs`).
Owner rule: **no prompt limits on the builder model** (no "keep files short", no size caps): add only skills, checks and recovery.

### Computer agent (acts on the user's PC through a local helper)
Files: `backend/src/ai/computerStep.ts` (system prompt, step schema), `computerSkills.ts` (playbooks with BM25 matching; the model may request any skill by id), `frontend/src/lib/computer/*` (`agent.ts` loop, `store.ts`, `checkpoint.ts` resume, `routines.ts` replay), helper scripts `frontend/public/connect/windows.ps1`, `winusb.ps1`, `after-install.ps1`, `pcdoctor.ps1`, `unix.py`. Permission modes in the chat bar (Ask, Approve for me, Full access) are stored server-side (`pluginPermissionPolicy.ts`) and pushed to the helper (`/mode`). Built earlier: replay of successful tasks, named routines, one-step controls, search through the Windows index then fd/rg, LAN file share, reach your own computers over the internet (each connects out; no relay), whole-disk save and restore, drive health, USB tools.

### Sub-agents, browser operations and large content (new 12-19)
Sub-agent runs are durable, cancellable and resumable (`backend/src/ai/subAgents.ts`, `subAgentService.ts`, routes `/api/swarm/subagents`), an extension of the task graph, not a new orchestrator (RFC `docs/xroga/rfc/sub-agents.md`). There is an Agents page with a graph (`/dashboard/agents`, not checked live for this hand-over). **The Builder does not use sub-agents.** Connected-app reads have a typed operation store (`backend/src/browserOps/`), and large run content is stored in verified chunks instead of being cut.

### Storage
Live chats are saved by the browser into `public.xroga_sidebar_chats` (Supabase), with a local database and quick list as caches; `terminal_sessions` has been frozen since 12-01 and is used only by repository-bound chats. Build sessions live in IndexedDB on the person's computer.

### Account, billing and plumbing (from 2026-12-15)
Account e-mails use `token_hash` links to `/auth/confirm` and `/auth/reset-password`; cut model replies are retried; a full plan says so (402); builder step schema has no length caps except on paths, request and attachments (a 19,000-character SDK doc once made a build fail with "builder step is not valid"); `[zurelay-rejected] <reason>` is logged when Zurelay replies are rejected. Never wrap the billing-admitted `beforeDispatch` guard (use `onDispatch`; `routes/modelGuard.test.ts` guards it).

## 6. This week's work, in order (2026-12-15 to 2026-12-17), with commits

Builder and storage: `e812447ba`, `87cd0d987` (public-apis spec-first, `docs: api`), `37880e598` (builds that call web APIs run in the run frame), `bce7a4d4a` (builder never hands work to the reader), `11f8d3bfc` (forms work in preview), `801a0c13f`, `107a1e288`, `b27275cb3`, `c5d973c92` (IndexedDB for builds, chat archive, per-account database), `8a38b8e26` (page first, then linked files), `33ac66178`, `cfbe83a6f`, `6a41853ca`, `de377a7e3`, `c644f4fbb`, `18331b1b7`, `650f6f15c`, `3cadca74b` (preview errors back to repair, hung checks dropped, service replacement).

Computer agent and USB (the long incident): the owner's Windows stick failed on a second laptop with Setup error 0x80070070. Cause: `$WinPEDriver$` was 2,157 MB, too big for Setup's RAM disk. `86bac9d83` (driver budget, `SlimDrivers` mode, error-code mapping), `bc9800d9f` (own failures are defects to diagnose), `770a1cb50` (comma-separated `-DriverFolder`, real robocopy errors, no hand-copying), `579df9032` (faster image packing, earlier-turn skill matching), `7c1470c45` (slow-drive commands priced, learn within the task), `1cc261232` (every driver also in `xroga\drivers`, installed offline in the specialize pass and at first sign-in, no cable; requirements checklist; playbooks are never the edge), `2b805a67a` (general loop detector: three failures or three near-identical steps), `164f7b7ba` (Full access stays on for the whole task: server retries and keeps the last answer, browser keeps the choice and re-pushes every 10 s), `33b7192e4` (a command that already gave the same output twice is not run a third time; a cut-off task continues with a short "Continue where you stopped" instead of re-sending the request), `0d684acc8` (the agent names the target computer first; the driver playbook is only for this computer's own devices).

Batch 7: `a2ec58170` (Office files), `21f5cf074` (long files cut around the question).

What the owner's recordings showed (analysis you should keep in mind): the agent once took 175 minutes for a stick job (about 12 min model time, 22 min command time, 140 min waiting on slow USB 2.0 copies, deletes and moves, hand copying that the tool already does); in the latest recordings it ran `pnputil /add-driver` for the stick's drivers **on the owner's own PC** seven times (16 minutes) because a generic driver playbook was aimed at the wrong computer. Both are fixed in code but **not yet proven on a real run**.

Judged and not built from batch 7 (so nobody redoes the analysis): open_deep_research, gpt-researcher, paper-qa (extra model rounds cost speed; our answers already prefer official sources; only the relevance-selection idea was taken), MinerU and grobid (scanned PDFs already handled in the browser; MinerU needs heavy models), serena and ast-grep (overlap the builder's symbol index and preview-error feedback; a symbol-level edit, "replace one function body", is the one real idea left, not built), temporal and openwop (a second orchestrator would break INV-02; reference only), windmill (script to form is covered by builder-generated UIs).

### 2026-12-18 to 2026-12-21 (the other developer, 137 commits after `0d684acc8`, not counting my hand-over commit)

- Model and limits: `8926fab82`, `498949af9` (1214), `b4f0dea4e`, `3165c2ac5`, `188e2f9d4` (history, output and count caps lifted), `a2c2a7354` (600 ms call gap and two-per-user cap removed; only the provider's own 429 waits).
- Latency: `58a120047` (audit), `0a4d399cd` (hedged planner), `ac51a7285` (answers shown while written).
- Sub-agents and operations: `ff2195461` to `664755496`, `a51c3b7f6`, `62a24fdea`.
- Reasoning and reliability: `dee3120eb`, `ce290263f` (one effort policy), `e930318ff`, `9cd8b1c6d` (stall watchdog), `d237d105f`, `c5b520456` (replies kept).
- Builder: `6bfd7bcfe` (model plan), `4a8ac7dd3` (live file view), `e1c3dd43e` (parallel writers), `6144e4329`, `8e13fd412` (older builds), `3cacdfee3` (Stop).
- Billing: `6861e0a99`, `ef866eba1` (cancelled or timed-out calls are settled instead of staying held). 369 old holds ($18.60) were released by SQL under the marker `updated_at = 2026-12-19 23:08:14.468+00`.
- Chat: `dd68511c4` (one user's Stop or bad request no longer closes the shared model circuit), `ae871b649` (keyword guards removed), `d5be31968` to `3625bca60` (cards and links).
- Computer: `886b72f63` (Windows connect no longer pipes a download into PowerShell), `bffafdb88` (says how to connect when none is connected).

## 7. Unproven or open (be honest about these)

Still open from 12-17 (no note says any of these was done since):
- **The owner's USB stick** was never repaired and install-tested on the second laptop. It had a 2,157 MB `$WinPEDriver$`; the fix is `winusb.ps1 -Mode SlimDrivers`, then `Verify`. No real Mac run ever.
- The computer agent's rules (target first, no third identical command, short continue) and Full-access persistence have not been seen in a long live run.
- Office attachments and question-focused long files: unit tests only.
- Real account e-mail reset flow never confirmed by the owner. GitHub app registration is the owner's job.

Open from 12-18 to 12-21:
- **Speed is mostly the provider.** Chat answers can take 60 to 75 s; planner P50 about 6.8 s with a slow tail (one 45 s turn). A tip-calculator build had a model time of 45 to 128 s over five runs (median 54 s); each repair adds a call.
- Large React builds can still write about 20 files in one reply (the split request is ignored by the model; server-side enforcement not built).
- Not done: Computer Agent plan card and routing check, running several tasks at once, a backend-owned build state machine, per-tool lifecycle records, capability audit, wider benchmarks, mission manifests for the late changes.
- One account produced one `unknown` billing hold per chat turn on 12-19; not reproduced.
- Prompt-cache hits appear in provider usage; billing may not credit them (changing that needs the owner's yes).

Older items:
- `assertSafeApiRequest` in `backend/src/ai/universal/safeApi.ts` had no production caller.
- Owner decisions still open: multi-device sync, Dexie migration, terminal history cap, Cloud Run, R2 and Vercel log audits.

## 8. Tests and traps

- Backend: `cd backend && npx tsx --test src/ai/<file>.test.ts` (computer step tests: `computerStep.test.ts`). Type check: `npx tsc --noEmit -p .`. The test `oauthPkceStore.revocation.test.ts` fails on a development machine with "Production CredentialVault KMS is not configured": environment, not code.
- Frontend computer tests: `cd frontend && npx tsx --test src/lib/computer/*.test.ts`. Some tests use paths relative to the **repository root** (`pcdoctor`, `winusb` installer) and others relative to `frontend/`: run the first group from the root and the rest from `frontend/`; a failure that only appears from the wrong directory is not a bug.
- PowerShell script check: parse with `[System.Management.Automation.Language.Parser]::ParseFile` and require 0 errors. Run unsigned scripts with `-ExecutionPolicy Bypass`.
- Measure speed from real logs (`[browser-turn]`, `[zurelay-rejected]`), never guess. On Zurelay `reasoning_effort: "none"` is slow (45 to 120 s) for this model; use `thinking: {type: "disabled"}` (about 2 s). Any new caller or probe must use that form (`openaiCompat.ts`). Provider response headers were measured at 20 to 24 s on 12-19, so never set a first-piece window below 90 s.
- After every API release click through one real builder run, because `/health` and chat looked fine while the builder was dead once.
- Browser checks: use the owner's real Chrome only in your own tab and close it after; on-screen tests only when the owner says they are away; the built-in browser blocks https to 127.0.0.1.

## 9. What to do next, in order

1. Fast-forward to this hand-over commit, then confirm `/health`, the release fence and the Vercel deployment still match section 4: others release often.
2. Ask the owner what to take first: the open Builder and Computer Agent items in section 7, or batch 8.
3. Batch 8 (activepieces, n8n, Flowise, FLUJO, prefect, dagster, airflow, ComfyUI, cog, diffusers): shallow clone to a scratch folder, check each licence, read core source, build what helps, record it in the tracker, delete the clones. Retry grobid from batch 7.
4. Prove the unproven list on real runs, starting with the USB stick on the second laptop, a signed-in attachment test and a long Full-access computer task.
5. Keep updating the tracker and this hand-over.

