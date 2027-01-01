Retention rules for project-c40d4821-e647-4fa2-92d. **Not applied.** Applying them deletes data for good.

Before applying: confirm the serving image and the rollback image are among the newest 20 (or tag them and add a Keep rule).
Older tagged revisions whose image is deleted can no longer start.

    gcloud storage buckets update gs://project-c40d4821-e647-4fa2-92d_cloudbuild --lifecycle-file=infra/google/retention/cloudbuild-bucket-lifecycle.json
    gcloud artifacts repositories set-cleanup-policies cloud-run-source-deploy --location=us-east4 --policy=infra/google/retention/artifact-registry-cleanup.json --dry-run

The recovery bucket xroga-p3-prod-recovery-574998934848 gets no rule.
