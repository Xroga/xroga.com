# Security re-review of stale review records (2026-12-24)

Branch `claude/security-rereview-c15fae`, cut from `claude/elastic-ptolemy-912854` at `eaffccf2e`.

## Scope and method

Three CI checks were failing because reviewed files had changed after their review records were written:

- `node scripts/xroga/phase-two.mjs` (Phase 2 review decisions),
- `node scripts/security/audit-tenant-policies.mjs` (privileged caller reviews),
- `node scripts/security/audit-egress-callers.mjs --require-complete` (outgoing call reviews).

For each stale record I found the commit whose file content matched the recorded hash, read the diff from that commit to `HEAD` and checked it for tenant identity (INV-05), the approval boundary (INV-06), cost (INV-07), secrets (INV-08) and egress. I then updated the record in its existing style: new hash or ids, plus a `securityRereview20261224` entry that keeps the previous values and says which commits were read and what was checked. No check script was edited and no check was weakened. This is a code-level review by an assistant session. It is not a staged or production security acceptance, and it changes no `executionStatus` or acceptance state.

## Refused as written, then fixed: `backend/src/ai/quota.ts` (commit 82b34eb83)

**Finding.** 82b34eb83 made `recordUsage` run `increment_user_token_usage`, `merge_user_model_usage` and `insert_ai_usage_ledger` at the same time. On the first call of a new month, `increment_user_token_usage` is the write that resets spend, tokens, bonuses and rollover (migration 028). `merge_user_model_usage` also sets `quota_period_start` to the new month. If the merge landed first, the counter would treat the month as current, skip its reset and add the new spend to last month's total. A user could then be refused early, or billed against last month's usage (INV-07, accounting truth).

**Fix (fc1dc9c84).** The counter write runs first and on its own. The merge and ledger writes then run together. `backend/src/ai/quota.rolloverOrder.test.ts` holds the counter call open and asserts that nothing else is written until it answers. The test fails on the code from 82b34eb83 and passes with the fix. `quota.failure.test.ts` still passes. Owner binding and RPC targets are unchanged. The Phase 2 decision `B1-P2-346186bea635be22` and the quota caller records were re-bound only after this fix.

## Approved after reading the diff

| File | Commits read | What was checked |
|---|---|---|
| `backend/src/ai/providerBudget.ts` | 6ee13e4b9..HEAD (b762287ad, 315dcd476) | `chargedEstimate` settles the same owner-keyed reservation with the admitted user, capped at the reservation and marked `estimate:`, and falls back to release on error. The full-plan check reads the database error text. Reserve, release and receipt checks are unchanged. |
| `backend/src/security/serviceRoleGuard.ts` | 2a8558ee0..HEAD (2a7d1c700) | The `computer_device_agent` exception was checked against `routes/computer.ts` and `computerDeviceStore.ts`. Devices authenticate by key hash on an unrevoked row, and every later call is bound to that device. |
| `backend/src/services/integrations/oauthPkceStore.ts` | 85c7f3dfe..HEAD (272762ac9) | The plugin permission preference is returned only in the exact shape that is written. `autoApprovesCall` still asks before sending, publishing, deleting or paying, in every mode. |
| `backend/src/ai/pipeline.ts` | 4522048e6..HEAD | Removed the cross-chat history read (narrower data). Saved notes are read through the tenant context. Reasoning modes are fixed. Dispatch, reservation, settlement and worker admission are unchanged. |
| `backend/src/ai/phase1.ts` | e31326bdf..HEAD | Planned workflow steps must appear word for word in the user's message, and actions use forced confirmation. |
| `backend/src/routes/github.ts` | 6db97ab9a..HEAD (82b34eb83) | Parallel owner-filtered reads. Calls go only to api.github.com. |
| `backend/src/services/integrations/githubDeploy.ts` | 52f6f44f9..HEAD | History and branch reads run after `requireResourceOwner`, and the routes require sign-in. |
| `backend/src/ai/openaiCompat.ts` | de59dd003..HEAD | Fixed provider allowlist. A silence watchdog replaces the total timeout, and cost stays bounded by the reservation. Thinking is turned off. |
| `frontend/src/lib/api.ts` | ad71ecb6d..HEAD | Device fields are hints only. GitHub status uses one shared in-flight call. The destination is unchanged. |
| `frontend/src/components/browser/WorkspaceBrowserOperator.tsx` | de59dd003..HEAD | The pairing offer stays in the same window and is checked against its origin. The extension id must match, and the nonce is a UUID. |
| `frontend/src/app/(shell)/layout.tsx`, `(workspace)/layout.tsx`, `onboarding/page.tsx`, `middleware.ts` | 43ed343c2 / de59dd003..HEAD | Onboarding and phone-prompt redirects were removed (the onboarding record is retired, and the phone-prompt RPC no longer exists). `signInForPairing` uses a same-site next path. |
| `TerminalChatBar.tsx`, `formatAiMarkdown.ts` | de59dd003 / 4522048e6..HEAD | Text is rendered by React, and the chat confirmation UX changed. No new authority. |
| `backend/src/ai/answerPictures.ts` | 128726292..HEAD | Google Books pictures are filtered out. Same `boundedPublicGet`. |
| `frontend/src/lib/browserBuilder/modelSteps.ts` | c3b6b4f5d..HEAD | The server checks the effort value against an enum before reserving. One fixed signed-in path. |
| `backend/src/lib/deployVerify.ts` | — | The reviewed `boundedPublicGet` call moved into `deployVerifyTiming.get` with the same limits. Its id changed from `eae67182cbfc4c6f9091` to `fdd267e2bdbe455ca637`. |
| `backend/src/ai/sessionMemory.ts` records | b2a36d7b0 | The evidence marker moved from the removed `loadSessionHistory(opts.userId` to `saveSessionHistory(opts.userId`. |

The re-keyed caller ids were matched by enclosing function, kind, target and ordinal against the reviewed source. The same mapping was applied to the Phase 2 decision remappings and to `docs/xroga/security/phase-three-authority-delta.json`.

### New outgoing calls reviewed (none existed at the last review)

- `progressChannel.ts` `partialReporter` `send`: an in-process callback to the authenticated streaming request's own sink. No network call.
- `customApi.ts` transport `request` and `registerCustomApi` `boundedPublicGet`: checked against the code and `docs/xroga/evidence/custom-api/security-review-20261224.md`. The address is pinned and public, redirects stay on the same origin, the key is attached only by the adapter and its echoes are hidden. The spec fetch carries no key.
- `UpdateNotice.tsx` `fetch('/api/release')`: same origin. The route returns public build identity only.
- `saveBuild.ts` `inParts` `send` (two calls): this is the loopback helper callback that `store.ts` passes in. It only re-encodes appended text.

## Accepted with observations (follow-ups, not blockers for these records)

1. **`backend/src/routes/localBrowser.ts`** (de59dd003..HEAD):
   - A revalidation is reused for 1.5 s.
   - On a stall, a second reserved model call is raced. The losing call's hold is left for reconciliation.
   - The none-effort ceiling went from 3,000 to 10,000 micros, with `maxTokens` 48k.
   - Plugin query and request length caps were removed (be4b18b0a). `checkData` still fails closed on input it cannot classify.
   - The approval summary shows a model-written `request` with no length cap.

   Each of these is still bounded by reservation and approval, but they are worth a focused look.

   **Follow-up done (2026-12-25, branch `claude/localbrowser-limits-b043c2`).**
   - Search phrases and the action request are bounded at 4,000 characters. The extension sends at most 120 and 200, so no person meets the bound and the owner's no-limits decision of 2026-12-22 still holds.
   - The approval card summary is cut to 240 characters and always names the app.
   - The none-effort ceiling floor is back to 3,000 micros. `browserTurnCeiling` still raises it to each request's own reservation, so no turn is refused.
   - A client-sent `approved` field is refused by the strict schema.

   Left as they are: the 1.5 s revalidation reuse and the stall race. Both stay inside reservation and reconciliation.
2. **`composioClient.ts`**: a planner-written `searchIntent` phrase (at most 200 characters, filtered for emails, links, long digit runs, code characters and secrets) is now sent to Composio tool search. The recipient is the same as before. Execute timeout is 120 s.
3. **`frontend/src/lib/computer/store.ts`**: computer jobs carry an `approved` flag set by the client. It is set only for text the person typed in their own terminal, and the helper on their device enforces the mode. The server should keep treating it as untrusted.
4. **38 new privileged-caller candidates are listed but not yet reviewed.** They come from code added since the last review, not from the stale records:
   - `browserBuilderStep.ts` 2
   - `computerDeviceStore.ts` 2
   - `userMemoryStore.ts` 6
   - `routes/computer.ts` 2
   - `routes/userMemory.ts` 10
   - `routes/workLeases.ts` 6
   - `customApi.ts` 10 (tenant candidates)
   - `frontend/.../browserBuilder/guards.ts` 1
   - `theme.ts` 1
   - `supabase/googleIdentity.ts` 1

   They show as REVIEW_REQUIRED in `privileged-callers.json`. The tenant audit does not fail on them, but each needs its own review record.

## Results

- `phase-two.mjs`: `PASS_FINITE_PHASE_2_REGISTER`.
- `audit-tenant-policies.mjs`: `PASS_AUDIT_INTEGRITY_NOT_TENANT_SECURITY_ACCEPTANCE` (release gate still `BLOCKED_CRITERION_EVIDENCE`, as before).
- `audit-egress-callers.mjs --require-complete`: 176 total, 176 reviewed, 0 pending, 0 unresolved high-risk bypasses.

## Status of the follow-ups on the release line (2026-12-25)

- Composio search now sends only fixed action words (3b467dea6).
- The privileged database callers that had no review were reviewed in 9234d6092 (45 in that pass).
- localBrowser limits: see item 1 above.
- The computer-job `approved` flag is still an observation: the helper on the person's device enforces the mode.
