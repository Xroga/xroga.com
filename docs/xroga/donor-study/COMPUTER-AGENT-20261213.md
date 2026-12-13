# Computer-agent repository study, 2026-12-13

Depth: READMEs, licences and the tool or prompt files that define what each one can do. Not every file was read.

| Repository | Licence | Use | State in Xroga |
|---|---|---|---|
| xa11y/xa11y | MIT | act on a control by selector | built: click and type by name |
| Touchpoint-Labs/touchpoint | MIT | same, menus, Electron via CDP | built: by name; Electron flag in playbook; CDP backend not built |
| pywinauto/pywinauto | BSD-3 | menu path, state-aware controls | built: menu walk, on/off/open/closed, slider values; table cell tools not built |
| OpenAdaptAI/OpenAdapt, openadapt-flow | MIT | record once, replay without a model, check effects | built: replay of the same request (`routines.ts`); compiled checks per step not built |
| simular-ai/Agent-S | Apache-2.0 | reflection on loops, code worker | already present (repeat stops, scripts first) |
| conardli/easy-agent | MIT | PowerShell, read-only approval, checkpoints | already present |
| bytedance/UI-TARS-desktop | Apache-2.0 | screenshot action loop | already present (see, mouse); their vision model not used |
| andykr1k/OpenComputer | MIT | screen tools, region view | already present |
| showlab/computer_use_ootb | Apache-2.0 | GUI-model adapters | not used (model stays DeepSeek) |
| openinterpreter/openinterpreter | Apache-2.0 | terminal execution, sandbox | execution present; OS sandbox not built |
| taracodlabs/aiden | AGPL-3.0 | ideas only | added own scheduled-jobs playbook; others already covered |
| dagu-org/dagu | GPL-3.0 | ideas only | scheduling via Windows Task Scheduler playbook |
| asweigart/pyautogui | BSD-3 | pixel fallback | already present |
| selfonomy/duckagent | Apache-2.0 | runtime patterns | downloaded, not read |
| AOS, NOVA, Pan-Agent, WinGet, Playwright | - | - | first three not identified; WinGet already used; Playwright covered by the extension |

Built 12-13: table read and set, Chromium and Electron insides without restart, Mac and Linux screen, click, type and table, waiting for a file or program. Linux checked on a real GTK app (8 of 8); Chrome on Windows (7 of 7); Mac not run on a real Mac. Electron DevTools protocol not used.

## Batch 1 reading, 12-13

Read in targeted depth (the activation, typing, accessibility-switch and loop-guard code paths, not every file).

| Repository | Licence | What was taken (written here) | Left out, and why |
|---|---|---|---|
| xa11y | MIT | `AXManualAccessibility` for Electron on a Mac; say so when Chromium on Linux shows an empty window; press the child of a menu button | Event subscriptions and CSS-like selectors: exact name plus type has been enough |
| Touchpoint | MIT | Fall back to a real click, or select-all and type, when a control has no direct action; a held reply does not mean the press failed | Its CDP backend needs apps restarted with a debugging port |
| pywinauto | BSD-3 | Press classic buttons by message instead of keystroke; owned dialogs are windows too; grid cells | Its per-control-class wrappers |
| Agent-S | Apache-2.0 | Nothing new: repeat detection already exists | A second model that reflects on each step (cost and speed) |
| UI-TARS-desktop | Apache-2.0 | Nothing new | Pixel-only grounding needs its own vision model |
| NOVA | MIT | Nothing new: repeated calls are already flagged | Phrase lists that detect early stopping (per-language rules) |
| Pan-Agent | MIT | Open: an undo for the last task, built on the kept copies and Recycle Bin | |
| AOS | no licence file found | Ideas only: waiting for a file or a program | Code |
| openadapt-flow | MIT | Open: confirm the right record is in front before a replayed step changes it | Its compiler and vision ladder |
| OSWorld-Human | no licence file found | Lesson only: model calls dominate the time, so group actions (already done) | Data |

Checks: Linux real GTK app 14 of 14 (with a window manager); Windows helper 30, classic controls 8, Chrome 7, dialog 3. Mac: 11 of 11 on a GitHub macOS 15 machine (12-13), where Accessibility was already allowed.

## Batch 2 reading, 12-13

Targeted reading of the parts that bear on the computer agent, not every file.

| Repository | Licence | What was taken (written here) | Left out, and why |
|---|---|---|---|
| PyAutoGUI | BSD-3 | Pushing the mouse into the top-left corner stops mouse and key actions | Image matching: the model already looks at pictures |
| open-interpreter | Apache-2.0 | Nothing from code | Its sandbox is for running code on a server or container |
| OpenComputer | MIT | Keep both ends of a long old result | Its desktop app shell |
| winget-cli | MIT | What each common install failure code means | |
| OpenAdapt | MIT | Confirm the right record before entering, read it back after | Its recorder and compiler |
| Pan-Agent | MIT | A playbook for undoing changes from the kept copies and Recycle Bin | |
| easy-agent | MIT | Nothing: our read-only rule is stricter than its analyser | |
| DuckAgent | Apache-2.0 | Nothing | Rust agent runtime of its own |
| Aiden | AGPL-3.0 | Nothing copied; its Windows skills overlap ours | Licence forbids copying into Xroga |
| Dagu | GPL-3.0 | Nothing copied; scheduled work already has a playbook | Licence forbids copying into Xroga |
| computer_use_ootb | Apache-2.0 | Nothing | An earlier screenshot-and-click demo |
| Playwright | Apache-2.0 | Nothing: browser work belongs to the Xroga extension | |

## Batch 2, second reading (13 December 2026)

What was opened, so nobody takes this as "every line was read".

| Repo | Opened this round | What it added to Xroga |
|---|---|---|
| andykr1k/OpenComputer | `src/main/automation.ts`, `llm.ts`, `shared/coordinates.ts` (whole) | middle click and sideways scroll were missing |
| asweigart/pyautogui | `_pyautogui_win.py` (functions listed), mouse-button swap check | left-handed click fix, holding Ctrl/Shift while clicking |
| showlab/computer_use_ootb, ConardLi/easy-agent | file lists, key parts and searches only | nothing new built; cut-off replies were already handled |
| selfonomy/duckagent, tov-a/AI-AGENT-aiden, dagucloud/dagu, microsoft/playwright | README sections and searches only | nothing built yet; still to be read in depth |
| open-interpreter, OpenAdapt main and desktop package, winget-cli | not opened this round | still to be read in depth |

Built from that reading and tested with real clicks and keys on Windows, Mac and Linux
(`scripts/xroga/input-test`, 11 checks each): all mouse actions on Mac and Linux (only a left click
worked before), `keys` on Mac and Linux (the Windows form is now understood everywhere), no extra
install for clicking on a Mac, and one-click reconnect on Mac and Linux.
