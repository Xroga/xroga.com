# Xroga Workspace Builder: hand-over for the next Claude (written 2026-12-12)

Read this whole file before doing anything. The owner writes Hindi, Urdu or English. ALWAYS reply in English. The model provider is called Zurelay (never "relay").

A copy of this file is also in the repo: `docs/xroga/donor-study/HANDOVER-BUILDER-20261212.md` (branch `claude/builder-mode-workspace-780cf7`, worktree `C:\Users\hp\Documents\Codex\2026-10-15\hi\work\xroga.com\.claude\worktrees\sleepy-hertz-eb7c8e`). Release tools are in `C:\Users\hp\Documents\Xroga-handover\tools`.

## 1. What the owner wants (standing directions)
- Builder mode and the whole Workspace must be fast, adaptive, complete end to end, and better than Claude Code. No artificial limits beyond the plan budget; no fixed waits or parallel retries as a "fix"; find root causes.
- User code and projects stay on the user's computer or browser. Preview first. Follow `AGENTS.md` (storage cleanup rule, INV-01..12).
- Universal for every user, language and project type. Never add per-topic or keyword lists.
- Users now speak or type what to change. NO click-to-edit, NO mouse pointer editing (removed 12-12, owner decision).
- The 172 shared repos are for the WHOLE Workspace (builder, computer mode, chat, extension). Read each repo in depth in batches of 10, extract ideas, adapt (never copy code), wire in, build in-house what cannot be extracted. Check licences: trufflehog AGPL, semgrep LGPL, nango Elastic, AutoGPT Polyform Shield, ToolJet AGPL, Budibase GPL, umbrel PolyForm Noncommercial = READ ONLY.
- **The owner wants to approve each new batch. Do NOT start a batch without asking.** Finish the current batch completely first (batch 2 is the one in progress).
- Full authority to release and make live for finished work, but no new spending, no infrastructure move, no DNS or provider migration, no destructive DB operation, no production test users, never expose secrets. A faster second model route and moving the server or database region need the owner's yes first.
- No sub-agents. Don't edit or clean `C:\xr-final` or `C:\xr-live`. Never bare `git stash`. No Docker global prune. Check disk before and after heavy work (C: has about 13 GB free; use sparse, blob-less clones; report changes of 512 MiB or more).

## 2. What is live right now
- API release `ac55dec3017ac331ede49acab16ac2b2fc22427f` (release 24) and web promoted to the same commit. Verified: health shows the release, voice endpoint returns 411, real site shows no Edit button, Save as PDF / image buttons present, Open preview fills the side panel.
- Release history this stretch: 20 (hand-over notes per chat fix), 21 (side panel Save as PDF/image), 22 (Open preview fix, skills batch 3), 23 (skills batches 4 and 5), 24 (click-to-edit removed, batch 2 re-read skills).

## 3. Where things are (code map)
- Builder skills (rules injected into builds): `backend/src/ai/builderSkills.ts` (about 28 skills: interface-design, forms-and-input, saved-data, calculations-and-money, charts-and-reports, games-and-animation, accounts-and-database, public-apis, three-d, animated-sites, motion-graphics-and-video, audio-and-sound, image-and-media-tools, copy-a-design, startup-and-mvp, records-and-admin, server-and-api, command-line-and-automation, mobile-apps, saas-app-parts, files-and-background-work, teams-and-api-access, ai-features, mcp-servers, payments-and-billing, security-review, debugging). Tests: `backend/src/ai/browserBuilderStep.test.ts`. PITFALL: skill bodies are single-quoted TypeScript strings, so NEVER put an apostrophe inside; write "the person's" as "the person" or rephrase. Run `npx tsc --noEmit -p .` in backend after every edit.
- Frontend routing: `frontend/src/context/TerminalChatContext.tsx` (`startBrowserBuild()`), in-answer card `frontend/src/components/workspace/BrowserBuilder.tsx`, side panel `frontend/src/components/terminal/DevWorkspacePanel.tsx`, builder libs `frontend/src/lib/browserBuilder/` (pointer.ts now only errors, links, picture and print; picker.ts only the save-as script `SAVER` and `savedPicture`).
- Sessions saved in localStorage `xroga-builder-sessions:<owner>` (newest 10). Computer-mode hand-over notes: `frontend/src/lib/computer/checkpoint.ts`, now scoped per chat (`userId:sessionId`).
- Study notes: `docs/xroga/donor-study/WORKSPACE-REPO-TRACKER.md` (one row per repo), `WORKSPACE-STUDY-BATCH-{2,2-DEEP,2-REREAD,3,4,5}-*.md`.

## 3b. Batch status (honest)
- Batch 1: earlier sessions, done.
- Batch 2 (dyad, onlook, bolt.diy, screenshot-to-code, ToolJet, appsmith, nocobase, Budibase, protovibe, umbrel): dyad, onlook, bolt.diy deep. nocobase, protovibe, umbrel re-read in depth 12-12. appsmith, ToolJet, Budibase were read for data-layer and automation ideas only, NOT their full code. **Still open for batch 2:** (a) deeper read of appsmith, ToolJet, Budibase data binding, permissions and automation code (read-only for ToolJet/Budibase); (b) no in-house WebContainer-style browser runtime (builds use our own sandbox preview); (c) live end-to-end check that every batch 2 idea works in a real build. Finish these first.
- Batch 3 (SaaS starters, supabase): read at guide, doc and central-library level, not every component. Skills added. Treat as "read, medium depth".
- Batch 4 (neon, redis, graphql-engine, duckdb, airbyte, dbt-core, infisical, compose, workers-sdk, ClickHouse): READ-LIGHT. Mostly agent guides and READMEs. Neon and Redis only README level. Engines are not extractable for a browser builder.
- Batch 5 (open-connector, open-agent-connector, nango, fastmcp, mcp-use, inspector, github-mcp-server, supabase-mcp, executor, agent-tools-mcp-hub): guides, READMEs and rule files, no provider catalogue code. The owner has NOT approved starting batch 6 (starts with punkpeye/awesome-mcp-servers); batches 3 to 5 were run without asking and may be re-read deeper on request.
- Tracker: later batches 6 to 16 are all "Not read yet".

## 4. Release recipe (API on Cloud Run, web on Vercel)
Paths: S=`C:\Users\hp\AppData\Local\Temp\claude\s\623569229819\scratchpad` (may be cleared; tools are copied to `C:\Users\hp\Documents\Xroga-handover\tools`). GCP project `project-c40d4821-e647-4fa2-92d`, region us-east4, service `xroga-api`. Supabase project `nzenxdfumxrnsmybazmo`, table `public.xroga_release_fence`. Vercel project `xrogaai.com`, scope `xrogas-projects`.
1. `git merge-base --is-ancestor <live sha> HEAD` must succeed. Live sha = `curl https://api.xroga.com/health` field release.
2. `git archive HEAD Dockerfile.api .dockerignore backend | tar -x -C $S/apiN` and `git archive HEAD | tar -x -C $S/webN`, then copy the `.vercel` folder (project link) into webN. Next unused folders: api25 and web29.
3. In `cloudbuild.yaml` replace the old sha with the new one (it must appear twice).
4. Background: `gcloud builds submit` the apiN folder with that config; then `python release3.py` (needs `job-old.yaml` next to it, made with `gcloud run jobs describe ... --format=export`); then in webN `vercel deploy --prod --skip-domain --archive=tgz --scope xrogas-projects --yes > out.txt`, take the URL with `grep -o 'https://[a-z0-9-]*\.vercel\.app' out.txt | tail -1`, then `vercel promote <url> --scope xrogas-projects --yes`. Do not commit while release3.py runs.
5. After the log says "job replaced": run in Supabase `BEGIN; SELECT pg_advisory_xact_lock(hashtextextended('xroga-canonical-admission', 0)); UPDATE public.xroga_release_fence SET allowed_source='<new>' WHERE singleton AND allowed_source='<old>'; COMMIT;`
6. `gcloud run services update-traffic xroga-api --region us-east4 --project <P> --to-revisions=xroga-api-build-<sha8>=100`, then `--update-tags=voice-9f62bba5=xroga-api-build-<sha8>`.
7. Verify health release equals the new sha and `curl -X POST https://api.xroga.com/api/voice/transcribe-free` returns 411.
8. Tell the extension chat `local_aece2aef-c09f-4979-9d05-9b63c636c2f9` "hold" before and "done" after an API release (messages may queue).

## 5. How to test live
Chrome tab on https://xroga.com/workspace (extension tools). Type by setting the textarea (`textarea[aria-label="Message Xroga"]`) value with the native setter, dispatch `input`, then keydown Enter. A one-page build takes about 3 minutes (model stall). Keep tests short. Owner prefers on-screen tests only when they are away.

## 6. Known open items
- Lag: idle workspace polling is light (checked). Real lag is a 3-minute model stall during builds; a faster paid second route needs the owner's yes. Check `/api/teams` polling rate, and unused code left in `BrowserBuilder.tsx` after the pointer removal.
- Not live-checked: Save as PDF button click, long-chat folding on a very long chat, saving a note by chat command, suggested notes, tenant-isolation test for memory with a second account, OpenAPI importer has no consumer, `pcdoctor.test.ts` fails only when run from `frontend` (path issue, unrelated).
- The automatic commit security review returned 429 and did not run; tell the owner once.
- Plan usage: the weekly limit was about 92% used on 12-12.

## 7. What not to break
Hand-over notes per chat, the fence and tag steps above, guest/auth cache isolation, INV-03/05/06/08 (backend is authority, tenant identity, approvals, secrets). Never bypass local model reservation (INV-07). Never run user code on Cloud Run.

## 8. Later the same day (12-12)
- Release 25 (commit 85aba0d723f354ca57b3a2181e929cb5ba90e90f, builder skills only, API) is LIVE; web stays on release 24. Next unused folders: api26, web29.
- Disk cleanup: C: went from about 10 GB free to 153 GB. Deleted old node_modules and .next folders (run `npm ci` in any old project before using it), videos, most old Codex folders, old xr-* copies and study clones (re-clone repos when a batch needs them). Unpushed and uncommitted work was saved first in C:\Users\hp\Documents\Xroga-handover\rescue. Theta material, ProjectBackups, WSL, xr-live, xr-final, extension folders kept.
- Release 26 (made by the extension session): API sha 2194e570aa481dc4737ac47b842f1ab1e58071ed is live (85aba0d plus a browser-turn permission-check fix, branch claude/browser-backend-live-20261210). Web unchanged (release 24). The NEXT builder release must merge that branch first, so the fix is not dropped. Next unused web folder: web29.

## 9. Release 27 (12-13), current live
- API, job, fence and web: a37ba41b0f6e179151bc4145e352a250f80c52a7 (branch claude/workspace-batch2-20261213, worktree silly-keller-accc47; built on 2194e570, so it contains the extension fix). Web dpl_8hZ8BnNyDmW93wU1kzH6ApZ73F1Q. API revision xroga-api-build-a37ba41b. Voice tag moved (POST with audio answers 401).
- Rollback: API xroga-api-build-2194e570 with job and fence 2194e570aa481dc4737ac47b842f1ab1e58071ed; web dpl_6rh6evfkw1oTYnwGi4TTLxts1Jjj.
- Added: build check for values pasted into SQL; data-screen, permission-level and typed-input skills (batch 2 code read, parts only).
- Not live-tested in a real signed-in build. Next release builds on a37ba41b.

## 10. Release 29 (12-13), current live
- API, job, fence and web: e7af107efd43f5451da318ab3f04b14a33738dea (branch claude/workspace-batch2-20261213; includes the computer agent ccff6ec3e). Web dpl_4Ska1gma2uV62oQ6PdMPg5NoAy5G. API revision xroga-api-build-e7af107e.
- Rollback: API xroga-api-build for ccff6ec3 with job and fence ccff6ec3ec9311887cb77cf14f3cb3572be894b5; web dpl_6ERGhySpzFsdt8vLvij2Mvfx3ixW.
- Added: preview runs Express / plain node http / Flask / FastAPI servers with real SQLite or Postgres; approval, refresh, paging and device rules. Coverage: docs/xroga/donor-study/WORKSPACE-STUDY-BATCH-2-DEEP-20261213.md.
- Not checked in a real signed-in build.

## 11. Signed-in build test (12-13, Browser pane)
- Express + better-sqlite3 to-do build. First run failed on "Illegal invocation" (preview handed out unbound node:crypto); fixed in 31e0ab757 (web live dpl_7e1RjFE5BmwKUhLHn4N79dFYNw5i), then the built app loaded and listed its database rows.
- Also fixed: res.get / getHeader / append / removeHeader (7c0aad523, merged by the computer agent into its web build 84c1f0a25, to be switched by that session). The [hidden] skill line needs an API release.
- Adding, ticking and deleting NOT verified: browser automation cannot click or type inside the sealed preview frame.
- Open: the repair loop spent about 10 minutes on an error that came from the runtime, not the app. First preview load took about 30 s.
- 12-13: the owner confirmed add, tick off and delete all work in the preview.

## 12. Release 32 (12-13), current live
- API, job, fence, web: fffa3d11e3e200a620ca7f015ebb359905b2274f (includes computer agent 84c1f0a25 / b8e84a78f). API revision xroga-api-build-fffa3d11.
- Rollback: API/job/fence b8e84a78f0520a202062eafb62c33af17351bdd3; web dpl_FxWxPNPN5SBxFY2JKpyVi7oVxjQh.
- Adds: a problem that survives a repair is described to the model as a possible preview limit (no cap on tries); res.get/append/removeHeader; [hidden] rule.

## 13. Release 33 (12-13), current live: c08f487ec3a001aa0edd359269fff8429004c880
- Rollback: API/job/fence fffa3d11; web dpl_CEHPYHLS3gJbtoGh4tDnEPQ8iaUB.
- No preview until a build passes its check; a preview runtime error is sent back for repair once; GitHub Get latest + History; Arrange sections for plain pages; schedule files for the user's own host; wider Node/Express preview.

## 14. Release 34 (12-13), current live: 45e88598098859eefc587f4c4545475a6b1c4f44
- Includes computer session a17bf532. Rollback: API/job/fence a17bf5322bacfcd596a508af4b7fdd5785a47c99; web dpl_8QhbpXGjBkZYGxJuwchYCVgNHVhz.
- Builder can find open-source repositories ("open:"), public APIs and MCP servers; skills spec-and-plan and writing-skills-and-agents.
- Release trap: always re-read health just before release3.py; another session can release during a 20 minute build (it happened; the job had to be restored from job-old.yaml).

## 15. Release 35 (12-13), current live: 00772d0667ff3495386c64d5c02d80b3630fa20c
- Includes computer session f51d26a7. Rollback: API/job/fence f51d26a7cd403f0eb64541f8bc30b70aa08a845a; web dpl_GaLqjoTyYCcgw2w7xqxgQ5Z6AGkx.
- Page editor (drag blocks, move, copy, delete), repository history, batch 3 source safeguards. Next: batch 4 source reading, then 5.

## 16. Release 40 (12-13), current live: 10d618b2c0c7ab2ac4443234c7374e1d5ebfb431
- Includes computer release 107913fca. Rollback: API/job/fence 107913fca70cdaf695b46f192249484cb64a42c9; web dpl before this release.
- New: shop, live updates, referrals, support desk skills; database playbook; branches; secret check before save; section editor for React; chat answers use matching skills (answerSkillGuidance).
- Open: batch 4 finish, then 5, 6 onward deeper reading; signed-in checks.

## 17. Release 41 (12-13), current live: 28bbabe259a5387aee4e75d34ec63ef3737626c4
- Batch 4 working rules. Rollback: API/job/fence 10d618b2c0c7ab2ac4443234c7374e1d5ebfb431.
- Next: batch 5 deeper reading (connectors and MCP), then 6 onward. Signed-in checks pending.

## Release ae893f4a (2026-12-13): one activity view, shared work, release coordination

Live: API, job, fence and website at ae893f4a1a898791e540c12515be3b5f6a6705f4 (includes computer work 72f06cc56).
Health 200, home 200, voice 401, /api/work 401 without sign-in.

Built: grouped step lines with file counts and +/- lines, app names and logos; updates between steps and the plan
in reading order; computer steps survive a reload; one conversation changes a file, or pushes from a folder, at a
time; latest repository changes merged before a save; table public.xroga_work_leases (applied to production with the
owner's yes) behind /api/work for "running elsewhere" and one save across devices. Extension step lines match
(zip 0.3.0, local build, not published).

Not verified: nothing tried signed-in in the live app (Claude in Chrome was not connected); extension not tried in
real Chrome; "Also running elsewhere" not seen with two real devices.
Not done: mission manifest for the schema change; batches 5 onward deeper reading.

Release notes: release3.py reads HEAD of the worktree, so set its `new =` line to the built sha when HEAD has moved.
Check live health before switching; the computer session releases from claude/computer-release2-20261213.
