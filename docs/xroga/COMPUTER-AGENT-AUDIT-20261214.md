# Computer agent: why tasks fail to complete (first pass, 2026-12-14)

Objective (founder): connect once, type a prompt, the task is finished and verified. Guards are support, not the product.

## Seen in evidence
| Failure | Origin | State |
|---|---|---|
| A question became repairs | instructions to the model | fixed in code; live model not tried |
| Model asked every 30 s about a running command | task loop | fixed; proved on the real Windows helper |
| Health check did not list waiting driver updates | PC Doctor | fixed; run on the founder's PC |
| 27 of 43 model steps returned 504 at about 76 s on 2026-12-11 | server model call | none logged on 12-12 or 12-13; cause not traced |

## Limits of the design, read in code, not yet fixed
1. The Windows helper answers one request at a time (`windows.ps1`, the accept loop). A `wait`, `run` or `output`
   holds it for up to 25 s, so Stop and other conversations queue behind it.
2. The task loop lives in the browser tab (`agent.ts`, `turns` in memory). Closing or reloading the tab ends the task;
   only a short checkpoint survives.
3. Commands belong to the helper window: closing it loses them.
4. No automated run sends real prompts to the live model and checks the computer afterwards. Until one does, "any
   prompt completes" is not measured, and fixes come only after a user meets the failure.

## Order of work
4 first (it finds the rest), then 1, then 2.
