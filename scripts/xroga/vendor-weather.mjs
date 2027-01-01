/**
 * Writes helpersWeather.ts (the xroga-weather library) from a checkout of github.com/maxliebscher/AllWeatherJS (MIT)
 * and game/weatherkit.js. three.js is passed in by the game. The library's workers and audio processor are carried
 * inside the file and started from blobs. Its WebGPU path is left out. Run:
 *   node scripts/xroga/vendor-weather.mjs <AllWeatherJS checkout>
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
const shared = { bundle: true, write: false, format: 'iife', minify: true, charset: 'ascii', legalComments: 'none', logLevel: 'silent' };
const alone = async (file) => (await build({ ...shared, entryPoints: [join(source, 'src', file)] })).outputFiles[0].text.trim();
const workers = { atmosphere: await alone('clouds/atmosphere-worker.js'), bake: await alone('clouds/bake-worker.js') };
const processor = await alone('sound-dsp.js');

const adapt = { name: 'adapt', setup(b) {
  b.onResolve({ filter: /^\.\/gpu\/index\.js$/ }, () => ({ path: 'webgpu', namespace: 'left-out' }));
  b.onLoad({ filter: /.*/, namespace: 'left-out' }, () => ({ contents: "export function createSkyBackend() { throw new Error('Use a WebGLRenderer'); }", loader: 'js' }));
  b.onLoad({ filter: /src[\\/](prepare|sound)\.js$/ }, (a) => {
    let text = readFileSync(a.path, 'utf8').replace(/\r\n/g, '\n');
    const change = (from, to) => { if (!text.includes(from)) throw new Error('the library changed: ' + from); text = text.replace(from, () => to); };
    if (a.path.endsWith('prepare.js')) {
      change("new Worker(new URL('./clouds/atmosphere-worker.js',import.meta.url),{type:'module'})", "new Worker(XROGA_SKY_WORKERS('atmosphere'))");
      change("new Worker(new URL('./clouds/bake-worker.js',import.meta.url),{type:'module'})", "new Worker(XROGA_SKY_WORKERS('bake'))");
    } else change("workletURL = new URL('./sound-dsp.js', import.meta.url)", 'workletURL');
    return { contents: text, loader: 'js' };
  });
} };
const entry = `export { createWeather, createWeatherSky, createPrecipitation, createLightning, createWeatherSound, createTornado, createMistBanks, createDirectedStrikes, presets } from './index.js';`;
const { outputFiles: [out] } = await build({ ...shared, plugins: [adapt], external: ['three'], globalName: 'weather', stdin: { contents: entry, resolveDir: join(source, 'src'), loader: 'js' } });
if (/import\.meta|import\(/.test(out.text)) throw new Error('the bundle still loads a module of its own');
const notice = read(join(source, 'LICENSE'));
const kit = read(at('frontend/src/lib/game/weatherkit.js')).replace(/^export \{.*\};\n?/m, '').trim();
const blob = `function xrogaBlob(text) { return URL.createObjectURL(new Blob([text], { type: 'text/javascript' })); }
const XROGA_SKY_TEXT = ${JSON.stringify(workers)};
const XROGA_SKY_URLS = {};
function XROGA_SKY_WORKERS(name) { return XROGA_SKY_URLS[name] || (XROGA_SKY_URLS[name] = xrogaBlob(XROGA_SKY_TEXT[name])); }
function XROGA_WEATHER_AUDIO() { return XROGA_SKY_URLS.audio || (XROGA_SKY_URLS.audio = xrogaBlob(${JSON.stringify(processor)})); }`;
const body = `/*\nWeather: AllWeatherJS, ${commit}\n${notice}\n*/\n${blob}\nfunction weatherLibrary(THREE) {\nvar require = function () { return THREE; };\n${out.text.trim()}\nreturn weather;\n}\n\n${kit}\n`;
const text = `/** xroga-weather, written into a build when it imports it (see helpers.ts). Made by scripts/xroga/vendor-weather.mjs: do not edit it here. */\nexport const XROGA_WEATHER = { body: ${JSON.stringify(body)}, names: ['weatherKit'], global: 'xrogaWeather' };\n`;
writeFileSync(at('frontend/src/lib/browserBuilder/helpersWeather.ts'), text);
console.log(`helpersWeather.ts: ${Math.round(text.length / 1024)} KB from ${commit.slice(0, 10)}`);
