# Repositories from the owner's videos, first pass, 2026-12-30

State of each. "Added" means code in this repository; none of it is pushed or released, and no real model build has
used it yet. "Not read" means exactly that.

## Game list (14)

| Repository | Licence | Read | State |
|---|---|---|---|
| gamedev-skills/awesome-gamedev-agent-skills | Apache 2.0 | skill texts and reference notes packed (not reviewed one by one) | Added: every skill except its router is a guide Builder's planner can pick |
| Donchitos/Claude-Code-Game-Studios | MIT | genre art direction, two sheets and the self-check; role knowledge packed by script; process skills not read | Added: genre sheets, mashups, art direction, 42 specialist guides; checks for cut-off and tiny game text |
| RodZill4/material-maker | MIT | node list only | Added: own surface patterns (tiles, brick, cells, hex, scales, weave, waves, veins), any colours, glow |
| jaisurya-dev-art/rigby2d | MIT or Apache 2.0 | README and animation notes | Added: its motion craft as a guide. Editor and runtimes not wired |
| chr15m/jsfxr | Unlicense | name only this pass | Already had: effect presets in xroga-sound |
| hexgrad/kokoro | Apache 2.0 | name only this pass | Already had: narration in xroga-sound (earlier) |
| CoplayDev/unity-mcp | MIT | tool file names | Sent to the computer agent |
| ChiR24/Unreal_mcp | MIT | not read | Sent to the computer agent |
| ahujasid/mcp-for-blender | GPL 3.0 | function names (ideas only) | Sent to the computer agent |
| genex-games desktop, plugins, tools | MIT | judging notes and asset skill | Added to the look-over: dead controls, floating things, keep what works. Its paid asset service is not used |
| microsoft/TRELLIS | MIT | not read | Needs a graphics card: nothing added here (the computer agent uses trellis.cpp locally) |
| VAST-AI-Research/UniRig | MIT | not read | Needs a graphics card: nothing added |
| Tencent-Hunyuan/HY-Motion-1.0 | custom | not read | Needs a graphics card: nothing added |
| ACE-Step 1.5 | MIT | file list | Model needs a graphics card. Added the idea: the Builder writes its own songs (sections, chords, tune, instruments) |

## Film list (20)

Only the parts that bear on a browser film were cloned (Cycles, OpenImageDenoise, OpenColorIO, MaterialX) and they
were not read line by line. What was added is written for Xroga from what these tools do.

| Repository | State |
|---|---|
| Cycles | Added: depth of field as a lens has it. Motion blur already there. Path tracing: not in a live browser page |
| OpenColorIO | Added: lift, gamma, gain, saturation, temperature and .cube tables. Full colour management not added |
| MaterialX | Added: clearcoat, sheen, transmission, iridescence. Node graphs not added |
| OpenImageDenoise, OptiX | Not applicable: the browser renderer makes no noise to remove |
| OpenUSD, OpenVDB, OpenEXR | Not added: exchange formats for desktop tools (computer agent) |
| Blender | Computer agent |
| Poly Haven API | Already had: scanned models and textures |
| FFmpeg, x264 | Already had: MP4 and WebM through the browser's own encoders (mediabunny) |
| numpy, scipy, opencv, cpython, oneTBB, curl | Libraries for programs on a computer: nothing to add to the Builder |
| claude-code, codex, MCP | Agent tooling, not film |

## Next

1. Real builds in Chromium with the DeepSeek model, on very different games and films.
2. Rigging of any body plan and motion made from words: still open without a graphics card.
3. Volumetric smoke and light shafts for films.

## Third pass (30 December)

All 36 listed repositories are now cloned in full (shallow). Cloning is not reading: most have not been read in depth.

Built, committed locally, not released:
- Look-over takes a third frame in the middle of the action (mouse and action keys held).
- Canvas-drawn words that overlap or are under 9 px are reported (from the studio's playtest driver).
- The studio's coding rules for gameplay, AI, shaders, networking, UI, engine and narrative are Builder guides.
- Shafts of sunlight in realLook (`rays`), checked in headless Chromium.
- `poseClip`: new character moves written as key poses, fitted to any humanoid skeleton (Xroga's own answer to
  text-to-motion without a graphics card). Checked on two skeleton layouts outside the repo (no three.js installed here);
  not yet seen on a scanned person in a build.
- `matter(..., { wear })`: scratches and grime, checked as pictures.

- `photoRender`: path-traced stills (Cycles-like light) with three-gpu-pathtracer (MIT, outside the listed repos).
  Checked in Chromium on Intel Iris Xe: glass, metal, soft shadows; preparing the shader took about 2 minutes.
- `record(..., { mediabunny, audio: await track.mix() })`: 3D films saved frame by frame with sound; checked
  in Chromium (2 s MP4, all 60 frames).

- `modelFromPicture`: a 3D figure or relief from one picture (Xroga's own answer to TRELLIS for one view; depth
  from Depth Anything V2 Small, Apache-2.0, in the browser). Checked on a drawing, about 30 s including download.
- `autoRig(..., { legs: 4 })`: bones, walk and gallop for four-legged models; checked on a model of plain solids.

Not yet done: any-body rigging beyond two and four legs, repo-by-repo capability table, a real Workspace build with any of this.
