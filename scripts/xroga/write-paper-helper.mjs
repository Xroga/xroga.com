/** Copies frontend/src/lib/papers/engine.js into the library that built apps get. Run it after every change of the engine; papers.test.ts fails when it was forgotten. */
import { readFileSync, writeFileSync } from 'node:fs';
const at = (path) => new URL(`../../frontend/src/lib/${path}`, import.meta.url);
const engine = readFileSync(at('papers/engine.js'), 'utf8').replace(/\r\n/g, '\n').replace(/\nexport \{[^}]*\};\n$/, '\n');
if (/^export /m.test(engine)) throw new Error('the engine has an export the helper cannot carry');
writeFileSync(at('browserBuilder/paperEngineText.ts'), `/** Written by scripts/xroga/write-paper-helper.mjs from papers/engine.js. Do not edit it here. */\nexport const PAPER_ENGINE =\n  ${engine.split(/(?<=\n)/).map((line) => JSON.stringify(line).replace(/[\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`)).join(' +\n  ')};\n`);
