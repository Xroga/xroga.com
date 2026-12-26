// The character reader is served from this site, so no script from elsewhere runs. Copied from the installed packages before a build.
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const from = (name) => path.dirname(require.resolve(`${name}/package.json`));
const to = new URL('../public/ocr/', import.meta.url);
mkdirSync(to, { recursive: true });
copyFileSync(path.join(from('tesseract.js'), 'dist', 'worker.min.js'), new URL('worker.min.js', to));
// Only the recognition engine this app asks for (LSTM), in the three forms a processor may need.
for (const name of readdirSync(from('tesseract.js-core'))) if (/lstm\.wasm\.js$/.test(name)) copyFileSync(path.join(from('tesseract.js-core'), name), new URL(name, to));
