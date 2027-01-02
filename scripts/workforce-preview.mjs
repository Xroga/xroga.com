/**
 * Runs /employees on this computer only: `node scripts/workforce-preview.mjs`, then open the printed address.
 * No sign-in, no database, no connected apps and no money. Ctrl+C stops both programs.
 * Add XROGA_PREVIEW_MODEL_URL, _KEY and _NAME to have a real OpenAI-compatible model do the writing.
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(root, 'package.json'));
const bin = (pkg, file) => join(dirname(require.resolve(`${pkg}/package.json`)), file);
const apiPort = process.env.XROGA_PREVIEW_API_PORT || '8791';
const webPort = process.env.XROGA_PREVIEW_WEB_PORT || '3791';
const api = `http://127.0.0.1:${apiPort}`;

const run = (cwd, args, env) => spawn(process.execPath, args, { cwd: join(root, cwd), stdio: 'inherit', env: { ...process.env, ...env } });
const children = [
  run('backend', [bin('tsx', 'dist/cli.mjs'), 'src/services/workforce/localPreview.ts'], { PORT: apiPort }),
  run('frontend', [bin('next', 'dist/bin/next'), 'dev', '-H', '127.0.0.1', '-p', webPort], {
    NEXT_PUBLIC_WORKFORCE_PREVIEW_URL: api,
    NEXT_PUBLIC_API_URL: api,
    // The preview has no accounts. This selects the repository's disposable loopback sign-in realm, where nothing
    // listens, so this computer never contacts the real Xroga project.
    CI: 'true', XROGA_ISOLATED_AUTH_BUILD: '1', XB01_DISPOSABLE_SUPABASE: '1', E2E_ISOLATED_PROJECT_REF: 'local-disposable',
    SUPABASE_URL: 'http://127.0.0.1:54321', NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_local_preview',
    NEXT_TELEMETRY_DISABLED: '1',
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
console.log(`\n  AI Employees preview: http://127.0.0.1:${webPort}/employees\n`);
