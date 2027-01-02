/**
 * Runs /schedules on this computer only: `node scripts/schedules-preview.mjs`, then open the printed address and sign in
 * with any made-up email and password. No database, no connected apps, no money. Ctrl+C stops both programs.
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(root, 'package.json'));
const bin = (pkg, file) => join(dirname(require.resolve(`${pkg}/package.json`)), file);
const apiPort = process.env.XROGA_PREVIEW_API_PORT || '8795';
const webPort = process.env.XROGA_PREVIEW_WEB_PORT || '3795';
const api = `http://127.0.0.1:${apiPort}`;

const run = (cwd, args, env) => spawn(process.execPath, args, { cwd: join(root, cwd), stdio: 'inherit', env: { ...process.env, ...env } });
const children = [
  run('backend', ['--experimental-test-module-mocks', '--import', 'tsx', '../scripts/schedules-preview/api.mts'], { XROGA_PREVIEW_API_PORT: apiPort }),
  run('frontend', [bin('next', 'dist/bin/next'), 'dev', '-H', '127.0.0.1', '-p', webPort], {
    NEXT_PUBLIC_API_URL: api,
    // The repository's disposable loopback sign-in realm; this computer never contacts the real Xroga project.
    CI: 'true', XROGA_ISOLATED_AUTH_BUILD: '1', XB01_DISPOSABLE_SUPABASE: '1', E2E_ISOLATED_PROJECT_REF: 'local-disposable',
    SUPABASE_URL: 'http://127.0.0.1:54321', NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_local_preview', NEXT_TELEMETRY_DISABLED: '1',
  }),
];
let stopping = false;
const stop = (code = 0) => {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exitCode = code;
};
for (const child of children) child.on('exit', (code) => stop(code ?? 0));
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
console.log(`\n  Schedules preview: http://127.0.0.1:${webPort}/schedules\n`);
