# Custom API and app actions: security re-check (2026-12-25)

Reviewer: the "Independent security review of Batch 2" session, which did not write `customApi.ts` or `composioClient.ts`.
The owner approved updating the saved records in that session on 2026-12-25. Code reading, offline probes and tests; not a staged,
real-database or production proof, and no separate human code review is claimed.

## Checked

- Commits 8f4e31d61, 3b467dea6, 53d57fbec, 95bcb92a5 and 5649f7cdc were read in full. The reviewed network, database and byte-encoding
  calls did not change between 572d30d83 and 5649f7cdc.
- Withdrawals, deposits, top-ups and fundings through a custom API are not offered. Refund, amount and currency fields always ask.
- An API without a description never makes a change without asking.
- An API description has a limit on work and stored size.
- The OAuth token request has its own outgoing-request receipt.
- App search sends only words from a fixed list. "Doing it again" actions such as GITHUB_REREQUEST_CHECK_SUITE are writes.
- Tests: 873 of 873 related tests and the backend type check passed with 95bcb92a5, 8364e5881 and 4ace3a23a combined. With 5649f7cdc
  added, the focused tests (39 of 39) and the probes passed.

## Limits

- The money check is a word list. A payment with an unusual name can be missed, so `XROGA_CUSTOM_API` stays off until the owner decides.
- Earlier versions of these records were accepted before the money gaps were closed; this re-check replaces that acceptance.
