/**
 * Writes the work engines as plain JavaScript text for the apps Xroga builds, and the page audit for the check frame.
 * Run it after every change of an engine; engines.test.ts fails when it was forgotten.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const at = (path) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const WORK = 'backend/src/ai/work/', OWN = 'frontend/src/lib/browserBuilder/engines/';
/** Each library, its sources, and the names of one source that are for its own use. */
const LIBRARIES = {
  books: [WORK + 'books.ts', WORK + 'money.ts'], stock: [WORK + 'stock.ts'], booking: [WORK + 'booking.ts'], plan: [WORK + 'plan.ts'], crm: [WORK + 'crm.ts'],
  orders: [WORK + 'orders.ts'], learn: [WORK + 'learn.ts'], checks: [WORK + 'checks.ts'], offline: [OWN + 'offline.ts'], design: [OWN + 'design.ts'],
};
async function bundle(sources, names, small = false) {
  const { outputFiles: [out] } = await build({ stdin: { contents: sources.map((source) => `export * from ${JSON.stringify(at(source))};`).join('\n'), resolveDir: at('.'), loader: 'ts' }, bundle: true, write: false, format: 'esm', target: 'es2022', charset: 'utf8', logLevel: 'silent', minifySyntax: true, minifyWhitespace: small, legalComments: 'none' });
  const text = out.text.replace(/\r\n/g, '\n').replace(/^\/\/ .*\n/gm, ''), end = /\n?export ?\{([^}]*)\};\s*$/.exec(text);
  if (!end || /^(?:import|export) /m.test(text.slice(0, end.index))) throw new Error(`${sources[0]} cannot be packed`);
  if (/ as /.test(end[1])) throw new Error(`${sources[0]}: two parts have the same name`);
  names.push(...end[1].split(',').map((name) => name.trim()).filter(Boolean));
  return text.slice(0, end.index) + '\n';
}
const written = (value) => JSON.stringify(value).replace(/[\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`);
export async function packed() {
  const parts = [];
  for (const [name, sources] of Object.entries(LIBRARIES)) { const names = [], body = await bundle(sources, names); parts.push(`  'xroga-${name}': { global: 'xroga${name[0].toUpperCase()}${name.slice(1)}', names: ${written(names)}, body:\n    ${body.split(/(?<=\n)/).map(written).join(' +\n    ')} },`); }
  return `/** Written by scripts/xroga/pack-libraries.mjs from the engines. Do not edit it here. */\nexport const WORK_LIBRARIES: Readonly<Record<string, { body: string; names: readonly string[]; global: string }>> = {\n${parts.join('\n')}\n};\n`;
}
/** Kept apart from the libraries, since the workspace loads the check frame's code sooner than Builder. */
export async function packedAudit() {
  const audit = await bundle([OWN + 'pageAudit.ts'], [], true);
  return `/** Written by scripts/xroga/pack-libraries.mjs from engines/pageAudit.ts. Do not edit it here. Gives window.__audit(). */\nexport const PAGE_AUDIT =\n  ${written(`(function(){${audit}window.__audit=function(){return auditOpenPage(document)}})();`)};\n`;
}
export const AUDIT = at('frontend/src/lib/browserBuilder/pageAuditText.ts');
export const TARGET = at('frontend/src/lib/browserBuilder/workLibraries.ts');
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) { const text = await packed(); writeFileSync(TARGET, text); writeFileSync(AUDIT, await packedAudit()); console.log(`${TARGET}: ${Math.round(text.length / 1024)} KB`); }
export const upToDate = async () => readFileSync(TARGET, 'utf8').replace(/\r\n/g, '\n') === await packed() && readFileSync(AUDIT, 'utf8').replace(/\r\n/g, '\n') === await packedAudit();
