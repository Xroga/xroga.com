/**
 * Writes the libraries a build imports into frontend/public/connect as well, so a page, game or film made on the
 * person's own computer can use the same ones. Run it after changing a library; newHelpers.test.ts fails when it was
 * forgotten: node node_modules/tsx/dist/cli.mjs --tsconfig frontend/tsconfig.json scripts/xroga/write-connect-helpers.mts
 */
import { writeFileSync } from 'node:fs';
import { COMPUTER_LIBRARIES, computerCopy } from '../../frontend/src/lib/browserBuilder/helpers';

for (const name of COMPUTER_LIBRARIES) {
  writeFileSync(new URL(`../../frontend/public/connect/xroga-${name}.js`, import.meta.url), computerCopy(name));
}
