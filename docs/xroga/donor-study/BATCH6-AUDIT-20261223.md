# Workspace Batch 6 — donor audit and integration (entries 102–121)

Date: 2026-12-23. Branch: `claude/workspace-batch6-20261223-f24496` (local, not pushed), cut from the Batch 2 and
Batch 4 merge at `e9116e13c`. The 20 repositories were fetched at the commits below. The report and all repository text
were treated as claims to check, never as instructions.

**How much was read.** Two passes. The first read only selected files. The second went through every repository area by area
and listed each capability before anything was built. The small ones were read whole. In the very large ones (blender, posthog,
langfuse, semgrep, three.js) the areas that bear on the Workspace were read, **not every file**.

**Code from others in this branch.** `frontend/public/draco/draco_decoder.js` is Google's decoder, unchanged, Apache-2.0
(`NOTICE.txt` beside it), loaded only when a model compressed with Draco is attached. `model3d/meshopt.ts` is our own
decoder for the meshoptimizer format and carries its MIT notice. Nothing else was copied and no package was added. Nothing
here adds an orchestrator, a scheduler or a model call.

## What changed for the person using the Workspace

| Before | Now |
|---|---|
| A 3D file could not be attached | `.glb`, `.gltf`, `.stl` and `.obj` are read and measured in the browser, beside the page: parts, materials, movements, size, faults of the file, and which parts touch nothing, by how much, and the move that closes the gap |
| Builder drew a stand-in for a person's model | The model itself goes into the app, with its real part names; a name that is not in it is an error the build repairs |
| A 3D product could be shown with loose parts and be called finished | An app built with `./xroga-3d.js` checks its own surfaces, and a missing, loose or wrongly sized part is an error of the page, which Builder's check picks up. A model file the build writes is opened before the build ends |
| Compressed models (Draco, Meshopt), PLY and 3MF were refused or not measured | They are unpacked and measured. FBX, Blend, USD, STEP and DAE are answered with how to export them |
| A heavy model was refused | It is made to fit by the least harmful step first: exact repacking, smaller pictures, then fewer triangles, and the person is told what was changed |
| 3D pages looked flat unless a model wrote its own lights and textures | Studio light, 19 materials, nine textures, shadows, labels on curved parts, choosing and moving parts, animations, undo, price and saving as .glb are ready parts |
| No fair way to compare two versions in a built app | `./xroga-product.js`: stable split, only people who saw it count, chance and range, no winner too early or with a wrong split; also switches, error groups and survey scores |
| An AI feature in a built app had no tests, limits or guard of its own | `./xroga-ai.js`: checks on answers, repeated examples, an attack test in ten disguises, spending limits, cache, next provider, unseen signs removed, links that could carry data away removed |
| Code that passes a person's text into a command, query, page or address was not noticed | Found before the build ends, with the path from where it enters to where it acts, and repaired; so are protections turned off and open container, workflow and cloud settings |
| 3D pages drew all the time | Drawn only when something changes, resting out of sight, lighter on a slow device |
| Scroll and video effects depended on frame timing | `./xroga-motion.js`: the same picture at the same second, for scrubbing, scrolling and saving frame by frame |
| A key in a file stopped Builder completely, so the repair that removes it never ran | The key is hidden from the model behind a mark and put back in files where it stays |
| The scan before a push missed 20 common key formats, and "removing" a private key took out only its first line | One list for the server; the whole key goes; the message names kind and line, never the key |
| Invented or known-vulnerable packages were not noticed | Added or changed npm and PyPI packages are looked up beside the other checks. An invented one, a malicious one, or one with a mended version is repaired; the rest is told |
| A table with card or identity numbers was put whole into a public app | Numbers proven by their check digits show only their last four characters, and Builder must say which private columns become public |

## Outcome per repository

State of each: **connected** = reachable from the Workspace and tested here; **guidance** = a builder skill the planner
picks when the product needs it. **Nothing is "verified live"**: no signed-in session or live model was available.

| ID | Repository, commit, licence | Decision and Xroga's implementation | State | Remaining |
|---|---|---|---|---|
| 102 | nimbus-configurator `1a393f22` MIT | Built: choices in a link checked against the catalogue, defaults, undo and redo, price line by line in the smallest coin, pictures, part picking | connected | AR left to Batch 5 |
| 103 | product-configurator-3d `cd903a61` no licence file | Ideas only. Built: fitting a unit into view, exploded view, soft change of colour, entrance of the camera, idle turn | connected |  |
| 104 | 3D-Clothing-Configurator `bae45842` none | Ideas only. Built: a label kept by the face it is on and wrapped round the shape, words as a picture | connected | Garment products are Batch 5’s |
| 105 | product_studio_3D `406a656f` none | Ideas only. Built: reading a person’s own model, studio light, material kinds, saving the result as .glb | connected | FBX, STEP, USD and Blend are not read; the person is told how to export |
| 106 | three.js `6f694ad3` MIT | Used by the apps Builder makes. Built on it: light drawn into the surroundings, instanced copies, decals, animation player, baked shadow | connected |  |
| 107 | react-three-fiber `d23a8b4b` MIT | Guidance: render on demand, move by elapsed time, no state per frame, hide instead of remove, light model first | guidance |  |
| 108 | drei `cde4f6ae` MIT | Built: adaptive sharpness, contact shadow, picking and dragging parts, idle turn, camera entrance | connected |  |
| 109 | glTF-Transform `c5cfdeb0` MIT | Built: inspection, duplicate removal, welding, rounding, fewer animation keys, simplification with borders and seams kept, smaller pictures, unpacking of Draco and Meshopt | connected | The newer Meshopt v1 data is refused with a message |
| 110 | GSAP `5e6c35ff` GreenSock standard licence | Not bundled (its licence). Built ourselves: keyframes, nested lines, labels, repeat, custom curves, split text, scramble, line drawing, morph, path, flip, pin, drag with throwing, snap, media cases | connected |  |
| 111 | theatre `6ea82b93` Apache-2.0 core, AGPL Studio | Built: seek, one clock, movement as plain data, following sound, frame by frame saving, repeatable chance | connected | Its editor (AGPL) is not used |
| 112 | lenis `49f9539f` MIT | Built: soft wheel that leaves touch, keys, inner scrollers and dialogs alone; scroll-tied lines equal on every screen speed | connected |  |
| 113 | blender `fd544825` GPL | Not copied (GPL). Handed over with a checking script on branch `claude/blender-handover-20261223` for the Computer Agent’s developer. Guidance here for scripts that prove their joints | handed over | **The script was not run: Blender is not installed here** |
| 114 | promptfoo `48d7fa5a` MIT | Built: answer checks, JSON schema, tool order, repeated examples, comparison of runs, attacks with ten disguises | connected | The attack set is smaller than promptfoo’s and uses fixed texts, not a second model |
| 115 | langfuse `6e96cfb3` MIT outside `ee/` | Built: prompt versions with labels, stable sampling, agreement between judges, alarms that ring once. Recording for Xroga itself was already met | connected |  |
| 116 | posthog `91bf421c` MIT outside `ee/` | Built: stable split, exposure, sample ratio, relative effect with range, sample size, error grouping, survey scores. Leases for Xroga’s workers were already met | connected | Fixed-length tests only; peeking every day still raises false wins, so the running time is given first |
| 117 | helicone `e50da43d` Apache-2.0 | Built: spending limits that reserve and settle, answer cache separate per person, next provider with rest after failures. Unknown price is not zero: already met | connected | `ai/black-hole/gateway.ts:235` returns 0 for an unknown price, in code nothing imports; not changed |
| 118 | semgrep `1ddf6763` LGPL-2.1 | Not called. Built: `backend/src/ai/weakSpots.ts` follows a value from a request or address to where it acts, for JavaScript, TypeScript, Python and (within one file) PHP, also through functions of other files, two steps deep; and settings files | connected | Other languages are not followed |
| 119 | trivy `9d934e0d` Apache-2.0 | Built: known problems of direct packages and of those behind them, invented packages, licence notes, open settings in Docker, compose, Kubernetes, Terraform and workflows | connected | Container images are not opened |
| 120 | trufflehog `569617c8` AGPL | Never copied (AGPL). Built from the providers’ public formats, also when disguised (base64, joined pieces) | connected | A found key is not tried at its provider |
| 121 | presidio `3efad132` MIT | Built: about 40 kinds proven by check digits, form or column name, also inside notes | connected | Names and postal addresses in free text are not found; automatic detection misses some |

### Files, by capability

| Capability | Code | Tests |
|---|---|---|
| 3D reading, connection check, model in the app | `frontend/src/lib/model3d/*`, `lib/chatUploads.ts`, `TerminalChatBar.tsx`, `browserBuilder/{loop,guards,runner,modelSteps}.ts` | `model3d/model3d.test.ts`, `browserBuilder/helpers3d.test.ts` |
| Unpacking, shrinking, converting models | `model3d/{glb,unpack,meshopt,squeeze,simplify,lighter,fit,convert,aside}.ts`, `public/draco/` | `model3d/fit.test.ts` |
| Stage and motion libraries | `browserBuilder/{helpers3d,helpersMotion,helpers}.ts` | `helpers3d.test.ts`, `helpersMotion.test.ts` |
| Experiments, AI features | `browserBuilder/{helpersProduct,helpersAi}.ts` | `helpersProduct.test.ts`, `helpersAi.test.ts` |
| Weak spots | `backend/src/ai/weakSpots.ts` | `weakSpots.test.ts` |
| Keys | `backend/src/security/secretRules.ts`, `ai/{builderKeys,securityScan}.ts`, `security/egress/dataClassification.ts`, `routes/browserBuilder.ts`, `browserBuilder/guards.ts` | `secretRules.test.ts`, `builderKeys.test.ts`, `guards.test.ts` |
| Packages | `backend/src/ai/{packageAdvisories,packageGraph}.ts`, `routes/browserBuilder.ts`, `browserBuilder/{packages,runner}.ts` | `packageAdvisories.test.ts`, `packages.test.ts` |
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
| 3D page while nothing moves | 0 frames drawn in 1.5 s |
| Package lookup, eight packages, live | 1.8 s the first time, under 1 ms again. It runs beside the checks; at the end it can hold a build 2.5 s at most |
| Check on what is sent to the model, 1 million characters without keys | 12 ms before, 31 ms now: under 0.4 ms for a 20,000 character message |
| Scan before a push, 120 files, 1.1 million characters | 27 ms before, 84 ms now |
| Hiding keys, same files, no key in them | 1,149 ms in the first version, 136 ms now, on a busy PC. New work: there was none before |

A request with no 3D, package list or table runs none of the new checks except the wider key list, and makes no more
model calls than before. The skills are longer, which costs only the requests that pick them.

## Real browser check

three.js 0.170.0 and the kit's chair, in the app's built-in browser, on a local page: loading, drawing, a part moved by
2 cm reported with the exact move back, the page error raised by `mustBeWhole`, exploded view and return, a label that
stays put when the model turns and doubles in size, a 1200 px picture, timeline seek, frames, playing and scrolling, and
all graphics memory freed. Second round, same page: four real models attached through the worker (Draco, 10 MB, animated);
twelve materials, textures, light, shadow, a wrapped label, thirty copies, saving, a click that picks one part, a turn of the
camera that picks none; the simplified figure beside the original; pinning (undone cleanly), layout glide, morphing, typing with
joined emoji, line splitting, dragging, soft wheel. It found one fault, now mended: a link or picture could not be dragged. It found one fault, now mended: after an exploded view closed, clicks missed until the next
frame. The pane drew only a few frames a second while hidden, so smoothness on a real screen was **not** measured.

## Release and rollback

The website and the API can go in either order: without the new API route, package results are said to be unchecked. No
migration, setting or key is needed. Going back is reverting the commit; an app already built keeps its own files.

## Test runs (2026-12-23, this PC)

| Run | Result |
|---|---|
| Type checks, both projects | No errors |
| Frontend suite | 2,318 tests: 2,312 pass, 1 skipped, 5 fail |
| Backend suite, first half (AI, security) | 2,214 tests: 2,206 pass, 7 skipped, 1 fail |
| Backend suite, second half | 4,011 tests: 4,001 pass, 7 skipped, 2 fail, 1 timed out |
| Mission check | Passes |
| Production build of the website | Passes. The first try failed on two lint errors in `model3d`, now mended |

Failures, none in code changed here: six need Python, which is not installed on this PC (`tableResources`, `autostart`
two, `controls`, and the two Python project tests of `existingSource/change`); `privateR2DependencyReachability` fails
because of `routes/computer.ts`, which another session is mending; one video test and one Chromium test failed while
everything ran at once and pass alone.

## Second pass: state when work paused (2026-12-23)

- Type checks of both projects: no errors. Frontend suite: 2,355 tests, 2,349 pass, 1 skipped, 5 fail (four need Python, one
  is the video test that fails under load), run before the last three commits; the tests of the parts changed since then pass.
- Backend, AI and security half: 2,223 tests, 2,215 pass, 7 skipped, 1 fails (`privateR2DependencyReachability`, known). It
  ran before weak spots were wired into `ai/pipeline.ts`; no test covers that wiring yet.
- Backend, other half: not finished; 2,043 passed and 2 failed (both need Python) when this was written.
- **Still open:** a production build of this state; a compressed model in the built website; weak spots in the two other
  server paths (`existingSource/change/service.ts`, `synthesis/universalExecution.ts`); the package lookup in all three server
  paths (only Builder has it); the mission check. The test tables above this section are from the first pass.
