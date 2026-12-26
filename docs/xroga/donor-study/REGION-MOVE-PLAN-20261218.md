# Region move plan — API next to the database (plan only, nothing executed)

Problem: Supabase `xroga-ai` is in `ap-northeast-1` (Tokyo); `xroga-api`, `xroga-canonical-production` (job), `xroga-sandbox-worker` and `xroga-api-universal-staging` run in `us-east4`. See LATENCY-AUDIT-20261218.md.

## Inventory found (read-only gcloud, 2026-12-18)
- Cloud Run services: xroga-api, xroga-api-universal-staging, xroga-sandbox-worker (all us-east4). Job: xroga-canonical-production (us-east4).
- API is attached to VPC `xroga-verify-net`, subnet `xroga-api-private`, egress `private-ranges-only` (a `xroga-verify-subnet` also exists in us-central1). A Cloud Run serverless address 10.91.0.32 is reserved in us-east4.
- Reserved address `xroga-api-public-ip` 8.232.138.199, status IN_USE, no region (global): likely a fixed egress/ingress IP. Anything that allowlists it (providers, GitHub, Zurelay) must be re-checked before a move.
- KMS key ring `xroga-credential-vault` is in us-east4. Keys cannot change location, so after a move every credential decrypt would cross regions (or credentials must be re-encrypted under a new key ring: a security-sensitive migration).
- Zurelay resolves to 66.241.125.4 (Fly.io range); its region is not known and must be measured from Cloud Run, not from a laptop.

## Options
A. Run the API and job in `asia-northeast1`: removes ~0.15–0.2 s per database query. Costs: new subnet and connector, possibly new egress IP (allowlists), cross-region KMS calls, unknown distance to Zurelay (could add what it removes), staging/worker must move together, Cloud Run revisions and tags recreated. Reversible: old revisions stay in us-east4 until cut-over.
B. Move the database to `us-east-1`: Supabase cannot change region in place; needs a new project plus restore and cut-over. Highest risk (data migration, auth users, storage). Not recommended; destructive-DB rules apply.
C. Region-independent first (recommended order): cut sequential round trips per model call (lease, reservation, settlement, release: batch or run independent steps in parallel), remove the planner-first model call, stream web-research answers, then measure again. Optionally `minScale=1` (recurring cost, needs approval).

## Steps before any move (all read-only or free)
1. Measure Cloud Run→Supabase and Cloud Run→Zurelay round trips from inside the real service (add timing to existing logs; `[model-timing]` already records lease+reservation and provider header time).
2. List what depends on the fixed IP and the KMS key ring location.
3. Decide A only if, after C, database time is still the largest share.

## If A is approved
Create subnet in asia-northeast1; deploy a tagged no-traffic revision there; compare latency on a test tag with a signed-in chat; check KMS decrypt time; confirm provider allowlists; then shift the fence and traffic exactly as in the normal release recipe, keep the us-east4 revision as rollback. Cost: a second regional deployment during the overlap; new egress; no change to Supabase.
