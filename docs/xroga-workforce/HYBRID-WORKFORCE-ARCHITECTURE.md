# Hybrid workforce architecture

`/employees` is a company of human members and AI employees. It adds no second orchestrator or scheduler.

## Pieces

| Concern | Where | Reuses |
| --- | --- | --- |
| Screens and cat faces | `frontend/src/components/workforce/`, `app/(shell)/employees/` | the signed-in app shell |
| API | `backend/src/routes/workforce.ts`, mounted at `/api/workforce` behind sign-in | `authMiddleware` and its tenant context |
| Rules (who may do what) | `backend/src/services/workforce/service.ts` | — |
| Delegation | `engine.ts` | the sub-agent task graph (`ai/subAgents.ts`) |
| Model calls | `production.ts` | `ask()`: the owner's provider budget reservation |
| Apps | `production.ts` | Composio business read, action and confirmation services |
| Schedules | `service.tick()` | the existing scheduler tick and `parseRepeat`/`nextRunAfter` |
| Human members | `production.ts` | Xroga Teams and its one-time invitation links |
| Data | `supabase/migrations/20270102100000_ai_workforce.sql` | — |

## In the Workspace

- Typing `@` at the start of a message lists the team and each employee. The request and its answer appear in the conversation, with live status, approvals, "Use in chat" and "Copy".
- Which requests were made is kept only in that browser tab; the words, status and results are read from the server. They are not written into the saved chat history.
- An **AI team** button in the header opens a panel with the same chat bar, approvals and recent work.
- Any other message, and any message with files, is untouched. The Workspace chat engine is not changed.
- `/dashboard/automations#ai-employees` links to /employees; the older on-device drafts are folded underneath.

## Pages

/employees has a chat bar (send to one employee or the team, or a "Quick answer" that starts nothing), and each employee has its own page: chat and tasks on the left, its work, jobs, apps, schedule, training and settings on the right.

## How work runs

1. A member states an objective. The lead employee writes up to 12 assignments with dependencies, to AI employees or people.
2. Independent assignments run together. A task for a person waits until that person, or an admin, hands in the result.
3. A reviewer (the QA role, else the lead) may send work back once.
4. The lead combines the results into one delivery.

Every task re-reads the employee just before starting, so cancel, pause and the monthly limit apply immediately. Progress is saved after each step. A project is held by one worker at a time (a revision check plus a 10-minute claim), and the scheduler tick resumes one whose worker stopped.

## Data and access

Eight `workforce_*` tables, reachable only by the server's service role (row level security on, no rights for browser roles). The server checks the signed-in account's role in the company before every read or change. The migration only adds tables; rollback is to drop those eight.

## Limits

- 5 companies an account, 60 employees a company, 10 open projects a company, 12 assignments a project.
- A schedule repeats at most every 15 minutes, and runs once after an outage.
- Long work runs inside the API process. On a host that stops the processor between requests, it continues on the next scheduler tick.
- Event triggers and webhooks for employees are not built.

## Cost limits

Each task and each chat reply is a model call reserved on the owner's account budget and counts against that employee's monthly limit (200 by default, at most 1000).
