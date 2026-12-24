# On-device AI and design engine: unfinished work

Not reachable from chat or Builder yet. Nothing in the Workspace loads these files.

Built: `frontend/public/local-ai/` (`worker.js` runner, `maths.js`, `models.js` pinned register, `zxing.js`/`zxing.wasm` 3.1.9 MIT) and its own header rule in `next.config.mjs`.

Checked in a desktop browser with Intel Iris Xe, on a plain test page:
- QR made and read back in about 80 ms. Code128, DataMatrix, PDF417, Aztec, EAN13, UPC-A and Micro QR were made but not read back.
- Enlarging 240x200 to 960x800 on the graphics chip: 12 s including the first download.
- Checksum matches Node's; spectrum and back differ by less than 0.00001.

Known fault: `objects` returned nothing for a street photo; cause not found.

Written but never run to the end: picture, redraw, fill, matte, pick, depth, pose, speak, hear, speakers, stems. The picture model is 3.2 GB.

Left to do:
1. Fix `objects`; run each untested task.
2. `lib/local/ai.ts` client: one worker, stop, progress, and asking before large downloads.
3. Design engine: layers (shape, text, image, code, texture, scene), saved projects with revisions in IndexedDB (add the database to `USER_SCOPED_DATABASES`), 8K PNG written in bands, SVG and PDF.
4. Studio 3D products: WebGL2 path tracer.
5. Requests `design`, `picture`, `code`, `speak`, `see` in `lib/video/requests.ts`; the assistant's instructions, planner note and `productTruth.ts`.
6. Codes: decode after making and compare the text; show an address before opening it.
7. Notices: Gemma terms (picture), OpenRAIL limits (speech), CC-BY credit (WeSpeaker). Browser trial, full tests.
