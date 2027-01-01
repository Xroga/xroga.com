# Creative repos: what each offers and where it is in Xroga (2026-12-30)

One section per repo. "Read" says what was actually opened. Status words: **built** (in Xroga and checked),
**had** (already there), **to build**, **not possible here** (with the reason). Downloaded code was not run.

## jsfxr (Unlicense)
Read: `sfxr.js` in full.
| Capability | Status |
|---|---|
| Effect synthesiser: envelope, slide, vibrato, arpeggio, duty sweep, flanger, filters, repeat | built (`game/sfx.js`) |
| Nine presets plus random | built |
| Mutating a sound | had in effect: each seed is a different take |
| Base58/JSON sharing of sound settings, `.wav` download | not needed: a build calls the preset by name and seed |

## kokoro (Apache-2.0)
Read: `kokoro.js/src/kokoro.js`, `phonemize.js`, voice list.
| Capability | Status |
|---|---|
| English speech, American and British, 28 voices | built (8 were named before; all are now) |
| Speed control | had (film sound kit) |
| Hindi, Spanish, Italian voices | built: own pronunciation rules, checked with Whisper |
| French, Portuguese, Japanese, Chinese voices | to build: their spelling needs a full pronunciation engine |
| Sentence streaming | not needed: lines are made before playing |
| Python training and ONNX export | not possible in a browser; not needed to use the voices |

## rigby2d (MIT or Apache-2.0)
Read: the README, the list and headers of `src/core`, two-bone IK and physics-constraint code, lip-sync head. Not read:
the editor, runtimes and MCP server line by line.
| Capability | Status |
|---|---|
| Bones, two-bone IK, planted feet, spring physics, mouth shapes, expressions | built, Xroga's own (`game/puppet.js`) |
| Own art on the bones (cut-out characters) | built (`wear`) |
| Auto-rig from PSD layers | to build |
| Mesh deformation and weights, state machines, atlas and skeleton file export, engine runtimes | to build or not yet judged |
| Video to skeleton | had for 3D people (camera motion capture) |

## material-maker (MIT)
Read: the node list. Not read: node shaders one by one.
| Capability | Status |
|---|---|
| Noise, bricks, cells, weave, wear | had |
| Scattered pieces, cracks, fan paving, rune writing, one material layered on another | built (`game/look.js`) |
| Node-graph editor, SDF drawing nodes, painting on a 3D model | to build |

## ACE-Step-1.5 (MIT code; model needs a graphics card)
Read: README features. Not read: model and pipeline code.
| Capability | Status |
|---|---|
| Songs with sung lyrics | built, Xroga's own: a voice retuned to the melody (`game/sing.js`); far simpler than the model |
| BPM, key, song sections | had (`music()`) |
| Lyric timestamps | built (`sing` returns word times) |
| Generated instruments and styles, reference audio, covers, repaint, stem separation, LoRA | not possible without the model |

## TRELLIS (MIT; needs a graphics card)
Read: README features. Not read: model code.
| Capability | Status |
|---|---|
| Image to 3D mesh | built, Xroga's own (`modelFromPicture`); one view only, far below the model |
| Text to 3D | had (shape-building helpers, model written as code) |
| Variants and local edits | had (code edits) |
| Radiance fields, Gaussian splats | to build (viewing splats is possible in a browser) |

## UniRig (MIT; needs a graphics card)
Read: README features. Not read: model code.
| Capability | Status |
|---|---|
| Skeleton and skin for people, four legs, no legs, wings | built (`autoRig`), by shape rules, not a learned model |
| Any other topology | to build |
| Secondary motion | had for cloth; to build for ears and tails |

## HY-Motion-1.0 (its own licence: ideas only)
Read: what the repo is for. Not read: code, on purpose (licence).
| Capability | Status |
|---|---|
| Motion from a written description | built, Xroga's own: the model writes poses (`poseClip`, `teach`) |

## Film and rendering repos
These are very large C++ and Python projects. "Read" for them means their feature areas, not their source line by line.
| Repo | What it offers | Status in Xroga |
|---|---|---|
| blender (GPL: ideas only) | modelling, cut and join, bevel, subdivide, materials, rigging, particles, cloth, compositor | subdivide, bevel, cloth, particles, grade had; cut and join built (`combine`); node editors and simulation to build |
| cycles (Apache) | path tracing | built earlier (`photoRender`, three-gpu-pathtracer) |
| oidn (Apache) | denoising traced pictures | built, Xroga's own à-trous filter (`denoise`); far simpler than the trained network |
| openvdb (Apache) | volumes | built, Xroga's own marched density grid (`game/volume.js`); no sparse grids or simulation |
| openexr (BSD) | high-range pictures | to build (three.js has an EXR writer) |
| OpenColorIO (BSD) | colour management, LUTs | had: `.cube` LUTs and grades |
| MaterialX (Apache) | standard surface materials | had: clear coat, sheen, glass, pearl through three.js |
| OpenUSD (its own licence) | scene exchange | had: GLB export; USDZ export to build |
| optix-dev | NVIDIA ray tracing | not possible without that graphics card |
| FFmpeg, x264 (LGPL/GPL: ideas only) | encode, filters, green screen | encoding had (WebCodecs, mediabunny); green screen built (`keyOut`); trim and join of a person's own video to build |
| numpy, scipy, cpython, opencv, oneTBB | numeric, vision and threading libraries | not features of a browser build; camera motion capture had. Python in the page (Pyodide) to build |
| Poly-Haven Public-API (AGPL; assets CC0) | models, surfaces, skies | had |
| curl, modelcontextprotocol | downloads; tool protocol | had on the server |

Later the same day: trimming and joining a person's own video was built (`footage` in `game/cinema.js`).

## Game studio, agent and engine-control repos
| Repo | What was read | What it offers | Status in Xroga |
|---|---|---|---|
| awesome-gamedev-agent-skills (Apache) | skill files, turned into guides | game-making skills | built earlier as guides |
| Claude-Code-Game-Studios (MIT) | agents, skills and rules, turned into guides | studio roles, design and review checklists | rules built as guides; staged review by picture had |
| genex-desktop, -tools, -plugins (MIT) | README, eval briefs, web rules, cover advice | preview-driven game checking; pinned test briefs | checking had; briefs to use for Workspace testing |
| unity-mcp, Unreal_mcp (MIT) | tool lists | control of the Unity and Unreal editors | needs the editor on the person's computer: computer agent's side |
| mcp-for-blender (GPL: ideas only) | README | control of Blender | computer agent's side; Builder writes Blender scripts and GLB |
| codex (Apache) | not read | coding agent | to read |
| claude-code (no open licence) | not read; ideas only | coding agent | to read |

## Four repos the founder added on 12-30
| Repo | What was read | What it offers | Status in Xroga |
|---|---|---|---|
| img2threejs (Apache) | main skill, construction rules | a model from one picture: lathe, loft, sweep, holes, smooth union, fix-the-worst-difference loop | most shapes had in `craft()`; welded soft volumes built (`blend`); the picture loop added to the guidance. Its staged Python gates and paid mesh service are not used |
| three-gpu-pathtracer (MIT) | built earlier | photo renders | had (`photoRender`), denoising added |
| JoltPhysics (MIT) | README; used through its official web build 1.1.2 | rigid bodies, ragdolls, joints, vehicles, soft bodies | rigid bodies, ragdolls with joint limits and joints built (`joltWorld`), checked in Chromium; its vehicles and soft bodies not wired (Xroga has its own car and cloth) |
| Game-Anything (MIT) | README, capability and service lists | 29 local game tools: effects, narrative, economy, shop, chat, server, replay | Xroga has effects, sound, gamepad, saving, multiplayer, replay. Not built: in-app purchase rehearsal, translation packs, native console and store kits. Its tool code was not read line by line |

## The 25 repos for people, creatures, materials and worlds (added 12-30)

Licences were read from the repositories. "Data" means CC0 art is loaded at a fixed version; no donor code is copied
from GPL, AGPL or unclear sources. Checked = seen rendering in Chromium. None has yet been exercised by a signed-in
Workspace build.

| Repo | Licence | What Xroga has now | Where |
| --- | --- | --- | --- |
| makehumancommunity/makehuman | code AGPL, assets CC0 | Data: base body, shape and expression files, skeleton, weights, eyes. Own loader, hair, clothing, skin. Checked | `sculptedPerson` |
| makehumancommunity/mpfb2 | code GPL, assets CC0 | Same data family; its Blender tools are the computer agent's side. Nothing copied | - |
| Upliner/CharMorph | not stated for reuse | Idea only (morph sliders): the face measurements of `sculptedPerson` | `sculptedPerson` |
| kblood/CharacterCreator | GPL-3.0 | Idea only. No character-creator screen is built; a build can make one from the options | - |
| saturday06/VRM-Addon-for-Blender | MIT | Blender add-on; VRM files it writes load in Builder | `vrmAvatar` |
| pixiv/three-vrm | MIT | Used from a fixed CDN version. Checked with its sample avatar | `vrmAvatar` |
| Mesh2Motion/mesh2motion-app | code MIT, art CC0 | Data: creatures, people, 60 weapons and their movements. Own loader, transfer, layering. Checked | `riggedCreature`, `borrowMoves`, `weaponModel`, `holdWeapon` |
| Mesh2Motion assets | CC0 | Same art as above | same |
| maria-korosteleva/GarmentCode | MIT | Idea only: garments cut from the body along pattern lines. No sewing patterns or drape simulation | `sculptedPerson` clothes |
| OpenSew | address not found | Not studied | - |
| elalish/manifold | Apache-2.0 | Used from a fixed CDN version. Checked | `solidKit` |
| PixarAnimationStudios/OpenSubdiv | Modified Apache | Not copied: subdivision was already in Builder; own skin-keeping smoothing added | `subdivide`, `smoothSkinned` |
| jpcy/xatlas | MIT | Not added: nothing in Builder bakes textures that would need unwrapping | - |
| huxingyi/dust3d | MIT | Idea: ball-skeleton modelling | `craft` blend |
| InteractiveComputerGraphics/PositionBasedDynamics | MIT | Not added: cloth of this kind was already in Builder | `cloth`, `clothSheet` |
| guillaumeblanc/ozz-animation | MIT | Idea: movement layers on part of a body | `riggedCreature().over` |
| wjakob/instant-meshes | BSD | Not added: retopology has no use yet in a build | - |
| armory3d/armorpaint | not confirmed | Not added: no paint-on-model tool | - |
| RodZill4/material-maker | MIT | Not added: procedural surfaces were already in Builder | surfaces kits |
| google/filament | Apache-2.0 | Not added: physically based drawing and path tracing are already there | `photoRender` |
| AcademySoftwareFoundation/openvdb | Apache-2.0 | Idea, earlier: ray-marched volumes | `volume` |
| Mindwerks/worldengine | MIT | Own version: plates, rain shadow, rivers, climates, towns. Checked | `planWorld` |
| Auburn/FastNoise2 | MIT | Own version of the noise kinds | `fieldNoise` |
| ProcThreeTree / proctree.js | address not found / none stated | Not added: trees were already in Builder | flora kits |
| domlysz/BlenderGIS | GPL-3.0 | Own code for the idea: real ground from open elevation tiles. Checked (Matterhorn) | `realLand` |

Also added from the list of gaps: a game interface with bars, objectives, turning map, talk with choices and
inventory (`gameScreen`, Xroga's own).

Limits that remain: sculpted people have painted skin without photographed textures, close-fitting clothing and
simple shoes; creature and weapon models are stylised with few triangles.
