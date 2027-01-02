# Test report (2027-01-02, local Windows machine, base 246345dd4)

Everything ran on this computer. Sign-in, teams, apps and the writing model were stand-ins. **Not verified:** a real Supabase project, a real AI model, real connected apps, real Xroga accounts, and any deployed environment.

## Automated

| Check | Result |
| --- | --- |
| Workforce service, route and scheduler tests | 24 of 24 pass |
| Frontend tests (`npm test --workspace=frontend`) | 3428 run, 3422 pass, 1 fail, 5 skipped. The failure is a timing test in the computer agent (`leftOpen.test.ts`), which passes 5 of 5 alone |
| Backend type check | pass |
| Lint on the new and touched files | no errors; two warnings in `DashboardView.tsx` and `TerminalChatBar.tsx` were there before |
| Backend tests (`npm test --workspace=backend`, run before the redesign and not repeated in full) | 7145 run, 7098 pass, 25 fail, 1 cancelled, 21 skipped; none in the workforce or scheduler tests |
| Frontend production build (`npm run build`, isolated placeholder settings) | pass |

About the backend failures: the 19 failing files were rerun on an untouched copy of `main`, where 23 tests fail and 1 is cancelled with the same names. The three names that failed only with this change (two in `customApi.test.ts`, one in `browserReadOnlyTransport.security.test.ts`) are load-sensitive: both files pass (57 of 57) when run alone on this branch. `userProviderKeys.revision.test.ts` hung in the full run and had to be stopped.

The migration was earlier applied to PGlite with the service tests run against it. It has not been applied to Supabase.

## Model path, over HTTP (10 of 10 pass)

The preview was pointed at a stand-in OpenAI-compatible server, so the real model adapter and every prompt path ran: quick answer, drafting a custom employee, creating it with face, apps and training, hiring new industry roles, a team project to Done, chat, and a daily schedule. The stand-in returns fixed text, so this says nothing about answer quality.

## Repository checks

Pass: mission policy, test skips, migration order, lockfile integrity, golden journey records. Expected to fail until records are regenerated for a release, because they pin source files: tenant audit (the review of `TerminalChatBar.tsx` is now stale and needs a fresh look), requirements ledger, inventory and runtime configuration.

## Stress test against the running local server (32 of 32 pass)

Five simultaneous hires; 32 templates with distinct faces; three simultaneous invitations; accepting twice; another account accepting; every write refused for a viewer; six simultaneous approvals (one accepted); bad input (empty, huge, bad ids, bad repeat, bad time zone, broken JSON); a monthly limit under a burst; 12 projects at once; cancel stays cancelled. The first run found that an unknown time zone was silently changed to UTC; it is now refused.

## In the browser

Setup and hiring 12; team project to Done; chat; permissions; knowledge; a task with an app step, approval and execution in the preview sandbox; a schedule; account search, invitation, acceptance as the second account; a task handed in by that person; the Workspace panel; `@team` and `@Ginger` from the Workspace message box; "Use in chat"; 375px width without sideways scrolling on Home, Team, Hire and Work.

Found and fixed during these runs: after accepting an invitation the person stayed on their own company; a member saw a Cancel button they could not use; the section buttons hid under the site header; one note was shown twice.

## After the redesign

Rechecked in the built-in browser: the space home page, an employee page with a result, scheduling a ready-made job, the Hire page with all 85 roles, drafting in the builder, `@` listing names in the Workspace, `@Ginger` and `@team` answered in the conversation, and 375px width without sideways scrolling on Home, Team, Hire, Work and an employee page. Found and fixed: on an empty chat the answer overlapped the message box; name search in the `@` list was case sensitive; a restaurant was offered generic roles. Invitations and app approvals were not clicked through again; their server tests pass.

## Not tested

Real keyboard-only and screen-reader use, browsers other than the built-in one, many companies per account, and long-running use.
