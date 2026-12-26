# Open-source libraries wired into the Builder (2026-12-27)

A generated app imports these by name. `frontend/src/lib/browserBuilder/libraries.ts` adds the import map to a plain
page (React apps already resolve packages from esm.sh), and the `proven-3d-libraries` skill in
`backend/src/ai/builderSkills.ts` tells the model their calls. Nothing was added to the repository's packages.

## Exercised in a real browser, on three.js 0.182.0

| Import | Licence | What was observed |
|---|---|---|
| @dgreenheck/ez-tree 1.1.0 | MIT | oak and pine drawn (13,806 triangles); the published version has no generateLODs |
| three.terrain.js 3.1.1 | MIT | 4,096-vertex landscape |
| manifold-3d 4.0.0 | Apache-2.0 | solid with holes, and a spoked wheel |
| postprocessing 6.39.6 + n8ao 2.1.2 | Zlib, CC0 | contact shading rendered |
| three.quarks 0.18.0 | MIT | fire particles |
| three-mesh-bvh 0.10.1 | MIT | 2,000 rays on a 77k-triangle mesh in 10 ms |
| meshoptimizer 1.3.0 | MIT | 65,024 triangles reduced to 6,501 |
| @dimforge/rapier3d-compat 0.21.0 | Apache-2.0 | a box fell and rested on a floor |
| urdf-loader 0.13.1 | Apache-2.0 | jointed robot posed |
| @gltf-transform/core 4.5.1 + gltf-validator | MIT, Apache-2.0 | GLB written and validated, 0 errors |
| 3d-tiles-renderer 0.5.5 | Apache-2.0 | imported only; no tileset was loaded |

One app using ez-tree, manifold, quarks, n8ao and `xroga-game.js` also ran through the Builder's own preview assembly
(`sitePage`). `roadWorld` and `cityWorld` run on 0.182.0.

## Read or checked, not wired

| Source | Why |
|---|---|
| mcfletch/blender-vehicles | 13 detailed cars, models CC0 (scripts GPL). They are GitHub release files, which a page cannot fetch across origins: they need hosting by Xroga. The largest open improvement for vehicles |
| realism-effects | fails on current three.js (`WebGLMultipleRenderTargets` was removed) |
| @takram/three-atmosphere, three-clouds | need React 19 and react-three-fiber 9; the Builder runs React 18.3.1 |
| jolt-physics | Rapier and the existing vehicle model already cover it |
| replicad | needs a large CAD kernel; manifold covers solid modelling here |
| blender-building-generator | GPL: not copied |
| Poly-Haven/Public-API | the server code is AGPL; only the public asset addresses are used |
| carla, infinigen, blender, makehuman, tevy, turbotwig, rapier (Rust) | desktop or native programs, not loadable by a browser app |

Not verified: no run with the paid model, so it is not yet observed that the model picks and uses these correctly.
Source was not read line by line; the calls above were taken from each project's documentation and proven by running.
