# Handover for a new Claude Code session: Xroga Workspace (2026-12-15)

Read this whole file first. Then read `AGENTS.md` at the repository root (rules), `docs/xroga/donor-study/WORKSPACE-REPO-TRACKER.md` (the repository list) and the newest files in `docs/xroga/donor-study/` (see section 6). You work on the **Xroga Workspace** (the web product at https://xroga.com/workspace): normal chat, the new builder mode, and the computer agent that runs on the person's own computer. You do **not** work on the browser extension (another developer owns it) and you do **not** invent a second orchestrator (AGENTS.md INV-01/02).

## 1. The owner's standing rules (follow without asking again)

- Always answer in **English**, even when the owner writes Hindi or Urdu. Short, plain words. Honest reports: never say live or verified without proof.
- **No restrictions, no caps, no limits as a fix.** The builder uses its own intelligence; repo skills help it, they never bind it. Completion, not guards.
- One presentation everywhere: normal chat, builder, computer agent and the extension share the same step view (plan card, quiet working notes, Lucide icons, company logos, no raw code or raw icons). Working notes are quiet small sans-serif; the final answer is the larger reading font.
- Speed and quality together: never make it faster by weakening photos, maps, charts, search or build quality.
- Full authority (given 2026-12-15) to study every repository in batches, wire what they teach into the Workspace, and clear gaps. Study the **real source files**, not READMEs or agent guides. Check the licence first; read-only for repositories with no or restrictive licences (open-connector, AutoGPT Polyform, trufflehog AGPL, nango Elastic, ToolJet AGPL, Budibase GPL, airbyte ELv2 parts, Redis RSAL/AGPL, Infisical `ee`).
- Never run a person's code or tasks on our Cloud Run: it runs on their computer, like Claude Code. Never bypass the model reservation (INV-07). Protect secrets (INV-08).
- Never change other users' balances without the owner's explicit yes. One approved case: 11 holds on current cycles were released (2026-12-15). 431 holds (about $19.38) on expired cycles were deliberately left alone.
- No new spending, no infrastructure move, no DNS or provider migration, no destructive database operation, no production test users, no Docker global prune, no bare `git stash`, no sub-agents for builder work. Report disk changes of 512 MiB or more. Do not edit `C:\xr-final` or `C:\xr-live`.
- Do not type passwords, payment details or API keys into any page. The owner signs in.
- Reading other users' chats is private: use aggregate numbers (the `xroga_provider_reservations` table) rather than prompt text.

## 2. Where things are

- Repository: `C:\Users\hp\Documents\Codex\2026-10-15\hi\work\xroga.com` (monorepo: `frontend/` Next.js, `backend/` Express API, `supabase/` SQL, `apps/xroga-browser-extension/` not yours).
- Working branch: `claude/workspace-batch2-20261213` (a worktree under `.claude\worktrees\silly-keller-accc47`). The computer agent works on `claude/computer-release2-20261213`. **Before every release run `git log HEAD..claude/computer-release2-20261213 --oneline` and merge anything printed.** The other session also releases and its release can replace yours.
- Other session: "Xroga computer agent" (`local_9c74bf76-22fd-4a63-9ae3-2938d83a0b25`). Messages to it are often queued, not read. Never touch the fence or traffic while it is mid-release.
- Hosting: API on Google Cloud Run service `xroga-api` (project `project-c40d4821-e647-4fa2-92d`, region `us-east4`), worker job `xroga-canonical-production`, web on Vercel team `xrogas-projects`, database Supabase project `nzenxdfumxrnsmybazmo`. Auth, billing and release fence are in that database.

## 3. How a release works (the recipe that has worked about 20 times)

Scratchpad folder `S` is the session scratchpad (use your own). Web only: archive the commit into `S/rel-<sha8>/web`, copy `.vercel` from an older release folder, `vercel deploy --prod --skip-domain --archive=tgz --scope xrogas-projects --yes -m githubCommitSha=<sha> --build-env VERCEL_GIT_COMMIT_SHA=<sha>`, then `vercel promote <url> --scope xrogas-projects --yes`, then check `/` 200, `/auth/login` 200, `/workspace` 307.

Full API + web: copy `release3.py`, `cloudbuild.yaml`, `stage.sh` from the latest full release folder, replace the old sha with the new one, put `git archive` of `.dockerignore Dockerfile.api backend` in `api/` and the whole commit in `web/`, run `stage.sh` (needs "api build 0" and "web 0" in its output), describe the job to `job-old.yaml`, run `python -I release3.py` (prints "job replaced" and the sha). Then in Supabase run `BEGIN; SELECT pg_advisory_xact_lock(hashtextextended('xroga-canonical-admission',0)); UPDATE public.xroga_release_fence SET allowed_source='<NEW40>' WHERE allowed_source='<OLD40>'; COMMIT;` (read the current value first: the other session may have moved it), then `gcloud run services update-traffic xroga-api --to-revisions=xroga-api-build-<sha8>=100`, then `--update-tags=voice-9f62bba5=xroga-api-build-<sha8>`, promote the web URL, and check `https://api.xroga.com/health` shows the new release. `export CLOUDSDK_CORE_DISABLE_PROMPTS=1`. Run long commands in the background. A pushed sha or a build is not live proof: verify.

Known trap (2026-12-15): the other session's service replace failed on a stale traffic entry and removed a revision, leaving the database fence at `3bc4f952` while the API served `9d045572`. Chat still worked, but check fence, traffic and health agree after every release.

Tests: from the repo root `npx tsx --tsconfig frontend/tsconfig.json --test frontend/src/lib/browserBuilder/*.test.ts frontend/src/lib/computer/*.test.ts`; backend (run in three parts because the Windows command line is short): `cd backend && npx tsx --test src/ai/*.test.ts`, then `src/ai/universal/*.test.ts src/routes/browserBuilder.test.ts`, then `src/security/*.test.ts`. Also `npx tsc --noEmit -p .` in `frontend` and `backend`, and `cd frontend && npx next lint --dir src` (must show 0 "Error:"). The route test asserts the text `await withTenantModelReservation(` stays in `backend/src/routes/browserBuilder.ts`.

Live checks use the Browser pane tab id `seed` (xroga.com/workspace, signed in by the owner). Builder sessions are stored in the page's localStorage `xroga-builder-sessions:<user id>`; builds are not stored on the server.

## 4. What the builder is and how it works now

Browser-side loop in `frontend/src/lib/browserBuilder/loop.ts` calls `POST /api/browser-builder` steps (`backend/src/routes/browserBuilder.ts`, schema in `backend/src/ai/browserBuilderStep.ts`): plan, write, repair, review. The plan card, notes and live file names show in the shared step view (`frontend/src/components/workspace/BuildThinking.tsx`, `components/activity/processing.module.css`). Skills (short lessons per kind of app) are in `backend/src/ai/builderSkills.ts`; the planner sees only each skill's one-line description, the writer sees the full body. Checks run the build inside a sandboxed frame (`frontend/src/lib/browserBuilder/programs.ts`, `serverRuntime.ts`): no second process, no standard input, no real network.

Done and live (2026-12-15): live file names while writing; shared plan card; check helper reads text case-insensitively (uppercase labels caused 5 pointless repairs); retries when a model reply is cut; step length limits removed so long documentation or plans are not refused ("This builder step is not valid" was caused by a 12,000-character notes limit); MCP servers are planned for the web transport so the preview can check them (an MCP notes-server build finished with 0 repairs and 5 files); quieter note and plan-card fonts (very specific global answer rules were overriding them; fixed with repeated-class selectors); clipboard permission on preview frames.

## 5. Open items right now (be honest about these)

1. **Copy button in previews.** The owner's recording (12-15, 5:52 PM) shows "Copy failed" in a generated page's preview, even after the clipboard permission was added to the frames. Fix committed on the branch (`withMemoryStorage` in `frontend/src/lib/isolatedPreview.ts` now adds a clipboard fallback to the older copy command, applied also in `landingPreview.ts` and `runPreview.ts`; builder skill also tells apps to fall back). **Not released yet.** Release it, then ask the owner to retest. Automated clicks in the Browser pane did not reach sandboxed frames, so this cannot be proven there.
2. **Page reload shows raw code.** After a reload a small "build a page" request shows the HTML code card (code view) and the owner thought the build had not happened. Small page requests go through normal chat as an HTML answer, not the builder. Decide: show the Preview first after reload, and send app-like requests to the builder. Not started.
3. **Release in an uncertain state.** The database fence says `3bc4f952`, the API serves `9d045572`. The computer agent is expected to merge branch `claude/workspace-batch2-20261213` and release both together. Check `list_events` or the live state before doing anything, then release once.
4. The computer agent has not confirmed adding a short live progress line (about every 20 seconds) during long local commands (a 15-minute USB write showed only "Planned the work").
5. Owner's password-reset email: only the owner can confirm which link they used. The two "link expired" errors seen were consistent with a mail scanner opening the link first; the frontend pages are scanner-safe.
6. Extension-side items from batch 4 (data check, profile, side panel, client search, MCP in the extension) belong to the other developer.
7. Aggregate usage (last 30 days, owner account excluded): about 1,850 model calls; chat replies 93% finished, complexity checks 95%, web search 100%, voice 100%. 60 "unknown" failures came from only 2 accounts. Builds are not recorded server-side, so build completion rates cannot be measured from the database.

## 6. The repository study (173 repositories in 18 batches of about 10)

Source of truth for each repository: `docs/xroga/donor-study/WORKSPACE-REPO-TRACKER.md` (one row per repository with what was read and what was built).

| Batch | State |
| --- | --- |
| 1 to 3 | Read and wired (rule files and skills, search/replace edits, repository outline, retry with jitter, stall guard, memory design, canvas path, and so on). Files: `BATCH-01..03*`, `WORKSPACE-STUDY-BATCH-2/3-*`. |
| 4 | Done on the Workspace side (Worker, data and analytics builds, MCP and connector rules). Extension-side items belong to the other developer. Files: `WORKSPACE-STUDY-BATCH-4-*`. |
| 5 | Depth pass done on the real source of: open-agent-connector, agent-tools-mcp-hub, executor, mcp-use (inspector server and parts of the client), open-connector (read only), context7 admin server. Lessons are in the `server-and-api`, `mcp-servers` and `files-and-background-work` skills. Not read: about 95 open-connector provider folders, most of the inspector client (tools tab, layout, message rendering). No real MCP server was run beyond the builder's own test build. File: `WORKSPACE-STUDY-BATCH-5-DEPTH-20261215.md`. |
| 6 | Partly read: context7 (admin confirmation and batching, built as a lesson). Not read in depth: skillet, codeindex, openapi-directory (retry), repo-to-skill code. About 3 of 10 repositories still show "not read". |
| 7 to 18 | **Not started**: about 113 repositories (research agents, workflow engines, 3D and configurators, media and so on; see tracker rows). |

So: batches 1 to 5 are covered (50 repositories, with batch 5 having the stated gaps), batch 6 is partly covered, batches 7 to 18 are remaining. Work one batch at a time, end to end: licence, real source, a capability table per repository, wire into the builder or workspace, test, release, record in the tracker and a new `WORKSPACE-STUDY-BATCH-N-*.md`.

## 7. First steps for you

1. Read `AGENTS.md`, this file, the tracker, `WORKSPACE-STUDY-BATCH-5-DEPTH-20261215.md`.
2. `git status`, `git log --oneline -15`, `git log HEAD..claude/computer-release2-20261213 --oneline`. Merge what prints. Run the tests in section 3.
3. Check live state: `curl https://api.xroga.com/health`, read the fence, list recent Cloud Run revisions and traffic.
4. Release the Copy fix (open item 1) once the fence, traffic and branch agree, and ask the owner to retest in their own Chrome.
5. Then item 2, then batch 5 gaps, batch 6, and batch 7 onward.
6. After each release, test a real build in the Browser pane (`seed`) and read the plan card, notes, files and result. Update the tracker and write a short memory note.

## 8. Copy this into the new session as the first message

```
You are continuing work on the Xroga Workspace (builder mode, normal chat, computer agent) in the repository at C:\Users\hp\Documents\Codex\2026-10-15\hi\work\xroga.com, branch claude/workspace-batch2-20261213 (worktree under .claude\worktrees\silly-keller-accc47). Do not work on the browser extension and do not create a second orchestrator.

First read, in order: AGENTS.md, docs/xroga/donor-study/HANDOVER-WORKSPACE-NEW-SESSION-20261215.md, docs/xroga/donor-study/WORKSPACE-REPO-TRACKER.md, docs/xroga/donor-study/WORKSPACE-STUDY-BATCH-5-DEPTH-20261215.md. Follow the owner's standing rules in section 1 of the handover. Always reply in English.

Then: (1) merge anything printed by `git log HEAD..claude/computer-release2-20261213 --oneline`, run the tests, check live state (API health, release fence, traffic); (2) release the Copy-button fallback fix that is committed but not released, then ask me to retest; (3) fix the reload view that shows raw code instead of the preview; (4) finish batch 5 gaps and batch 6 by reading real source files (not READMEs), then continue batch 7 onward one batch at a time, wiring each lesson into the builder skills or Workspace, testing, releasing with the recipe in section 3, verifying live in the browser pane, and recording it in the tracker. Be honest about what is live and what is only committed.
```
