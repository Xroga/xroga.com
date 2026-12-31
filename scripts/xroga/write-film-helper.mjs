/** Writes helpersFilm.ts in frontend/src/lib/browserBuilder from the film engine, so apps made by Builder carry it. Run it after changing anything in frontend/src/lib/film; a test fails when it was forgotten. */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = new URL('../../frontend/src/lib/', import.meta.url), read = (name) => readFileSync(new URL(name, root), 'utf8').replace(/\r\n/g, '\n');
const joined = (names) => names.map((name) => read('film/' + name).replace(/^import .*\n/gm, '').replace(/^export \{.*\};\n?/gm, '').trim()).join('\n\n') + '\n';

export function filmText() {
  const engine = joined(['scene.js', 'acting.js', 'solid.js', 'flat.js', 'sound.js', 'graphics.js', 'finish.js', 'voices.js', 'joins.js', 'assets.js', 'hotspots.js', 'film.js']);
  // The graphics alone, for ordinary pages: no need to carry the whole film engine for a chart.
  const charts = joined(['graphics.js', 'page.js']);
  const clothing = joined(['cloth.js']);
  return `/**\n * xroga-film, written into a build when it imports it (see helpers.ts). Made by scripts/xroga/write-film-helper.mjs from\n * frontend/src/lib/film: change those files, never this one.\n */\nexport const XROGA_FILM = { body: ${JSON.stringify(engine)}, names: ['makeFilm', 'showObject', 'checkFilm', 'makeSprites', 'keyOut'], global: 'xrogaFilm' };\nexport const XROGA_CHARTS = { body: ${JSON.stringify(charts)}, names: ['showChart', 'countUp'], global: 'xrogaCharts' };\nexport const XROGA_CLOTHING = { body: ${JSON.stringify(clothing)}, names: ['makeClothing', 'fitOf', 'patternOf'], global: 'xrogaClothing' };\n`;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) writeFileSync(fileURLToPath(new URL('browserBuilder/helpersFilm.ts', root)), filmText());
