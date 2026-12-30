/**
 * Writes helpersPlants.ts (the xroga-plants library) from a checkout of github.com/maxliebscher/WeedsJS (MIT) and
 * game/plantkit.js. Only the plant geometry is bundled; three.js is passed in by the game. Run:
 *   node scripts/xroga/vendor-plants.mjs <path to the WeedsJS checkout>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';

const at = (path) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const source = resolve(process.argv[2] || '');
const commit = (() => {
  const head = readFileSync(join(source, '.git/HEAD'), 'utf8').trim();
  return head.startsWith('ref: ') ? readFileSync(join(source, '.git', head.slice(5)), 'utf8').trim() : head;
})();
const { outputFiles: [out] } = await build({ stdin: { contents: `export { plantCatalog, createPlantGeometry } from './geometry.js';`, resolveDir: join(source, 'src'), loader: 'js' }, bundle: true, write: false, format: 'iife', globalName: 'weeds', external: ['three'], minify: true, charset: 'ascii', legalComments: 'none' });
const notice = readFileSync(join(source, 'LICENSE'), 'utf8').replace(/\r\n/g, '\n').trim();
const kit = readFileSync(at('frontend/src/lib/game/plantkit.js'), 'utf8').replace(/\r\n/g, '\n').replace(/^export \{.*\};\n?/m, '').trim();
const body = `/*\nPlant geometry: WeedsJS, ${commit}\n${notice}\n*/\nfunction plantLibrary(THREE) {\nvar require = function () { return THREE; };\n${out.text.trim()}\nreturn weeds;\n}\n\n${kit}\n`;
const text = `/** xroga-plants, written into a build when it imports it (see helpers.ts). Made by scripts/xroga/vendor-plants.mjs: do not edit it here. */\nexport const XROGA_PLANTS = { body: ${JSON.stringify(body)}, names: ['plantKit'], global: 'xrogaPlants' };\n`;
writeFileSync(at('frontend/src/lib/browserBuilder/helpersPlants.ts'), text);
console.log(`helpersPlants.ts: ${Math.round(text.length / 1024)} KB from WeedsJS ${commit.slice(0, 10)}`);
