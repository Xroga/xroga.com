# Stale record recheck, 2026-12-27

Source review against commit `41202df85` (main at `9d20825bc` plus game work), in two rounds: `e96ec7af8`, then the changes after it. This is a static source review with the repository's own checks.
No database, live provider or deployment proof was run, and no earlier acceptance scope is widened.

## Reviewed

- Database callers (5 stale): `browserBuilderStep.ts`, `customApi.ts` (2 records), `userMemoryStore.ts`, `routes/userMemory.ts`.
  The calls themselves are unchanged; the memory reads also select the `source` column, still filtered by owner.
- Outgoing requests (16 stale): custom API, its browser sign-in and route, the generated app kit, game actors and the
  on-device model loader. No new destination that carries user secrets.
- Outgoing requests (7 new): the generated app's own Supabase channel, a picture read in the built app, two scanner
  matches that make no request or process (`effects.js`, `shooter.js`), and a checksummed model file download.
- Phase 2 register: `runBuildPipeline` is unchanged. Calls that only moved are repointed. Terminal session calls moved one
  line; the added message read is owner-filtered and is not covered by the earlier mapping.
- Command 010 proof: the covered blocks are identical at their new positions (checked by its own test).

## Second round (`e96ec7af8` to `41202df85`)

- Database callers (11 stale): the calls are unchanged. Saved prompts and session messages are longer; habit learning no
  longer writes to the database (it stays on the person's device).
- Outgoing requests (19 stale, 1 new): the new one sends a picture of the running game to the builder step route for a look-over.
- `runBuildPipeline`: the recent-conversation note keeps 6,000 characters per message instead of 500.

## Found in the second round, fixed in `e2c81b2d3`

The download is now counted as it arrives and unpacked off the main thread, and more credential file names are left out of
the builder handover. One lookup may still ask for several repositories at once. The two points as first found:

- `backend/src/ai/wholeRepo.ts`: the 60 MB download limit is checked against `content-length` and after the whole body has
  been buffered. An archive sent without that header is held in memory in full, bounded only by the 90 s timeout.
  Unpacking (up to 250 MB) also runs on the main thread, and one lookup may ask for several repositories at once. A signed-in
  person can reach this by asking for a very large repository. This request is not one the outgoing-request scanner detects.

## Notes, not blockers

- The computer agent's build tool sends files the model names to the builder. Only `.env`, `.pem` and `.key` files were
  left out at `41202df85`; the fix adds the common credential file names (a name not on the list is still sent).
- The new game code was checked for outgoing requests and unsafe evaluation, not read line by line.

- The custom API feature is on unless `XROGA_CUSTOM_API=off`. The code cites an owner decision of 2026-12-25; this review
  did not verify that decision.
- The custom API connect limit (10 in 10 minutes) is held in process memory, so it counts per server instance.
- The generated app's typing and pointer broadcasts use channels that are not access restricted: anyone who knows the room
  name can listen or send. Stored chat messages are protected by row level security.

## Not covered

- `npm run verify:baseline` (the later step of the Unit tests workflow) was not run.
- `scripts/security/audit-credential-usage.mjs` fails on its own inventory drift; it is not part of the Unit tests workflow.
