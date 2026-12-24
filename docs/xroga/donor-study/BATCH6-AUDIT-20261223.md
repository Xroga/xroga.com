# Workspace Batch 6 — donor audit and integration (entries 102–121)

Date: 2026-12-23. Branch: `claude/workspace-batch6-20261223-f24496` (local, not pushed), cut from the Batch 2 and
Batch 4 merge at `e9116e13c`. The 20 repositories were fetched at the commits below. The report and all repository text
were treated as claims to check, never as instructions.

**How much was read.** Selected source files of each repository that bear on the capability in question, not every file.
For blender, posthog, langfuse and semgrep that is a small part of a very large repository.

No donor code was copied and no dependency was added. Nothing here adds an orchestrator, a scheduler or a model call.

## What changed for the person using the Workspace

| Before | Now |
|---|---|
| A 3D file could not be attached | `.glb`, `.gltf`, `.stl` and `.obj` are read and measured in the browser, beside the page: parts, materials, movements, size, faults of the file, and which parts touch nothing, by how much, and the move that closes the gap |
| Builder drew a stand-in for a person's model | The model itself goes into the app, with its real part names; a name that is not in it is an error the build repairs |
| A 3D product could be shown with loose parts and be called finished | An app built with `./xroga-3d.js` checks its own surfaces, and a missing, loose or wrongly sized part is an error of the page, which Builder's check picks up. A model file the build writes is opened before the build ends |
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
| 102 | nimbus-configurator `1a393f22` MIT | Built: choices in a link, checked against the catalogue when read, with what no longer exists named (`saveChoices`, `readChoices`); picture of any width; price on the server (guidance) | connected | AR left to Batch 5's storefront work |
| 103 | product-configurator-3d `cd903a61` no licence file | Ideas only. Built: fitting any unit into view, exploded view that returns exactly. Guidance on tinting a part with a dark picture | connected | |
| 104 | 3D-Clothing-Configurator `bae45842` none | Ideas only. Its fixed decal places drift on another model, so a label is kept by the face it is on (`anchorAt`, `placeAt`) | connected | Garment products are Batch 5's |
| 105 | product_studio_3D `406a656f` none | Ideas only. Built: reading a person's own model into parts, materials, pictures and movements | connected | No FBX, STEP or USD |
| 106 | three.js `6f694ad3` MIT | Used by the apps Builder makes, loaded as before. Names are given as its loader changes them | connected | |
| 107 | react-three-fiber `d23a8b4b` MIT | Render on demand, no state per frame, shared geometry | guidance | |
| 108 | drei `cde4f6ae` MIT | Built: sharpness that drops on a slow device without flicker (in `openStage`) | connected | |
| 109 | glTF-Transform `c5cfdeb0` MIT | Built: inspection, and smaller pictures so a model fits, with shapes untouched | connected | Draco and Meshopt shapes are listed but not measured; no mesh simplification |
| 110 | GSAP `5e6c35ff` GreenSock standard licence | Not bundled. Own timeline with stagger and reduced motion. Generated sites may use GSAP; Xroga must not ship a no-code animation editor on it | connected | |
| 111 | theatre `6ea82b93` Apache-2.0 core, AGPL Studio | Built: seek, one clock, frame by frame saving | connected | Studio not used |
| 112 | lenis `49f9539f` MIT | Built: scroll-tied timelines equally soft on 60 and 144 Hz, stopping when still. Guidance on not taking over the wheel | connected | |
| 113 | blender `fd544825` GPL | Not copied, not run. Guidance for a script that proves its joints, exports, reopens the export; its file can be attached and measured here | guidance | **Not tried in Blender: not installed here** |
| 114 | promptfoo `48d7fa5a` MIT | Guidance: a result belongs to its example, version and try, so a rerun never counts twice; errors apart from failures | guidance | |
| 115 | langfuse `6e96cfb3` MIT outside `ee/` | Already met for Xroga (cost and trace stay unknown when unknown). Guidance: events in any order, prompt versions | guidance | |
| 116 | posthog `91bf421c` MIT outside `ee/` | Already met for Xroga's workers (ownership with growing numbers, `workers/leaseStore.ts`). Guidance: experiments, feature shares, repeated events | guidance | |
| 117 | helicone `e50da43d` Apache-2.0 | Already met: unknown price is not zero. Its own legacy function turns unknown into 0, which is the fault to avoid | already met | `ai/black-hole/gateway.ts:235` also returns 0, in code nothing imports; not changed |
| 118 | semgrep `1ddf6763` LGPL-2.1 | Not called: it needs its own program on the server. Guidance: follow a value to where it acts, accepted findings with a reason and an end date | guidance | No data-flow scan inside Xroga |
| 119 | trivy `9d934e0d` Apache-2.0 | Built: known problems of packages from OSV.dev, and invented packages (`ai/packageAdvisories.ts`) | connected | Direct packages only, not what they bring in; no container images |
| 120 | trufflehog `569617c8` AGPL | Never copied. Built from the providers' public formats: `security/secretRules.ts` | connected | A found key is not tried at its provider |
| 121 | presidio `3efad132` MIT | Built: 14 kinds proven by check digits or column name (`ai/personalData.ts`) | connected | Attached tables only, not free text; it will miss some |

### Files, by capability

| Capability | Code | Tests |
|---|---|---|
| 3D reading, connection check, model in the app | `frontend/src/lib/model3d/*`, `lib/chatUploads.ts`, `TerminalChatBar.tsx`, `browserBuilder/{loop,guards,runner,modelSteps}.ts` | `model3d/model3d.test.ts`, `browserBuilder/helpers3d.test.ts` |
| Stage and motion libraries | `browserBuilder/helpers3d.ts`, `helpers.ts` | `browserBuilder/helpers3d.test.ts` |
| Keys | `backend/src/security/secretRules.ts`, `ai/{builderKeys,securityScan}.ts`, `security/egress/dataClassification.ts`, `routes/browserBuilder.ts`, `browserBuilder/guards.ts` | `secretRules.test.ts`, `builderKeys.test.ts`, `guards.test.ts` |
| Packages | `backend/src/ai/packageAdvisories.ts`, `routes/browserBuilder.ts`, `browserBuilder/{packages,runner}.ts` | `packageAdvisories.test.ts`, `packages.test.ts` |
| Personal data | `backend/src/ai/{personalData,builderTables}.ts` | `personalData.test.ts` |
| Guidance | `backend/src/ai/builderSkills.ts` (seven skills) | `browserBuilderStep.test.ts` |

## Speed, measured on this PC

| Path | Figure |
|---|---|
| Kit chair, 3,000 triangles, all surfaces compared | 573 ms in the first version, 111 ms now |
| Dress, 129,432 triangles | 2,242 ms and unfinished before, 1,022 ms and complete now; in a worker, so the page does not wait |
| Chair in an app | 204 KB file, 32 KB module; checked in 61 ms in the browser |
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
all graphics memory freed. It found one fault, now mended: after an exploded view closed, clicks missed until the next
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
