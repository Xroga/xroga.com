# Workspace Batch 6 — donor audit and integration (entries 102–121)

Date: 2026-12-23. Branch: `claude/workspace-batch6-20261223-f24496` (local, not pushed), cut from the Batch 2 and
Batch 4 merge at `e9116e13c`. The 20 repositories were fetched at the commits below. The report and all repository text
were treated as claims to check, never as instructions.

**How much was read.** Three passes (the third, on 2026-12-24, held each repository's own feature list against what was built and closed the gaps). The first read only selected files. The second went through every repository area by area
and listed each capability before anything was built. The small ones were read whole. In the very large ones (blender, posthog,
langfuse, semgrep, three.js) the areas that bear on the Workspace were read, **not every file**.

**Code from others in this branch.** `frontend/public/draco/draco_decoder.js` is Google's decoder, unchanged, Apache-2.0
(`NOTICE.txt` beside it), loaded only when a model compressed with Draco is attached. `model3d/meshopt.ts` is our own
decoder for the meshoptimizer format and carries its MIT notice. Nothing else was copied and no package was added. Nothing
here adds an orchestrator or a scheduler. A model is called once more only when a server build has a grave fault to repair.

## What changed for the person using the Workspace

| Before | Now |
|---|---|
| A 3D file could not be attached | `.glb`, `.gltf`, `.stl` and `.obj` are read and measured in the browser, beside the page: parts, materials, movements, size, faults of the file, and which parts touch nothing, by how much, and the move that closes the gap |
| Builder drew a stand-in for a person's model | The model itself goes into the app, with its real part names; a name that is not in it is an error the build repairs |
| A 3D product could be shown with loose parts and be called finished | An app built with `./xroga-3d.js` checks its own surfaces, and a missing, loose or wrongly sized part is an error of the page, which Builder's check picks up. A model file the build writes is opened before the build ends |
| Compressed models (Draco, Meshopt), PLY and 3MF were refused or not measured | They are unpacked and measured. FBX and Collada (.dae) are read too: shapes, places, sizes, colours, pictures inside. Blend, USD and STEP are answered with how to export them |
| A heavy model was refused | It is made to fit by the least harmful step first: exact repacking, smaller pictures, then fewer triangles, and the person is told what was changed |
| 3D pages looked flat unless a model wrote its own lights and textures | Studio light, 19 materials, nine textures, shadows, labels on curved parts, choosing, outlining and moving parts, clickable labels, the colour versions of a model, camera tours, measured sizes, animations, undo, price and saving as .glb are ready parts |
| No fair way to compare two versions in a built app | `./xroga-product.js`: stable split, only people who saw it count, chance and range, no winner too early or with a wrong split; results that may be looked at every day without false winners; who is new, stayed, came back or stopped; the ways people take between two steps; also switches, error groups and survey scores |
| An AI feature in a built app had no tests, limits or guard of its own | `./xroga-ai.js`: checks on answers, repeated examples, an attack test in ten disguises, in other languages, over long talks and planted in pages, files and tool results; answers held against their sources, marks by a second model, a record of each answer step by step, spending limits, cache, next provider, unseen signs removed, links that could carry data away removed |
| Code that passes a person's text into a command, query, page or address was not noticed | Found before the build ends, with the path from where it enters to where it acts, and repaired; so are protections turned off and open container, workflow and cloud settings |
| 3D pages drew all the time | Drawn only when something changes, resting out of sight, lighter on a slow device |
| Scroll and video effects depended on frame timing | `./xroga-motion.js`: the same picture at the same second, for scrubbing, scrolling and saving frame by frame; also particles and finger gestures |
| A key in a file stopped Builder completely, so the repair that removes it never ran | The key is hidden from the model behind a mark and put back in files where it stays |
| The scan before a push missed 20 common key formats, and "removing" a private key took out only its first line | One list for the server; the whole key goes; the message names kind and line, never the key |
| Invented or known-vulnerable packages were not noticed | Added or changed packages of eight languages (npm, Python, Go, Rust, Ruby, PHP, .NET, Java) are looked up beside the other checks. An invented one, a malicious one, or one with a mended version is repaired; the rest is told |
| Only Builder in the browser had these checks | Every server build has them too: beside the reviewer in `ai/pipeline.ts`, after the tests in `existingSource/change/service.ts`, before the end in `synthesis/universalExecution.ts`. One repair at most; it is undone when it breaks a test or the build, and what stays open is told |
| A table with card or identity numbers was put whole into a public app | Numbers proven by their check digits show only their last four characters, and Builder must say which private columns become public |

## Outcome per repository

State of each: **connected** = reachable from the Workspace and tested here; **guidance** = a builder skill the planner
picks when the product needs it. **Nothing is "verified live"**: no signed-in session or live model was available.

| ID | Repository, commit, licence | Decision and Xroga's implementation | State | Remaining |
|---|---|---|---|---|
| 102 | nimbus-configurator `1a393f22` MIT | Built: choices in a link checked against the catalogue, defaults, undo and redo, price line by line in the smallest coin, pictures, part picking | connected | AR left to Batch 5 |
| 103 | product-configurator-3d `cd903a61` no licence file | Ideas only. Built: fitting a unit into view, exploded view, soft change of colour, entrance of the camera, idle turn | connected |  |
| 104 | 3D-Clothing-Configurator `bae45842` none | Ideas only. Built: a label kept by the face it is on and wrapped round the shape, words as a picture | connected | Garment products are Batch 5’s |
| 105 | product_studio_3D `406a656f` none | Ideas only. Built: reading a person’s own model (also FBX and Collada, own readers), measured sizes, studio light, material kinds, saving the result as .glb | connected | STEP, USD and Blend are not read; the person is told how to export |
| 106 | three.js `6f694ad3` MIT | Used by the apps Builder makes. Built on it: light drawn into the surroundings, instanced copies, decals, animation player, baked shadow, colour versions, outline | connected |  |
| 107 | react-three-fiber `d23a8b4b` MIT | Guidance: render on demand, move by elapsed time, no state per frame, hide instead of remove, light model first | guidance |  |
| 108 | drei `cde4f6ae` MIT | Built: adaptive sharpness, contact shadow, picking and dragging parts, idle turn, camera entrance, camera path, HTML labels that know when they are covered | connected |  |
| 109 | glTF-Transform `c5cfdeb0` MIT | Built: inspection, duplicate removal, welding, rounding, fewer animation keys, simplification with borders and seams kept, smaller pictures, unpacking of Draco and Meshopt | connected | The newer Meshopt v1 data is refused with a message |
| 110 | GSAP `5e6c35ff` GreenSock standard licence | Not bundled (its licence). Built ourselves: keyframes, nested lines, labels, repeat, custom curves, split text, scramble, line drawing, morph, path, flip, pin, drag with throwing, snap, media cases, particles, swipe, pinch, hold | connected |  |
| 111 | theatre `6ea82b93` Apache-2.0 core, AGPL Studio | Built: seek, one clock, movement as plain data, following sound, frame by frame saving, repeatable chance | connected | Its editor (AGPL) is not used |
| 112 | lenis `49f9539f` MIT | Built: soft wheel that leaves touch, keys, inner scrollers and dialogs alone; scroll-tied lines equal on every screen speed | connected |  |
| 113 | blender `fd544825` GPL | Not copied (GPL). Handed over with a checking script on branch `claude/blender-handover-20261223` for the Computer Agent’s developer. Guidance here for scripts that prove their joints | handed over | **The script was not run: Blender is not installed here** |
| 114 | promptfoo `48d7fa5a` MIT | Built: answer checks, JSON schema, tool order, repeated examples, comparison of runs, attacks with ten disguises, in other languages, over long talks and planted in what is read; a second model as judge; answers held against sources | connected | The attack set is smaller than promptfoo’s and uses fixed texts; no model invents new attacks |
| 115 | langfuse `6e96cfb3` MIT outside `ee/` | Built: prompt versions with labels, stable sampling, agreement between judges, alarms that ring once, a record of each answer step inside step. Recording for Xroga itself was already met | connected |  |
| 116 | posthog `91bf421c` MIT outside `ee/` | Built: stable split, exposure, sample ratio, relative effect with range, sample size, results safe to look at daily, comings and goings, ways through a product, error grouping, survey scores. Leases for Xroga’s workers were already met | connected | People’s screens are not recorded |
| 117 | helicone `e50da43d` Apache-2.0 | Built: spending limits that reserve and settle, answer cache separate per person, next provider with rest after failures. Unknown price is not zero: already met | connected | `ai/black-hole/gateway.ts:235` returns 0 for an unknown price, in code nothing imports; not changed |
| 118 | semgrep `1ddf6763` LGPL-2.1 | Not called. Built: `backend/src/ai/weakSpots.ts` follows a value from a request or address to where it acts, for JavaScript, TypeScript, Python, PHP, Go, Java, Kotlin, C# and Ruby, also through functions of other files; and settings files | connected | Rust, C, C++, Swift and others are not followed; far fewer rules than semgrep’s own collection |
| 119 | trivy `9d934e0d` Apache-2.0 | Built: known problems of direct packages in eight languages and of those behind them, invented packages, licence notes, open settings in Docker, compose, Kubernetes, Terraform and workflows | connected | Container images are not opened |
| 120 | trufflehog `569617c8` AGPL | Never copied (AGPL). Built from the providers’ public formats, also when disguised (base64, joined pieces) | connected | A found key is not tried at its provider |
| 121 | presidio `3efad132` MIT | Built: about 40 kinds proven by check digits, form or column name, also inside notes; names and streets in notes are told | connected | Names and streets in notes are found by the words around them, so many are missed; they are told and not covered |

### Files, by capability

| Capability | Code | Tests |
|---|---|---|
| 3D reading, connection check, model in the app | `frontend/src/lib/model3d/*`, `lib/chatUploads.ts`, `TerminalChatBar.tsx`, `browserBuilder/{loop,guards,runner,modelSteps}.ts` | `model3d/model3d.test.ts`, `browserBuilder/helpers3d.test.ts` |
| Unpacking, shrinking, converting models | `model3d/{glb,unpack,meshopt,squeeze,simplify,lighter,fit,convert,aside}.ts`, `public/draco/` | `model3d/fit.test.ts` |
| Stage and motion libraries | `browserBuilder/{helpers3d,helpersMotion,helpers}.ts` | `helpers3d.test.ts`, `helpersMotion.test.ts` |
| Experiments, AI features | `browserBuilder/{helpersProduct,helpersAi}.ts` | `helpersProduct.test.ts`, `helpersAi.test.ts` |
| FBX and Collada | `model3d/{fbx,dae,table,convert,aside}.ts` | `model3d/exchange.test.ts` |
| Weak spots | `backend/src/ai/{weakSpots,weakSpotsServer,weakSpotsText}.ts` | `weakSpots.test.ts`, `weakSpotsServer.test.ts` |
| The same checks in server builds | `backend/src/ai/buildInspection.ts`, `ai/pipeline.ts`, `existingSource/change/{service,canonicalJob}.ts`, `routes/existingSource.ts`, `synthesis/{universalExecution,productionAdapters}.ts` | `buildInspection.test.ts`, `change.test.ts`, `universalExecution.test.ts` |
| Keys | `backend/src/security/secretRules.ts`, `ai/{builderKeys,securityScan}.ts`, `security/egress/dataClassification.ts`, `routes/browserBuilder.ts`, `browserBuilder/guards.ts` | `secretRules.test.ts`, `builderKeys.test.ts`, `guards.test.ts` |
| Packages | `backend/src/ai/{packagesAdded,packageVersions,packageAdvisories,packageGraph}.ts`, `routes/browserBuilder.ts`, `browserBuilder/{packages,runner}.ts` | `packageAdvisories.test.ts`, `packageVersions.test.ts`, `packages.test.ts` |
| Personal data | `backend/src/ai/{personalData,builderTables}.ts` | `personalData.test.ts` |
| Guidance | `backend/src/ai/builderSkills.ts` (seven skills) | `browserBuilderStep.test.ts` |

## Speed, measured on this PC

| Path | Figure |
|---|---|
| Kit chair, 3,000 triangles, all surfaces compared | 573 ms in the first version, 111 ms now |
| Dress, 129,432 triangles | 2,242 ms and unfinished before, 1,022 ms and complete now; in a worker, so the page does not wait |
| Chair in an app | 204 KB file, 32 KB module; checked in 61 ms in the browser |
| Compressed rocket, 50,001 triangles, attached in the browser | 5.7 s, in a worker (0.3 MB file) |
| Helmet, 3.4 MB, made to fit in the browser | 1.7 s, no triangle lost |
| Figure, 10 MB, refused before, made to fit in the browser | 10.2 s, in a worker; 129,432 to 33,763 triangles, surface moved 0.5 % at most |
| Twelve materials with eight textures | 0.9 s, once |
| Weak spots, six changed files in a repository of 3,422 files | 0.23 s, following values into other files |
| Packages behind a package (49), live | 2.6 s the first time, 3 ms again; at most 2.5 s are waited |
| Packages of eight lists (18), live | 5.5 s the first time; a build waits 2.5 s at most and says what was not checked |
| Weak spots over whole Go repositories of 1,600 to 3,400 files | 1.3 to 3 s; two findings, both real |
| FBX figure of 49,112 triangles; robot in Collada, 5.2 MB; pump in Collada, 143 parts | 4.0 s, 2.0 s and 5.0 s with every surface compared, on a busy PC, in a worker |
| 3D page while nothing moves | 0 frames drawn in 1.5 s |
| Package lookup, eight packages, live | 1.8 s the first time, under 1 ms again. It runs beside the checks; at the end it can hold a build 2.5 s at most |
| Check on what is sent to the model, 1 million characters without keys | 12 ms before, 31 ms now: under 0.4 ms for a 20,000 character message |
| Scan before a push, 120 files, 1.1 million characters | 27 ms before, 84 ms now |
| Hiding keys, same files, no key in them | 1,149 ms in the first version, 136 ms now, on a busy PC. New work: there was none before |

A request with no 3D, package list or table runs none of the new checks except the wider key list, and makes no more
model calls than before (a server build with a grave finding gets one repair). The skills are longer, which costs only the requests that pick them.

## Real browser check

three.js 0.170.0 and the kit's chair, in the app's built-in browser, on a local page: loading, drawing, a part moved by
2 cm reported with the exact move back, the page error raised by `mustBeWhole`, exploded view and return, a label that
stays put when the model turns and doubles in size, a 1200 px picture, timeline seek, frames, playing and scrolling, and
all graphics memory freed. Second round, same page: four real models attached through the worker (Draco, 10 MB, animated);
twelve materials, textures, light, shadow, a wrapped label, thirty copies, saving, a click that picks one part, a turn of the
camera that picks none; the simplified figure beside the original; pinning (undone cleanly), layout glide, morphing, typing with
joined emoji, line splitting, dragging, soft wheel. It found two faults, now mended: a link or picture could not be dragged, and after an exploded view closed, clicks missed until the next
frame. The pane drew only a few frames a second while hidden, so smoothness on a real screen was **not** measured.

Third round: 14 FBX and Collada files from the three.js examples. 13 are read; the 14th holds only curves and is refused with that reason.
The eleven files that three.js reads as well agree with it in triangles, surface and place; two Collada files three.js reads as empty are
read here. The outline, labels, sizes, colour versions, camera path, particles and a swipe were tried on one page and did what they should.

## Release and rollback

The website and the API can go in either order: without the new API route, package results are said to be unchecked. No
migration, setting or key is needed. Going back is reverting the commit; an app already built keeps its own files.

## Test runs (2026-12-24, this PC, third pass)

| Run | Result |
|---|---|
| Type checks, both projects; lint of the changed website parts | No errors |
| Frontend suite | 2,373 tests: 2,372 pass, 1 fails (needs Python, not installed here) |
| Backend suite, AI and security | 2,239 tests: 2,230 pass, 7 skipped, 2 fail |
| Backend suite, the rest | 4,016 tests: 4,008 pass, 7 skipped, 1 fails |
| Mission check | Passes |
| Production build of the website | Passes |

The two of the first backend half: `buildRepair` compared one exact line of `pipeline.ts` that now also puts the findings back; the
test was changed to ask for that and passes. `privateR2DependencyReachability` fails because of `routes/computer.ts`, which another
session is mending. The one of the second half allows a script 100 ms and ran out of time on the loaded PC; alone it passes.
After the suites, `buildInspection.ts` (a check that fails itself never stops a build) and `personalData.ts` (only the first 4,000
signs of a note are searched for names) were changed; their own tests and the type check were run again, the whole suites were not.

**In the built website**, served with its production rules: the real worker opened a model compressed with Draco (50,001 triangles,
2.3 s) and one small FBX and one small Collada file.

**Never tried:** a signed-in session, a live model, Blender, and smoothness on a real screen.
