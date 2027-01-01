/**
 * Writes helpersGeology.ts (the xroga-geology library) from a checkout of github.com/maxliebscher/GeoloJS (MIT)
 * and game/geologykit.js. three.js is passed in by the game. Run:
 *   node scripts/xroga/vendor-geology.mjs <GeoloJS checkout>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';

const at = (path) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n').trim();
const source = resolve(process.argv[2] || '');
const commit = (() => {
  const head = read(join(source, '.git/HEAD'));
  return head.startsWith('ref: ') ? read(join(source, '.git', head.slice(5))) : head;
})();
const entry = `export { compile, formations, piece } from './index.js'; export { geometry } from './three.js';`;
const { outputFiles: [out] } = await build({ bundle: true, write: false, format: 'iife', minify: true, charset: 'ascii', legalComments: 'none', logLevel: 'silent', external: ['three'], globalName: 'geology', stdin: { contents: entry, resolveDir: join(source, 'src'), loader: 'js' } });
if (/import\.meta|import\(/.test(out.text)) throw new Error('the bundle still loads a module of its own');
const notice = read(join(source, 'LICENSE'));
const kit = read(at('frontend/src/lib/game/geologykit.js')).replace(/^export \{.*\};\n?/m, '').replace('function geologyKit(THREE, lib, options = {})', 'function geologyKitOf(THREE, lib, options = {})').trim();
const body = `/*\nRock: GeoloJS, ${commit}\n${notice}\n*/\nfunction geologyLibrary(THREE) {\nvar require = function () { return THREE; };\n${out.text.trim()}\nreturn geology;\n}\n\n${kit}\n\nfunction geologyKit(THREE, options) { return geologyKitOf(THREE, geologyLibrary(THREE), options); }\n`;
const text = `/** xroga-geology, written into a build when it imports it (see helpers.ts). Made by scripts/xroga/vendor-geology.mjs: do not edit it here. */\nexport const XROGA_GEOLOGY = { body: ${JSON.stringify(body)}, names: ['geologyKit'], global: 'xrogaGeology' };\n`;
writeFileSync(at('frontend/src/lib/browserBuilder/helpersGeology.ts'), text);
console.log(`helpersGeology.ts: ${Math.round(text.length / 1024)} KB from ${commit.slice(0, 10)}`);
