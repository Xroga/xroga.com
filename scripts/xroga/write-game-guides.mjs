/**
 * Packs the genre and discipline guides of gamedev-skills/awesome-gamedev-agent-skills (Apache 2.0, see
 * docs/xroga/donor-study/licenses/) into backend/src/ai/gameGuides.ts. The front matter and the list of further
 * reading are left out and long guides are cut at a heading; nothing else is changed.
 *
 *   node scripts/xroga/write-game-guides.mjs <path to a clone of that repository>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const GUIDES = {
  genres: ['card-game', 'fps-shooter', 'platformer', 'puzzle', 'roguelike', 'rpg', 'survival-crafting', 'tower-defense', 'visual-novel'],
  disciplines: ['ai-behavior-trees-utility-ai', 'audio-design', 'camera-systems', 'dialogue-systems', 'game-ai', 'game-feel', 'game-ui-ux', 'game-visuals', 'input-systems', 'level-design', 'performance-optimization', 'physics-tuning', 'procedural-gen', 'save-systems', 'shader-programming'],
};
const LONGEST = 7000;

const clone = process.argv[2];
if (!clone) throw new Error('Give the path of the cloned repository');
const commit = execFileSync('git', ['-C', clone, 'rev-parse', 'HEAD']).toString().trim();
const guides = {};
for (const [folder, names] of Object.entries(GUIDES)) for (const name of names) {
  let text = readFileSync(join(clone, 'skills', folder, name, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '').split(/\n## (?:References?|Further reading)\b/)[0].trim();
  if (text.length > LONGEST) text = text.slice(0, Math.max(text.lastIndexOf('\n## ', LONGEST), text.lastIndexOf('\n\n', LONGEST))).trim();
  guides[name] = text;
}
const out = fileURLToPath(new URL('../../backend/src/ai/gameGuides.ts', import.meta.url));
writeFileSync(out, `/**
 * Game design guides from gamedev-skills/awesome-gamedev-agent-skills, commit ${commit.slice(0, 12)}, Copyright 2026
 * Abhishek Barali and contributors, Apache License 2.0; shortened. Made by scripts/xroga/write-game-guides.mjs:
 * change that, never this file.
 */
export const GAME_GUIDES: Readonly<Record<string, string>> = ${JSON.stringify(guides)};
`);
console.log(Object.keys(guides).length, 'guides,', Object.values(guides).join('').length, 'characters');
