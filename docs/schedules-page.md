# Schedules page

Local work on branch `claude/schedules-app-20270102`. Not deployed.

## How people use it

- In the Workspace chat, just say it ("send me a report on Friday"): the existing planner recognises it.
- Or type `/schedule …` in the chat box, which skips the deciding and goes straight to the scheduler.
- Or open `/schedules` (sidebar, or the Scheduled Tasks card in the Workspace) and type there.

## The page

- Tasks: a card for each schedule with its next time, last report, run, pause, change and delete.
- Reports: what is coming up and everything that came back. A report can be read, copied and
  downloaded; a notification links straight to it (`/schedules?report=<id>`).
- Calendar: this month and next.
- Connected apps are shown when there are any. Schedules also work without connected apps.

It uses the existing prompt scheduler (`scheduledPrompts.ts`); no new scheduler, table or migration.
New endpoints, all owner-scoped: `GET /api/phase1/scheduled-tasks`, `PATCH /…/:id`,
`POST /…/:id/run`, `DELETE /…/:id`.

## What can be scheduled

Once; every N minutes (optionally only some days and hours); daily or weekly, also every few weeks and
several times a day; monthly, quarterly and yearly, by date, last day or nth weekday; with a first day,
a last day or a number of runs. Reminders, web research, page checks, reads and actions in connected
apps, alerts on a condition and watching for something new. Tasks can be changed, paused, resumed,
skipped once, run now and deleted, by chat or on the page. The page has a guide with examples
("What can I ask?"). Not possible: a run cannot use the person's own computer or pay for anything.

## Try it locally

From this worktree's folder:

    node scripts/schedules-preview.mjs

Open http://127.0.0.1:3795/schedules and sign in with any made-up email and password.
The routes and scheduler are the real ones. The database and sign-in are stand-ins, and
understanding, web search and writing are **simulated** (simple English only) unless
`XROGA_PREVIEW_MODEL_URL`, `_KEY` and `_NAME` are set. Web pages are really fetched.

## Checked on 2027-01-02

In the browser: `/schedule` from the Workspace chat, create, change, pause, resume, run now,
delete, reports, calendar, automatic runs with the page closed, data kept across a restart,
phone width, white and black themes.

Type checks pass; 45 related backend tests and all frontend tests pass.

## Not checked

- A real model reading requests, including other languages, and recognition without the command.
- A real database, Cloud Scheduler, web search, notifications and connected apps.
- Full backend test suite, production builds, `npm run verify:baseline`.

## Needed before release

These repository checks fail because of the new source and must be regenerated and reviewed
against the then-current `main`: `scripts/xroga/inventory.mjs --check`,
`validate-requirements-ledger.mjs`, `check-runtime-config.mjs`,
`scripts/security/audit-tenant-policies.mjs`. A mission manifest in `docs/xroga/missions/`
is also still to be written.

`Sidebar.tsx` is also changed by the AI Employees work, so expect a small merge there.

## Not built

The rest of the 2027 workspace specification. In particular, assigning a schedule to an AI
employee, team member, department or client, and setting up webhooks from this page.
