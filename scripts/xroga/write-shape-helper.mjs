/** Writes helpersShape.ts and helpersGame.ts in frontend/src/lib/browserBuilder from the 3D engine and the game parts, so apps made by Builder carry the same text. Run it after changing shape.js, shapeFiles.js, shapeInApp.js, physics.js or play.js; a test fails when it was forgotten. */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = new URL('../../frontend/src/lib/', import.meta.url), read = (name) => readFileSync(new URL(name, root), 'utf8').replace(/\r\n/g, '\n');
const joined = (names) => names.map((name) => read(name).replace(/^import .*\n/gm, '').replace(/^export \{.*\};\n?/gm, '').trim()).join('\n\n') + '\n';
export function helperText() {
  const engine = joined(['model3d/shape.js', 'model3d/shapeFiles.js', 'browserBuilder/shapeInApp.js']);
  return `/**\n * xroga-shape, written into a build when it imports it (see helpers.ts). Made by scripts/xroga/write-shape-helper.mjs from\n * model3d/shape.js, model3d/shapeFiles.js and shapeInApp.js: change those, never this file.\n */\nexport const XROGA_SHAPE = { body: ${JSON.stringify(engine)}, names: ['makeShape', 'toThree', 'moveTo', 'saveFile', 'lengthOf', 'toGlbFile', 'toStlFile', 'toObjFile', 'to3mfFile'], global: 'xrogaShape' };\n`;
}
export function gameText() {
  const files = ['game/physics.js', 'game/sfx.js', 'game/play.js', 'game/scenery.js', 'game/combat.js', 'game/cinema.js', 'game/actors.js', 'game/look.js', 'game/humans.js', 'game/nodes.js', 'game/modelcheck.js', 'game/fracture.js', 'game/clay.js', 'game/brain.js', 'game/phonemes.js', 'game/sing.js', 'game/speech.js', 'game/assets.js', 'game/face.js', 'game/mesh.js', 'game/craft.js', 'game/rig.js', 'game/mocap.js', 'game/world.js', 'game/real.js', 'game/frontages.js', 'game/crowd3d.js', 'game/vehicle.js', 'game/fidelity.js', 'game/flora.js', 'game/cars.js', 'game/figures.js', 'game/atmosphere.js', 'game/wilds.js', 'game/damage.js', 'game/mirror.js', 'game/sonic.js', 'game/supercar.js', 'game/garage.js', 'game/quarter.js', 'game/interior.js', 'game/dunes.js', 'game/runner3d.js', 'game/ride.js', 'game/canyon.js', 'game/ocean.js', 'game/effects.js', 'game/arena.js', 'game/jungle.js', 'game/shooter.js', 'game/beasts.js', 'game/skate.js', 'game/colony.js', 'game/fighter.js', 'game/openworld.js', 'game/platform2d.js', 'game/puppet.js', 'game/volume.js', 'game/jolt.js', 'game/rigged.js', 'game/sculpted.js', 'game/screen.js', 'game/worldplan.js', 'game/space.js', 'game/motion.js', 'game/lush.js', 'game/daysky.js', 'game/realism.js', 'game/nightdrive.js', 'game/terraform.js', 'game/roadnet.js', 'game/traffic.js', 'game/landscape.js', 'game/terrain.js', 'game/trail.js', 'game/road3d.js', 'game/city.js', 'game/creatures.js'], names = files.flatMap((name) => /^export \{(.*)\};$/m.exec(read(name))[1].split(',').map((one) => one.trim())).filter((name) => !name.endsWith('3'));
  return `/**\n * xroga-game, written into a build when it imports it (see helpers.ts). Made by scripts/xroga/write-shape-helper.mjs from\n * game/physics.js, game/play.js, game/scenery.js, game/combat.js, game/cinema.js and game/actors.js: change those, never this file.\n */\nexport const XROGA_GAME = { body: ${JSON.stringify(joined(files))}, names: ${JSON.stringify(names)}, global: 'xrogaGame' };\n`;
}
/** One plain file packed as a helper the app imports by its own name. */
export function packedText(file, id, constant, global) {
  const names = /^export \{(.*)\};$/m.exec(read(file))[1].split(',').map((one) => one.trim());
  return `/**\n * ${id}, written into a build when it imports it (see helpers.ts). Made by scripts/xroga/write-shape-helper.mjs from\n * ${file}: change that, never this file.\n */\nexport const ${constant} = { body: ${JSON.stringify(joined([file]))}, names: ${JSON.stringify(names)}, global: '${global}' };\n`;
}
export const PACKED = [['game/engines.js', 'xroga-engines', 'XROGA_ENGINES', 'xrogaEngines', 'helpersEngines.ts'], ['site/effects.js', 'xroga-site', 'XROGA_SITE', 'xrogaSite', 'helpersSite.ts'], ['site/parts.js', 'xroga-parts', 'XROGA_PARTS', 'xrogaParts', 'helpersParts.ts'], ['site/magic.js', 'xroga-magic', 'XROGA_MAGIC', 'xrogaMagic', 'helpersMagic.ts'], ['site/audit.js', 'xroga-audit', 'XROGA_AUDIT', 'xrogaAudit', 'helpersAudit.ts']];
/** The pronunciation rules as text, for the sound helper, which is one file of its own. */
export function phonemesText() {
  return `/** Made by scripts/xroga/write-shape-helper.mjs from game/phonemes.js: change that, not this. */\nexport const PHONEMES = ${JSON.stringify(read('game/phonemes.js').replace(/\r\n/g, '\n').replace(/^export \{.*\};$/m, ''))};\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) { writeFileSync(fileURLToPath(new URL('browserBuilder/helpersPhonemes.ts', root)), phonemesText()); writeFileSync(fileURLToPath(new URL('browserBuilder/helpersShape.ts', root)), helperText()); writeFileSync(fileURLToPath(new URL('browserBuilder/helpersGame.ts', root)), gameText()); for (const [file, id, constant, global, to] of PACKED) writeFileSync(fileURLToPath(new URL(`browserBuilder/${to}`, root)), packedText(file, id, constant, global)); }
