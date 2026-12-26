# On-device AI, design engine and studio

Chat answers ask for these through the same `xroga-video` block as media edits. There is no server route, queue or extra model call.

| Request | Does | Code |
|---|---|---|
| `design` | Layers (shape, text, image, code, texture, 3D scene) to PNG, JPG, WebP, SVG or PDF, up to 8192 a side. Kept in this browser with 30 earlier versions; a follow-up names only what differs | `frontend/src/lib/design/` |
| `picture` | Picture from words, redraw, enlarge, cut out | `design/make.ts`, `public/local-ai/worker.js` |
| `code` | QR and 13 other codes, read back before they are offered | same |
| `see` | Codes, 80 kinds of thing, body position, near and far, speakers | `video/seeing.ts` |
| `speak`, `split` | Reading aloud in 31 languages; singer, drums, bass and instruments | `video/hearing.ts` |

The runner is one Web Worker with its own header rule (`next.config.mjs`). It has no sign-in and only downloads pinned files, each large one checked by SHA-256. More than 250 MB, or more than 10 MB on a metered connection, is asked about first (`ModelDownloadDialog.tsx`). The 3D studio (`design/studio.ts`) is Xroga's own light tracer and needs no model.

Builder: a build lists the media it wants in `xroga-assets.json` and gets each file as a module (`browserBuilder/assets.ts`, `assetMaker.ts`), up to about 1.1 MB each and 1.9 MB together. `xroga-code` (`browserBuilder/codeHelper.ts`) gives a built app its own QR codes.

## Models and their terms

| Use | Model | Licence |
|---|---|---|
| Pictures | Sana Sprint 0.6B (3.1 GB) | Apache-2.0. Its text part comes from Gemma 2: [Gemma terms](https://ai.google.dev/gemma/terms) and [prohibited uses](https://ai.google.dev/gemma/prohibited_use_policy) apply |
| Reading aloud | Supertonic 3 (401 MB) | OpenRAIL: the use limits in its licence apply |
| Listening | Whisper base (81 MB) | Apache-2.0 |
| Speakers | pyannote segmentation 3.0; WeSpeaker ResNet34-LM | MIT; CC-BY-4.0, credit: WeSpeaker, trained on VoxCeleb |
| Song parts | Demucs for the web (181 MB) | MIT code; the converted files state no licence of their own |
| Things, body position | RF-DETR nano; ViTPose base | Apache-2.0 |
| Cut-out, outline | ISNet; SlimSAM | MIT; Apache-2.0 |
| Filling in | LaMa (208 MB) | Apache-2.0 |
| Enlarging | Real-ESRGAN general x4v3 | BSD-3-Clause |
| Near and far | Depth Anything V2 Small | Apache-2.0 |
| Codes | zxing-wasm 3.1.9, shipped with the site | MIT (`public/local-ai/zxing-LICENSE.txt`) |

Before release the owner should settle the Demucs file licence and show the Gemma and OpenRAIL limits in the product's terms.

One tab runs models at a time (`navigator.locks`); another tab waits and says so. After a large download is agreed to, the browser is asked to keep it (`storage.persist`); a browser may refuse. The computer agent: `COMPUTER_AGENT_MEDIA_HANDOVER.md`.
