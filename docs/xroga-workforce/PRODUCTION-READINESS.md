# Production readiness: NOT READY TO RELEASE

Built and tested locally. Nothing has been committed, pushed, merged or deployed.

## Before a release (after the owner's order)

1. Bring the branch up to date with `main`.
2. Regenerate the repository records that track source files: `reconcile-requirements.mjs`, `inventory.mjs` and the runtime inventory (`check-runtime-config.mjs` names the drift), then rerun `npm run verify:baseline` in a clean checkout.
3. Apply `20270102000000_ai_workforce.sql` on staging, then production, **before** the API. Without the tables, `/api/workforce` fails and the scheduler tick logs an error each run.
4. With a real account on staging: sign in, hire, run a project, invite a second person, approve one real app change, and let one schedule run.
5. Check the scheduler tick is calling the API, and that the account's model budget is charged for employee tasks.

## Open items

- Authenticated end-to-end and staged security checks: not done.
- Real model, Supabase and Composio behaviour: not verified.
- A read from an app an employee may not use is made and then discarded (see COMPOSIO-PERMISSIONS.md).
- Spend is capped by tasks a month and the account budget; there is no dollar figure per employee.
- Event triggers and webhooks are not built.
- The cats are vector drawings built in code. There are no 3D models or a 3D office.
- `@` answers show in the Workspace conversation but are not saved into chat history, and disappear when the tab is closed.
- "Quick answer" and "Draft it for me" are model calls charged to the account; they have no separate rate limit yet.
- The backend test suite has failures on this machine that also happen on an untouched `main` (see TEST-REPORT.md). Confirm CI is green before release.
- The Workspace changes touch `DashboardView.tsx` and `TerminalChatBar.tsx`, and also `TerminalDock.tsx` and `AutomationsWorkspace.tsx`, which other developers also work on. Merge `main` in first and recheck them.
- The repositories listed in the brief were not studied and no code was copied from them.
- The page is English only.

## Rollback

Revert the release commit. The tables are additive and can stay or be dropped.
