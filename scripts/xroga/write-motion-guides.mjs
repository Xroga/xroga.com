/**
 * Packs the direction rules of Leonxlnx/cinetic (MIT, see docs/xroga/donor-study/licenses/) into
 * backend/src/ai/motionGuides.ts: what a good film holds to, what it never does and what gives it away. Links and
 * the parts about its own kit are left out.
 *
 *   node scripts/xroga/write-motion-guides.mjs <path to a clone of that repository>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const clone = process.argv[2];
if (!clone) throw new Error('Give the path of the cloned repository');
const commit = execFileSync('git', ['-C', clone, 'rev-parse', 'HEAD']).toString().trim();
const read = (name) => readFileSync(join(clone, 'skills/cinetic', name), 'utf8').replace(/\r\n/g, '\n');
const section = (text, heading) => { const from = text.indexOf(`\n## ${heading}`), to = text.indexOf('\n## ', from + 4); if (from < 0) throw new Error(`No section ${heading}`); return text.slice(from, to < 0 ? undefined : to).trim(); };
const plain = (text, longest) => {
  // Links go: a bracketed list of them entirely, a single one down to its words.
  let out = text.replace(/\s*\((?:\s*\[[^\]]*\]\([^)]*\)\s*[,;]?)+\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\n---\s*$/, '').trim();
  if (out.length > longest) out = out.slice(0, out.lastIndexOf('\n', longest)).trim();
  return out;
};
const taste = read('references/taste.md');
const rules = [plain(section(read('SKILL.md'), 'What great looks like'), 6000), plain(section(taste, 'Never'), 3500), plain(section(taste, '1. The tells'), 4500)].join('\n\n');
const out = fileURLToPath(new URL('../../backend/src/ai/motionGuides.ts', import.meta.url));
writeFileSync(out, `/**
 * Motion direction rules from Leonxlnx/cinetic, commit ${commit.slice(0, 12)}, Copyright (c) 2026 Leonxlnx, MIT License;
 * shortened. Made by scripts/xroga/write-motion-guides.mjs: change that, never this file.
 */
export const MOTION_RULES = ${JSON.stringify(rules)};
`);
console.log(rules.length, 'characters');
