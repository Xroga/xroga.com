# Builder latency measurements, tip calculator, 2026-12-19/20

Source: Cloud Run `[task-trace]` lines for the live API (revisions f85eb47c to 6bfd7bcf), one trace id per build.
Prompt: "Build a small tip calculator web page with a bill amount, a tip percentage slider and the total shown."
Model route unchanged (Zurelay, deepseek-v4.1-flash-1214, effort none, reasoning tokens 0 in every call).

| Build | Model calls | Write step | First model byte (write) | Repairs | Model time total | Tokens in / out |
|---|---|---|---|---|---|---|
| da8d463b | 4 | 53.2 s | 21.4 s | 3 (23.7, 16.6, 34.8 s) | 128.4 s | 26,373 / 6,135 |
| 4068fb2d | 1 | 45.5 s | 16.3 s | 0 | 45.5 s | 6,241 / 3,568 |
| af04412e | 1 | 47.6 s | 17.4 s | 0 | 47.6 s | 6,241 / 3,480 |
| 9c7a08c8 | 2 | 50.7 s | 10.1 s | 1 (3.0 s) | 53.8 s | 13,432 / 4,574 |
| d36affb8 | 2 | 53.0 s | 15.8 s | 1 (18.2 s) | 71.2 s | 12,885 / 4,069 |

Page-side "Worked for": 51 s, 52 s, 1m 03s, 1m 18s for four of these builds (page time adds the browser checks).

Reading (n = 5, one prompt, one account: a range, not percentiles):
- Model time median 53.8 s, range 45.5 to 128.4 s.
- Provider time to first byte on the write call: 10.1 to 21.4 s (median 16.3 s). Workspace sends the first file 0.2 to 2.3 s after it.
- The write call is 45 to 53 s whatever the run: about 3.5k to 4.4k output tokens.
- Repairs are the variable part: 0 repairs 45 to 48 s, 1 repair 54 to 71 s, 3 repairs 128 s. Each repair call waits 13 to 22 s for its first byte (one 2.1 s outlier).
- No controlled before/after exists: the 3-repair build is the only slow one and it was not repeated on a reverted build.

Not measured: plan-step latency (no trace line), queue wait, preview/check time, frontend render time, other task types.
