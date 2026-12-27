# Recheck of stale security records, 2026-12-26

Source read on `main` at `bc78c0f72`. Reviewer: the Batch 2 independent review session. The owner approved the record updates in chat on 2026-12-26.

## What was stale

| Register | Records | Stale | Requests with no record |
| --- | --- | --- | --- |
| Database calls (`caller-reviews.json`) | 467 | 91 | - |
| Outgoing requests (`egress-caller-reviews.json`) | - | 51 (10 of them for calls that are gone) | 63 of 229 |

Database records: 4 retired (their calls were removed: `repositoryChatEvidence.ts`, `providerPacing.ts`, the old workspace page, `pageText.ts`).
One call each is gone from records in `attachments.ts` and `guards.ts`.

## Changes worth knowing (none found to be a security blocker in this read)

1. The per-credential model request lease and spacing were removed. A 429 is retried until the caller stops; `chatCompletion` with a caller signal has no silence limit.
2. Checks before a model call now run side by side in one pass instead of two sequential passes (`tenantModelDispatch.ts`, `browserModelDispatch.ts`).
3. Two new platform-wide database exceptions exist (`chat_turn_sweep`, `stale_provider_hold_recovery`). Their callers have no tenant review record.
4. Server limits removed: active browser runs, plugin discoveries and actions per run, saved notes per person. Spend limits remain.

## Limits of this review

- Source read only. No disposable database, CI or live proof was rerun; older "VERIFIED at" text in a record applies to its older source.
- Large files were compared function by function: the function holding each recorded call, not every line of the file. Route mounts and factories outside it were not re-traced.
- Passing audits mean the records match the source. The tenant audit still reports its release gate as `BLOCKED_CRITERION_EVIDENCE` and 417 calls as `REVIEW_REQUIRED`; neither is covered here.
- Records for the custom API follow-up `8a1c7b774` (on `claude/custom-api-safety-20261226`) are not included: that commit is not on this source.
