# Overnight repository study (2026-12-27)

37 repositories for browser games. Shallow clones are in `xroga-batch2/repo-study`.
Nothing here is wired into Xroga; this is a study.

## How to read this

**Read** says how much source was actually read. None of these repositories was read in full.

- **A**: the named core functions or whole core files were read.
- **B**: one or a few functions were read, or the read part is small against the project.
- **C**: only layout, licence, README, function names and/or a browser import.

**Browser** results come from headless Chrome 159 on 2026-12-27, importing with `three@0.182.0`.
"Import" means the module loaded. "Ran" means a call returned a sensible result. Neither proves
game quality or speed on a phone.

## Five things to port or add next

| # | What | Why | Gap it closes (STRADA-COVERAGE.md) |
| --- | --- | --- | --- |
| 1 | Erosion, rivers and lakes: `topotopo` WASM kernels, plus `hydro.js` from `heightmap-level-generator` | Terrain that looks carved by water; rivers and lakes that follow it | G08, G09 |
| 2 | Road network generator: `roadgen.js` | Junctions, open routes, towns, a grade limit | G09 |
| 3 | 35 CC0 character animations (KinemIQ / Quaternius), self-hosted | Walk, run, jump, punch, death, sit, climb, sword, all binding to one mannequin | characters in any game |
| 4 | Traffic and crowd rules: IDM car following (SUMO) and ORCA avoidance (RVO2) | Cars that queue and brake, people who do not walk through each other | G35 (part) |
| 5 | Roofs and footprint offsets: `topotopo` straight skeleton WASM | Pitched roofs on any building outline | G07 |

## Terrain, roads, cities

### topotopo-dev/topotopo
- Commit `c1bf5baea7fa2b021704daad183c4a86e5933770`. Apache-2.0 (`LICENSE`, `NOTICE`; kernels have their own Apache file).
- Useful: a Rust/WASM kernel package **committed prebuilt** in `kernels/pkg` (783 KB wasm): `roof`, `straight_skeleton`, `offset_polygon`, `fill_sinks`, `flow_accumulation`, `erode_droplet`, `erode_pipe`, `thermal_erode`, scatter, SDF booleans, quad remesh. Also a node-graph engine with 258 node types.
- Read (B): `kernels/pkg/topotopo_kernels.d.ts`; `skeleton.rs` (`skeleton`, `offset`, `roof_mesh`); `erosion_flow.rs` (`flow_on_surface`); `erosion.rs` (`PipeParams` defaults); parts of `fill_sinks.rs`, `wasm.rs`; `src/host/types.ts`. About 1,000 of about 123,000 lines.
- Browser: **Ran.** Kernels from `https://cdn.jsdelivr.net/gh/topotopo-dev/topotopo@c1bf5baea7fa2b021704daad183c4a86e5933770/kernels/pkg/topotopo_kernels.js` (`await init()`). Roof and offset on an L-shaped footprint. On a 257x257 grid: droplet erosion 1.7 s, pipe erosion 1.7 s, thermal (20 passes) 0.1 s, D8 flow 0.05 s. In the `hardness` array 0 is soft and 1 does not erode (all ones gave no change). The npm package `topotopo@0.5.3` (older than the repo's 0.8.0) imports and cooked a one-box graph with a minimal host object. `topotopo-kernels` is not on npm.
- Outcome: **use as library** (kernels). The graph engine is a possible later step.

### m-w-marker/heightmap-level-generator
- Commit `3c4f100f6310cf2ef345d0efae99736760ac892d`. MIT.
- Useful: plain JavaScript, no DOM. `hydro.js` `hydrology()`: priority-flood, lakes, river tracing with width and meanders. `roadgen.js`: `planNetwork` (towns, exits, MST plus loop edges), 16-neighbour `dijkstra` with slope cost and reuse of existing roads, `chaikin`, `resample`, `limitGrade`, `minHeap`. `masks.js`: slope, curvature, normals.
- Read (A): `hydro.js` whole, `roadgen.js` whole, first 100 lines of `masks.js`. Not the WGSL.
- Browser: written for Vite and WebGPU; not on npm; not run here. Comments are in German.
- Outcome: **port this algorithm** (keep the MIT notice).

### H-Schott/StreamPowerErosion
- Commit `8a0c017fe2e599c74a19c3766b1d93d428e9d451`. MIT.
- Read (A): `data/shaders/spe_shader.glsl` whole: drainage area, stream power `k * area^0.8 * slope^2`, Laplacian hillslope term, uplift.
- Browser: OpenGL compute (`#version 450`); not loadable.
- Outcome: **port this algorithm** only if Xroga wants mountains grown from an uplift map; the topotopo kernels cover erosion without porting.

### SebLague/Hydraulic-Erosion
- Commit `f245576d204978e3186f41c8abbd75c326c6857e`. MIT.
- Read (A): `Erosion.compute` whole (droplet erosion with a brush). Unity; not loadable.
- Outcome: **reference only** (topotopo `erode_droplet` does this).

### Mindwerks/worldengine
- Commit `acf186ec9eaedf881a626ab14ac83810ab2a73c7`. MIT. Python: plates, temperature, precipitation, rivers, biomes.
- Read (C): function names in `simulations/erosion.py` and `biome.py`.
- Outcome: **reference only** (biome classification for world maps).

### crapthings/wildframe
- Commit `44469aeaacb6271a0fda861660e3c70afd70b7c3`. **No licence file** for the code; asset licences are listed separately.
- Read (B): `sampleTerrain.js`, `generateChunk.js` (chunked terrain with identical LOD boundaries).
- Outcome: **not usable** as code (no licence). The seam idea (all LODs share the boundary polyline) can be written fresh.

### xmssp/PCG-OpenDRIVE
- Commit `242c288a32898c2861e703286b36b0f9197ceb76` (2021). MIT.
- Read (B): `generateSpiralPoints`, `createCustomFaceGeometry`, function list of `openDrive.js`.
- Browser: global scripts with a bundled old three.js (`addAttribute`, removed since); would fail on 0.182.
- Outcome: **reference only** (OpenDRIVE lane and road-mark layout; five sample `.xodr` files).

### nemolize/web-gi
- Commit `d4c3eb6b456285d69126f0519eace26b24785f46`. MIT.
- Useful: ReSTIR global illumination in WebGPU, and a small city/river/coast generator in `packages/city-gen`.
- Read (B): `city-gen` `generate.ts`, `terrain.ts`, `water.ts`, `layout.ts`; first 40 lines of `gi/atrous.ts`. The GI passes were **not** read.
- Browser: its own WebGPU renderer, not a three.js add-on; package is private; not run.
- Outcome: **reference only**. Its river rule (surface never above either bank, never rising downstream) is worth copying.

### mxgmn/WaveFunctionCollapse
- Commit `de7d22e705e816b62b4d613199d0463820fcaef3`. MIT (sample images have mixed origins; do not ship them).
- Read (A): `Model.cs` (`Run`, `Observe`, `Propagate`, `Ban`, entropy).
- Browser: C#. npm `wavefunctioncollapse@2.1.0` is a 2022 JS port, not tested.
- Outcome: **port this algorithm** (about 150 lines) for tile dungeons and city blocks.

## Geometry and models

### fabmax/physx-js-webidl and NVIDIA-Omniverse/PhysX
- `3b16794502e75c624b889a48c220a40ab0af6071` (MIT); `f87feb8a733d81fe168e427656bdcc11be104187` (BSD-3, sparse checkout of vehicle, character controller, snippets, Blast).
- Useful: PhysX 5 in WASM with vehicle2 and character controllers.
- Read (B): `PxVehicleTireSlipSpeedsUpdate`, `vehicleTireSlipsUpdate` in `VhTireFunctions.cpp`; function names in `CctCharacterController.cpp`; binding README.
- Browser: **Ran.** `physx-js-webidl@2.9.1` from jsDelivr: foundation and physics created; `InitVehicleExtension` and `CreateControllerManager` present. No vehicle was driven.
- Outcome: **reference only** for now. Xroga already drives with Jolt and offers Rapier; a second large physics engine costs download for little gain.

### OpenGeometry-io/OpenGeometry
- `583d998929ef2b4d0a640b4afad46971880610f0`. MPL-2.0. Rust/WASM B-rep CAD kernel.
- Read (C): layout only. Browser: **Import** of `opengeometry@3.1.0`.
- Outcome: **reference only** for games (`manifold-3d`, already offered, covers booleans).

### PixarAnimationStudios/OpenSubdiv
- `86b1a462e50e25017c6e5b23fada23d42d644d62`. Tomorrow Open Source Technology License 1.0 (Apache 2.0 with a different trademark section).
- Read (C): `far` layout and the `RefineUniform` declarations. C++; no npm package.
- Outcome: **reference only**. For smooth meshes, humanoid-kit's `catmullClark.ts` or `three-subdivide` are nearer.

### a1studmuffin/SpaceshipGenerator
- `0fe0149c9d033ac53829c3ace8dddef97209f53c`. MIT.
- Read (A): `generate_spaceship` main flow (the hull and face-classification parts; not the individual detail functions).
- Blender Python. Outcome: **port this algorithm**: scaled box, extrude the ends with random scale, shift and tilt, classify faces by normal, add engines, grids, antennae, weapons. Small, with a large visible result for space games.

### thekesslereffect/groomlab
- `2a830cf38584e9a63ee03e2624430c764ac293c2`. Apache-2.0; the Blender add-on is GPL-3; sample wolf CC BY 4.0.
- Read (C): function names in `cards.cpp`, README, NOTICE. C++ hair and fur tool; the `web` folder is its website.
- Outcome: **reference only** (hair-card clustering).

## Characters and animation

### Kinemiq/free-game-animations (CC0 asset source)
- `647fcdbad15e19de4b05c384896deeae81061f83`. CC0 1.0 (`LICENSE`). Motion from Quaternius's Universal Animation Library (CC0).
- The repository holds only README and LICENSE; the files are in release `v1.0`:
  - `https://github.com/Kinemiq/free-game-animations/releases/download/v1.0/KinemIQ_Free_Animations_CC0_GLB.zip` (2,224,141 bytes)
  - `https://github.com/Kinemiq/free-game-animations/releases/download/v1.0/KinemIQ_Free_Animations_CC0_FBX.zip` (2,590,904 bytes)
- **A browser cannot load these**: zip files, and the release download sends no `Access-Control-Allow-Origin` header. Unzip and host them on Xroga's side (CC0 allows it). No per-file raw address exists.
- GLB zip contents: `README.txt`, `KinemIQ_Mannequin.glb` (804,836 bytes) and these under `GLB/` (bytes):
  - Action: `dance` 93,028; `interact` 133,140; `pick_up_from_a_table` 86,132; `sit_down` 106,148; `stand_up_from_sitting` 95,496
  - Idle: `arms_folded_waiting` 153,428; `crouching` 171,732; `relaxed` 153,404; `sitting` 120,908; `talking` 171,656; `with_a_sword` 120,936; `zombie` 107,508
  - Move and run: `Move_climb_up_1_m` 79,412; `Move_get_up_from_the_ground` 113,276; `Run_jog_forwards` 88,856; `Run_sprint` 79,420
  - Walk: `carrying` 133,176; `crouched_forwards` 133,192; `formal` 106,252; `forwards` 106,244; `zombie_forwards` 104,844
  - Combat: `Block_with_the_sword` 102,204; `Sword_slash` 115,580; `Punch_cross_right_2` 91,468; `Punch_hook_right_2` 71,300; `Punch_jab_left_2` 86,072; `Strike_zombie_scratch` 126,224; `Hit_knockback` 87,452; `Hit_to_the_chest` 67,252; `Hit_to_the_head` 71,316; `Death_fall_backwards` 148,952
  - Jump and roll: `Jump_take_off` 103,588; `Jump_in_the_air` 153,428; `Jump_landing` 103,540; `Dodge_roll` 111,592
  - File names carry the prefix shown (`Action_dance.glb`, `Idle_zombie.glb`, `Walk_formal.glb`).
- Browser: **Ran** from local copies. Mannequin has 66 bones; `Walk_forwards` (1.3 s, 67 tracks) bound every track by name. **Its `pelvis.position` moves forward (root motion, about 1.35 m per loop)**: remove that component to walk in place under game control.
- Outcome: **asset source**.

### jbcom/humanoid-kit
- `1227d4a399d820645c7b1e7b5dc478d605a095da`. Code MIT; `packs/body` CC0 (MakeHuman data); about 6.6 MB of packs. Pre-release, nothing on npm.
- Useful: any body from age/weight/muscle/height sliders, 163-bone skeleton, skin, eyes, teeth; subdivision. No clothes, hair or posing API finished.
- Read (B): `packs/body/index.js`, `rig/pose.ts` (first 80 lines), `HumanoidModel.evaluate`, `loadHumanoidAssetsStaged` start, README, NOTICE.
- Browser: **Ran** through `https://esm.sh/gh/jbcom/humanoid-kit@1227d4a399d820645c7b1e7b5dc478d605a095da/src/index.ts?deps=three@0.182.0&external=three` with packs from jsDelivr: default figure built (55,784 vertices, 163 bones), load 10.6 s, evaluate 0.16 s. Not rendered.
- Caution: the repository also holds a separate adult-anatomy pack. Xroga must not install or expose it. The figure also needs clothing before a game can show it.
- Outcome: **use as library later**, after clothing exists. The mannequin above is the simpler choice now. Its 163 bones do not match the 66-bone clips without retargeting.

### orangeduck/Motion-Matching
- `57b7250e0d34a4e456a34d47e24c2f05fdcc711e`. Code MIT. **The motion data (`database.bin` and derived files) comes from Ubisoft LaFAN1, CC BY-NC-ND 4.0: do not ship it.**
- Read (A): `motion_matching_search` (two-level bounding boxes), `database_build_matching_features` (27 features), inertialization in `spring.h`.
- Outcome: **port this algorithm**, fed with CC0 clips. Inertialization (smooth clip switching) is the cheap first win; full matching needs more motion than 35 clips.

### Ajian-Motion/ajian-motion
- `094e335ac1611b89491a735a37c0c8d267dc2167`. Engine and example motions MIT; the Ajian character is **non-commercial**.
- Read (B): `runtime/sparse.js` (first 130 lines: pose-card solver), `runtime/dense.js` (network forward pass), `retarget.py` head, notices.
- Outcome: **reference only**: own joint layout, 19 example motions, a viewer built around the restricted character.

## Behaviour, traffic, crowds

### nikkorn/mistreevous
- `be8f980620b0be430cf22f1db4ef9334186335f1`. MIT. npm `mistreevous@4.3.1` (one dependency).
- Read (B): `BehaviourTree.ts` step logic. Browser: **Ran** a sequence with a condition and an action.
- Outcome: **use as library** for enemy and NPC behaviour.

### snape/RVO2
- `9f741bbed308086f835abc9c3d44c612798a9962`. Apache-2.0.
- Read (A): agent ORCA line construction in `Agent.cc`; the `linearProgram1-3` solvers were located, not read line by line.
- Browser: C++. npm `rvo2@1.2.0` is old and untested.
- Outcome: **port this algorithm** (2D, about 250 lines).

### eclipse-sumo/sumo
- `82ccecb8bcffde1c7af523a77c9fd25f7834f5db`. EPL-2.0 OR GPL-2.0-or-later.
- Read (B): `MSCFModel_IDM::_v`. The IDM formula is a published one (Treiber); write it fresh and do not copy SUMO code.
- Outcome: **port this algorithm** (the formula): `a * (1 - (v/v0)^4 - (s*/gap)^2)`, `s* = s0 + v*T + v*dv / (2*sqrt(a*b))`.

### Mugen87/yuka
- `10591304811222d6856020d5de129b39ef43b58d` (2023). MIT. npm `yuka@0.7.8`.
- Read (C): module layout; a few lines of obstacle avoidance. Browser: **Ran** seek steering.
- Outcome: **use as library** (steering, state machines, perception).

### isaac-mason/recast-navigation-js
- `8a2ece9f8b4947fcb328e17c7ac76c41744021b3`. MIT. npm `recast-navigation@0.44.0`.
- Read (C): solo nav mesh generator entry points. Browser: **Ran** `0.43.1` with a three.js plane: nav mesh built, path found.
- Outcome: **use as library** (path finding in any 3D level). Test 0.44.0 before pinning.

## Splats and rendering

### mkkellogg/GaussianSplats3D
- `eb2fc4593e3ea5e75388296fcdde2459542d1290`. MIT. npm `@mkkellogg/gaussian-splats-3d@0.4.7`. Its README says it is no longer actively developed and points to Spark.
- Read (C): README, `DropInViewer.js` names, sort worker names. Browser: **Ran** construction of `DropInViewer` with three 0.182. `@sparkjsdev/spark@2.5.0` also **imports**. No scene was rendered.
- Outcome: **use Spark instead** if splats are wanted.

### playcanvas/splat-transform
- `f880c5c18bb10cc8dadbf2947d62ba9c40a3a6d9`. MIT. npm `@playcanvas/splat-transform@3.13.1`.
- Useful: convert, decimate, LOD, and **collision voxels from a splat scene**. Read (C): export and file names. Browser: **Import**.
- Outcome: **use as library** only together with a splat feature (collision).

### Orillusion/orillusion
- `908fd3d65c8d4b6b4fc11117e3323bee047faa76`. MIT. npm `@orillusion/core@0.9.5`. README: beta, not recommended for commercial use.
- Read (C). Browser: **Import**.
- Outcome: **not usable** for Xroga: a separate engine that would replace three.js.

## Physics, vehicles, flight

### projectchrono/chrono
- `aa32293124b04e42f6b05033ec08e90c59528d91`. BSD-3-Clause. C++.
- Read (B): `ChFialaTire::FialaPatchForces` (about 30 lines); tire model file list.
- Outcome: **port this algorithm** (Fiala tire) if hand-written vehicles need a believable grip curve.

### InteractiveComputerGraphics/PositionBasedDynamics
- `f8bf0670f95d94cd3231fedc3777c193dc369e02`. MIT. C++.
- Read (B): `XPBD::solve_DistanceConstraint`; constraint function list.
- Outcome: **port this algorithm** (XPBD distance plus bending for cloth, ropes, flags).

### JSBSim-Team/jsbsim
- `eee3eb08cc2a7d7e0974cdbfcffc98257a457564`. LGPL-2.1. C++; no npm package.
- Read (B): `FGAerodynamics::Run` first part; an aircraft XML header.
- Outcome: **reference only**. A game needs a few lift and drag curves, not this.

### kripken/ammo.js
- `c8779e60159d428f11ff1eb553dc9b6b6e2d317a`. zlib.
- Read (C): interface names. Browser: **Ran** `builds/ammo.wasm.js` from jsDelivr at that commit (soft bodies and raycast vehicle present).
- Outcome: **reference only** (soft bodies are its one extra).

### pmndrs/cannon-es
- `dd971c4a604acdbb211955382e7a80de1f31edfb`. MIT. npm `cannon-es@0.20.0` (2022).
- Read (B): `RaycastVehicle.updateVehicle`. Browser: **Ran** a falling sphere.
- Outcome: **reference only** (Rapier is already offered).

## Small libraries

| Repository | Commit | Licence | Read | Browser | Outcome |
| --- | --- | --- | --- | --- | --- |
| mapbox/earcut | `90f0e763296627bc61213999a7595b5ee0492144` | ISC | B: `earcut()` entry in `src/earcut.js` | Ran `3.3.0` | use as library (polygon triangles) |
| mourner/rbush | `e59712716a84dda2e31f9b471b32faa178d8056f` | MIT | B: `search` in `index.js` | Ran `4.0.1` | use as library (2D spatial index) |
| goldfire/howler.js | `1d3053576a860e9854645493ad6c4a72c6cc6e45` | MIT | C: panner setup lines in `howler.spatial.js` | Import `2.2.4`, no sound played | use as library (positioned audio, G34) |

## SamG-Coder/ProcThreeTree

- `f46584fe8d5f53217278b28a7cfa7d8558a31eef`. MIT. Release 2.28.0; not on npm.
- Useful: 2,237 plant, rock and mineral recipes (its README's figure), wind, LOD chain, impostors, colliders, forests.
- Read (B): `src/index.js`; `lod.js` (`createMeshLOD`, `planTreeLODs`, `selectTreeLOD`, `createTreeLODChain`).
- Browser: **Ran** `https://esm.sh/gh/SamG-Coder/ProcThreeTree@f46584fe8d5f53217278b28a7cfa7d8558a31eef/src/index.js?deps=three@0.182.0&external=three`: English Oak in 3.4 s, 216,196 triangles. It declares peer `three ^0.187.0`; only generation was tested on 0.182, not WebGL rendering.
- Outcome: **use as library** for species variety, after a render test. Build trees at reduced detail (LOD), 216k triangles per tree is too many for a forest. `ez-tree` is already offered and lighter.

## alexmaietta/terrestrial-mobility-assets (CC0 asset source)

- `9556794fd1e8bbb48816a395883f1bdf97e6b40e`. Code BSD-3; `assets/` and renders CC0 1.0 (`LICENSE-ASSETS`, `NOTICE`). Two military trucks (Oshkosh FMTV); names are trademarks, models carry no logos.
- Files are in Git LFS. `raw.githubusercontent.com` and jsDelivr return a 132-byte pointer, **not the model**. Release zips are not browser-loadable.
- These addresses work (`Access-Control-Allow-Origin: *`, loaded with `GLTFLoader` 0.182). `<R>` = `https://media.githubusercontent.com/media/alexmaietta/terrestrial-mobility-assets/9556794fd1e8bbb48816a395883f1bdf97e6b40e/assets/oshkosh`

| File | Bytes | Loaded |
| --- | --- | --- |
| `<R>/fmtv_m1083/truck/simple/gltf/fmtv_m1083_simple.glb` | 1,365,432 | 14 meshes, 60,147 triangles, no moving-part nodes by name |
| `<R>/fmtv_m1078/truck/simple/gltf/fmtv_m1078_simple.glb` | 1,372,444 | 14 meshes, 59,948 triangles |
| `<R>/fmtv_m1083/truck/gltf/fmtv_m1083.glb` | 88,455,552 | not loaded (too big for a game) |
| `<R>/fmtv_m1078/truck/gltf/fmtv_m1078.glb` | 95,732,372 | not loaded (too big for a game) |
| `https://alexmaietta.github.io/terrestrial-mobility-assets/models/fmtv_m1083/preview.glb` | 4,805,000 | 103 meshes, 76,855 triangles, named doors/wheels |
| `https://alexmaietta.github.io/terrestrial-mobility-assets/models/fmtv_m1083/full.glb` | 16,344,500 | 137 meshes, 251,207 triangles, named doors/wheels |

- `.../models/manifest.json` lists 40 joints for the M1083 with node name, axis and limits (ready for animating doors, steering, suspension). The hosted site has only the M1083.
- Model size on load is about 7.4 x 5.4 x 2.7 m (x length, y up).
- LFS downloads spend the owner's bandwidth quota and the Pages site can change: **copy the files to Xroga's own storage**.
- Other formats in the repository: URDF with OBJ meshes (Xroga offers `urdf-loader`), OBJ, USD, Blender, tire meshes.
- Outcome: **asset source**.
