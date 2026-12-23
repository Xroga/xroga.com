# Workspace audit: double usage, silent stops, waits and loops (2026-12-23)

Scope: chat, planner, builder steps, computer steps and parallel parts, plus the credit ledger behind them. Sources: production
ledger rows, Cloud Run logs of the last 1 to 5 days, and the code at `97186e89a`. No live test prompt was sent.

## What was using credit for nothing

| # | Cause | Evidence | Change |
|---|---|---|---|
| 1 | A Stop, or a first-word timeout, replaced the provider's error in `runBuilderAttempt`. The usage record attached to it was lost, so the ledger held the price of the longest possible answer (about $0.057) for the rest of the cycle. | 10 `unknown` rows held for 44 to 238 s calls, 11 `first_token_timeout` log lines | The record goes along with the new error; what was sent and received is charged |
| 2 | A call stopped before its bytes left was held at the same maximum. | 2 `cancelled` rows ending after 0.3 s, latest 2026-12-23 10:21 | Given back whole (`not_sent`) |
| 3 | When a request is silent, Xroga sends an identical second one. The person paid for both. | 20 `estimate:` rows beside an answered twin on 12-22 and 12-23, about $0.022 | The losing copy is given back (`superseded`). A Stop with both out charges one |
| 4 | With a computer connected, every message also starts a first computer step (about 16,600 input tokens). Chat messages drop it unread, and it was charged. | `[computer-step]` sizes and the page code; the number of such messages was not measured | A first step the page drops is given back |
| 5 | A finished call whose settlement write failed was held at the maximum although its usage was known. | Found by reading the code; no live row was tied to it | The write is repeated once on a dropped connection or a 5xx |

Rows given back keep `not_sent` or `superseded` in `error_category`, so what Xroga itself carries can be counted.

## Left as it is

- **Replies our own transport check refuses after sending** (a redirect, another model, no receipt) still hold the maximum. Two
  security tests require it, because nothing proves the cost. 14 full-size rows, about $0.82, latest 2026-12-23 01:54. Owner decision.
- **Errors the provider answers with a 5xx** also hold the maximum; a test requires that they settle nothing. 25 rows, all on
  2026-12-20, about $0.59. Owner decision.
- **Holds already on accounts** are not touched. About $2.94 was pending in the 7-day view. Owner decision.
- A reply that finished without a usage receipt stays held, for the same reason.
- The largest old group (79 rows at 32,000 output tokens, about $0.92) is the browser extension's. Its cancelled calls have been given
  back since 2026-12-22, and no new row of it has been held since.

## Loops and silent stops

- Build loop: every look-up and repair loop ends on repeated state, not on a count of steps. A step is asked at most three times.
- An ordinary answer that fails is asked again at most twice by the page.
- The planner runs only when the first call failed or a repository is open.
- The fixed web-search caps in `reserve_xroga_deepseek_web` are not called anywhere in the server code, so they stop nobody.

## Speed

- Ordinary answers since 2026-12-22 22:00 UTC: first words after 4.3 to 6.8 s in 9 of 10 samples, one at 12.8 s. Xroga's own work
  before the model call is 0.3 to 1.0 s; the rest is the provider.
- Answers with a web search took a median of 35 s over 4 days (18 samples), of which searching was about 5.5 s and the rest mostly the model.
- The balance is now read while pictures and links are added to a finished answer, not before them (`pipeline.ts`). Expected saving
  about 0.1 to 0.2 s; not measured live.

## Checks

Type check clean. All 812 backend test files were run. After one of the planned changes was taken back (it settled provider 5xx
errors, which a test forbids), the 128 tests of the billing files passed. Every other failing test also fails on the version that
was live before (`86bcab592`), run side by side; those failures are not from this change and are still open.

## Release

API `e4876610a` (this change merged with the computer agent's `0218f803e`) took all traffic on 2026-12-23 at about 11:41 UTC. Health,
the voice route, the script hash and the minute scheduler were checked. No model call had been made on it when this was written, so
the give-backs are proven by tests and not yet by a live ledger row. Rollback: `xroga-api-build-0218f803` with fence
`0218f803e3f8d0db42c9f8c3291c6839e0c5089a`.
