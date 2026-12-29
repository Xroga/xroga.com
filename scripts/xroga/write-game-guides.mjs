/**
 * Packs open game-making knowledge into backend/src/ai/gameGuides.ts, one guide per name that the planner can pick:
 * every skill of gamedev-skills/awesome-gamedev-agent-skills (Apache 2.0) and the genre sheets and art direction of
 * Donchitos/Claude-Code-Game-Studios (MIT), with the motion notes of jaisurya-dev-art/rigby2d (MIT or Apache 2.0). Licences are in docs/xroga/donor-study/licenses/. Front matter, lists of
 * further reading and the sheets' "later" lists (the limits of that project, not of this one) are left out.
 *
 *   node scripts/xroga/write-game-guides.mjs <clone of awesome-gamedev-agent-skills> <clone of Claude-Code-Game-Studios> <clone of rigby2d>
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [skills, studio, rigby] = process.argv.slice(2);
if (!skills || !studio || !rigby) throw new Error('Give the paths of the three cloned repositories');
const commitOf = (path) => execFileSync('git', ['-C', path, 'rev-parse', 'HEAD']).toString().trim().slice(0, 12);
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '').trim();
const guides = {};

const files = execFileSync('git', ['-C', skills, 'ls-files', '*SKILL.md']).toString().split('\n').filter(Boolean);
for (const file of files) {
  const name = file.split('/').at(-2);
  if (name === 'router') continue; // It only says which of the others to read; the planner does that here.
  guides[name] = read(join(skills, file)).split(/\n## (?:References?|Further reading)\b/)[0].trim();
}

// The longer notes beside a skill, each picked by its own name when a build needs that depth.
for (const file of execFileSync('git', ['-C', skills, 'ls-files', 'skills/*/references/*.md']).toString().split('\n').filter(Boolean)) {
  const parts = file.split('/'), name = `${parts.at(-3)}/${parts.at(-1).slice(0, -3)}`;
  if (guides[parts.at(-3)]) guides[name] = read(join(skills, file));
}

// What each specialist of the studio looks after, without its way of working with a team that a build does not have.
const NOT_A_BUILDER = new Set(['producer', 'release-manager', 'community-manager', 'devops-engineer']);
const agents = join(studio, '.claude', 'agents');
for (const file of readdirSync(agents).filter((name) => name.endsWith('.md') && !NOT_A_BUILDER.has(name.slice(0, -3)))) {
  const sections = read(join(agents, file)).split(/\n(?=##+ )/).filter((part) => /^##+ (?:Key Responsibilities|.*(?:Standard|Principles|Guidelines|Best Practices|Performance|Patterns|Rules))\b/.test(part));
  if (sections.length) guides[`role-${file.slice(0, -3)}`] = `# What a ${file.slice(0, -3).replace(/-/g, ' ')} looks after\n\n${sections.join('\n\n').trim()}`;
}

// The studio's coding rules for each part of a game.
const rules = join(studio, '.claude', 'rules');
for (const name of ['gameplay-code', 'ai-code', 'shader-code', 'network-code', 'ui-code', 'engine-code', 'narrative']) guides[`rules-${name}`] = read(join(rules, `${name}.md`));

const IDEAS = 'These are ideas to draw on. The person\'s words come first, and none of this limits what the game may be or how large it is.';
const genres = join(studio, '.claude', 'genres');
for (const file of readdirSync(join(genres, 'chipsets')).filter((name) => name.endsWith('.md'))) {
  const text = read(join(genres, 'chipsets', file)).split(/\n## Later, never in a one-shot\b/);
  const mashup = text[1]?.match(/\n## In a mashup\b[\s\S]*$/)?.[0] ?? '';
  guides[`genre-${file.slice(0, -3)}`] = `${IDEAS}\n\n${text[0].trim()}${mashup}`.replace(/^# Chipset: /m, '# Genre: ');
}
guides['genre-mashups'] = `${IDEAS}\n\n${read(join(genres, 'mashups.md'))}`;
guides['art-direction'] = read(join(genres, 'art-direction.md')).replace(/^# .*\n+[\s\S]*?(?=\n## )/, '# Art direction: one written for each game\n\nWrite a short art direction for this game alone, from the person\'s words, their pictures and what the best current games of its kind look like, never a style picked off a list.\n');

// The motion craft of the 2D animator's agent skill; what it says about its own tools is left out.
guides['2d-skeletal-animation'] = `# 2D skeletal animation: how a jointed 2D figure is made to move well\n\nFor a figure built from parts on bones, drawn and animated by the game's own code.\n\n${read(join(rigby, 'skills', 'rigby2d', 'references', 'animation.md')).match(/## Motion that looks right[\s\S]*?(?=\n\nThen check it|\n## |$)/)[0]}`;

const out = fileURLToPath(new URL('../../backend/src/ai/gameGuides.ts', import.meta.url));
writeFileSync(out, `/**
 * Game-making guides from gamedev-skills/awesome-gamedev-agent-skills, commit ${commitOf(skills)}, Copyright 2026
 * Abhishek Barali and contributors, Apache License 2.0, and from Donchitos/Claude-Code-Game-Studios, commit
 * ${commitOf(studio)}, Copyright Donchitos, MIT License, and from jaisurya-dev-art/rigby2d, commit ${commitOf(rigby)}, MIT or
 * Apache License 2.0; shortened. Made by scripts/xroga/write-game-guides.mjs:
 * change that, never this file.
 */
export const GAME_GUIDES: Readonly<Record<string, string>> = ${JSON.stringify(guides)};
`);
console.log(Object.keys(guides).length, 'guides,', Object.values(guides).join('').length, 'characters');
