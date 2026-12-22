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
- 502, 8 times: the reply had no text (5 native tool calls, 3 thinking only). The correction in the route was skipped because an empty reply arrives as an error. `takeComputerStep` (d95b8b148) now asks for the correction, but that call was refused by the ledger; see the next section.
- 504, once: the model was silent for 75 s and the stall guard stopped it.

## Live runs of 2026-12-22 (signed in, live DeepSeek V4.1 Flash 1214, this Windows PC)

- Live: API `d95b8b148`, web `5029a8e86`. The signed-in page's bundle holds the new loop text and not the old "going round in circles" text.
- Video task, mode "Ask for approval": completed in 7 min 3 s including the waits for Allow. Checked separately: `final.mp4` 6.000000 s, 640x360, H.264 and AAC, 340,735 bytes; frames 0 and 179 are black and frame 90 is full, so both fades are there. One of its steps stalled for 75 s and was asked again.
- Calculator task: FAILED on the live helper and was stopped. A Store app was counted as three windows with one title.

Found by these runs. All are fixed on the branch after `d95b8b148`; none is live:
1. The correction call used `<attempt>:retry` as its ledger key. The column is a UUID, so the database refused every correction, ever since it was added. Seen live at 11:41 UTC: 503 `PAID_PROVIDER_CAPACITY_UNAVAILABLE`. The earlier statement that the 502 case was fixed was wrong. Now `stepCallKey`.
2. A silent model call waited the full 75 s. 11% of 697 calls (12-20 to 12-22) took over 25 s to send headers. Now a second identical request goes out after 25 s and the first to write is used.
3. A stopped stream ends quietly in the SDK, so its whole hold (about 0.06 USD) stayed pending. It is now settled for what was sent.
4. A new task was handed over as "Nothing is left", so the model began with "The earlier run finished this". A goal with nothing done is no longer sent as a hand-over.
5. Store apps are one window again, and windows sharing a title are named by number. Real run of the fixed helper: Calculator opened, 48 x 27 pressed on its own buttons, "Display is 1,296" read from the window, closed, 13 of 13 checks (scripted, no model).

Linux helper on Ubuntu 24.04 (WSL2): 14 of 15 checks. `screen` needs `gir1.2-atspi-2.0` and `python3-gi`, which were not installed, so window driving on Linux is unproved.

Still BLOCKED: macOS (no Mac here), the USB stick on the second laptop, the model driving a window end to end (needs items 1 to 5 released).

## Working behind the person's windows (2026-12-22, helper driven by script, no model)

Cause of the complaint: every press waited for the mouse to be free and then failed, pictures and keys took the front and never gave it back, "Approve for me" asked at each press, and each press cost its own model call.

- Calculator, 48 x 27, while this PC was in use: 9 of 9 checks in six runs of the final watch. Opened in 2.1 to 2.9 s with its buttons in the answer; six presses in one action; "Display is 1,296" returned by that action; picture and OCR read while the window was behind. Whole script 7 to 13 s.
- Calculator still took the front once for 0.16 to 0.18 s at opening, and for about 0.01 s, 5 to 10 times a run. It is not zero. A Store app sent back sooner than 100 ms after it appears is never drawn at all (measured: 0 ms fails, 100 ms works), so the first moment cannot be removed.
- A classic form: 5 of 5. Typing and a button worked from behind. A press on a bare panel that was covered by another window did nothing, the helper said so, and the same press with "front": true worked. Ctrl+S borrowed the screen and the person's window was in front again afterwards.
- Not run: the live model using this, Chromium or Office windows, a second screen, macOS, and the new `names` action on Linux.

## Released and run live (2026-12-22, 15:17 UTC, signed in, mode "Approve for me")

- Live on `407a3d991`: web `dpl_3L3oDJaNhdQhpV2orZ3kCEhe1H7r`, API revision `xroga-api-build-407a3d99`.
- Calculator, 48 x 27: completed in 41 s with "1,296", no approval asked. A separate watcher saw Calculator in front 6 times for 0.30 s in total (0.17 s at opening), and its window gone at the end. The same task failed on the version before.
- Settings, Display page, read only: completed in 30 s, no approval asked. 1920 x 1080 and 125% match what Windows reports (120 DPI).
- All step calls returned 200; no `[computer-step-failed]` line and no error in the revision's log.
- The model calls take most of the time: 5 to 10 s each.
- Not run live: a step that has to borrow the screen, Chromium or Office windows, a second screen, macOS, Linux windows, the USB stick.

## Founder recording of 2026-12-22: causes and fixes

| Seen in the recording | Cause | Fix |
|---|---|---|
| Picture + "use my Blender" refused twice | Any attachment switched the Computer Agent off, and a plan blocked with no reason printed a refusal | Attachments reach the agent (`attached`), `save_attached` puts them on the computer, a reasonless block is answered |
| "Build in my Blender app" went to the website builder, also after a correction | Routing rules treated the word as a software build | Work in the person's own program is `computer.use`; the latest correction wins |
| 16 minutes for one design | 14 failed replies (fixed 2026-12-22), no way to look at a picture file, steps spent on finding Blender | `see {path}`; installed programs named in the message are looked up before the first step; small preview first |

Measured on this computer (Intel Iris Xe): preview render 800x450, Cycles 16 samples 18.3 s; Eevee in the background did not
finish in 45 s and was stopped. Reading the preview for the model 0.16 s. `map` for Blender 3.3 s the first time, then 0.04 s.
Tests: the store-to-helper path with a picture (`runAttached.test.ts`), the real PowerShell picture reader (`seeFile.test.ts`).
Not verified: the new prompts with the real model and a signed-in run; Mac `sips` path; video files put on the computer.

## Speed and quality against DeepSeek's own Blender clip (2026-12-22/23, not released)

`1299aca76` is live on API and web. Correction to the record above: its "attachments reach the agent" fix did not work in a
real browser. The site policy refuses `fetch` of `data:` and `blob:`, so no picture ever reached the model; Node tests could
not show it. Fixed after it, with a test that refuses those requests.

| Limit or waste found | Change |
|---|---|
| Attached pictures never read | Decoded in the page itself |
| Helper re-read unchanging computer facts every 10 s (1.7 to 1.9 s each) | Read once per connection (Windows) |
| Write, run, wait and look were four replies, about 43 s a round | One `write` with `command`, `edits` and `see` |
| A look queued behind a render ran before the render ended | It waits while the command keeps speaking |
| A step still thinking was cut at 310 s and started again | Ended by 75 s of silence only |
| A correction that changed nothing was not noticed | An unchanged picture counts as a failure |
| Undecodable text closed a job as its final message | Asked again, without the noise |
| The near wall hid the room after four corrections | Hidden by calculation in the scene script |

Live runs used the released site with the new instructions added in the test tab only.

Same task each time: "Use my Blender to build this room as a small 3D isometric scene from the photo" (photo from the clip).

| Run | Thinking | First render | Result |
|---|---|---|---|
| 1 | none | about 2 min 15 s | Poor: walls in the way, furniture scattered; stopped at 8 min |
| 2 | high | none | One reply took 4 min 34 s; stopped |
| 3 | none | not comparable (waited for approvals) | Good, near wall in the way; closing message was undecodable text |
| 4 | none | 2 min 27 s | Good, near wall in the way: `matrix_world` was read before `view_layer.update()`; stopped at 7.5 min |
| 5 | none | 1 min 25 s | Whole room visible at once; all visible faults corrected by the render at 12 min 46 s; went on polishing and was stopped at 17 min 42 s |

So the first picture is fast and the finish is not. After its first reply the model sent write, run, wait and look apart again,
because the history showed them apart. The history now shows them as one action, the playbook says to finish when the picture
is right, and running programs get a lower priority (a render froze the browser tab). These three are tested in code only.
No run has yet finished by itself with the scene left open in Blender.
