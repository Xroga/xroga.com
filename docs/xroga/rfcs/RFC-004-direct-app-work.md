# RFC-004: The model works in connected apps directly

Status: built on the owner's request of 2026-12-24. Not released. Required by INV-01 and INV-02, because it changes which code
carries out work in connected apps.

## Problem

"Get my last three email subjects and put them in a new Google Doc" took 1 min 43 s live, while the apps themselves needed 1 to 2
seconds. The computer helper took the message, each app job was planned, searched for and written up by model calls of its own (at
least seven, one after another), and the server searched for the tool again before every single app call.

## Decision

`services/integrations/appWork.ts`: one conversation in which the model has the tools of the person's apps, reads, changes, sees each
result and goes on until the job is finished. It is the reading loop of `businessRead.ts` extended to changes, not a second engine:

- One caller, `POST /api/phase1/chat`, when `business.action` is needed and the person chose Full access in the chat bar (`no_ask`).
  Every other permission mode keeps the split into steps and its approvals (`appSteps.ts`, `businessWorkflowRuns.ts`).
- It adds no way around a check. Reads go through `readChosen`, changes through `prepareBusinessAction`, `runsWithoutAsking`, a one-use
  approval record and `confirmBusinessAction`. Every model call goes through `withTenantModelReservation`.
- Reads of one reply are made together, changes in order. After a change that did not succeed, the ones behind it are held back.
- The same successful change is not made twice unless the model says that a second one is meant. When it is unclear whether a change
  happened, the model is told so and looks in the app first.
- The model may send its closing answer with the last changes. It is shown only when every app confirmed them; links are filled in from
  the apps' own answers. This saves one model turn.
- Nothing limits the number of turns. Four replies in a row that bring nothing new end the work, and what was done is listed.

The page no longer hands work in several apps to the computer helper. Only something built together with an app still goes there.

## What Full access means (owner, 2026-12-24)

Everything runs without asking, also when it is built from what an app, a file or a web page returned. Each step is shown in plain words
while it happens, and Stop ends the work before the next change. It asks only for payments, and for keys, passwords and card details.
A run that an outside event started (an automation) still asks, because nobody is watching who could stop it.

**Risk that the owner accepted:** text in an email or a page can try to mislead the model, and in this mode a change made from it is no
longer shown first. What remains against it: such text is marked as data in every turn and the model is told not to follow it; the
account, the action class and money and keys are checked by server code; each step is visible and can be stopped.
Work is read only from the end of a reply and never when it is a copy of what an app returned, so quoting an email cannot start an action.

The automated security review of 18d454008 rates this risk high and suggests asking before sends, shares, deletes and permission changes
once outside text is in the conversation. It was not built, because it is the question the owner decided. Should the owner want it, the
place is the `runsWithoutAsking` check in `appWork.ts` and `alwaysShown` in `businessWorkflowRuns.ts`.

## Measured with the real model (made-up tools and data, one second per app call)

| Job | Model turns | Time | Of which the first model turn |
| --- | --- | --- | --- |
| Five email subjects into a Google Doc | 2 | 30 s | 21 s |
| Refund and an email about it (the refund waits for the person) | 2 | 25 s | 21 s |
| Emails and calendar into a day plan, saved and emailed | 3 | 39 s | 21 s |

At that time the provider held new requests for about 20 seconds; later turns took 4 to 8 seconds. A one-line request without any
of this code took 3 to 17 seconds in the same minutes. Not measured live or signed in.

## Impact

Auth, tenant, credentials, billing, schema: unchanged. Egress: the same calls to the connection service, fewer of them. The tools a
session was really given are remembered in memory for 15 minutes per user and session, instead of being searched for before each call.

Rollback: remove the `workInApps` branch in `routes/phase1.ts`; `needsTeam` and `leadIsFree` in the page as before.
