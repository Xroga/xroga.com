# Creative repository lists of 2026-12-26: what Xroga has from each

The owner sent about 90 repositories for images, 3D, games, film, audio and websites. This is the honest state.
**No repository in these lists has had a source-level audit in this pass.** Licences were read for some (marked); the
rest are unchecked and must be checked before any code is copied. Code written for Xroga below is original.

## In Builder now (built this pass, original code; live only after a release)

| Capability | Where | Draws on |
|---|---|---|
| Outdoor world: sky, sun, water, plants, jointed animals, particles, film camera, finishing | `xroga-world.js` | three.js (MIT), used by the page |
| Sound effects and original music made on the device | `xroga-sound.js` | the idea of jsfxr (Unlicense); no code copied |
| Spoken narration that goes into a saved film (English) | `xroga-sound.js` | kokoro-js and Kokoro-82M (Apache-2.0), fetched at run time |
| Photographed surfaces and skies | `xroga-assets.js` | Poly Haven assets (CC0), fetched at run time |
| Scanned realistic objects (furniture, rocks, plants, props) | `xroga-assets.js` | Poly Haven models (CC0), fetched at run time |
| Animated cartoon characters (9) | `xroga-assets.js` | KayKit packs (CC0, licence files read), fetched at run time |

## Already possible before this pass

three.js with its loaders, post-processing and WebGPU renderer; React Three Fiber and Drei; GSAP, Lenis and Xroga's
motion kit; model reading, simplifying and compression in `frontend/src/lib/model3d` (the meshoptimizer and glTF
techniques); physics through Rapier-style packages; WebCodecs with mediabunny for saving films; transformers.js and
tesseract in the browser. A page may import any public package from jsDelivr, esm.sh, unpkg or cdnjs, so MIT or
Apache libraries in the lists (Babylon.js, Anime.js, OGL, D3, Motion, Radix, TanStack, React Hook Form and others) are
usable by name. Usable is not the same as studied or tested.

## Not integrated

| Group | Repositories | Why, and what it would take |
|---|---|---|
| Local image and video models | stable-diffusion.cpp, FastSD CPU, OpenVINO, NCNN, ONNX Runtime, GGML, ExecuTorch, LTX-Video, TRELLIS.2 | Needs a program and a model of gigabytes on the person's computer (the computer helper), or a large WebGPU download. No benchmark on a low-spec PC has been run. |
| Local music model | ACE-Step 1.5 | Same. `xroga-sound.js` composes by rule, not with a model. |
| Native renderers and modellers | Sculta (GPL-3.0), Manifold, CadQuery, Embree, OSPRay, Mitsuba 3, Open Image Denoise, Filament, Wicked, Bevy, O3DE | Native code; some have WebAssembly builds (Manifold) that are not wired. |
| Realistic humans and motion | MakeHuman, MPFB2, Heaven3D, Ozz, Motion Matching, UniVRM, three-vrm, Rigify | No realistic rigged human is offered yet. MakeHuman's CC0 assets are the most promising route and need an export pipeline. |
| Editors and media engines | FFmpeg, MLT, Kdenlive, OpenTimelineIO, Audacity, LMMS, Csound, FluidSynth, Rubber Band, libvips, Skia, ImageMagick | Belong on the person's computer through the helper; Workspace's own video tools cover part of it. |
| Design libraries | Magic UI, Motion Primitives, shadcn/ui, React Spectrum, React Bits (Commons Clause), Theatre.js (editor is AGPL), OpenUI | Importable where the licence allows; their components were not studied or turned into skills. |
| Agent and game-studio collections | Claude-Code-Game-Studios, gamedev skills, unity-mcp, Unreal_mcp, mcp-for-blender (GPL-3.0), genex-desktop, DeepSeek harness | Engine control belongs to the computer helper. Programmatic tool calling is not built. |
| OpenHiggsfield | several projects share the name | The one the owner checked calls a paid API; it is not a local engine. |
