# Computer Agent: what exists, what was unblocked, what was proved (2026-12-22)

Branch `claude/computer-agent-unblock-1f8913` (base `claude/workspace-batch4-20261215`, live code `3625bca60`). Nothing here is released.

## 1. What exists (read in code, not guessed)

- **Loop** (`frontend/src/lib/computer/agent.ts` `runTask`): the browser tab runs the task; the server (`POST /api/computer/step`, `backend/src/ai/computerStep.ts`) only asks the model for the next step. The helper on the person's PC (`frontend/public/connect/windows.ps1`, `unix.py`) runs the tool and enforces the permission mode (Ask, Approve for me, Full access).
- **Tools** (50): files, run/output/kill/input, windows, screen/click/type/keys/mouse/table, see/look/ocr, record, zip, document, wait, share/transfer/computers, `build`, `app`, `browser`, `save_build`, `selfcheck`, `registry`, `undo`.
- **Playbooks** (`computerSkills.ts`, 69): found by BM25 over the request, or asked for by id by the model. They never gate anything. Blender, video and media, image and design tools, install software, database, office documents are among them.
- **Resume**: `checkpoint.ts` keeps the finished steps per account and chat in browser storage; `TerminalChatContext.tsx` sends "Continue where you stopped" by itself when a task was cut off while running. Commands started on the PC keep running when the page closes (helper-owned jobs).
- **Donor repos**: see `COMPUTER-AGENT-20261213.md` (34 repositories in its coverage ledger; built versus only read is in its tables). The 2026-12-18 `RESTRICTION-AUDIT` already lifted the output, history and step caps.

## 2. Blockers found and what was done

| Blocker | Where | Change |
| --- | --- | --- |
| A counter ended the task: 16 steps in a row that found nothing new threw "going round in circles" | `agent.ts` (`STUCK_END`) | No count ends a task now. The warnings get firmer (6, 10, then 16: "do not take another step of the same kind, use a way you have not tried, or finish as blocked"). The model, Stop or the plan balance end it. Test changed to run 30 stale steps. |
| Resume forgot that a builder, app or browser job was already done, so a resumed task could build or send twice | `agent.ts` (`receiptsFrom`) | Receipts are rebuilt from the finished steps of the saved task. Failed steps and steps whose arguments were shortened are left out. |
| Resume gave the model no way to find the command that was still running | resume note in `runTask` | The note now says: commands keep running unless the PC restarted; ask `output` with no id to list them and follow the one you were waiting for. |
| No identity for a task across an interruption | `checkpoint.ts`, `store.ts` | `SavedTask.runId` (random UUID) lives through pause, reload and "continue"; it is also the lease name (`computer-<runId>`). |
| After 300 steps the oldest steps vanished from the model's view | `trimHistory` | They become one ledger line each (tool, place, ok or failed), carried through every later trim and save. |
| Playbooks said "if it is missing, say so and offer the winget install" and "after two attempts stop and report" | `computerSkills.ts` | Blender, ffmpeg, ImageMagick and the install playbook now install the missing tool (winget, portable zip, brew, apt) and carry on; the permission prompt is the person's consent. Two failed attempts mean change the way, and blocked only when every reachable way is tried. |

Tests: `agent.test.ts`, `resume.test.ts` (153 computer tests pass; `pcdoctor.test.ts` passes from the repository root only, as the hand-over says), `computerStep.test.ts` (43), backend `tsc` clean, `next lint` clean on the touched files.

### Seen and deliberately not changed (the owner decides)
- **Approvals in "Approve for me"**: `click`, `type`, `keys`, `mouse`, `open`, `see`, `ocr`, `look`, `registry`, `clipboard`, `window`, `delete` and every `run` that is not a one-word read always ask, in both helpers. `autostart.test.ts` pins this on purpose. A long task that drives a program's window (Blender GUI, a design tool) therefore needs Full access or one Allow per action. A change such as "one Allow per window per task" would fix it but loosens a protection, so it needs the owner's yes. File writes, edits, copies and moves do not ask in this mode.
- Polling: a running command is followed locally at 1 s for ten seconds, then 5 s, with no model calls; the model is asked again at 60 s, 120 s, up to 10 min windows. Works (below); a blocking wait in the helper would need a threaded helper.

## 3. Proof runs (this PC, Windows 11, helper `windows.ps1` from this branch started with a test key on 127.0.0.1:47820, mode "Approve for me")

**What is real and what is not.** The real `runTask` loop, the real checkpoint store (file-backed, so a killed process is a closed page), the real helper and the real programs ran. The model was **a script written by Claude** that reads the history and returns the next step (no model key on this PC): it measures the loop, helper, tools and resume, not DeepSeek's choices. Every first helper call returned `needsApproval` and was re-sent as approved by the harness, so the approval path ran too. Full log: shared notes folder `computer-agent-proof-20261222/evidence.jsonl` (268 helper calls), with the harness, outputs and result files.

| Task | Result | Time | Evidence |
| --- | --- | --- | --- |
| Video edit with ffmpeg (12 s test video, cut 6 s from the middle, 640x360, brighter, fades) | Pass | 42.7 s, 4 steps | ffprobe: h264 640x360 + aac, duration 6.000000 |
| Blender render (box, ball, floor, lights, camera; headless Cycles; Blender is installed but not on PATH, found in Program Files) | Pass | 34.2 s, 4 steps | 640x360 PNG, 321 KB, picture checked by eye; `.blend` saved |
| Install a missing tool, then use it (`jq` through winget, user scope, no administrator) | Pass | in the 121 s run below | `jq MISSING`, then `jq-1.8.2`, then the JSON total 59.75 |
| Office and PDF: Word report (python-docx installed by pip for the user), read back with the helper `document` tool; PDF made with reportlab and read back with pypdf | Pass | same run | docx text and table cells read back; PDF text "Price report, Box 12.5, ... Total 59.75" |
| Image edit (Pillow: crop, grade, 1080x1350 poster from the render) | Pass | same run | ffprobe 1080x1350, 793 KB |
| Interrupted then resumed (90 s 1080p slow-preset encode; the harness process was killed 27 s in; a new process resumed) | Pass | 27 s + 133 s | Same run id `953abe82`; 2 saved steps restored; the resumed task listed the commands, followed job 20 (the same ffmpeg), the encode was **not started again**; ffprobe 1920x1080 |

Total for the install, Office, PDF and image task: 121.2 s, 10 steps (one extra waiting step for the winget install).

A first Blender run showed a wrong "complete": that was the script marking a still-running command as done, not the agent; the script was fixed and the run repeated. It is recorded here because "still running" results are exactly what a real model must follow with `output`, which the loop's own note tells it to do.

### Not proved (so not claimed)
- The live DeepSeek V4.1 Flash 1214 on any of these prompts, and the real web page UI (Allow card, progress view, chat). Needs a signed-in run after a release.
- Mac and Linux helpers; Blender GUI, design-tool and Office-application driving through windows (only files, commands and Python were used); Godot, Vite and ImageMagick real runs (the ImageMagick path was replaced by Pillow because the winget package may need administrator rights and would put a UAC window on the owner's screen).
- Resume across browsers or devices (the saved task lives in this browser's storage; durable server-side runs are an INV-09 gap); two tasks in one chat overwrite one saved-task slot.
- A helper restart in the middle of a job (the job is lost with the helper; the loop waits for the computer and tells the model it may or may not have happened, tested by unit test only).
- USB stick install on the second laptop (open since 12-17).

## 4. Left on the PC and cleaned up
`jq` (winget, user) was uninstalled again (winget keeps its PATH entry and says so); `python-docx` and `pypdf` (pip, user) were uninstalled; the test helper process was stopped and its own temp folder (`xroga-connect-462c...`, created 15:19, job files 1 to 21, checked before removal) was deleted; the test media in the scratchpad were deleted. The evidence copy (log, harness, outputs, result files, 1.8 MB) is in the shared notes folder `computer-agent-proof-20261222`. About 90 older `xroga-connect-*` folders in the user's TEMP are not from this session and were left alone for review. Free space on C: was 58.9 GB before and 57.5 GB after, a drop of 1.4 GB (over the 512 MiB reporting line); my own files were about 6 MB of test media, so the drop is from something else running on the PC and was not traced.

## 5. Next steps
1. Founder yes to release: web release (frontend changes) and API release (playbooks). Run `git log HEAD..claude/computer-release2-20261213` first, merge what it prints, retest.
2. Signed-in run on the live page with the real model for the same six tasks; record timings.
3. Owner decision on per-window approval for GUI actions in "Approve for me".
4. Durable run record on the server (resume from another device) if the owner wants it; today it is browser-local.
5. ImageMagick, Godot and Vite runs; a Mac run.

## Step errors of 2026-12-21, 18:35-19:04 UTC (24)

- 500, 15 times: the model's host refused the call (`invalid_request`). Two were logged as `content_policy_violation`; the reason for the other 13 was not logged. The same input was refused 5, 3 and 6 times and then accepted. Not fixed: the browser asks again until it is accepted. From now on `[computer-step-failed]` records status and code.
- 502, 8 times: the reply had no text (5 native tool calls, 3 thinking only). The correction in the route was skipped because an empty reply arrives as an error. Fixed in `takeComputerStep`, with unit tests; not yet seen against the live model.
- 504, once: the model was silent for 75 s and the stall guard stopped it.
