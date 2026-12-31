// Writes backend/src/ai/builderRepoGuides.ts from skill files of MIT-licensed repositories cloned on this machine.
// Usage: node scripts/xroga/write-repo-guides.mjs <folder holding the clones>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const root = process.argv[2];
const CINE = 'michaelheina__threejs-cinematic-skill-for-agents/skills/threejs-cinematic-scenes';
const WOLF = 'wolffe__three.js-skills/skills';
const GUIDES = {
  'cinematic-look': [`${CINE}/references/post-chain.md`],
  'cinematic-sky-atmosphere': [`${CINE}/references/sky-clouds-atmosphere.md`],
  'cinematic-terrain-vegetation': [`${CINE}/references/terrain-vegetation.md`],
  'cinematic-hero-materials': [`${CINE}/references/hero-materials.md`],
  'cinematic-vehicles-and-life': [`${CINE}/references/vehicles-life.md`],
  'cinematic-pitfalls': [`${CINE}/references/lessons.md`],
  'three-lighting': [`${WOLF}/lighting/lighting/SKILL.md`, `${WOLF}/lighting/indirect-lighting/SKILL.md`],
  'three-procedural-geometry': [`${WOLF}/geometry/procedural-geometry/SKILL.md`, `${WOLF}/geometry/procedural-geometry/references/modelling-vocabulary.md`],
  'three-materials-metal-paint-rust': [`${WOLF}/materials/metal/SKILL.md`, `${WOLF}/materials/paint/SKILL.md`, `${WOLF}/materials/rust/SKILL.md`, `${WOLF}/materials/material-composition/SKILL.md`],
  'three-glass-and-interiors': [`${WOLF}/materials/glass/SKILL.md`, `${WOLF}/materials/interior-mapping/SKILL.md`],
  'three-city': [`${WOLF}/environments/megacity/SKILL.md`, `${WOLF}/geometry/signage/SKILL.md`],
  'three-grass-distance-sky-snow': [`${WOLF}/outdoor/card-grass/SKILL.md`, `${WOLF}/outdoor/far-shade/SKILL.md`, `${WOLF}/outdoor/photo-sky/SKILL.md`, `${WOLF}/outdoor/snow-weather/SKILL.md`],
  'three-water': [`${WOLF}/outdoor/ocean-water/SKILL.md`, `${WOLF}/materials/water/SKILL.md`],
  'three-characters-and-camera': [`${WOLF}/character/character-model/SKILL.md`, `${WOLF}/character/character-walking/SKILL.md`, `${WOLF}/character/character-camera/SKILL.md`, `${WOLF}/character/character-input/SKILL.md`],
  'three-driving-physics': [`${WOLF}/physics/jolt-driving/SKILL.md`],
};
const out = {};
for (const [name, files] of Object.entries(GUIDES)) {
  out[name] = files.map((file) => readFileSync(join(root, file), 'utf8').replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '').trim()).join('\n\n');
}
const ANIMALS = 'majidmanzarpour__threejs-procedural-animals';
out['lifelike-animals'] = 'Lifelike animals with no model files (majidmanzarpour/threejs-procedural-animals, MIT). Tested in Chrome: in the import map set "three" to https://cdn.jsdelivr.net/npm/three@0.186.1/build/three.module.js (older versions fail to compile its coats) and import { createAnimal } from https://cdn.jsdelivr.net/gh/majidmanzarpour/threejs-procedural-animals@c95ae49346aa8e140a924376cec6cf0073d99512/src/index.js . Each animal takes a few seconds to build: build them behind a loading screen. Use this for every wolf, horse, deer, lion, fox, bird, fish or other animal it lists instead of shaping one from boxes and spheres.\n\n' + readFileSync(join(root, ANIMALS, 'llms.txt'), 'utf8').replace(/\r\n/g, '\n').trim();
writeFileSync('backend/src/ai/builderRepoGuides.ts', `/**
 * Made by scripts/xroga/write-repo-guides.mjs; do not edit. Skill files of three MIT-licensed repositories:
 * michaelheina/threejs-cinematic-skill-for-agents, Copyright (c) 2026 Michael Heina, and
 * wolffe/three.js-skills, Copyright (c) 2026 Ciprian Popescu, and
 * majidmanzarpour/threejs-procedural-animals, Copyright (c) 2026 Majid Manzarpour.
 */
export const REPO_GUIDES: Readonly<Record<string, string>> = ${JSON.stringify(out)};
`);
for (const [name, text] of Object.entries(out)) console.log(name, text.length);
