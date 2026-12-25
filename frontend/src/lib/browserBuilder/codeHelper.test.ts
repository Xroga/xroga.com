import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CODE, CODE_NAMES } from './codeHelper';
import { withHelpers } from './helpers';

const { makeQr, qrSvg, readCodes } = new Function(`${CODE};return { ${CODE_NAMES.join(', ')} };`)();
/** The reader the Workspace itself uses, which knows nothing of how the code was drawn. */
const reader = (async () => { const at = (name: string) => new URL(`../../../public/local-ai/${name}`, import.meta.url), one = new Function(`${readFileSync(at('zxing.js'), 'utf8')};return ZXingWASM;`)(); await one.prepareZXingModule({ overrides: { wasmBinary: readFileSync(at('zxing.wasm')) }, fireImmediately: true }); return one; })();
async function readBack(text: string) {
  const code = makeQr(text), dot = 3, side = (code.size + 8) * dot, data = new Uint8ClampedArray(side * side * 4).fill(255);
  for (let y = 0; y < side; y += 1) for (let x = 0; x < side; x += 1) if (code.dark(Math.floor(x / dot) - 4, Math.floor(y / dot) - 4)) data.fill(0, (y * side + x) * 4, (y * side + x) * 4 + 3);
  return (await (await reader).readBarcodes({ data, width: side, height: side, colorSpace: 'srgb' }, { formats: ['QRCode'] }))[0]?.text;
}

test('QR codes of every size are read back exactly by an independent reader', async () => {
  for (const text of ['A', 'https://example.com/menu', 'WIFI:T:WPA;S:Café;P:p@ss;;', 'اردو میں متن 你好']) assert.equal(await readBack(text), text);
  const sizes = new Set<number>();
  for (let length = 1; length <= 2331; length += length < 300 ? 9 : 55) { const text = 'x7Q-'.repeat(600).slice(0, length); sizes.add(makeQr(text).size); assert.equal(await readBack(text), text, String(length)); }
  assert.ok(sizes.size >= 36, String(sizes.size));
  assert.throws(() => makeQr('x'.repeat(2400)), /too long/);
});
test('the drawing carries no markup from outside, and a missing reader is said', async () => {
  assert.match(qrSvg('hi', { color: '"><script>' }), /fill="script"/);
  assert.equal(await readCodes({}), null);
  assert.match(withHelpers({ 'src/main.ts': "import { qrSvg } from './xroga-code';" })['src/xroga-code.js']!, /export \{ makeQr, qrSvg, readCodes/);
});
