# Custom API on by default: security re-check (2026-12-26)

Reviewer: the "Independent security review of Batch 2" session, which did not write this code. The owner approved updating the saved
records in that session on 2026-12-26. Code reading, offline probes and tests; not a staged, real-database or production proof, and no
separate human code review is claimed.

## Checked

- Commits 99fa43df6, 4e23bfdba, e0f907443, 7acd5fe88 and 655e31b7e. Three versions were sent back before this one.
- The database and byte-encoding calls in customApi.ts are unchanged; only their positions moved.
- The description search asks at most 22 addresses on the typed https host, sends no key, pins a public address at every step and
  follows at most 5 redirects, which may reach another public host. Files are limited to 1 MB and the search to 20 seconds.
  It uses the same boundedPublicGet call as a description link.
- YAML is read in a time-limited worker. The longest pause measured from found files was 124 ms, from a 9 MB pasted JSON 406 ms.
- A change asks unless every word of the operation is a known harmless one. Spending GETs, command words in the body or address and
  text outside A-Z in the operation ask. GET lists stay reads.
- Connecting is limited to 10 tries per person per 10 minutes (held in one server's memory).

## Limits

- Actions are judged by names and arguments. An API that hides a payment behind a harmless name can pass.
- Accepted: a path value with a digit is read as an id; body data such as type=trade on a plain task edit is not an action;
  body text in another script is data.
- Feature is on by default; XROGA_CUSTOM_API=off is the rollback.
