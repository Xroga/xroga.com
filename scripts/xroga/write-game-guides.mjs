/**
 * Packs open game-making knowledge into backend/src/ai/gameGuides.ts, one guide per name that the planner can pick:
 * every skill of gamedev-skills/awesome-gamedev-agent-skills (Apache 2.0) and the genre sheets and art direction of
 * Donchitos/Claude-Code-Game-Studios (MIT). Licences are in docs/xroga/donor-study/licenses/. Front matter, lists of
 * further reading and the sheets' "later" lists (the limits of that project, not of this one) are left out.
 *
 *   node scripts/xroga/write-game-guides.mjs <clone of awesome-gamedev-agent-skills> <clone of Claude-Code-Game-Studios>
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [skills, studio] = process.argv.slice(2);
if (!skills || !studio) throw new Error('Give the paths of both cloned repositories');
const commitOf = (path) => execFileSync('git', ['-C', path, 'rev-parse', 'HEAD']).toString().trim().slice(0, 12);
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '').trim();
const guides = {};

const files = execFileSync('git', ['-C', skills, 'ls-files', '*SKILL.md']).toString().split('\n').filter(Boolean);
for (const file of files) {
  const name = file.split('/').at(-2);
  if (name === 'router') continue; // It only says which of the others to read; the planner does that here.
  guides[name] = read(join(skills, file)).split(/\n## (?:References?|Further reading)\b/)[0].trim();
}

const IDEAS = 'These are ideas to draw on. The person\'s words come first, and none of this limits what the game may be or how large it is.';
const genres = join(studio, '.claude', 'genres');
for (const file of readdirSync(join(genres, 'chipsets')).filter((name) => name.endsWith('.md'))) {
  const text = read(join(genres, 'chipsets', file)).split(/\n## Later, never in a one-shot\b/);
  const mashup = text[1]?.match(/\n## In a mashup\b[\s\S]*$/)?.[0] ?? '';
  guides[`genre-${file.slice(0, -3)}`] = `${IDEAS}\n\n${text[0].trim()}${mashup}`.replace(/^# Chipset: /m, '# Genre: ');
}
guides['genre-mashups'] = `${IDEAS}\n\n${read(join(genres, 'mashups.md'))}`;
guides['art-direction'] = read(join(genres, 'art-direction.md')).replace(/^# .*\n+[\s\S]*?(?=\n## )/, '# Art direction: one written for each game\n\nWrite a short art direction for this game alone, from the person\'s words, their pictures and what the best current games of its kind look like, never a style picked off a list.\n');

const out = fileURLToPath(new URL('../../backend/src/ai/gameGuides.ts', import.meta.url));
writeFileSync(out, `/**
 * Game-making guides from gamedev-skills/awesome-gamedev-agent-skills, commit ${commitOf(skills)}, Copyright 2026
 * Abhishek Barali and contributors, Apache License 2.0, and from Donchitos/Claude-Code-Game-Studios, commit
 * ${commitOf(studio)}, Copyright Donchitos, MIT License; shortened. Made by scripts/xroga/write-game-guides.mjs:
 * change that, never this file.
 */
export const GAME_GUIDES: Readonly<Record<string, string>> = ${JSON.stringify(guides)};
`);
console.log(Object.keys(guides).length, 'guides,', Object.values(guides).join('').length, 'characters');
