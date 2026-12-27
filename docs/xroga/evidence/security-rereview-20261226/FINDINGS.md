# Security re-review of stale review records (2026-12-26)

Branch `claude/extension-release-20261217` (PR 1103), at the founder's request.

## Scope and method

The database-caller check and the outgoing-call check failed because reviewed source had changed after the review records were written. For each stale record the change behind it was read and checked for tenant identity (INV-05), the approval boundary (INV-06), cost (INV-07), secrets (INV-08) and egress. New calls were read in their surrounding code. Records keep their previous values in a `securityRereview20261226` field, and records whose call no longer exists are kept under `retiredSourceReviews` / `retiredReviews`. No check script was changed.

**This is a code-reading review by an AI assistant (Claude).** It is not a human review, not a structured security certificate, and not a staged or production security acceptance. It changes no `executionStatus` or acceptance state. A passing register check means each call has a recorded judgement bound to the current source; it does not prove the code is safe.

Limits: large diffs were read for the security questions above, not for general correctness. In changed security tests used as evidence I read the removed lines, not every added line. Nothing was exercised against a live system.

| Register | Re-reviewed | New | Retired |
|---|---|---|---|
| `caller-reviews.json` | 89 records | 42 calls placed in them, plus 3 records | 2 |
| `egress-caller-reviews.json` | 41 records | 42 | 10 |

## Refused as written, then fixed: background connected-app read

**Finding.** `routes/localBrowser.ts` `plugin-read-async` did not look at the owner's setting for the single tool. A tool set to **Block** or **Always ask** still ran in the background, although the synchronous read refused it (INV-06).

**Fix.** The route now refuses a blocked tool with 403, and the background read reads the per-tool setting at dispatch time and cancels instead of running when it does not allow it. A test in `localBrowserAsyncReads.test.ts` failed before the change (202 instead of 403) and passes after it.

## Open concerns (recorded, not changed: these are product decisions)

1. **Full access (`no_ask`) asks only about money and keys.** Sending, deleting and publishing run without a card, including when the step was suggested by text returned from a connected app or a web page. Prompt injection through that text is the risk (INV-06). Owner decision of 2026-12-24.
2. **A charge is given back when the client disconnects before receiving the first computer step.** Repeating this makes the platform pay provider cost each time (INV-07). Cancelled and timed-out model calls also release their hold (owner decision).
3. **The cap on active memory notes per person was removed**, and database-backed provider pacing was removed (only an in-process cooldown remains).
4. **The automation webhook accepts a 4 MB body before the signature is verified** (was 64 KB). The signature is still verified.
5. Project logs given to the model may contain end users' data. Published skill text can enter a prompt as outside content.
6. The GitHub job-log reader accepts any `*.blob.core.windows.net` host; no token is sent there.
7. `custom-mcp-directory/access` reads a caller-supplied public address through the bounded public reader without a separate egress decision receipt.

## Per-file notes (database callers)

| File | What was checked |
|---|---|
| `ai/attachments.ts` | Zip reading is now bounded to 60 MB of inflated data; the changed and new matches are Buffer byte conversions of the uploaded file. No new storage or identity access. |
| `ai/parallelApproval.ts` | Read for identity, spend and egress; the reviewed calls keep their receivers. New public reads go through boundedPublicGet and are covered by the outgoing-call register. |
| `ai/pipeline.ts` | A failed or empty web search no longer refuses the answer (the model is told nothing live was read), history sent to research grew, identical requests may be raced with each one reserved, and published skill text can enter the prompt as outside content. The reviewed matches are in-memory conversions. |
| `ai/providerBudget.ts` | Settlement writes the same owner-bound RPC once more after a 5xx or dropped connection; the settled row is checked field by field as before. Cancelled or timed-out calls now release their hold (owner decision): the platform, not the person, carries that provider cost. |
| `ai/quota.ts` | Owner binding and RPC targets unchanged; the rollover-ordering fix from the 2026-12-24 review is still in place. |
| `ai/sessionMemory.ts` | History kept per person grew from 12 to 400 entries. Reads and writes stay keyed by the server identity; larger history costs more model input. |
| `ai/softwareAgent/softwareAgentCheckpoint.ts` | Read for identity and stored content; no authority change found. |
| `builder/hosting/authority.ts` | Read for authority; reviewed calls keep owner scope and approval checks. |
| `builder/hosting/restPort.ts` | Read for authority and egress; reviewed calls keep owner scope. |
| `builder/providerTransports.ts` | Four more fixed catalog queries are allowed (REPORT_QUERIES). They are constant SELECT statements over catalog, migration history and bucket names; request text cannot alter them. |
| `routes/billingWebhook.ts` | A late membership event is skipped when a newer one for the same membership already completed. The new read is on webhook_deliveries, after the signature check, filtered by provider and membership id. |
| `routes/existingSource.ts` | Read for identity and file scope; no authority change found. |
| `routes/github.ts` | The file cap rose from 40 to 300 under the same approval. |
| `routes/phase1.ts` | Runs continue in the background; cancel and running state stay keyed by the server identity. The reply is stored for the signed-in person only (persistChatReply filters on user_id). |
| `routes/terminalSessions.ts` | The new read of stored messages filters on user_id and id, so a finished reply is not replaced by an empty browser copy. |
| `security/egress/dataClassification.ts` | Placeholder false positives were loosened and an unmistakable-secret pattern was added that always wins. |
| `security/serviceRoleGuard.ts` | Two server-only global exceptions were added (chat_turn_sweep, stale_provider_hold_recovery). Neither takes a caller value. |
| `services/BillingService.ts` | hasRenewingPlan reads memberships by user_id. syncMembership now inserts without overwriting, then updates only the row matching id, owner and last read time, and fails closed on a different owner. |
| `services/integrations/businessActionConfirmations.ts` | The stored preview limit rose from 24 000 to 400 000 characters. |
| `services/integrations/composioControl.ts` | Read for account binding and approval; no authority change found in the reviewed calls. |
| `services/integrations/githubDeploy.ts` | Snapshot reads run after the existing ownership check; the new match is an Array.from worker pool. |
| `services/integrations/githubSourceRead.ts` | The allowed job-log storage hosts include any *.blob.core.windows.net. The address comes from GitHub and no token is sent to it. |
| `services/integrations/oauthPkceStore.ts` | A rejected stored policy is now a named error; the permission reader falls back to always_ask. |
| `services/integrations/supabaseAuth.ts` | Concurrent token refreshes share one request, keyed by user id and refresh token. |
| `services/integrations/supabaseProvision.ts` | Read for identity and approval. Observation: project logs may contain end users’ data and are now given to the model. |
| `storage/storageService.ts` | Read for owner scope of object keys; no authority change found. |
| `synthesis/delivery/projectDeliveryService.ts` | managedFallback is off; no authority change. |
| `components/layout/SidebarProjectHistory.tsx` | Client display code under the signed-in person’s own row policies. |
| `components/terminal/TerminalChatBar.tsx` | Client only; no new authority. |
| `lib/formatAiMarkdown.tsx` | Rendering only; text stays escaped by React. |
| `routes/voiceFree.ts` | Read for identity and spend; no authority change. |
| `routes/localBrowser.ts` | Count limits on tool calls, results and active runs were removed (the 8 MB request bound and the cost ceiling remain). The new routes are owner-scoped with device revalidation. This review found that the background connected-app read ignored the per-tool "Block" and "Always ask" settings; it was fixed with a test before this record was written. Minor: a "satisfied" finish rests on the browser’s own claim and is limited to opening goals. |
| `components/browser/WorkspaceBrowserOperator.tsx` | Client only; pairing stays origin-checked. |
| `ai/browserBuilderStep.ts` | Secret files and content stay excluded from look-ups and moves use safePath. All reviewed matches are text conversions. |
| `services/integrations/customApi.ts` | Many new sign-in styles; credentials stay sealed in the vault, addresses stay public and pinned, redirects same-origin, secrets scrubbed, money operations not offered. A call is sent once more after a 401. The buffer matches are request encodings. |
| `lib/browserBuilder/guards.ts` | Client-side text checks; the matches are string conversions. |
| `routes/computer.ts` | History routes and the GitHub hand-over use the verified tenant and filter on user_id. Observation: a client that disconnects before the first step is received gets its charge given back, so repeating that makes the platform pay provider cost. |
| `routes/userMemory.ts` | Observation: the cap on active memory notes per person was removed. |
| `ai/providerPacing.ts` | Database pacing was removed; only an in-process cooldown remains, so there is no cross-instance pacing. Ledger reservations still bound spend. |
| `ai/tenantModelDispatch.ts` | Checks run in parallel but all must pass before reserve or send. A superseded or unsent attempt is given back; superseded status is held server-side and cannot be set by a client. |
| `routes/localBrowserPlugins.ts` | Read for identity and permission; no authority change found. |
| `routes/nativeOpenUiEvaluation.ts` | Read for authority; no change to who may call it. |
| `services/integrations/businessAutomations.ts` | Automations and task triggers stay scoped by user id. |
| `services/integrations/businessWorkflowRuns.ts` | Observation: under Full access (no_ask) a workflow step runs without a confirmation card unless it concerns money or keys; externally triggered runs are still shown. This is the owner’s decision of 2026-12-24. |
| `app/(workspace)/workspace/page.tsx` | The community role RPC call was removed from the page. |
| `lib/sidebarOrganization.ts` | The new read filters on user_id and id before saving, so a finished reply is kept. |
| `ai/answerPictures.ts` | Read for egress; public reads stay on boundedPublicGet. |
| `ai/responsePresentation.ts` | Presentation only; no authority change. |
| `routes/businessAutomationWebhook.ts` | Observation: the raw body limit before signature verification rose from 64 KB to 4 MB; the signature is still verified. |
| `lib/computer/store.ts` | Client state only; the default permission is ask. |
| `lib/video/engine.ts` | Client video code; no authority change. |
| `lib/video/evidence.ts` | Client video code; no authority change. |
| `lib/video/session.ts` | Client video code; no authority change. |

## Outgoing calls

Each record names its own evidence line, trust and tenant authority. Changes read for existing records: model transport (same provider allow-list, redirects refused, Stop ends calls, retry only on 429), publishing transport (same origin and path allow-list, one added release search limited to Xroga's own random mark), Whop readback (fixed origin, mismatched owner refused), database fetch (same origin check, kept connections), connected-app client (approval still precedes file upload and dispatch), builder step transport and computer task transport (same signed-in Xroga paths).

## Credential use inventory

Three files newly read a stored credential. `ai/databaseLook.ts` uses the signed-in person’s own Supabase token, looked up by their server identity, for project reads, and hides file content that looks like a secret. `routes/computer.ts` only asks whether GitHub is connected. `services/integrations/githubChecks.ts` uses the person’s own GitHub token through the repository-scoped reader.

## After merging main (21 commits, 2026-12-26)

An AI read the changes behind each record that went stale; this is not a human review or certification.

- Computer skill route: a new `web:` look-up runs Xroga's existing public search under the signed-in person's own plan, and its text is stripped of hidden text and credential lines. The model chooses the query, so words from a task can reach the search provider.
- Model stream: a guard ends a reply that only repeats itself. No destination or credential change.
- Video footage (new, browser side): searches Wikipedia/Wikimedia Commons with the search words and downloads only from `upload.wikimedia.org`. The outgoing-call scanner does not list these injected fetches.
- Builder steps, computer history trimming, sidebar save, video session: no change to database or outgoing calls.
- No security problem was found in what was read. Only the changes behind stale records and the new look-up were read, not all 21 commits.
