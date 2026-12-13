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

All eleven were opened. The parts about controlling a computer were read; the large repositories were
not read line by line (Playwright, winget-cli, Open Interpreter and OpenAdapt are thousands of files).

| Repo (licence rule) | Read | Built into Xroga from it | Seen and not built |
|---|---|---|---|
| andykr1k/OpenComputer | automation, model loop, coordinates | middle click, sideways scroll | zoom (already had it) |
| asweigart/pyautogui | Windows backend | left-handed click, Ctrl/Shift click | |
| showlab/computer_use_ootb | computer tool, loop, planner prompt | long press | separate planner and actor models |
| ConardLi/easy-agent | edit core, loop batching, compaction names | edits match despite quote marks; change every place | parallel tool calls in one step |
| selfonomy/duckagent | process watch, context projection handles | wait until a command prints text; shortened history keeps where a step worked | |
| dagucloud/dagu (GPL, ideas only) | README scheduling, `internal/desktop` | computer stays awake during a task; locked screen is said plainly (Windows) | on-screen frame around the target; pausing while the person uses the mouse |
| tov-a/AI-AGENT-aiden (AGPL, ideas only) | system and process tools, verification module headers | sound and playback keys (Windows, Linux) | side-effect ledger across crashes; mining skills from runs |
| microsoft/playwright | action retry in `dom.ts` | a control still loading or greyed out is waited for; wait for words on Mac and Linux | covered-target report on Mac and Linux |
| microsoft/winget-cli | command list | playbook: move programs to a new PC, repair, pin | `winget configure` files |
| openinterpreter/open-interpreter | file tree, README; computer use is through trycua and agent-browser, not its own code | nothing | OS sandbox for commands |
| OpenAdaptAI/OpenAdapt, desktop package | capability list, package layout | check the right record once more before Save, Send or Delete | compiling recorded runs; checking a save from a second signed-in session |

Built from this reading and tested with real clicks and keys on Windows, Mac and Linux
(`scripts/xroga/input-test`): every mouse action on Mac and Linux (only a left click worked before),
`keys` on Mac and Linux, no extra install for clicking on a Mac, and one-click reconnect on Mac and Linux.
Not tested on a real machine: keeping awake, the locked-screen message, sound keys.

## Batch 3: the three limits (13 December 2026)

| Repo (licence) | Read | Built into Xroga (own code) | Not used |
|---|---|---|---|
| anthropic-experimental/sandbox-runtime (Apache-2.0) | README: platform design, Windows section | Windows: internet and helper blocked. Ours uses an AppContainer, so no administrator install | second user account, firewall filters, domain allow-list proxy |
| containers/bubblewrap | already our Linux sandbox | Linux without it: Landlock and seccomp (kernel 6.2+) | |
| netblue30/firejail (GPL-2.0) | not read | nothing | setuid tool, needs install |
| trycua/cua (MIT) | cua-driver SKILL.md | playbook: working inside an app | changes-only tree reads, run_script, background input |
| vercel-labs/agent-browser (Apache-2.0) | skill headings, electron skill | playbooks: apps built on web pages, signing in once | its CLI is not bundled |
| alexshpunt/pi-agent-computer-use (MIT) | its computer-use SKILL.md | same playbook (receipts, unknown outcomes) | window claiming between agents, timelines |
| munimtechnologies/munim-computer-use (Apache-2.0) | README sections | nothing new | app allow-list policy, background typing, own pointer |
| remorses/usecomputer (MIT) | command list | nothing new | zig input driver (ours already does these) |
| cua-framework/agents (no licence), alexanderhinrichsen fork | not read | nothing | unlicensed; unverified fork of cua |

Frame: photographed on all three systems. The photos showed it had never appeared on a Mac (script error); fixed.

## Batch 4: second look at the remaining repos (13 December 2026)

Still not every file of every repository. What was read is named; unread parts stay unread.

| Repo | Read this time | Result |
|---|---|---|
| Agent-S | worker, prompts, actions, code agent, local env | word-level selection: built (`click {window, select, to?}`) |
| munim-computer-use | headers of settle, parking, key hold, policy; tool list | selection built; not built: wait-until-quiet, invisible display for minimised windows, per-app block list |
| cua-framework/agents (no licence; it is VPI-Bench) | test case layout and samples | stronger rule against instructions seen on screen (own words) |
| UI-TARS-desktop | run loop, prompts, desktop operator | not built: marker where the agent clicks |
| Pan-Agent | journal, reversers, snapshot and pattern headers | not built: per-action undo receipts |
| sandbox-runtime, firejail, bubblewrap | profiles and launch flags | ours already has the flags; nothing added |
| AOS, NOVA, pi, usecomputer, OpenAdapt, openadapt-flow, winget-cli, OSWorld-Human, Open Interpreter, Cua forks | file maps or READMEs only | unread in depth |

Selection tested with a real text box on Windows and Linux (`select_test.py`) and a Mac text field (controls job).

## Coverage ledger (13 December 2026)

Measured code lines of every computer-agent repository cloned. About 9.6 million lines in all: no repository has been read line by line except sandboxec (nearly all). Treat every other row as partly read or unread; the tables above say what was taken.

| Repo | Code files (incl. docs) | Code lines |
|---|---|---|
| Euraika-Labs/pan-agent | 381 | 61317 |
| GoatSecurity/nova-ai | 97 | 30821 |
| OpenAdaptAI/openadapt-flow | 1070 | 446167 |
| Touchpoint-Labs/touchpoint | 60 | 29860 |
| WukLab/osworld-human | 2 | 228 |
| bytedance/UI-TARS-desktop | 1677 | 193351 |
| muthuishere/aos | 550 | 75986 |
| pywinauto/pywinauto | 170 | 23233 |
| simular-ai/Agent-S | 718 | 137899 |
| xa11y/xa11y | 422 | 198230 |
| ConardLi/easy-agent | 678 | 151118 |
| OpenAdaptAI/OpenAdapt | 0 | 0 |
| andykr1k/OpenComputer | 26 | 1642 |
| asweigart/pyautogui | 10 | 4616 |
| dagucloud/dagu | 6150 | 1869747 |
| microsoft/playwright | 1954 | 668835 |
| microsoft/winget-cli | 1762 | 297773 |
| openinterpreter/open-interpreter | 0 | 0 |
| selfonomy/duckagent | 278 | 117720 |
| showlab/computer_use_ootb | 31 | 5153 |
| tov-a/AI-AGENT-aiden | 1737 | 341896 |
| alexanderhinrichsen/Agents-computer-use | 2108 | 606451 |
| alexshpunt/pi-agent-computer-use | 388 | 44365 |
| anthropic-experimental/sandbox-runtime | 241 | 153106 |
| containers/bubblewrap | 33 | 10165 |
| cua-framework/agents | 60 | 6639 |
| munimtechnologies/munim-computer-use | 61 | 41440 |
| netblue30/firejail | 253 | 61753 |
| remorses/usecomputer | 32 | 8304 |
| trycua/cua | 8307 | 3154923 |
| vercel-labs/agent-browser | 524 | 325257 |
| fencesandbox/fence | 164 | 46658 |
| microsoft/mxc | 1151 | 408063 |
| runseal-labs/runseal | 194 | 96458 |
| sandboxec/sandboxec | 15 | 2141 |

Batch 5 and 6: Windows sandbox internet and long commands; a refused sandbox explains itself; search in long command logs; share a file with another device on the same network. The never-touch list was built, then removed on the founder's decision.

## Later on 2026-12-13

**Read in full:** remorses/usecomputer (MIT). Built from it: picture any screen, drag through a path, hold the
Windows key. Not built: its keystroke listener (a keylogger in effect).

**Read in part:** munimtechnologies/munim-computer-use (Apache-2.0). Windows/Linux core read and two ideas built
(say what covers a spot or blocks a window; warn that Wayland drops clicks and keys). Unread: browser.rs, install and
protocol files, the Chrome extension, most of the Mac source, scripts and tests.

**Built without a donor:** `transfer`, moving files between a person's computers over the internet.

**Second list: downloaded and licence checked only, code not read yet.**

| Licence | Repos | May we copy? |
|---|---|---|
| MIT | opendesk, open-computer-use, computer-use-mcp, OpenComputer, QuickDesk, SysScope, roster, magic-wormhole | yes, with notice |
| Apache-2.0 | MeshCentral, Tervano, dropwire, openwop | yes, with notice |
| MPL-2.0 | syncthing | file by file, under MPL |
| GPL / AGPL | rdc, openrmm, rmmzit, beacon, RoamRMM | ideas only |
| Own terms | tacticalrmm | ideas only until its terms are reviewed |
| Not identified | roomler-ai | ideas only until found |

Not downloaded yet: conductor, hatchet, restate (a second orchestrator would need an RFC first), the benchmark suites
and the sandbox repos.

## Second list, ability by ability (work in progress)

| Repo | Read so far | Taken | Not taken, and why |
|---|---|---|---|
| computer-use-mcp | safety files, target state, untrusted notes, URL guard, task trees, part of settings and step journal | everyday-settings playbook | verified task trees (routines cover replay in part); the rest unread |
| RMM group (openrmm, tacticalrmm, rmmzit, beacon, roster, RoamRMM, SysScope) | feature lists only | program list/update/removal, turn a disabled device on | fleet console, alerts, remote desktop: need two-computer relay |
| QuickDesk, roomler-ai, MeshCentral, rdc | feature lists only | none | remote control needs the two-computer decision |
| opendesk | README safety and replay sections | none yet | injection hit forcing approval: to read |
| Dropwire, magic-wormhole, syncthing | README only | own `transfer` instead | folder sync and peer-to-peer not built |
| open-computer-use, OpenComputer, Tervano, openwop, conductor, hatchet, restate, sandbox repos, benchmarks | downloaded, licence checked | none | code not read yet |

## Third pass, 2026-12-13 (code, not READMEs)

| Repo | Code read | Result |
|---|---|---|
| OpenComputer | src/main/automation.ts in full, start of llm.ts | nothing missing in Xroga |
| sandboxec | config, mode, metadata, start of rules | Linux only; Xroga already runs untrusted programs boxed |
| Agent-S (s3) | working method, reflection, code-agent prompts | added: reopen a file a program holds. Not taken: a second reflecting model (slower, double cost) |
| computer-use-mcp | user activity, target state, untrusted, URL guard, task trees, part of journal and settings | settings playbook |
| opendesk | header of the injection guard | not taken: extra approvals after suspicious screen text would ask full-access users |

Everything else in these lists is still unread in code, or read only in part.

## Fourth pass, 2026-12-13

| Repo | Code read | Result |
|---|---|---|
| rmmzit (GPL, ideas only) | program listing, silent uninstall, restart, function lists of services, registry, tasks | added silent-uninstall rules per installer type |
| openrmm (GPL, ideas only) | function and check names, patch result handling | covered by app-updates, update-apps and run |
| roster | function lists of file flow and log parsers | added break-in attempt check |
| beacon (GPL, ideas only) | function list of discovery, hardware classes | added "what is on my network" |
| RoamRMM (GPL, ideas only) | function list of Windows Update module | covered by PC Doctor Updates |
| syncthing (MPL) | trash-can versioner | covered: Xroga never overwrites and deletes to Recycle Bin |
| dropwire | file list and public function names | not taken: resume of a partial transfer |
| mxc, conductor, openwop, restate, hatchet | opening of README only | not read in code. The last four are server workflow engines; adopting one needs an RFC (INV-02) |

## Windows installation USB, 2026-12-13 (`frontend/public/connect/winusb.ps1`)

Built from scratch on Windows' own DISM, storage and curl tools. Modes: List, Download (Microsoft's Media Creation Tool
catalogue, checksum checked), FindDrivers/GetDrivers, Write, Verify, Restore, Drivers. Playbook `windows-usb`.
Not included: cracked images, activators, product keys.

Proved on this PC: parse, Defender scan, List with no USB, catalogue resolution for Windows 11 Pro and 10 Home, driver
search by model. **Not proved:** a full download, building the media, writing a USB, booting from it.

| Repo | Licence | Read | Used |
|---|---|---|---|
| foundry-osd/foundry + catalog | MIT | catalogue links, driver catalogue file | driver packs by model (their published list) |
| pbatard/rufus | GPL-3.0 | answer-file generator (wue.c) | idea only: product key, hardware checks, local account |
| memstechtips/WIMUtil | CC BY-NC-SA (no commercial use) | licence, file list | nothing |
| OSDeploy/OSD, RecastSoftware/RecastOSDCloud | GPL-3.0 | searched for download links | nothing |
| ventoy/Ventoy | GPL-3.0 | not read | nothing: a plain FAT32 drive boots with Secure Boot without it |
| OpenDriverUpdater, winutil, ArkDeployToolkit, win-computer-use | MIT | cloned, not read | nothing yet |
| WinPEBuilder, BitOSDT | no licence file found | cloned, not read | nothing |
| WoeUSB, WoeUSB-ng, USBMonitor, libusb, pyudev, aria2 and the rest of the lists | — | not downloaded | nothing |

### Second reading for the USB tool, 2026-12-14

| Repo | Read | Result |
|---|---|---|
| winutil (MIT) | the USB writing step | fixed two faults in ours: a blank drive failed at the erase step (now handled, with retries); a large `install.esd` in an ISO could not fit FAT32 (now converted and split) |
| WoeUSB (GPL, ideas only) | function list, boot-flag and large-file workarounds | already covered: we mark the partition active and split large files |
| OpenDriverUpdater (MIT) | searched for hardware-ID matching | not taken: needs the other laptop running; Windows Update does this after install |
| win-computer-use (MIT) | tool list, emergency stop | covered: marked screenshots, text reading, Stop button. Not taken: locking the person's input, image matching, macro recording |
| WoeUSB-ng, ArkDeployToolkit, WinPEBuilder, BitOSDT | file lists at most | not read in code |

## Loop in the founder's recording, 2026-12-14

Evidence (helper logs on the founder's PC): a read-only question ran the audit, then a second check script, then a
"safe fixes" script (virus scan, permanent temp deletion, restore point, driver export) still running two hours later;
the model was asked to poll `output` about every 30 s, which the loop guard exempted.

Fixed: `output` waits locally (1 to 10 min) without asking the model; a question changes nothing; repeats are pointed out
to the model with no counter ending the task (founder: no hard caps); Stop kills the task's running commands; clock times and ids are ignored when comparing.
Tests: `frontend/src/lib/computer/loop.test.ts`. Not proved: the live model on the same prompt.

Read: loopstop (MIT, detectors), Pathlayer (Apache-2.0, canonicalisation), aura-guard and agent-loop-guard (file list,
README lines). Ideas only, no code copied. Not read: DuneTrace, TracePilot, LangGraph, agentloop.

Second pass: the connection is never held open while waiting; PC Doctor Audit now lists waiting driver updates and
leaves app-added (ROOT/SWD) drivers out of the age finding. Proved on the real Windows helper: a 45 s command took
3 model calls, another request answered meanwhile, Stop left no process.

DuneTrace (Apache-2.0, detector list read): loop, thrashing, retry storm, unread tool error. Xroga's result-repeat
notes, failure counts and proof check cover these; nothing taken. LangGraph (MIT, retry and timeout policy read):
idle versus total time, already mirrored by nothingNewForMinutes. TracePilot found is GPL-3.0: not used. No repo
identifiable as "agentloop".
