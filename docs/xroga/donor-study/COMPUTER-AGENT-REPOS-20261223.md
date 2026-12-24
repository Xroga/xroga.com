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

## The two lists of 35 repositories (later on 2026-12-23)

**Honest depth.** For each repository the full file list was read by name, the licence and revision were pinned, and the
files that answer a question this agent has were downloaded: 96 files, 47,348 lines. Of those, **excerpts** were read (the
functions named below), not every line, and nothing outside them. This is not a complete extraction of 35 repositories and
must not be reported as one. No source code was copied. MIT, BSD and Apache code may be reused with its notice; GPL, LGPL
and AGPL code is only used as a program the person runs, and what Xroga does itself was written independently.

What was built from this study, in Xroga's own code:

- `frontend/public/connect/scenecheck.py`: measures a 3D scene or model inside one Blender start.
- `frontend/public/connect/mediacheck.ps1` and `mediacheck.py`: measure a finished video, sound, picture or frame folder.
- `proof.ts`: an answer is held once while the last measurement names faults, and shown at once when the record proves it.
- Skills: `blender-render`, `video-and-media`, `image-and-design-tools` extended; `exact-3d-and-people`, `use-devices` new.

| Repository (revision, licence) | Read (excerpts) | In Xroga now | Not taken |
|---|---|---|---|
| trimesh (`87548dfe8c31`, MIT) | collision, repair, poses, graph | Distance between parts, connected groups, normals turned inside out | The library: Blender already has the mesh |
| manifold (`6958f358ef6c`, Apache-2.0) | `MinGap` | The smallest gap in mm between two parts | Booleans |
| fcl (`be0f1b9b7ef2`, BSD) | `distance_request.h` | Nearest points and overlap from one question | Swept collision |
| CadQuery (`5d71e5f8fefd`, Apache-2.0) | assembly constraints and solver | Skill: parts placed by constraints, STEP export. Run here 2026-12-24: four legs at exact corners, no overlap, no gap, five solids read back from STEP | Not run with a live task |
| glTF-Validator (`40a561dad1bf`, Apache-2.0) | the table of issues, first 150 | A model file is opened again and measured | The validator itself |
| glTF-Blender-IO (`18ed65a97898`, Apache-2.0) | animation export functions, by name | glb and gltf read and measured | Export settings |
| mpfb2 (`30c159e4632c`, code GPL-3.0, assets apart) | human service document | Skill: real people through the add-on | Not run here |
| freemocap (`18901a2f4a10`, AGPL-3.0) | rigid bones, Blender export command | Bones that stretch are reported; skill names the program | Its code; not run here |
| ayon-blender (`05f903c21ff2`, Apache-2.0) | seven validators | Missing material, picture file, negative scale | The pipeline |
| ayon-unreal (`2954f836ab29`, Apache-2.0) | actor check, FBX export | Skill: scripted export without a dialog | Not run: Unreal is not installed |
| ayon-core (`b9e3945e6479`, Apache-2.0), pyblish-base (`f6c1db62afac`, licence not confirmed) | resource check, repair action, order of stages | Nothing new: collect, check, make, deliver exists in the loop | A plugin system |
| BlenderProc (`76bd8b82ee19`, GPL-3.0) | list of functions | Nothing | All code |
| Blender (`23eeb275b894`, GPL) | BVH tree interface | Used through Blender's own Python | All code |
| OpenUSD (`e6b4ddd586c9`, TOST 1.0) | dependency list header | usd files read and measured through Blender | Layer editing |
| OpenImageIO (`3aa2025971b7`, Apache-2.0) | `idiff` limits and results | Two pictures compared, with the area that changed | EXR layers |
| OpenColorIO (`3bbdb9a5771c`, BSD-3) | processor cache | Fact about AgX and exact brand colours (see below) | A colour pipeline of our own |
| OpenRV (`d96c62cb4051`) | missing frame ranges | Missing frames told as ranges | The player |
| Natron (`04a997bfe090`, GPL-2.0) | command line document | Skill: its renderer as a program | Not run: not installed |
| PySceneDetect (`889a6e7e1128`, BSD-3) | adaptive detector | Hard cuts found with ffmpeg | The library |
| OpenTimelineIO (`8d601ce3c859`, Apache-2.0) | edit algorithms header | Skill: an edit is one table, in frames, first; reading and writing .otio and .xml was run here (see below) | The library inside Xroga |
| mlt (`fe29935870b9`, LGPL-2.1) | consumer, `melt` manual | Skill: `melt` as a program; its missing error is named | Not run: not installed |
| FFmpeg (`2f9b44c128c0`, LGPL or GPL) | freezedetect | mediacheck runs it once with every detector | Its code |
| krita-ai-diffusion (`0dd2427e60eb`, GPL-3.0) | resolution functions | Nothing | All code |
| libvips (`f9e434e05e10`, LGPL-2.1) | how files are opened | Skill: very large pictures in strips. Run here: 400 megapixels written in 18.3 s, made smaller in 11 s | The library inside Xroga |
| uxp-photoshop samples (`d937f1a36f3a`, MIT) | direct action, layer creation | Already present: scripting skill | A plugin the person must install |
| UFO (`eae3c0a8d168`, MIT) | orchestrator and app agent, by name | Nothing new: control names, read-back and several windows exist | A second orchestrator (INV-02) |
| FlaUI (`fd7cc64ab019`, MIT) | retry and wait | Nothing new: controls are already waited for by condition | The library |
| WindowsAgentArena (`eb220c4dcf64`, MIT) | `evaluate`, GIMP metrics | The outcome is judged from the file, not from the words | The benchmark was not run |
| playwright (`fc76d1667684`, Apache-2.0) | retry with growing waits | Nothing new: the same way of waiting exists | The browser worker belongs to another developer |
| opentelemetry-js (`a1964c49a33c`, Apache-2.0) | span, batch processor | The named times asked for, kept per account (`computerHistory.ts`, migration 20261224150000; not live yet) | The library |
| perfview (`60db56b23ebf`, MIT) | none | Nothing | Open |
| hyperfine (`c51615249805`, MIT or Apache-2.0) | outliers | Nothing in the product | Open |
| libusb (`c7be61aac7ff`, LGPL-2.1), hidapi (`2df47a9c5eb9`) | cancelling, timed reads | Already present: `usb-hid-direct` | Writing to real hardware not tried |

### Measured

| What | Result |
|---|---|
| The real broken chair of 2026-12-23 (`chair.blend`) | 0.3 s: the back posts and slats lean +14.3 degrees where -14.3 meets their neighbours. The live agent missed it in two runs of 24 and 18 minutes |
| The same chair as glb, obj and stl | Faults found in each, 0.3 to 0.7 s |
| A room of 244 parts | 1.3 to 2.2 s |
| 13 scenes with one planted fault each | All found, `scripts/computer/scenecheck-selftest.py` |
| mediacheck | 1.7 s for a finished video; PowerShell and Python print the same on 11 files |
| 87 live model replies of 2026-12-23 | 77 wrote fewer than 300 tokens, median 8.2 s. The wait is the provider's, about 7 s a reply whatever is sent or cached: only fewer replies are quicker |
| Input reused | 42%. The free disk space stood before the history and changed at every step. Corrected; the effect is not measured yet |

### Not proved

None of this has run with the live model: its instructions reach it only with a release. Not run at all: the video, animation,
several-program, parallel, reconnection and cancellation acceptance tests on this revision. A page that stays silent for
up to 148 s during a full render was seen; its cause is not known.

### Full suites on this revision (2026-12-23, this computer)

| Suite | Tests | Passed | Skipped | Failed |
|---|---|---|---|---|
| Computer agent, website | 208 | 208 | 0 | 0 |
| Computer agent, server | 58 | 58 | 0 | 0 |
| Whole server | 6208 | 6153 | 25 | 30, now 29 |
| Whole website | 2391 | 2387 | 0 | 4, now 2 |

Most server failures need the production key vault or test credentials, which this computer does not have. One was real and
is corrected: the file transfer route made its own storage client. Not corrected, in other owners' files: safe logging is no
longer the first import of the server (`bootGuard.test.ts`, `hopTrace.js` comes before it), `productionBridge.test.ts` and
`answerThinking.test.ts`. On the website two passed when run alone; the other two need a test browser or its script.

### The live run on e2b8af20b, and what it changed (2026-12-23, evening)

**The chair test failed.** Stopped by hand after about 15.5 minutes: three versions of the script, full renders of 4 to 5 minutes,
and a chair whose back, slats and stretchers never met. The checker was live and the model never used it.

| Cause | Correction | Measured |
|---|---|---|
| Measuring was left to the model | Xroga measures every 3D, video and sound file a command saves, by itself, even while the command goes on, and tells the model at once (`measure.ts`, `measure` in both helpers) | The agent's own `make_chair.py`, with the real helper and Blender: 11 faults named after 26 s, the render still running |
| Two results in a row that measure as wrong did not count as failed attempts | They do now, so the effort rises by the existing policy | Test |
| The page stood still for up to 148 s during renders: a tab out of sight has the lowest priority on the computer | A tone too quiet and low to hear plays while a task runs out of sight; a tab with sound keeps normal priority. The browser shows its loudspeaker sign | Beside a program on all 12 threads: longest standstill 14.3 s before, 0.36 s after |

An open call (WebRTC) does not lift the priority; that was measured too. The tone was measured in Chrome on Windows only.
Whether the model builds a correct chair with these measurements is not known until a live run.
Seen and left: the first step was refused once with 402 while the ordinary answer held the balance, and the retry went
through; the chat stream says "Finished the answer" while the computer task goes on.

### Why the new chair was worse than the old one (2026-12-23, night)

The owner compared the chair of the afternoon with the ones of the evening. Same model; the difference was ours.

| Found | Proof | Correction |
|---|---|---|
| A command that had printed the same output twice was refused the third time, even after its script had changed | The script was corrected at 20:17:02 and `chair.png` is from 20:15:21. The model was shown the old picture, told its change had no effect, and wrote the same file three times (same md5) | Every command sent is run. The same text sent again is named as no change |
| `transform_apply(scale=True)` leaves the origin at the world origin, and every later turn swings the part away | Only that call changed in the last script: 11 faults became 4 | The checker names it as LIKELY CAUSE; the playbook names the trap. Our own advice about turning parts had left it out |
| Full renders of 4 to 5 minutes for every look | A 16 sample preview of the same scene: 14.6 s | The playbook puts previews first |
| Rules that told the model to stop: finish, no further polishing, only offer it; work sent after "right" was thrown away | Texts and tests | Removed. Work is judged by itself, up to a professional standard, and the model's own knowledge comes before any playbook |

Open: with effort high the last reply was unusable twice (6,982 thinking tokens, 176 s); its text was not kept, so the cause is not known.
None of this has run with the live model yet.

## 2026-12-24: read further, and what live jobs showed

Still not read in full: about 14,700 lines of five repositories were downloaded and their relevant parts read. No code was copied.

| Repository | Read this time | Result |
|---|---|---|
| UFO | Excel, Word and PowerPoint clients, control receiver, evaluation agent (by function) | Nothing taken: they set a font, insert a table, save. The Office skill and the new checker do more |
| WindowsAgentArena | document, slide, table, picture and media evaluators (by function) | The idea of judging the saved file is what `officecheck` does; its checks compare with a known answer, which a person's task does not have |
| ayon-blender | camera key, frame range, resolution, render path, compositor input validators | Facts: Blender 5 has no `action.fcurves`; Unreal moves a camera's first key to frame 0 |
| freemocap | One Euro filter | Fact: how to steady tracked movement |
| FlaUI | video recorder, pointer interpolation | Nothing taken: recording the screen is not part of a task yet |
| OpenTimelineIO | round trips run here | Fact: `.xml` and `.otio` keep an edit whole, `.edl` lost 48 of 240 frames around a transition |
| OpenColorIO | the need, measured in Blender 5.3 | Fact: AgX shows #FF5500 as #D7602A, Standard shows it exactly |

Built here, not copied: `officecheck.ps1` and `officecheck.py` (19 files, same lines from both), `mostly buried` in `scenecheck.py`.

| Defect seen live | Cause | Correction |
|---|---|---|
| A good robot animation got 8 "comes apart" faults and was pushed to slow thinking | The same two parts were stored under two names when they crossed in x | One name for a pair; parts held through others are not reported |
| 40 s to measure 1,194 parts | Plain Python loops | NumPy and one shared tree: 7 s, same findings |
| A 66 minute job ended with an empty message | One invisible character counted as an answer | An answer needs a letter, a number or a symbol |
| A launch pack stopped after 2 minutes with the end of a command as its answer (twice) | The provider delivered only the end of a short reply: 117 tokens written, 95 characters received | Recognised by brackets that close and never opened; the model is asked again |

## 2026-12-24, after 6f96f0f53 went live: defects found on the live site, corrected here, not live yet

| Defect | Cause | Correction |
|---|---|---|
| "Full access" became "Ask for approval" after each server restart, so jobs waited for clicks | The saved choice was held to the rule for old unsealed credentials, so production could never read it | It is read as the plain preference it is; credentials stay closed |
| The computer was told "approve for me" before the saved choice was known | The page started from a default and sent it | "Ask" until the choice is known, and nothing is sent before that |
| Work for the computer was started, cancelled and started again (about 6 s and one more model call) | The chat's `[[use-device]]` was taken for a finished answer | It names the computer as the worker, so the lead that began carries on |
| `{"path": ...}{"path": ...}` was shown as the finished answer | The details of a call arrived without the tool's name | Recognised and asked for again |
| Computer answers lost Xroga's look and printed `{shield}` | Only `{icon-...}` marks were known, so ordinary icons went to a plainer view | All icon marks are known; computer answers always use the Workspace view; answers with app cards keep the view that draws the cards |
| Repairs took minutes | Once thinking was raised to high it never went back | Back to fast steps once the failing thing works |
| Runs were recorded for learning, never used | The notes were not sent to the model | Working steps and what fixed a failure go with a similar later request (kept in this browser only) |

Not explained: 25 of 36 thinking steps on 2026-12-23 were asked twice. The reason is now in the step log. One live job stood still for 80 s because the page was not given processor time (laptop on battery, 75% load from test suites).

## Blender hand-over from the Workspace Batch 6 session (2026-12-24)

Source: branch `claude/blender-handover-20261223`, commit `b82d49b85` (three documents; its author had no Blender, so nothing in it had been run). Based on
blender/blender (GPL: facts only, no code copied). Tried here in Blender 5.3.1.

| Point | Result here | Now |
|---|---|---|
| `export_apply` is off by default | True: 12 of 24 triangles arrive for a mirrored part | in the Blender skill |
| Procedural colours are lost in a .glb | True: they arrive plain white. Their `check_model.py` passes such a file | in the skill, with a baking recipe that was run |
| Names become `Leg.001`; `mesh.validate()` gives True on a fault | True | in the skill |
| A mesh without faces is left out | Not in 5.3.1: a mesh with only an edge was kept | not taken |
| `--python-exit-code`, `view_layer.update()`, evaluated meshes, scale before bevel | Already in the skill or in `scenecheck.py` | no change |
| A chair with one leg short must fail | `scenecheck.py` missed it while a rail held the leg; `check_model.py` found it, given the joint by name | `scenecheck.py` finds it without being told (`CHECK SHORT`), three new self-tests |
| `check_model.py`, `touching.mjs` | Work of `scenecheck.py`, which also measures leaning, hidden parts, framing and motion | not copied |

Not tried: their test 5 (rigged figure and hinge after export).

## 2026-12-24, second round: read further, run here, and tried live

| Repository | Read in this round | Result |
|---|---|---|
| pywinauto | `uia_controls.py`, `uiawrapper.py` | A list that has not loaded a row is asked for it by name: row 4321 of 5,000 found and selected (test in `controls.test.ts`) |
| hidapi | `windows/hid.c` | Three facts in `usb-hid-direct`: reads come without the leading 0, an empty read means nothing came in time, keyboards and mice still answer feature reports |
| libusb | error paths of `windows_winusb.c`, by search only | Nothing new |
| uxp-photoshop samples | the sample plugins | Nothing new |
| UFO (`controller.py`) | text entry, waiting, keys | Reading a field back after setting it: already present |
| cua driver for Windows | delivery rules, unfocused text, the older accessibility fallback; the rest by name | Nothing taken: it posts input to hidden windows, which several program kinds drop; ours gives the window the keys for a moment and reads back |
| deepseek-harness | agent loop, automatic resume, compaction (the last two by their comments) | Nothing taken: steps noted before they run, interrupted work resumed and unread results kept are already present |

No repository was read line by line from end to end. That was not tried: most hold hundreds of thousands of lines that have no bearing on this agent.

| Tried live on e4606c995 with a request for a 3D racing game | Result | Now |
|---|---|---|
| Making it | 1,118 lines in under 3 minutes; driven to the finish by the agent's own test; I drove it too: 3 laps, 56.79 s, no errors | |
| Reload in the middle | Went on by itself within 10 s, 19 steps kept, the running command joined and not started again | proven |
| Stop | Ended at once, no command or browser left | proven |
| Looking at two pictures in turn, seven rounds, nothing changed | A picture is shown for one step only | A new look brings the other latest pictures; what was said on seeing one stays. Not live |
| Drawing without the graphics card | 7 frames a second against 59, all processor cores busy | The skill says so. Not live |
| "Fix this game" after Stop went to the website builder | The first decision saw only words, and a stopped reply has none | It is told what was made on the computer. Not live |
| The repair ended after six minutes with an empty answer and nothing corrected | A call in plain `<invoke>` tags was taken for the answer | Read as the call it is. Not live |
| The described faults were reproduced before being corrected | Our own instruction said "measure it first" | Corrected first, measured once. Not live |
| Repairing the same game, four more tries | All failed: numbers near the fault were changed, then up to 13 test scripts or 11 like searches | Told after three, thinks after more. Not live, and the repair is still not proven |
| Thinking steps ("use high effort") | Four replies refused because the provider sent its token count before the end; one stall of 75 s | An early count is noted and the reply read to its end. Tested with made-up replies only. Not live |
| A robot arm that moves a cube, real physics | Failed: right program chosen, then 19 test scripts around a formula that forgot one link; the cube flew off | The skill now carries a pick and place that ran here (2.3 mm off target). Not live, not tried by the live agent to its end |
| Opening another chat while a task runs | The task ended, twice | It goes on, stores its reply and shows itself again. Not live |

## Any computer: what is free, what already runs (2026-12-24, 28-repo kit)

Excerpts of the source of 24 repositories were read at the pinned commits; systeminformation, libvips and libusb files did not load. Ideas only, no code copied.

| Idea | From | Here |
|---|---|---|
| Free memory, load and battery beside the fixed hardware | psutil | `now` in `info`, both helpers |
| A server already up is used | Playwright `reuseExistingServer` | The second server of a project and the holder of a port are named, with whose they are |
| How many work at once can change while they run | p-queue | With memory nearly full the next command waits for those before it |
| A job in the background steps behind the person | Kdenlive `setPreferredPriority` | Windows: only while the person is active, and put back; Unix: nice 5 |
| Work on a small copy, finish on the original | Kdenlive proxies, sharp shrink-on-load | Playbook `light-methods` |
| The rest (watchers, bundlers, caches, device libraries) | | Nothing taken: they belong inside the project being built, or are present already |

Not built: an own file index. The helper already asks the Windows index and then fd/rg in stages; a second one would cost memory all the time.

Measured on one laptop (i7-1355U, 32 GB):

| What | Before | After |
|---|---|---|
| Longest hitch beside a video encode, someone at the computer | 15 ms | 7 ms, encode 2% longer |
| The same edit tried on 4K / on a proxy | 6.9 s, 3.6 GB | 0.6 s, 0.3 GB |
| 108 megapixel JPEG made small | 2.0 s, 469 MB | 1.0 s, 51 MB |
| 4K encode on a SIMULATED weak computer (2 processors, 2.5 GB) | crashed after 4 s | finished in 25 s at full size |
| `info` on Linux (asked every 10 s) | 350 ms | 1 to 3 ms |

Not shown: a real 4 GB computer, a Mac, a phone, and whether the live model follows the new guidance.

## Less work for the same result (17 repositories, 2026-12-24)

Read: the named source files at the commit given, not every line of each repository. "Code" means Xroga itself does it;
"playbook" means the model is handed the facts when a task fits. GPL and LGPL sources were read for the idea only.

| Repository (commit, licence) | Read | What Xroga has from it |
|---|---|---|
| Netflix/vmaf (159f2da61, BSD+patent) | ffmpeg.md, faq.md | Code: `mediacheck after.mp4 before.mp4` scores a film out of 100 beside its original, with its worst moment; small films brought to 1080 lines as the FAQ says, the 4K model for 4K |
| FFmpeg and intel/libvpl (ec718e8ed, MIT) | dispatcher loader | Code: `mediacheck encoders` tries each hardware encoder; 12 listed here, 3 work |
| sharkdp/fd (d5e53849c), BurntSushi/ripgrep (496a9db8a) | in use since 2026-12-15 | Code: program and cache folders are searched only on `all: true` |
| SQLite, Parcel Watcher (own index idea) | judged | Not a second index: Windows Search and now Spotlight already keep one current for free. What the person opened lately comes first (Windows Recent, Linux recently-used.xbel) |
| shirou/gopsutil (c2d51bb75), GuillaumeGomez/sysinfo (a33a0fdb7, MIT) | cpu_windows.go, windows/system.rs | Code: memory limit of a Linux container or session |
| sebhildebrandt/systeminformation (a2dc23600, MIT) | cpu-topology and darwin/cpu for the three systems | Code: `fastCores` where a processor mixes two kinds; the true memory of a graphics card (Windows' usual field stops at 4 GB). Own code, not the package: the helper is PowerShell and Python, not Node |
| sharkdp/hyperfine (c51615249, Apache/MIT) | outlier_detection.rs, benchmark/mod.rs | Playbook `optimize`: warm-up, repeats, medians, runs in turns |
| mozilla/sccache (cb39ffe5a, Apache), ccache/ccache (3fa7435b6, GPL) | README, Rust.md, manual.adoc | Playbook `compile-once` |
| piscinajs/piscina (251859216, MIT), Comlink (114a4a644, Apache) | src/index.ts; the exports of comlink.ts | Playbook `fast-programs` |
| uxlfoundation/oneTBB (ad6a3a59d, Apache), open-mpi/hwloc (dc05e0155, BSD) | arena.cpp, topology-windows.c | Playbook `fast-programs`: small pieces from one queue on mixed cores |
| fastify/under-pressure (9b8515776, MIT) | index.js | Playbook `fast-programs`. Xroga's own API is Express and is not changed |
| microsoft/onnxruntime (b9b351c16, MIT) | inference collection | Playbook `local-ai-models`: the silent return to the processor |
| libvips/libvips (e5f525ece, LGPL) | thumbnail.c, region.c | Playbook `light-methods`: pyvips thumbnail and sequential reading |
| libusb/libusb (3ba7178e1, LGPL) | hotplug.c | Already there: `wait {device}` sees a device arrive or go, also between calls (Windows) |

Measured on the test laptop while other work ran, old and new in turns:

- Name that exists nowhere: 35 s before, 5 to 9 s now. A name the index knows: 2.0 to 3.0 s before, 3.0 to 4.0 s now, because
  results come newest first and files deleted long ago no longer fill the 200 places.
- Mac and Linux: "budget", `*.{mp4,mkv}` and an age found nothing and said the search was complete. They now find them (test
  `find.test.ts`, real files on Linux; Spotlight not tried, there is no Mac here).
- Eight pieces of arithmetic in Node: 3.5 to 7.9 s with a pause as long as the work, against 1.4 to 2.6 s and 14 to 60 ms
  with four workers.

Not measured: ccache, sccache, ONNX Runtime, pyvips and oneTBB on this computer (none is installed), and whether the live
model uses the new playbooks as meant.
