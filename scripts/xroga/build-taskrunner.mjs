// The runner the computer connection downloads is built from the Workspace's own task loop.
//   node scripts/xroga/build-taskrunner.mjs          writes frontend/public/connect/taskrunner.mjs
//   node scripts/xroga/build-taskrunner.mjs --check  fails when the committed file is not what the source builds
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const file = join(root, 'frontend/public/connect/taskrunner.mjs');
const built = (await build({
  absWorkingDir: root, entryPoints: ['frontend/src/lib/computer/detachedMain.ts'], bundle: true, write: false, platform: 'node',
  format: 'esm', target: 'node20', tsconfig: 'frontend/tsconfig.json', legalComments: 'none', outfile: file,
})).outputFiles[0].text;
if (process.argv.includes('--check')) {
  if (readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== built) {
    console.error('taskrunner.mjs is out of date: run npm run build:taskrunner');
    process.exit(1);
  }
} else writeFileSync(file, built);
