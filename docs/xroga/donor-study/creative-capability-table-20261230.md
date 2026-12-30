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
