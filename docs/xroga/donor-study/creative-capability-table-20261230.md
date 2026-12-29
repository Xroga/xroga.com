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
