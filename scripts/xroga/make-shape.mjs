/**
 * Makes 3D files from a plan without a browser, Blender or any package:
 *   node scripts/xroga/make-shape.mjs plan.json out.glb out.stl out.3mf out.obj out.usdz
 *   node scripts/xroga/make-shape.mjs --standalone make-shape-alone.mjs   (one file that runs anywhere with Node 18 or newer)
 * It is the engine of the chat and of Builder (frontend/src/lib/model3d/shape.js). Raised text, pictures and attached models need a browser.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const TOOL = `
const [planFile, ...outs] = process.argv.slice(2);
if (!planFile || !outs.length) { console.error('Use: node make-shape.mjs plan.json out.glb [out.stl out.3mf out.obj out.usdz]'); process.exit(2); }
const kinds = { glb: toGlbFile, stl: toStlFile, '3mf': to3mfFile, obj: toObjFile, usdz: toUsdzFile }, wrong = outs.find((name) => !kinds[name.split('.').pop().toLowerCase()]);
if (wrong) { console.error('Cannot write ' + wrong + ': use .glb, .stl, .3mf, .obj or .usdz'); process.exit(2); }
try {
  const model = buildShape(readFileSync(planFile, 'utf8'));
  for (const name of outs) writeFileSync(name, kinds[name.split('.').pop().toLowerCase()](model));
  console.log(JSON.stringify({ name: model.name, sizeMm: model.size, volumeCm3: +model.volume.toFixed(2), triangles: model.triangles, parts: model.parts.map((part) => ({ id: part.id, openEdges: part.open })), notes: model.notes, files: outs }));
  if (model.parts.some((part) => part.open)) process.exitCode = 1;
} catch (error) { console.error(error.message); process.exit(1); }
`;
const root = new URL('../../frontend/src/lib/model3d/', import.meta.url);
const alone = () => "import { readFileSync, writeFileSync } from 'node:fs';\n\n" + ['shape.js', 'shapeFiles.js'].map((name) => readFileSync(new URL(name, root), 'utf8').replace(/\r\n/g, '\n').replace(/^import .*\n/gm, '').replace(/^export \{.*\};\n/gm, '').trim()).join('\n\n') + '\n' + TOOL;

if (process.argv[2] === '--standalone') writeFileSync(process.argv[3], '// Made by scripts/xroga/make-shape.mjs from Xroga\'s own 3D engine. Do not change it here.\n' + alone());
else await import('data:text/javascript;base64,' + Buffer.from(alone()).toString('base64'));
