/** Writes frontend/src/lib/browserBuilder/helpersShape.ts from the 3D engine, so apps made by Builder carry the same text. Run it after changing shape.js or shapeFiles.js; a test fails when it was forgotten. */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = new URL('../../frontend/src/lib/', import.meta.url), read = (name) => readFileSync(new URL(name, root), 'utf8').replace(/\r\n/g, '\n');
export function helperText() {
  const engine = ['model3d/shape.js', 'model3d/shapeFiles.js', 'browserBuilder/shapeInApp.js'].map((name) => read(name).replace(/^import .*\n/gm, '').replace(/^export \{.*\};\n/gm, '').trim()).join('\n\n') + '\n';
  return `/**\n * xroga-shape, written into a build when it imports it (see helpers.ts). Made by scripts/xroga/write-shape-helper.mjs from\n * model3d/shape.js, model3d/shapeFiles.js and shapeInApp.js: change those, never this file.\n */\nexport const XROGA_SHAPE = { body: ${JSON.stringify(engine)}, names: ['makeShape', 'toThree', 'moveTo', 'saveFile', 'lengthOf', 'toGlbFile', 'toStlFile', 'toObjFile', 'to3mfFile'], global: 'xrogaShape' };\n`;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) writeFileSync(fileURLToPath(new URL('browserBuilder/helpersShape.ts', root)), helperText());
