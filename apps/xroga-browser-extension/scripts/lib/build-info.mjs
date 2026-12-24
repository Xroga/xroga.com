import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Writes build.json into a built folder: a number that grows with every build, and the commit. Settings → Updates compares against it. */
export function writeBuildInfo(folder, build = Math.floor(Date.now() / 1000)) {
  let commit = 'unknown';
  try { commit = execSync('git rev-parse --short=9 HEAD', { encoding: 'utf8' }).trim(); } catch { /* not a git checkout */ }
  writeFileSync(join(folder, 'build.json'), JSON.stringify({ build, commit }));
  return { build, commit };
}
