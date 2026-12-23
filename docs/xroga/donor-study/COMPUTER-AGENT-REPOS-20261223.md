# Computer Agent: what was taken from the ten repositories (2026-12-23)

Not released. Pinned revisions are those of the pack `Xroga_Computer_Agent_10_Repos.zip` (`evidence/revisions.csv`).
The separate `Xroga_Computer_Agent_Completion_Kit.zip` was not on this computer, so nothing here comes from it.

**Honest depth.** The pack's own summary of all ten repositories was read in full. Source code was then read only where it
answers a question this agent has: the 14 files named below. The repositories hold about 45,000 files; they were not read
line by line and this record does not claim it. No source code was copied from any of them.

| Repository (revision, licence) | Source files read | Taken into Xroga | Not taken, and why |
|---|---|---|---|
| deepseek-harness (`9e7a0955`) | ptc-runtime-node `execution.ts`, tool-registry-ptc `ptc-calls.ts`, cua-windows `native-transport.ts`, docs computer-use and ptc-runtime | One reply can be a whole program: named results, loops over files or lines, each step approved by itself, Stop between steps (`program.ts`) | Its code runner: model-written JavaScript would need its own sandbox in the browser. A list of steps does the same work with the approvals that exist |
| dsh-blender-plugin (`235268de`) | `receipts/envelope.ts`, `session/txn.ts`, `blender-modeling/SKILL.md`, `counts.json` | Measuring in the scene, comparing renders from the same camera, finding a fault before correcting; a write that says whether it happened | Its 36 families of ready-made operators. Xroga writes the Blender script itself, so results depend on the model |
| cua (`83405a6e`) | `batch_tools.rs`, `damage_settle.rs`, `element_token.rs` | Ordered actions in one reply (already present), nothing carried on after a step that failed | Waiting until the window stops redrawing; its virtual machines |
| mcp-for-blender (`ed60f22a`, GPL-3.0) | None: licence | Idea only: look at the scene before changing it | All code |
| pywinauto (`46b1b0ae`) | None beyond the summary | Used as a program: listed 11 real windows here | Xroga's helper already finds and presses controls through Windows' own interface |
| playwright (`3e38e4b3`) | None beyond the summary | Already used through the browser worker | The extension belongs to another developer |
| uxp-photoshop-plugin-samples (`d937f1a3`) | None beyond the summary | Skill for Photoshop, Illustrator and InDesign scripting, and layered PSD files with no Adobe program | A Photoshop plugin: the person would have to install it |
| libusb (`2301d095`, LGPL) and hidapi (`2df47a9c`) | None beyond the summary | Skill `usb-hid-direct`, using their published Python packages: 20 HID entries and 3 USB devices read here | Writing to a device was not tried on real hardware |
| localsend (`c9c3e3fc`) | None: written from its public protocol | `localsend.ps1`, our own sender; skill `send-to-devices` | Receiving; a phone with LocalSend was not available |

| Second list | Taken | Not taken |
|---|---|---|
| OpenHands agent SDK, `stuck_detector.py` | Repeats are judged by result, not by wording (already present) | Ending the task at a count: against the founder's direction |
| Execa, `wait-subprocess.js`, `contents.js`, `termination.md` | A command's end is not the closing of its output: "Running Python 39m" | The library: the helper is PowerShell and Python |
| XState, BullMQ, Temporal | Nothing new. Steps are already written down before they run | A second scheduler or queue is forbidden without an RFC (INV-01, INV-02), and a user's own computer needs no server queue |

## Faults found by running real programs

| Seen | Cause | Now |
|---|---|---|
| "Running Python 39m 25s" | The shell waited for a program the script had left open | Reported finished in about 6 to 10 s, naming what is open (Windows and Ubuntu, real programs) |
| The render was "missing" and made again | A render whose output is piped says nothing; after 60 silent seconds the next step looked for its picture | The helper says whether the command uses the processor or moves data; a look at a file waits for the command to end |
| The same on a busy computer | The render got about 2 percent of the processor and looked idle | One percent counts as work |
| A finished task went on polishing | Nothing recorded what the person asked for | The model names the files first; they are looked for on the disk, and a finished result ends the task |
| A file name could end a command | Results are put into commands | Quoted as data, or refused where quoting cannot be certain |

## Proof of 2026-12-23

Room in Blender, then a layered poster from its render, on this computer: the real loop, the real Windows helper, the real
server reader of replies and the real Blender. **The model was replaced by prepared replies**, so this proves the loop, not
the model's design work.

| Try | Result |
|---|---|
| 1 and 2 | Failed: the picture was looked for while Blender still worked (fault above) |
| 3 | Finished by itself in 142 s: `room.blend`, `render.png`, `poster.psd` with four layers, `poster.png` |

In try 3 the render took 132 s on a busy computer, the poster 3 s. One reply that wanted to polish after "it is right" was
held back. A Blender left open did not hold the task: noticed after 5 s.

Tests: 192 of 192 computer tests; frontend suite 2383 of 2385; backend suite 6149 of 6204 with 30 failures in 23 files. None
of those files was changed here. The five not in the earlier list were run again: they need a key vault or a sign-in
that this computer does not have.

Not proved: any of this with the live model (the new instructions reach it only with a release); Photoshop, Illustrator and
InDesign (not installed); sending to a real phone; writing to a USB device; macOS; two tasks side by side on real programs.

## For every program, not for Blender (later on 2026-12-23)

The loop and the helpers hold no rule for Blender or any other program. Founder direction: work as fast as the person's
computer can, for any kind of user. Four weaknesses were general and are removed:

| Weakness | Now |
|---|---|
| Programs were started at a lower priority | Normal priority, like any program the person starts |
| A command that waits for a database, an upload or another computer is silent and idle; the next step ran too early after 60 s | It is waited for. Only a program that is up and waiting to be used (it listens on a port, or has a window) is not |
| A server or window that was up kept the agent waiting 25 s | Told at once, 4 to 9 s with seven jobs side by side |
| Text on the screen, registry values and the clipboard were cut without a word | Whole; anything too long for one step says that there is more |

Seven tasks at the same time on the real Windows helper (prepared replies in place of the model): one quick command 0.5 s; a web server and a
request to it 6.3 s; a Node server 4.7 s; a video made, cut, faded and scaled 7.1 s; a window 8.6 s; 40 files renamed one by one
40.6 s; a silent 70 s wait for another program, then its result read, 73.4 s. The file loop first failed because a loop did not accept a
command's result as it is; it now takes any shape.

## First live task with the real model (2026-12-23, `a5920f011` live)

Six order files into one SQLite database, cleaned, without repeats, with an Excel report and chart. Result equal to the known answer:
360 orders, 18 repeats left out, five product totals, 83,112.70. It took 1,797 s: 1,276 s waiting for approval clicks (the tester was
slow to click), 468 s model with its retries and standstills, 53 s on the computer. Faults found:

| Fault | Cause | State |
|---|---|---|
| 7 of 64 model replies in that hour thrown away and asked for again, up to three times for one step | The provider sent more data after "finished"; our check refused the reply | Fixed in `7c928dc59` and `c77970070`, not released. The exact shape is not known; the log will name it |
| Page stood still 40 to 100 s between steps | Chrome gives a page out of sight idle priority, and other work kept this computer at 75% | `awake.ts` (17 turns against 1 in 40 s in a test page), not released |
| "Partly done" on a finished job | The model gave no status; Xroga assumed partial | Fixed in `c77970070`, not released |

Not run: the video, 3D and other tasks. 20% of the free plan was left and this task used about 22%.

## Live tasks 2 and 3 (2026-12-23, `86bcab592` live)

**Video: PASS.** Clips and music to a titled, crossfaded 19 s 1080p film in 4 min 7 s, 10 model replies, checked independently.

**3D chair: FAIL.** First run stopped by the tester after 24 min 8 s with no finished file: 53 model replies (548 s), 27 of them one small edit each,
510 s waiting for approval clicks. Told that the back was floating, a second run of 18 min 34 s saved chair.blend and chair.png and
reported "Completed" and "nothing floats". The back still floats: the same wrong angle is in scene.py three times.

| Fault | State |
|---|---|
| Loose parts not seen in the picture, and a false "Completed" | A joined-parts check (names 11 loose pieces on this chair, "all parts joined" once the angle is right) and "measure a named fault before and after" are in the guidance. Not released, not tried live |
| One small edit per reply | Edits not run yet are shown to the model as one action. Not released |
| One approval per edit, one reply per picture | Fixed in `22fc34dc4` and `6653c7b13`, not released |
| After Stop, the next message searched for Blender and the files again | The stopped task's steps go with the next message. Not released |
| The page stood still for up to 148 s during and after a full render | OPEN. Reproduced: gaps up to 46 s in the page while Blender rendered and other work kept the computer busy; a normal process had none over 0.2 s. Lower priority for the program is not the answer: Blender fell from 4.61 to 0.16 cores |
