# Strada handoff: what the Workspace has for each of the 46 capabilities

Date: 2026-12-27. Donor: Strada, pinned at `49c6e860c5370dbeac152e8b1a59f57cb88c219a` (MIT). Its capabilities were
studied; no donor cars, route, map, HUD, art, music or source code is in the files below. Everything listed as done was
written for Xroga.

## How to read the status

- **Wired**: in `frontend/src/lib/game`, bundled into `./xroga-game.js` that a built app imports, and described to the
  Builder model in `backend/src/ai/builderSkills.ts`.
- **Partial**: a simpler form is wired; what is missing is named.
- **Not done**: nothing usable.

**Not live verified.** No row has been exercised by a real prompt to the paid model. Browser checks were run on pages
that import the library directly, on one laptop with Intel Iris Xe graphics. No phone or second machine was tested, and
no network traces were recorded for the privacy claim.

| ID | Capability | Status | Where | Missing |
|----|------------|--------|-------|---------|
| G01 | Parametric hard-surface modelling | Wired | `craft.js` `craft()`: loft, turn, sweep, bevelled box, slab with holes, ball, rock, mirror, repeat, pivots | Boolean cuts |
| G02 | Topology and surface fidelity | Partial | `craft.js` creased normals, baked corner shading; `mesh.js` `smooth`, `boxUV` | Normal-map baking, UV packing |
| G03 | Interior geometry | Partial | Scanned car has a cabin (`real.js`); `craft` can model one | No interior generator |
| G04 | Procedural texture fields | Wired | `look.js` `surfacePixels`, `matter`; asphalt in `road3d.js` | |
| G05 | Procedural vegetation | Wired | `flora.js` `growTrees`, `wilds.js` `growWilds` | Branch-level wind |
| G06 | Atmosphere lookup | Partial | `atmosphere.js` `outdoorLight`, `sunHaze`; `world.js` `readSky` | Scattering lookup tables |
| G07 | Architectural kits, structures fitted to terrain | Partial | `scenery.js` `building`, `builder`; `frontages.js`; bridge in `terrain.js` | Buildings do not fit themselves to slopes |
| G08 | Rocks and landforms | Partial | `craft.js` `rock`; rock face in `terrain.js` | Erosion, caves |
| G09 | Seeded spline world | Partial | `road3d.js` `roadLoop`, `terrain.js` `landShape` (climb, lake, bridge, cliffs) | Banking, junctions, open routes, tunnels |
| G10 | Procedural mesh sections | Wired | `craft.js` `sweep` | |
| G11 | Worker streaming with stale rejection | Not done | | Worlds are built whole on the main thread; needs a worker build path inside the single-file app |
| G12 | Deterministic scattering | Wired | `wilds.js` `besidePath`, seeded | |
| G13 | Instancing and visibility | Wired | instanced posts, leaves, ground cover | |
| G14 | Levels of detail | Partial | distance hiding of trees and ground cover | Swapping simpler meshes |
| G15 | Multi-pass rendering | Wired | `world.js` `lens`, `cinema.js` `film` | |
| G16 | Shadow caching | Partial | shadows redrawn every third frame on slow machines | Static-caster cache |
| G17 | Live environment probe | Wired | `fidelity.js` `sceneReflections` | Not used by `roadWorld` |
| G18 | Planar reflections on wet surfaces | Wired | `mirror.js` `wetGround` | Flat ground only; off on climbing roads |
| G19 | Temporal reconstruction | Not done | | Multisampling and bloom only; a temporal pass needs motion vectors and was not judged worth its cost on this GPU |
| G20 | Sun, atmosphere and surface agreeing | Wired | `outdoorLight` moods drive sun, sky, fog | |
| G21 | Budgets that follow the device | Partial | quality steps in `roadWorld`, `cityWorld`; `fidelity.js` `keepQuality` | No memory budget |
| G22 | Lost graphics context | Partial | `trail.js` `keepContext` | Not forced and observed in a browser test |
| G23 | Shader warm-up | Wired | `trail.js` `warmUp`, used by `roadWorld.ready` | |
| G24 | Visibility reduction | Partial | frustum and distance culling | Occlusion |
| G25 | Fixed-step simulation | Wired | `vehicle.js`, 120 Hz | |
| G26 | Drivetrain and wheel forces | Wired | `vehicle.js` (Jolt vehicle) | Vehicle types other than cars use simpler motion |
| G27 | Collision and damage events | Wired | `vehicle.js` `hit`/`blow`, `damage.js` | |
| G28 | Non-destructive deformation | Wired | `damage.js` `crashDamage`, repair restores | Runs on the main thread |
| G29 | Moving mechanical parts | Partial | wheels roll and steer; `craft` pivots | Suspension travel and doors are not animated |
| G30 | Tyre marks and spray | Wired | `trail.js` `tyreMarks` | |
| G31 | Damage particles | Wired | `damage.js` sparks, shards, smoke, fire | |
| G32 | Weather and moving plants | Wired | `scenery.js` `weather`; sway in `flora.js`, `wilds.js` | Snow build-up |
| G33 | Sound driven by the simulation | Wired | `sonic.js` `soundscape` | Recorded engine samples |
| G34 | Audio fallback and routing | Partial | silent when audio is unavailable; resumes on input | AudioWorklet, per-source positions |
| G35 | AI using the same dynamics | Not done | traffic follows lanes kinematically | Opponents driving `carSimulation` |
| G36 | Replay and ghost | Wired | `trail.js` `replay` | No built-in ghost car model |
| G37 | Cameras and photo view | Partial | chase and crash cameras, `brain.js` `cameraRig` | Photo mode |
| G38 | Keyboard, gamepad, touch, haptics | Wired | `play.js` `controls` | |
| G39 | Saved preferences and checkpoints | Wired | `play.js` `saves` | |
| G40 | Asset request de-duplication | Partial | caches in `real.js`, `mocap.js` and others | No single shared loader |
| G41 | Portable static export | Wired | built apps are static files; `engines.js` `zipFiles` | |
| G42 | Shader and visual readiness checks | Partial | `browserCheck.ts` reports page errors | Frame content is not judged |
| G43 | Asset preservation regression | Partial | `fidelity.js` `inspectModel`, `compareModels` | |
| G44 | World and physics regression | Partial | unit tests for `terrain.js`, `damage.js`, `trail.js`, `craft.js` | No browser physics test in the repository |
| G45 | Peer transport | Wired | `play.js` `together`, `viaSocket`, `viaSupabase` | |
| G46 | Cinematic capture | Wired | `cinema.js` `record` | |

## What this does not claim

A browser game on this hardware will not match a studio AAA title. The library raises what a prompt can produce; how
good a particular result is depends on what the model writes, which has not been measured yet.
