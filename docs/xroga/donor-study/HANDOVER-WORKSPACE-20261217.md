# Handover: Xroga Workspace, state on 2026-12-17 (for the next developer)

This file is written so a new developer (or a new Claude Code session) can continue without asking anyone. Read it fully, then read in this order:
1. `AGENTS.md` (repository rules and the twelve invariants INV-01 to INV-12).
2. `docs/xroga/donor-study/HANDOVER-WORKSPACE-NEW-SESSION-20261215.md` (older hand-over: owner rules, release recipe, older traps). This file adds everything from 2026-12-15 to 2026-12-17 and corrects what changed.
3. `docs/xroga/donor-study/WORKSPACE-REPO-TRACKER.md` (the repository ledger, one row per repository, honest status).
4. The newest study files in `docs/xroga/donor-study/` (`WORKSPACE-STUDY-BATCH-*`, `USB-CAPABILITY-MAP-20261214.md`, `COMPUTER-AGENT-20261213.md`).

**Your job** is the Xroga **Workspace** only: normal chat and answers, builder mode, the computer agent, orchestration and presentation. The browser extension (`apps/xroga-browser-extension`) belongs to another session (see section 2). No second orchestrator (INV-02).

## 1. Where the batches stand (the owner's list: 18 batches, 172 repositories)

The owner's list is in the tracker. "Batch N" always means the 16-batch list below, not the older `BATCH-01..07-2026112x.md` files (those are an earlier computer and extension study).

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

The tracker, `WORKSPACE-REPO-TRACKER.md`, is the source of truth for every repository row (its "Batch in list" column uses these 18 batches). Owner rules for batches: ten at a time, read the **real source files** not READMEs, check the licence first (AGPL, GPL and custom licences: ideas only, never copy code), **build** what cannot be copied instead of leaving a candidate list, delete clones afterwards (they are several GB), and record reading depth truthfully. Update the tracker after each batch. Do not claim a repository "fully extracted" if only selected files were read.

## 2. Environment, ownership and standing rules

- Repository: `C:\Users\hp\Documents\Codex\2026-10-15\hi\work\xroga.com`. Working branch `claude/workspace-batch4-20261215` in the worktree `.claude/worktrees/sleepy-hertz-eb7c8e`. **Not merged to main.** The release builds a directory from `git archive HEAD`, so uncommitted work is never shipped.
- Other sessions: "xroga activation" (`local_aece2aef-c09f-4979-9d05-9b63c636c2f9`) owns the browser extension and also releases the API and web. Before any release send it a **Hold** message, after it a **Done** message (messages are queued, not always read, so also check `curl https://api.xroga.com/health` before and after). The computer agent branch `claude/computer-release2-20261213`: before each release run `git log HEAD..claude/computer-release2-20261213 --oneline` and merge anything it prints.
- Hosting: API on Google Cloud Run service `xroga-api` (project `project-c40d4821-e647-4fa2-92d`, region `us-east4`), worker job `xroga-canonical-production`, web on Vercel team `xrogas-projects`, database Supabase project `nzenxdfumxrnsmybazmo` (Tokyo). Model provider is **Zurelay only, model `deepseek-v4.1-flash-1017` only**.
- Owner (writes Hindi, Urdu and English): **reply in English only**, short plain words, honest reports (never say live or verified without proof).
- No restrictions, caps, size or length limits as a fix for anything; no keyword or per-topic lists (routing is universal and adaptive); skills and playbooks help the model, they never limit it ("playbooks are good, but use your own intelligence when they do not solve it"). Completion, not guards. One presentation everywhere (chat, builder, computer agent, extension).
- The workspace never asks a user to do technical work and never leaves a task half done. It does everything itself, on **the user's own computer** (never run a person's code or tasks on Cloud Run), like Claude Code.
- Speed and quality together: never faster by weakening photos, maps, charts, search or build quality. Normal chat fast; builds about 30 to 35 s as the goal (real ones are minutes today, see section 8).
- Never: new spending, infrastructure moves, DNS changes, destructive database operations, production test users, global Docker prune, bare `git stash`, sub-agents for builder work, typing passwords or API keys into pages (the owner signs in and adds provider keys in protected configuration). Report disk changes of 512 MiB or more. Do not edit `C:\xr-final` or `C:\xr-live`. Do not touch the Theta bot, ProjectBackups or the WSL disk.
- Mission records: `docs/xroga/missions/`, `node scripts/xroga/mission-check.mjs`. High-risk changes need a rollback and the PR evidence template.
- Technical writing traps: builder prompt strings in `backend/src/ai/builderSkills.ts` and `browserBuilderStep.ts` are single-quoted TypeScript: **no apostrophes inside**. Many files use CRLF: when editing with Python open with `newline=''` and keep the endings; run Python with `-I`. Write script changes with the Write/Edit tools, not shell heredocs (Windows Defender once blocked a long terminal command as a false positive).

## 3. How a release works (verified again on 2026-12-17)

API (backend) and web (frontend) are separate. The API must be live **before** the web when the web sends new request fields.

API:
1. Confirm no build is running: `gcloud builds list --project project-c40d4821-e647-4fa2-92d --region us-east4 --ongoing`.
2. `git archive HEAD` into `<scratch>/apiNN/src`; copy `job-old.yaml`, `cloudbuild.yaml` and `release3.py` from the previous release folder; `sed` the previous full SHA to the new one in both files; `grep -c <new sha>` must be 2 and 1.
3. `cd apiNN/src && gcloud builds submit . --config=<cygpath -m apiNN>/cloudbuild.yaml --project ... --region us-east4` (about 3 minutes), then `python -I <cygpath -m apiNN>/release3.py` (about 5 to 8 minutes; the output must say `new <sha>`; never pipe it through `tail`, a pipe once hid its failure).
4. `gcloud run services update-traffic xroga-api --to-revisions=xroga-api-build-<sha8>=100`, then `--update-tags=voice-9f62bba5=<revision>` (takes about 2 minutes: run in the background, do not retry on timeout).
5. Verify: `curl https://api.xroga.com/health` shows the new release SHA; `curl -X POST -d '' https://api.xroga.com/api/voice/transcribe-free` answers **401** (a 404 means the voice tag or Cloudflare variables were lost).

Web: `git archive` the SHA into `<scratch>/webNN`, copy `.vercel` from an older web folder, run `vercel deploy --prod --skip-domain --archive=tgz --scope xrogas-projects --yes --meta githubCommitSha=$SHA --build-env VERCEL_GIT_COMMIT_SHA=$SHA` (about 5 minutes, in the background), then `vercel promote <url> --scope xrogas-projects --yes`. Once a deploy printed `Not authorized` and was repeated successfully: if it fails, read the log, do not assume it shipped. A pushed SHA or build is not live proof: check the promoted deployment is `READY` and `target production`.

Traps: before every web release run `cd frontend && node ../node_modules/next/dist/bin/next lint | grep Error:` (Vercel fails the build on a lint Error that local tests miss); the run-frame policy in `next.config.mjs` is cached by browsers: bump the frame version (`?v=N`) on every change; the USB scripts `frontend/public/connect/winusb.ps1` and `after-install.ps1` are served by the web app, so script changes need a **web** release, while skill and prompt changes (`computerSkills.ts`, `computerStep.ts`, `builderSkills.ts`) need an **API** release.

## 4. Live state right now

- API: `0d684acc8522f60d64602601054180c1766503fb` (revision `xroga-api-build-0d684acc`). Previous: `33b7192e4`, `21f5cf074`, `a2ec58170`, `164f7b7ba`, `2b805a67a`, `1cc261232` (roll back with `update-traffic --to-revisions=xroga-api-build-<sha8>=100`, plus the tag).
- Web: `33b7192e4` (deployment `dpl_759J8EU4LkeHbMc1nq7vMbvsAryk`). Previous `21f5cf074` (`dpl_92YYN5zf1cALAtNLrs7jdrHD9q3c`).
- Everything on branch `claude/workspace-batch4-20261215`; main does not contain it.

## 5. What exists, by area (so you know what NOT to rebuild)

### Chat and answers
One written answer path (`nativeWrittenPrompt`, `drawingCatalogue`, `readingShapeRule`); add new blocks to the catalogue, never a second instruction set. The first reply starts a build when the request is a build and names the skills it wants (no planner, no word matching). Early answer shows before the plan finishes ("hand on" rule, `[[more]]` marker). Five presentation formats must stay intact. Attachments (`backend/src/ai/attachments.ts`): images, PDF (scanned PDFs become page pictures in the browser, `frontend/src/lib/documents.ts`), Word, **Excel, PowerPoint, OpenDocument (new, `officeText.ts`)**, text; an unreadable type now produces a note instead of vanishing; **files longer than the answer can read are cut around the question** with BM25 (`documentFocus.ts`) instead of at the start. The frontend upload picker and `isChatAttachment` accept the new types. User memory (Settings, Memory) is read by chat, builder and computer steps (`backend/src/ai/userMemory*.ts`).

### Builder mode (browser builder; the new builder, written from scratch)
Files: `frontend/src/lib/browserBuilder/*` (loop, runner, run plan, server runtime, helpers, builder store), `backend/src/ai/browserBuilderStep.ts`, `builderSkills.ts`, `builderEdits.ts`, `apiSpecs.ts`, `packageDocs.ts`, `openSource.ts`, route `backend/src/routes/browserBuilder.ts`. Capabilities, all live: preview runs in the user's browser (own in-memory Express runtime, Flask and FastAPI through Pyodide, real SQLite/Postgres in preview, single Java/C/C++/Ruby/Lua/SQL programs); repository rule files and skills read first; live "Writing file" rows; point-at-a-part editing; preview errors and failed requests are fed back for repair; checks click through desktop and phone widths, dead controls and security-policy violations are failures; the builder repairs its own failures and never hands a task to the reader; a problem that survives three repairs is tried a different way each time, never a stop; a web API with no description is searched on the web; a service that now needs a key is replaced by a free one; `docs: api <provider> <topic>` reads the real OpenAPI description (APIs.guru) before the model writes a call; a new page is written first and its linked files at the same time; pages are checked side by side; saved builds live in IndexedDB (`builderStore.ts`), never localStorage and never our servers. The run frame allows scripts and forms (`allow-scripts allow-forms`), `connect-src https: wss:`, `unpkg.com` and `cdnjs.cloudflare.com`; frame version is currently `?v=6`.
Owner rule: **no prompt limits on the builder model** (no "keep files short", no size caps): add only skills, checks and recovery.

### Computer agent (acts on the user's PC through a local helper)
Files: `backend/src/ai/computerStep.ts` (system prompt, step schema), `computerSkills.ts` (playbooks with BM25 matching; the model may request any skill by id), `frontend/src/lib/computer/*` (`agent.ts` loop, `store.ts`, `checkpoint.ts` resume, `routines.ts` replay), helper scripts `frontend/public/connect/windows.ps1`, `winusb.ps1`, `after-install.ps1`, `pcdoctor.ps1`, `unix.py`. Permission modes in the chat bar (Ask, Approve for me, Full access) are stored server-side (`pluginPermissionPolicy.ts`) and pushed to the helper (`/mode`). Built earlier: replay of successful tasks, named routines, one-step controls, search through the Windows index then fd/rg, LAN file share, reach your own computers over the internet (each connects out; no relay), whole-disk save and restore, drive health, USB tools.

### Storage
Chats live in the user's browser database (per account, never wiped on account switch), quick list is only a cache; build sessions in IndexedDB. Do not move them to our cloud without the owner's yes.

### Account, billing and plumbing (from 2026-12-15)
Account e-mails use `token_hash` links to `/auth/confirm` and `/auth/reset-password`; cut model replies are retried; a full plan says so (402); builder step schema has no length caps except on paths, request and attachments (a 19,000-character SDK doc once made a build fail with "builder step is not valid"); `[zurelay-rejected] <reason>` is logged when Zurelay replies are rejected. Never wrap the billing-admitted `beforeDispatch` guard (use `onDispatch`; `routes/modelGuard.test.ts` guards it).

## 6. This week's work, in order (2026-12-15 to 2026-12-17), with commits

Builder and storage: `e812447ba`, `87cd0d987` (public-apis spec-first, `docs: api`), `37880e598` (builds that call web APIs run in the run frame), `bce7a4d4a` (builder never hands work to the reader), `11f8d3bfc` (forms work in preview), `801a0c13f`, `107a1e288`, `b27275cb3`, `c5d973c92` (IndexedDB for builds, chat archive, per-account database), `8a38b8e26` (page first, then linked files), `33ac66178`, `cfbe83a6f`, `6a41853ca`, `de377a7e3`, `c644f4fbb`, `18331b1b7`, `650f6f15c`, `3cadca74b` (preview errors back to repair, hung checks dropped, service replacement).

Computer agent and USB (the long incident): the owner's Windows stick failed on a second laptop with Setup error 0x80070070. Cause: `$WinPEDriver$` was 2,157 MB, too big for Setup's RAM disk. `86bac9d83` (driver budget, `SlimDrivers` mode, error-code mapping), `bc9800d9f` (own failures are defects to diagnose), `770a1cb50` (comma-separated `-DriverFolder`, real robocopy errors, no hand-copying), `579df9032` (faster image packing, earlier-turn skill matching), `7c1470c45` (slow-drive commands priced, learn within the task), `1cc261232` (every driver also in `xroga\drivers`, installed offline in the specialize pass and at first sign-in, no cable; requirements checklist; playbooks are never the edge), `2b805a67a` (general loop detector: three failures or three near-identical steps), `164f7b7ba` (Full access stays on for the whole task: server retries and keeps the last answer, browser keeps the choice and re-pushes every 10 s), `33b7192e4` (a command that already gave the same output twice is not run a third time; a cut-off task continues with a short "Continue where you stopped" instead of re-sending the request), `0d684acc8` (the agent names the target computer first; the driver playbook is only for this computer's own devices).

Batch 7: `a2ec58170` (Office files), `21f5cf074` (long files cut around the question).

What the owner's recordings showed (analysis you should keep in mind): the agent once took 175 minutes for a stick job (about 12 min model time, 22 min command time, 140 min waiting on slow USB 2.0 copies, deletes and moves, hand copying that the tool already does); in the latest recordings it ran `pnputil /add-driver` for the stick's drivers **on the owner's own PC** seven times (16 minutes) because a generic driver playbook was aimed at the wrong computer. Both are fixed in code but **not yet proven on a real run**.

Judged and not built from batch 7 (so nobody redoes the analysis): open_deep_research, gpt-researcher, paper-qa (extra model rounds cost speed; our answers already prefer official sources; only the relevance-selection idea was taken), MinerU and grobid (scanned PDFs already handled in the browser; MinerU needs heavy models), serena and ast-grep (overlap the builder's symbol index and preview-error feedback; a symbol-level edit, "replace one function body", is the one real idea left, not built), temporal and openwop (a second orchestrator would break INV-02; reference only), windmill (script to form is covered by builder-generated UIs).

## 7. Unproven or open (be honest about these)

- **The owner's USB stick** has still not been repaired or installed on a real second laptop. The stick on the owner's PC has a 2,157 MB `$WinPEDriver$` until the Xroga agent runs `winusb.ps1 -Mode SlimDrivers` on it, then `Verify`. Offline driver install from `xroga\drivers` and the Windows 11 Pro edition were never proven on real hardware. No real Mac run ever.
- The computer agent's new rules (target first, no third identical command, short continue) have not been seen in a live run after release `0d684acc8`.
- Full-access persistence was fixed from reading code and tests; no 75-minute live run since.
- Office attachments and question-focused long files: unit-tested only, never tried in a signed-in chat.
- Real account-email reset flow was never confirmed by the owner. GitHub app registration is the owner's job.
- Builder: build time is minutes (5 to 8 for typical apps), not the 30 to 35 s goal; provider speed is bimodal (about 280 versus 35 to 55 tokens per second per call) and not fixable by prompt. Country-page rebuild with the keyless-service repair has not been re-verified. Parallel two-phase file writing is unproven live. Builder check for form pages (false alarm "nothing happens when Search is used") not re-verified after the form fix.
- Planning call adds about 6 s to answers (biggest gap in `docs/xroga/performance/SPEED-AUDIT-20261216.md`); changing it risks the five presentation formats. API in us-east4 versus the Tokyo database is an owner decision.
- Orphan: `assertSafeApiRequest` in `backend/src/ai/universal/safeApi.ts` has no production caller.
- Cut model calls stay `pending_reconciliation` and consume plan usage; a reconciliation job needs the owner's yes. 431 old holds (about $19.38) on expired cycles were left alone on purpose.
- Owner decisions still open: chats in Supabase versus local only, multi-device sync, Dexie migration, terminal history cap, Cloud Run log, R2 and Vercel log audits.

## 8. Tests and traps

- Backend: `cd backend && npx tsx --test src/ai/<file>.test.ts` (computer step tests: `computerStep.test.ts`, 42). Type check: `npx tsc --noEmit -p .`. The test `oauthPkceStore.revocation.test.ts` fails on a development machine with "Production CredentialVault KMS is not configured": environment, not code.
- Frontend computer tests: `cd frontend && npx tsx --test src/lib/computer/*.test.ts`. Some tests use paths relative to the **repository root** (`pcdoctor`, `winusb` installer) and others relative to `frontend/`: run the first group from the root and the rest from `frontend/`; a failure that only appears from the wrong directory is not a bug.
- PowerShell script check: parse with `[System.Management.Automation.Language.Parser]::ParseFile` and require 0 errors. Run unsigned scripts with `-ExecutionPolicy Bypass`.
- Measure speed from real logs (`[browser-turn]`, `[zurelay-rejected]`), never guess. On Zurelay `reasoning_effort: "none"` is slow (45 to 120 s) for this model; use `thinking: {type: "disabled"}` (about 2 s). Any new caller or probe must use that form.
- After every API release click through one real builder run, because `/health` and chat looked fine while the builder was dead once.
- Browser checks: use the owner's real Chrome only in your own tab and close it after; on-screen tests only when the owner says they are away; the built-in browser blocks https to 127.0.0.1.

## 9. What to do next, in order

1. Confirm with the owner that the Windows stick was repaired by the Xroga agent (they re-run the command once) and install-tested on the second laptop; fix exactly what they report. If the agent loops again, read the recording frame by frame and find the instruction that misled it (last time: the generic driver playbook in `computerStep.ts`).
2. Batch 8 (activepieces, n8n, Flowise, FLUJO, prefect, dagster, airflow, ComfyUI, cog, diffusers): shallow clone to a scratch folder, check each licence, read core source, build what helps (workflow and automation capabilities are the natural fit for the Workspace), record in the tracker, delete the clones. Retry grobid from batch 7.
3. The one real idea left from batch 7: a symbol-level "replace this function body" edit in the builder (`builderEdits.ts`) so large existing files are edited without rewriting them.
4. Prove the unproven list in section 7 on real runs, starting with a live signed-in test of attachments and a long Full-access computer task.
5. Keep updating the tracker and this hand-over after each batch.
