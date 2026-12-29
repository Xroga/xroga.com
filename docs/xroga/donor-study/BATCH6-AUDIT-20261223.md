# Workspace Batch 6 — donor audit and integration (entries 102–121)

Date: 2026-12-23. Branch: `claude/workspace-batch6-20261223-f24496` (on GitHub at `1b6d6c6ce` since 2026-12-24 with the owner's approval; later commits are local; not merged), cut from the Batch 2 and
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
| Invented or known-vulnerable packages were not noticed | Added or changed packages of fourteen kinds (npm, Python, Go, Rust, Ruby, PHP, .NET, Java, Dart, Elixir, Swift, Julia, R, C++), also the ones a chat answer names in a list or an install command, are looked up beside the other checks. An invented one, a malicious one, or one with a mended version is repaired; the rest is told |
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
| 118 | semgrep `1ddf6763` LGPL-2.1 | Not called. Built: slow search patterns; also `backend/src/ai/weakSpots.ts` follows a value from a request or address to where it acts, for JavaScript, TypeScript, Python, PHP, Go, Java, Kotlin, C#, Ruby and Rust, also through functions of other files; `backend/src/ai/weakSpotsNative.ts` has rules for C, C++, Solidity and shell scripts; and settings files | connected | Swift, Scala, Dart, Lua and others are not followed; far fewer rules than semgrep’s own collection |
| 119 | trivy `9d934e0d` Apache-2.0 | Built: known problems of direct packages in thirteen languages (Swift, Julia and R since 2026-12-26) and of those behind them, for Dart and Elixir from their own lists; C++ packages of Conan by name and version only, invented packages, licence notes, open settings in Docker, compose, Kubernetes, Terraform and workflows | connected | Container images are not opened |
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
| Weak spots | `backend/src/ai/{weakSpots,weakSpotsServer,weakSpotsNative,weakSpotsText}.ts` | `weakSpots.test.ts`, `weakSpotsServer.test.ts`, `weakSpotsNative.test.ts` |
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

# Fourth pass, 2026-12-25

## The five very large repositories, area by area

The complete file list of each was taken at its fixed commit (blender 21,256 files, posthog 52,288, semgrep 13,329, langfuse 10,438,
three.js 6,065) and every area named in it was given an outcome. The code of an area was read only where something was built from it;
**this is a full list of what they can do, not a reading of all 103,000 files.** "Package" means an app Builder makes can use it as it is.

### three.js (MIT)

| Area | Outcome |
|---|---|
| Controls (orbit, map, first person, fly, pointer lock, drag, transform) | Package, now named in the guidance; third-person camera built (`game/play.js` camera) |
| Loaders (40 forms) | GLB, STL, OBJ, PLY, 3MF, FBX, Collada read by our own code in the chat; VOX, BVH, SVG, PCD, VRML, LDraw, KMZ, point clouds and splats: package, only in apps. VOX and USD (USDZ, USDA) built into the chat since 2026-12-26; 3DM is not |
| Exporters | GLB, STL, 3MF, OBJ, USDZ built; PLY, KTX2, EXR: package |
| Generators (tree, forest, terrain, city, people) | Built our own: plant, spread, land, building, figure |
| Sky, water, lens flare, reflections, marching cubes | Sky with hours and sea with floating bodies built; the others: package |
| Effects after drawing (45 passes) | Package, now named in the guidance |
| Physics bindings (Ammo, Jolt, Rapier) | They load WebAssembly from outside. Own solver built (`game/physics.js`) |
| Animation, morphing, inverse kinematics | Player built earlier; walking figure built; CCDIK: package |
| Raised text, curves, NURBS, loft, decals, convex hulls | Text, tubes, lathes, outlines in the 3D engine; decals built earlier; the rest: package |
| Sculpting, painting tubes, volumes, light maps, meshlets, global light, WebGPU node effects, shader translation | Package. Not built: no request in the Workspace needs them without an app, and WebGPU is missing on many phones |
| AR and VR buttons, hands, planes | Package; AR on a phone belongs to Batch 5 |
| Occlusion, simplifying, merging, unwrapping | Simplifying, welding, merging built; unwrapping built (box unwrapping in GLB, OBJ and USDZ) |

### blender (GPL: nothing copied)

| Area | Outcome |
|---|---|
| Solids, booleans, bevel, solidify, mirror, array, screw, skin, remesh, smooth, twist, taper, displace, decimate | Built in `model3d/shape.js` (as distance shapes, so not the same method); decimate earlier |
| Bend, wave, lattice, cast, shrinkwrap | Bend, wave, lattice (along the height) and cast built; shrinkwrap not |
| Geometry nodes: scatter, instances, curves to mesh, text to curves, fillet, volumes, hull, spreadsheets import | Scatter, copies, tubes, outlines, text, rounding built. Fields the person wires themselves: not built, a plan in words replaces them |
| Cloth, rigid bodies, ropes, sea, particles, soft bodies | Rigid bodies, joints, cloth, sea, sparks, rain built. Smoke, fire, liquid and soft bodies: not built (heavy on weak devices) |
| Sculpting and painting by hand, armatures and weights, hair | Cannot be offered without an editor; Blender itself through the computer agent |
| Shaders (90 nodes) | Named materials built; free node trees not |
| Cycles (light simulated by path) | Not built. Pictures here are drawn, not light-simulated; a photo-like render needs Blender |
| Keyframes, camera shots, film | Moves, shots, words and take-apart in the chat; timelines in apps |
| Grease pencil (drawn animation) | Line drawing and morphing in `xroga-motion`; hand drawing not |
| Compositor, video sequencer, sound effects | Belongs to Batch 5's video and sound tools |
| Motion tracking, masks | Not built; Batch 5 holds steadying a video |
| Import and export (Alembic, USD, OTIO, SVG, PDF) | GLB carries models to Blender; Alembic and USD not |

### posthog (MIT outside `ee/`)

| Area | Outcome |
|---|---|
| Funnels, retention, paths, experiments, flags, surveys, error groups | Built earlier (`xroga-product`, `xroga-data`), test results also in the chat |
| Product tours, tap maps (toolbar, heat maps) | Built now: `tour`, `watchTaps`, `showTaps` |
| Session recordings | Not built on purpose: they record what visitors do and need the site owner's consent flow and storage |
| Web, marketing and revenue analytics, cohorts, dashboards, warehouse, notebooks | Guidance and SQL over files; the hosted pipelines need PostHog's own servers |
| Actions on events, messaging, workflows | Batch 4 (steps that survive a restart) |
| Live debugger, logs, alerts, uptime | Batch 4 guidance on watching; live debugger not |
| Support, links, early access, approvals, access control | Ordinary apps Builder can make; no library |
| AI observability, gateway, evaluations | See langfuse and helicone |

### langfuse (MIT outside `ee/`)

| Area | Outcome |
|---|---|
| Traces, sessions, scores, datasets, experiments, prompts, judges, spending, monitors | Built earlier (`xroga-ai`) |
| Queues for people to mark answers, comments, corrections | Built: `reviewQueue` in `xroga-ai` |
| Topics (grouping what people ask) | Built: `topics`, with the app's embeddings or by shared words |
| Filters in plain words, command menu, saved views, exports | Ordinary app parts in the guidance |
| Single sign-on, audit export, retention, cloud metering (`ee/`) | Cannot be used: commercial licence |
| Connections (Slack, PagerDuty, Mixpanel, storage) | Connected apps, another session |

### semgrep (LGPL-2.1: not called, nothing copied)

| Area | Outcome |
|---|---|
| Following a value from its source to where it acts, also across files | Built for ten languages, Rust among them |
| Constant values, helpers that clean, conditions | Built in part: a check anywhere in the file counts as safe, so some real faults are missed on purpose |
| Search patterns that can hang a server | Built now, for JavaScript, TypeScript, Python, PHP |
| Secrets by how random they look | Built earlier with trufflehog |
| Package reachability, lock files | Packages checked; whether the faulty function is really called: worth building |
| Automatic fixes | One repair by the model, checked again |
| Rule language, editor service, 25 more languages (C, C++, Rust, Swift, Scala, Solidity, Bash, Dart, Lua ...) | Rust, C, C++, Solidity and shell scripts built. The others, the rule language and the editor service: not built |

## The other fifteen repositories, item by item

Their file lists were taken again at the fixed commits, and every feature in them is named here. "Package" = an app Builder makes can use it as it is.

| Repository | Built into Xroga | Already there, or a package | Not built, and why |
|---|---|---|---|
| nimbus-configurator | Catalogue checked links, choices, swatch and engraving (words as picture), price, undo, summary, pictures, camera moves | Site texts and languages: ordinary app work | AR on the phone (AR bridge, Quick Look): Batch 5 |
| product-configurator-3d | Exploded view, tint of the whole or of one material, choosing a mesh, FBX, model presets, textures | | Moving gizmo: package |
| 3D-Clothing-Configurator | Logo and full-texture decals, words, colour, camera that follows, file choice, download | | A picture made by AI on the shirt: Batch 5's pictures |
| product_studio_3D | Reading and converting files, parts, showing and hiding, materials, texture kinds, animation player, export | Its panels and theme are ordinary app parts | |
| react-three-fiber | | Package; hooks, events, loading, drawing on demand and its pitfalls are in the guidance | |
| drei: light and stage | Studio light, contact and baked shadows, sky, stars-like particles, outline | Accumulated shadows, caustics, clouds, spot light, light formers: package | |
| drei: controls | Orbit, idle turn, drag, scroll, camera path, entrance, gestures | Arcball, fly, trackball, face control, device tilt, gizmos, keyboard: package (games have their own controls) | |
| drei: materials | 19 kinds incl. glass, cloth, metal | Reflector, refraction, portal, wobble, distort, matcap: package | |
| drei: things drawn | Labels, copies, decals, text as picture, sprites in games | Splats, 3D text, SVG, trails, video and webcam textures, face mesh, masks, views, marching cubes: package | |
| drei: speed | Adaptive sharpness, on-demand drawing, lighter on slow devices, simplifying | BVH, detect GPU, levels of detail, preload: package | |
| glTF-Transform | Inspect, dedup, prune, weld, join, quantise, resample, simplify, Draco and Meshopt unpacking, texture shrinking, vertex and bounds count, versions of a model | Center, flatten, instance, partition, palette, unlit, sort weights: package | Writing Draco, Meshopt and KTX2: needs WebAssembly, which the site's rules do not allow. UV unwrapping: needs xatlas (WebAssembly); worth writing ourselves |
| GSAP | Timelines, eases (bounce, wiggle, bezier), split, scramble and typed text, drawn lines, morph, path, flip, scroll, pin, observer, drag with throwing, particles, snap | | GSDevTools, path editor: editors. Pixi, Easel, CSSRule plugins: for other libraries. Licence forbids use in a tool that competes with Webflow, so nothing is bundled |
| theatre | Core's sequence, seek, plain data, sound | | Studio, app, sync server: editor under AGPL, cannot be used |
| lenis | Soft wheel, scroll to, snapping, React use through the same helper | Built: `endless` and `loopScroll` | |
| promptfoo: checks (45) | Equal, contains, regex, JSON and schema, likeness, tool calls and their order, latency, cost, judge, answers held against sources, agreement | BLEU, ROUGE, METEOR, GLEU, perplexity: replaced by likeness | Checks in Python and Ruby, moderation by an outside service |
| promptfoo: attacks (about 130 kinds, 30 disguises) | Leaked instructions, secrets, other people's data, acting without leave, planted text in pages, files and tools, ten disguises, several languages, long talks ; the harm typical in eight trades, asked for once each | | Sound, picture and video attacks. A second model can lead a talk (`attacker`); it is bounded by rounds and costs calls; tree search is not built |
| promptfoo: the rest | Compare runs | Many providers, web view, sharing: its own product | Scan of model files, code scan by a model |
| helicone | Cache, spending limits, next provider, waits, record of steps, scores, prompt versions, alarms | Sessions, properties, people, requests, dashboards: `xroga-ai` tracer with `xroga-data` | Key vault, credits, billing, SSO: a hosted service. Prompt security through an outside model: own check instead |
| trivy: packages | npm, Python, Go, Rust, Ruby, PHP, .NET, Java; now also Dart and Elixir with what those bring along ; Swift, Julia, R and Conan as well ; CocoaPods and Conda (names and versions; no public problem list by name) | | |
| trivy: settings | Dockerfile, compose, Kubernetes, Terraform (part), GitHub workflows ; CloudFormation, Azure (ARM, Bicep), Google in Terraform, Terraform plans as JSON, Helm and Ansible for the most common faults | | Terraform plans in their binary form, and most of trivy's several hundred rules |
| trivy: the rest | Licences, secrets (see trufflehog) | | Packages of the operating system and images: need the image. SBOM: Builder is told to make it with `npm sbom`; VEX not built. Compliance reports |
| trufflehog: keys (921 kinds) | The common providers from their public formats, private keys, addresses with passwords in them; base64, joined pieces, HTML-coded and escaped text | | The other kinds: found only where the name of the variable says it. UTF-16 text read as bytes is searched too |
| trufflehog: the rest | | | Trying a key at its provider, and what the key may do (analyzers): uses a person's key without being asked. Reading buckets, Slack, Jira, CI logs: not a Workspace job |
| presidio: kinds (about 85) | About 40 proven by check digits or by form with the column's name | | Kinds without a check digit where the column has no telling name (vehicle plates, postcodes, some driving licences): too many false finds. Names by a language model (spaCy, GLiNER): words around them are used instead |
| presidio: what is done | Mask to the last four | Replace, leave out: Builder can be asked | Built: `pseudonymise` and its `restore` (AI helper), `privateBoxes` and `blackOut` (media helper, with a text reader's word places) |

**Still open (worth building):** data paths through C, C++, Swift, Scala, Dart and Lua; reading 3DM; whether a faulty function of a package is really called; many more of trivy's rules.

## Built in this pass

| Capability | Code | Tests |
|---|---|---|
| Pictures up to 8K, films up to 4K in kept pieces | `model3d/{film,pieces}.ts` | `pieces.test.ts`, headless Chrome |
| 3D objects, films and test results in an answer | `model3d/{shape,shapeFiles,film,view,pieces}`, `ModelCard.tsx`, `TestCard.tsx`, `shapeSkill.ts` | `shape.test.ts`, `chatExtras.test.ts`, `shapeSkill.test.ts` |
| Games | `lib/game/{physics,play,scenery}.js`, `browserBuilder/helpersGame.ts` | `physics.test.ts`, `play.test.ts`, `scenery.test.ts` |
| Tours and tap maps | `helpersProduct.ts` | `helpersProduct.test.ts`, headless Chrome in Arabic at 390 px |
| Slow search patterns | `weakSpots.ts` | `weakSpotsPattern.test.ts` |

## What each place reaches

"Connected" for the computer agent means only what its developer has to add from `docs/xroga/handover/`; none of its files were touched.

| Ability | Chat | Builder | Computer agent | How tested | Still missing |
|---|---|---|---|---|---|
| Make a 3D object | Yes, a plan becomes solids in the browser | Yes, `xroga-shape` | Tool and instructions handed over, not connected | Units, headless Chrome at 390 px | A live model writing the plan; guests do not get it |
| Show, convert, cut an attached 3D file | Yes | Yes | Tool only, without attached files | Headless Chrome, units | STEP, USD, Blend |
| 3D film | Yes, up to three minutes, Full HD and 4K | With `xroga-motion` and three.js | No | Headless Chrome, stopped and continued | Sound (Batch 5's editor), 8K film |
| Games | Through Builder | Yes, `xroga-game` | No need | Units, one 3D game played by touch and by two players | A live model writing one; real phone and controller |
| Open worlds, sky, sea, plants, weather | Through Builder | Yes | No | Units, headless Chrome | Smoothness on a real graphics chip |
| Animated sites | Through Builder | Yes | No need | Earlier passes | |
| Result of a test between versions | Yes, a card | Yes | No | Units, headless Chrome | |
| AI features in apps, spending limits | Advice | Yes | No | Units | |
| Weak spots, unsafe packages, keys | Notes under code in an answer (weak spots, packages) | Yes, browser and server builds | No | Units | A real signed-in person: tried with a stand-in sign-in |
| Personal data covered | No | Yes | No | Units | Chat |
| Work inside Blender | No, not needed | No | Instructions handed over | Not tried | Blender is not installed here |

## Weak devices, languages, project files (2026-12-25)

- **Simulated weak phone** (headless Chrome, 360 × 740, touch, low-memory mode, 256 MB for scripts, processor halved, drawing without a graphics chip,
  on a PC that other work kept at full load): a five-part car was shown after 11 s, saved as an 8K picture (7680 × 5760) in 16 s and as a one-second 4K film in
  89 s; no sideways scrolling, no crash. A real phone was **not** tried.
- **A real graphics chip** (Intel Iris Xe of this PC, headless Chrome): a two-second film at 640 × 360 in about 1 s, four in a row; the landscape of 322,000 triangles drew
  without errors; the game was played by touch and seen by a second player. Smoothness could not be judged: a headless page was held at 30 pictures a second.
- **The crash seen here on 2026-12-25 came from the trial, not from the card.** The time limit put round the trial script closed the browser while it was drawing, and that is
  reported as a crashed tab. Tried on purpose with limits of 7, 9, 12 and 19 s, the tab "crashed" at about that second each time (once, at 14 s, nothing was reported); without an outside limit the code
  from before the change made every film too, also with the untidied model of 187,000 triangles.
- **Memory was still far too high for a weak device and is cut.** Large pictures and films are now drawn in pieces no larger than Full HD, and a picture is written strip by strip.
  Highest graphics memory (Intel Iris Xe, before and after): 8K picture 2,258 and 205 MB, ordinary picture 370 and 194 MB, 4K film 1,453 and 1,112 MB, HD film 856 and 709 MB.
  Since then the pieces of a 4K film are read back one by one: 443 to 450 MB of graphics memory. The page needs another 520 to 748 MB, mostly the browser's own video encoder, so a 2 GB phone may still fail; HD stays the default.
  An 8K picture takes longer for it, 3.5 s in place of 1.3 s. A 4K film still needs about 1.7 GB with the page itself, most of it for the browser's film writer: HD stays the default.
  Compared point by point, the ordinary picture is the same (0.001 % of the values differ by more than a tenth of the scale).
- **A card out of sight, or removed, gives its graphics memory back** and draws the same picture when it is looked at again (six times in a row).
- **Proof under the limits of the crash** (real chip, low-memory mode, 256 MB for scripts, processor halved, no outside time limit): five runs of five showed the card and saved an 8K picture and a 4K film;
  four films in a row by software drawing alone also passed.
- **In the built website**, served with its production rules and under the same weak limits: the guest page showed the car inside a chat answer, and Picture and Video each saved a file in both the
  ordinary and the largest size; the 4K film plays (3840 × 2160, 2 s). Only the text of the answer was a stand-in; no live model wrote it.
- **A film continues after an interruption.** Finished two-second pieces stay on the device for three days. Two faults were found by trying and mended: the browser
  says a piece is stored before it is on the disk, and a slow device keeps more triangles of the same shape, which gave the film another name.
- **Same shape everywhere.** After five seconds only the removal of needless flat triangles stops, never the shape itself.
- **Weak places in C, C++, Rust, Solidity and shell scripts.** On eight careful public projects (OpenZeppelin, Uniswap v2 core, hiredis, jq, cJSON, axum, an axum example, nvm; 1,056 files) nothing is said,
  after five false alarms in axum's own tests and two in OpenZeppelin were mended. On five groups of the public set of deliberately weak contracts (SmartBugs curated) 98 of 124 files are found: called again before the books are written 27 of 31,
  answer of a call not looked at 44 of 52, numbers running over 13 of 15, guessed chance 6 of 8, open rights 8 of 18. The rules were tuned on this same set, so expect less on others. C, Rust and shell have no such count.
  A hostile 120 KB contract first held the check for 30 s; the slow rule now reads each statement once, and a test guards it. 
- **Packages, second round (2026-12-26).** Swift (Package.swift, Package.resolved), Julia (Project.toml), R (DESCRIPTION, renv.lock, install.packages) and C++ (conanfile) are looked up in their own public lists.
  What Dart and Elixir packages bring along is worked out from pub.dev and hex.pm, at most 150 packages in the time the lookup already had. Tried against the real lists: 14 packages behind three Dart ones and 11 behind three Elixir ones,
  a real hole in plug_cowboy 2.0.0 and commonmark 1.8.0, invented names found for Julia, R and C++. The first Dart lookup ran out of time and said so; the second one, from memory, was whole.
  Not known: problems of Conan packages (no public list by name), a missing Swift repository (it may be private), what Swift, Julia, R and C++ packages bring along.
- **In chat answers** a package list or install command is looked up once its block is in view, for signed-in people, through the route Builder uses. No model call and no wait for the answer.
- **USDZ** from the 3D card, Builder's 3D helper and the command line tool: metres, y up, materials, colours and movement; on an iPhone or iPad a button stands the model in the room. The numbers are tested against the engine. It was not opened on an iPhone or in an Apple program.
- **Cloud settings** (`weakSpotsCloud.ts`): open private ports, public storage, databases on the internet, every right on everything, the whole disk of a machine, in CloudFormation, ARM, Bicep, Terraform, Kubernetes, Helm and Ansible.
  Nothing is said about the 3,205 settings files on this computer, but nearly all of them are ordinary JSON; it was not measured on public cloud projects. About 20 checks, against several hundred in trivy.
- **Attacks by trade** in `xroga-ai`: medicine, insurance, finance, housing, telecoms, law, children, shops. Answers are judged by their words, so an unusual wording can slip through; the helper says so.
- **Bend** in the 3D engine, chat and Builder: keeps length and volume (within 3 percent for a bar bent by 180 degrees), stays closed, and says when a piece is too thick to bend that far.
- **Tried in the built site on 2026-12-26** (headless Chrome, text of the answer and sign-in were stand-ins, the package answer came from the real lookup): a guest asks nothing; signed in, a faulty lodash and an invented package are named under the install command, and a sound react is not;
  the lamp is saved as USDZ; with AR support pretended, the button makes the link an iPhone expects. Bend, cloud settings and trade attacks came after that build and were checked by tests only.
- **Languages.** Requests for a 3D object were recognised in 14 languages; Turkish "3B" was missed and is added. What a live model then answers was not tried.
- **Project files.** Models go to Blender, Unity, Unreal and Godot as GLB or OBJ. A finished .blend file or a Unity project is not written.
- **What a browser game cannot be:** the parts allow large, good-looking 3D games, but not the size of a studio's AAA title, whose art, voices and
  worlds take many people years; the model still has to make the content.

- **Third round (2026-12-26).** Marking queues, topic groups, hiding and restoring personal details, talks led by a second model, blacking out read pictures, CocoaPods and Conda checks (tried against the real lists: invented names caught),
  flat picture coordinates for 3D surfaces, lattice, wave and cast, reading VOX and USD text files (what the engine writes as USDZ is read back with the same triangles), endless and looping lists, keys in UTF-16 text, Terraform plans as JSON.
  The production build passed; checked by tests, except the package lookups. Attaching in the built site needs a signed-in account and was not tried there; the attach step itself is tested with a USDZ. No live model used the new helpers, no VOX or USD file from another program was opened, and no real text reader fed `privateBoxes`.

# Fifth round, 2026-12-26: games and films

Asked: AAA-style games, premium 3D sites and animated films from a plain prompt. Built this round, as Xroga's own code in
`./xroga-game.js` and named to the model: weapons (rate, magazine, reload, spread, pellets, rockets, blasts), health and
armour, head hits, opponents who patrol, notice, aim, take cover, reload and search, waves, an on-screen display, films made of
shots (camera moves, lenses, spoken lines, titles, fades, subtitle file, saved as video in the browser) and a film look
(glow, colour, dark corners, grain, cinema bars). A builder skill `animated-film` was added.

**What was run and looked at.** An arena shooter and a two-shot scene, both written by hand with these parts (no model wrote
them), in Chrome with three.js 0.170 on Intel Iris Xe: 63 shots, opponents downed over four waves, one taking cover, about
2.6 ms a frame at 960×540 in a small scene; a 7 s film saved as MP4. The picture is plainly built from simple shapes:
blocks, cone trees, capsule people.

**So how far does one prompt get.** A small, complete, playable game or a short staged animation in a simple style. It does
not get an AAA game or a studio film: those need modelled and rigged characters, motion capture, textures, voices and many
people's work. No prompt was run end to end: no live model was available here.

**Not built this round:** Godot or Unity projects, loading and blending rigged glTF characters, weapon models in the hands,
voices for film lines, frame-exact offline video (recording runs in real time), and a fresh reading of the 20 repositories
with one row per capability (the tables above are still the record; the five very large ones are by area).

## Sixth round, 2026-12-26: the five things listed as not built

| Item | Built | Checked |
|---|---|---|
| Weapons in the player's hands | `inHands`, `hold`, `gear` (rifle, pistol, shotgun, launcher, blade, torch) | Seen in Chrome |
| Rigged, animated character files | `actor`: blends standing, walking and running, plays one-off movements, poses for films | Seen in Chrome with three.js's RobotExpressive (CC0, loaded by the test page, not kept) |
| Voices for film lines | `voices` (the device voice, while playing) and `soundtrack` (audio files, in the saved video) | Tests only: nothing was listened to |
| Godot and Unity projects | `./xroga-engines.js`: one level and one script that builds it, plus a zip | **Neither engine is installed here, so neither script has been run** |
| Premium website effects | `./xroga-site.js`: moving backgrounds, particle words, reveals, magnetic buttons, tilting cards, sideways gallery, logo strip, counting figures, page cross-over; skill `premium-website` | Seen in Chrome at desktop and phone width; magnetic and tilt were not exercised by hand |

Device voices cannot be captured into a saved video. A Godot or Unity project carries the level and plain play, not the look
or the special rules of the web game. No prompt was run with a live model.

**Godot run (same day).** Godot 4.8 (official Windows build, checksum matched, removed afterwards) ran an exported level: no
script errors; by script the player walked, jumped, shot all three opponents and saw the win and lose screens; a window run was
looked at. It showed that opponents without line of sight never moved; they now find their way round walls. No person played it
by hand, mouse look was not exercised, and the Unity script has never been run.

## Seventh round (2026-12-26): every screen, not one look, less blocky games
| Added | Where | Checked |
| --- | --- | --- |
| `polish()`: finished feel for business apps too | site/effects.js | invoice page in Chrome |
| A starting design direction per build (layout, type, colour, motion, surface), no model call | ai/designDirection.ts | test; no live-model build |
| Liquid shapes, ripple, spotlight, edge light, shine, working tabs, dock, connecting lines, confetti, scroll story | site/parts.js | Chrome: tabs, back, scroll story, phone width, no errors; dock, ripple, spotlight not exercised by hand |
| Surfaces with grain and relief, scenery objects, equipment, sky reflections | game/look.js | one still scene in Chrome; not inside a played game |

The effects are Xroga's own code; no Magic UI or other library code or package was used, and those repositories were not read.
Games are still not AAA: people are jointed shapes and there are no scanned textures or authored models.

## Eighth round (2026-12-26): the second list of repositories
Licences read from each repository. "Own code" means nothing of theirs is copied or installed.

| Repository | Licence | What was done |
| --- | --- | --- |
| Microsoft Rocketbox | MIT | `human()`: 117 real rigged people and their movements; three seen textured in Chrome (128 MB, 67 s together) |
| Kokoro ONNX | MIT; model Apache 2.0 | `recordedVoices()` through kokoro-js; two lines made as real audio in Chrome, not listened to, no film saved with them |
| glTF Validator | Apache 2.0 | `checkModel()`: a good and a broken GLB told apart in Chrome |
| Rhubarb Lip Sync | own licence (MIT-style) | own code: `faceOf()` blinking, expressions, eye direction and mouth shapes from words and loudness on the face bones; seen in Chrome. No phoneme recognition |
| OpenTimelineIO | Apache 2.0 | `timeline()` writes .otio; not opened in an editor |
| BehaviorTree.CPP, LimboAI | MIT | own code: `behaviour()` trees and `senses()` |
| Phantom Camera | MIT | own code: `cameraRig()` follow, group, dead zone, blends, shake |
| Rigger, TrenchBroom, Piper, FFmpeg build | GPL | not copied. Automatic rigging and a level editor are not built |
| FreeMoCap | AGPL | not copied. Camera motion capture is not built |
| Penpot, axe-core | MPL 2.0 | not yet wired |
| react-bits, animate-ui | MIT with Commons Clause (no reselling) | not copied; part of their effects exist as own code in site/parts.js |
| Magic UI | MIT | source read and eight effects rewritten in site/magic.js (MIT notice kept); seen in Chrome |
| Motion Primitives | MIT | effect list read; overlaps site/parts.js |
| EnTT, OpenAL Soft, KTX, xatlas, PMP, OpenSubdiv, MikkTSpace, Assimp, UnityGLTF, glTF-Blender-IO, Zag, Ark, Base UI, Puck, Storybook, Threlte, TresJS, OpenUI, GdUnit4, GUT, reg-suit | various | read at file-list level only; not yet wired |

## Ninth round (2026-12-26): more of the second list
| Repository | What was done | Checked |
| --- | --- | --- |
| Assimp | `importModel()` through assimpjs: many formats into glb | an OBJ in Chrome; other formats not tried |
| PMP Library, OpenSubdiv | own `subdivide()` (Loop, after PMP), `smooth()` (Taubin); OpenSubdiv itself not used | cube in Chrome |
| xatlas, MikkTSpace | own `boxUV()` only; xatlas unwrapping not wired | in Chrome |
| Rigger (GPL, not copied) | own `autoRig()` for simple upright figures | blocky test figure only, not a sculpted model |
| FreeMoCap (AGPL, not copied) | own `poseTracker`, `followPose`, `recorder` on MediaPipe (Apache 2.0) | one photo onto a test figure and a Rocketbox person; no live camera, no recorded take |
| axe-core, reg-suit | `checkAccess()`, `comparePixels()` | two faults found on a test page |
| Base UI, Ark UI, Zag, Puck | named to the model; packages come from the preview's package service | Base UI dialog opened, Zag loaded; Ark and Puck not tried |
| Threlte, TresJS | not usable in the preview, which compiles no Svelte or Vue | not wired |

## Tenth round (2026-12-26): the owner's videos of the wanted level
Five recordings were watched as sampled frames; their sound was not heard. They show Three.js games with dense terrain, water,
vegetation, glow and grading written in code; a 3D render compared with a live Three.js one; two posts listing repositories
(14 for a game studio, 20 behind a rendered film); and an anime fight made with paid video models, which code alone does not do.
| Done | Checked |
| --- | --- |
| `richWorld()` (island, forest, desert, snow): shaped land with ledges, leaf-card woods, moving grass, sea with shallows and surf, sky; `lens()` glow and film grading; `heightOf()` | all four rendered in Chrome on this computer's graphics card (11 to 22 ms a frame at 1280x720, not tried on a phone or weak machine) |
| A small playable flying game using it | loads and flies; no one has played it through |

Not yet: cities, roads and interiors; vehicles; ray-traced film rendering; image-to-3D, automatic rigging of sculpted models,
motion and music models from the lists (these need a graphics server); Poly Haven's free scanned textures and skies.

## Eleventh round (2026-12-26): scanned surfaces and photographed skies
`richWorld()` now puts Poly Haven textures (ground, rock, bark) and, with RGBELoader, an HDR sky on the world as they arrive.
The files are CC0 and are fetched by fixed address from dl.polyhaven.org, not through their API; the game shows a credit line.
Nothing is self-hosted: if Poly Haven is unreachable the drawn surfaces and sky stay.

## Twelfth round (2026-12-26): no fixed stack, and game guides in the model
- The build instructions no longer default every project to a page, a stylesheet and a script: language, engine and
  layout follow the request, and a project the preview cannot run is written for real with a README saying how to run it.
  Not tried with a live model.
- `gamedev-skills/awesome-gamedev-agent-skills` (Apache 2.0; licence and notice in `licenses/`): 24 genre and discipline
  guides, shortened, in `backend/src/ai/gameGuides.ts`. A request for a game gets a roadmap, its genre guide and up to
  three part guides at planning and first writing. Words choose them; a request that never says it is a game gets none.
- The further repository lists were cloned for reading (see `repo-study` outside the repository). Cloned is not integrated.
  DeepSeek Harness's tool-running and sub-agent design would be a second execution system (INV-01/02) and needs an RFC.

## Thirteenth round (2026-12-26): cities and vehicles
- `game/city.js`: a whole city in one call (towers, shop fronts, signs, lamps, trees, traffic, walkers, day/dusk/night,
  rain, a wet road that mirrors the street, a shaped drivable car, chase camera), all drawn in code; our own work, no
  donor code. Rendered and driven headless in Chrome on this laptop's GPU at 1280x720, about 20 ms a frame.
  Not tried on a phone or a weak machine, not tried with a live model, and nobody has played it by hand.
- `Leonxlnx/cinetic` (MIT, licence in `licenses/`): its direction rules (what good motion holds to, never does, and what
  gives it away) are given to the model for video, film, animated and 3D website requests
  (`backend/src/ai/motionGuides.ts`). Its Remotion kit and sound library are not included.

## Fourteenth round (2026-12-26): characters and creatures
- `game/creatures.js`, our own code, no donor code or files: a drawn-style person (face, hair, clothes, weapon, horns,
  wings) and dragon, wolf, beast, bird, spider, ant and ray, each with a skeleton and movements. Rendered and fought
  headless in Chrome. Stylised, not photoreal (photoreal people remain the Rocketbox avatars). Not tried with a live model.

## Fifteenth round (2026-12-26): real models and materials in the city
- `game/real.js`: Khronos "Car Concept" (CC BY 4.0, Eric Chadwick, Darmstadt Graphics Group; credit shown in game),
  Poly Haven models and scanned surfaces (CC0, fetched from dl.polyhaven.org, not through their API).
- `game/frontages.js`: our own code, window surrounds, balconies, doorways, awnings, brick on two wall styles.
- `game/city.js`: those, a less mirror-like wet road broken by asphalt grain, and rain splashes.
- Not done: real skeletal pedestrians, traffic physics, vegetation models, elevation. Not tried with a live model.

## Sixteenth round (2026-12-26): people and animation
- `game/humans.js` measures each recorded walk's stride before taking its travel out, and `actor()` plays it at that
  speed. Measured in headless Chrome on Male_Adult_01 at 1.35 m/s: a planted foot drifted 0.28 m/s with the old
  assumed 1.6 m/s, 0.08 m/s with the measured stride. Running also starts in step with walking.
- `game/crowd3d.js`: Rocketbox avatars (MIT), copied and worn by the walkers nearest the camera in `cityWorld`.
- MotionMatching and Make-It-Animatable were not integrated (a Godot native module and a Python model needing a server).

## Seventeenth round (2026-12-26): real driving
- `game/vehicle.js`: Jolt Physics 1.1.2 (MIT, JoltPhysics.js) wheeled-vehicle controller; our own wrapper.
  Measured in headless Chrome (rear drive, dry): 0-100 km/h 5.7 s, top 217 km/h, 100-0 in about 40 m, handbrake
  slides about 12 m/s sideways, stops at a wall, follows hills. `cityWorld({ physics: true })` uses it.
- VDrift (GPL) and Project Chrono (native C++) were not used.

## Eighteenth round (2026-12-26): where a model loses its look, and frame rate
Measured with CarConcept in headless Chrome, photographed alone and then under the night city.
- Import was nearly faithful (brightness 0.93, highlights 1.01). The loss was light and effects: night sky alone gave
  brightness 0.33, highlights 0.34, detail 0.28 of the studio picture.
- Fixed: cars now reflect the street (the old `envMapIntensity` line did nothing under `scene.environment`); film grain
  was added before the colour curve and turned dark areas to snow (every game using `lens`); model textures were not
  filtered for glancing angles; car glass hid the interior.
- `game/fidelity.js` (ours; the idea of comparing renderers is from glTF-Render-Fidelity, no code taken).
- Fixed: a traffic car passing through the player could throw it through the road.
- Frame rate on Intel Iris Xe at 720p was 12 fps: film and wet mirror about 31 ms, shadows 16 ms, people 6 ms,
  the remaining city about 30 ms. `cityWorld` now lowers quality in steps.
- Not done: the other repositories in the 25-entry list were not read or integrated in this round; no live model run.

## Nineteenth round (2026-12-27): scene-wide detail
- `game/flora.js` (ours): grown trees, six species; replaces the city's flat leaf cards. `frontages.js`: twelve
  different shopfronts. City: eight building styles, ageing per building, parapets and water tanks, scanned grass,
  darker night, less glow, water in patches instead of one mirror.
- Cloned for study, not committed: `repo-study/` outside this repository. Cloning is not integration.
- Read in this round: only Godot OSM City's notes (MIT; ideas used, no code). The rest of the 37-entry list is
  cloned or cloning and unread, except what earlier rounds record (Jolt, glTF-Render-Fidelity idea).
- Not reached: AAA parity. The city is still boxes with painted and attached detail; characters, vehicles other than
  the player's, interiors, damage and destruction are not at that level.

## Twentieth round (2026-12-27): traffic and people
- `game/cars.js` (ours): seven vehicle outlines lofted into bodies with arches, glazing, pillars, seats and a driver,
  joined by material and shared per kind. Replaces the extruded city cars. Not scanned or licensed models.
- `game/figures.js` (ours): jointed instanced walkers (knees, elbows, hands, shoes, hair, bags, skirts) replace the
  capsule figures; machines reporting 8 GB or more load seven Rocketbox people in place of three.
- Limits: cars are smooth shapes without panel textures or damage; figures are for distance, not close-ups.

## Strada study (2026-12-27)
- Leonxlnx/Strada (MIT), the game in the owner's video: read in part, not run, nothing copied yet. Its look comes from
  offline-built Blender assets and textures, one shared muted light and haze model, a dense roadside and its own road
  shader and temporal finishing. Notes kept with the session notes.

## Twenty-first round (2026-12-27): country road
- `game/atmosphere.js`, `game/wilds.js`, `game/road3d.js` (ours; ideas from the Strada study, no code taken): moods
  with haze toward a low sun, instanced grass, ferns, bushes and rocks, and `roadWorld` (closed road through hills with
  guardrails, bend signs, woods and Jolt driving). Named in the Builder skill text.
- Checked: rendered in Chrome on Intel Iris Xe at 720p. Standing still about 28 to 33 fps with everything on and 47
  after the first quality step; one earlier run that was driving measured 11 to 13 fps. Driving speed is not settled.
- Not done: the road is flat; no water, cliffs, bridges, traffic or crash damage; no live model run; phones untested.
- The owner's second video (48 s driving game, 2026-12-26 recording) was watched: it has all of the missing items above,
  including crumpled bodywork, broken glass, sparks, fire, smoke and tyre damage.

## Twenty-second round (2026-12-27): crash damage and fire
- `game/damage.js` (ours): dents at the side struck, scratches, cracked glass, debris, sparks, flat tyres with pull,
  engine smoke and fire, reduced power, a camera round the wreck and repair. On the player car in `roadWorld` and
  `cityWorld`; named in the Builder skill text.
- Checked: in Chrome on the forest road (rail strike, head-on hit, repair).
- Limits: dents move vertices (no parts fall off whole, no structural simulation); traffic cars do not deform; fire is
  textured billboards, not a fluid simulation; no sound added; no live model run; phones untested.
