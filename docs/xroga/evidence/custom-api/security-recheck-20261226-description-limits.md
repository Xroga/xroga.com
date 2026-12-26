# Custom API: security record recheck for 180a81490 (2026-12-26)

Reviewed by the Batch 2 review session, not the author of the changes. Records were updated with the owner's approval
("Yes, update them"). No separate human code review is claimed, and this is not a structured security certificate.

## Checked
- The changes from 682401891 to 180a81490 leave the network transport, the description fetch and the database queries as they were.
- Server-freeze probes: a 16 KB brace-filled description paused the server under 100 ms; oversized GraphQL answers are refused.
- Reused description readers: 60 concurrent reads, no wrong or crossed answers.
- Type check clean. Custom API, mailbox and own-tools tests pass; one failed only at 100% CPU and passed alone at 48%.
- Every custom_api_connections query filters by the verified owner.

## Updated
Two outgoing-request records (8573c2991b77b670dedc, 876f159c0707d1500d34) and the two database-call records for customApi.ts.

## Not covered, still open
- customApi.ts and customApiBrowserSignIn.ts have other outgoing calls and byte encodings with no record. They were on main before this branch.
- main already has stale records for many other files, so the tenant and egress audits fail there; this change does not alter that,
  and the generated egress-callers.json and privileged-callers.json cannot be regenerated until those are re-reviewed.
- Description readers: add a permanent error listener, drop an idle reader before its timer ends it, warm two readers.
- Frontend, live services and a real database were not checked. The description-reading queue is shared by all users.
