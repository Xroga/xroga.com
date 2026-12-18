# Releasing the build worker with the API

App builds run in the Cloud Run Job `xroga-canonical-production`, not in the API service. The API admits a build only when four things name the same release. An API-only release leaves them behind, and every build request then returns `503 RUN_ADMISSION_UNAVAILABLE`. This happened from 2026-11-25 (job and database stayed on `39e4e291` while the API moved on).

| Where | Must hold | Checked by |
|---|---|---|
| API image (`XROGA_RELEASE_SHA`, built in) | release commit `S` | source of every new delivery |
| `public.xroga_release_fence.allowed_source` | `S` | `enqueue_google_canonical_run` and the delivery trigger |
| API revision `XROGA_GOOGLE_WORKER_IMAGE` | image digest `D` of `S` | dispatcher, before it starts the Job |
| Job label `xroga-source-sha`, container image, `XROGA_GOOGLE_WORKER_IMAGE` | `S`, `D`, `D` | dispatcher and worker |

`xroga_release_fence` is not created by any migration in this repository.

The Job also needs the API's private storage settings (`STORAGE_WRITE_MODE`, `STORAGE_QUOTA_BYTES`, `XROGA_DRIVE_R2_ACCOUNT_ID`, `XROGA_DRIVE_R2_BUCKET` and the two `XROGA_DRIVE_R2_*_KEY*` secret references). A build that searches the web saves its evidence there first.

## Order (changes production; needs the owner's approval)

1. Build the image for `S` and note its digest `D`. Create the API revision with no traffic and `XROGA_GOOGLE_WORKER_IMAGE=...@D`.
2. Save the current state for rollback: `gcloud run jobs describe xroga-canonical-production --format=export`, the live revision name, and the current `allowed_source`.
3. Check that no execution of the Job is running.
4. Update the Job: image `D`, `XROGA_GOOGLE_WORKER_IMAGE=...@D`, label `xroga-source-sha=S`. Change nothing else.
5. Move the fence in one transaction:

```sql
BEGIN;
SELECT pg_advisory_xact_lock(hashtextextended('xroga-canonical-admission', 0));
UPDATE public.xroga_release_fence SET allowed_source = '<S>' WHERE singleton AND allowed_source = '<previous>';
COMMIT;
```

Confirm exactly one row changed.

6. Send all traffic to the new revision.
7. Verify: one build request answers with a stream instead of 503, and its Job execution succeeds.

Build requests are refused between steps 5 and 6, so run them together.

## Rollback

Reapply the saved Job description, set `allowed_source` back with the same transaction, and return traffic to the saved revision. Rolling back the API alone blocks builds again.

## When a build is refused

The API logs `[run-admission] durable enqueue refused` with a reason. `CANONICAL_ADMISSION_PAUSED_OR_WRONG_SOURCE` means step 5 was missed or the fence names another release.
