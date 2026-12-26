import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import * as PDFLib from 'pdf-lib';
import * as engine from '../papers/engine';
import { runPaperRequest } from '../papers/make';
import { MODEL_FILE } from '../model3d/kinds';
import { pdfTool } from './pdf';

const reader = import('pdfjs-dist/legacy/build/pdf.mjs');
const work: typeof runPaperRequest = async (request, files) => runPaperRequest(request, files, { engine, PDFLib, pdfjs: await reader } as unknown as Parameters<typeof runPaperRequest>[2]);
async function paper(...pages: string[]) {
  const made = await PDFLib.PDFDocument.create(), font = await made.embedFont(PDFLib.StandardFonts.Helvetica);
  for (const text of pages) made.addPage([400, 300]).drawText(text, { x: 40, y: 200, size: 18, font });
  return Buffer.from(await made.save());
}
function computer(files: Record<string, Buffer>, piece = 500) {
  const calls: string[] = [];
  return { files, calls, call: async (tool: string, args: Record<string, unknown>) => {
    const path = String(args.path); calls.push(`${tool} ${path}`);
    if (tool === 'read') { const all = files[path]; if (!all) return { ok: false, error: `${path} is not there.` }; const from = Number(args.from), next = Math.min(all.length, from + piece); return { ok: true, result: { base64: all.subarray(from, next).toString('base64'), next, more: next < all.length } }; }
    files[path] = Buffer.concat([args.append ? files[path]! : Buffer.alloc(0), Buffer.from(String(args.base64), 'base64')]);
    return { ok: true, result: { bytes: files[path]!.length } };
  } };
}

test('PDFs of the computer are read in pieces, joined and turned into other files, and the originals stay', async () => {
  const a = await paper('First page', 'Second page'), b = await paper('Third page'), pc = computer({ 'C:\\work\\a.pdf': a, 'C:\\work\\b.pdf': b });
  const answer = await pdfTool({ files: { F1: 'C:\\work\\a.pdf', F2: 'C:\\work\\b.pdf' }, jobs: [{ name: 'a.pdf', parts: [{ file: 'F2' }, { file: 'F1', pages: '2' }] }, { name: 'words.txt', parts: [{ file: 'F1' }] }] }, pc.call, work);
  assert.ok(answer.ok, answer.error);
  assert.deepEqual((answer.result as { made: { path: string }[] }).made.map(one => one.path), ['C:\\work\\a (new).pdf', 'C:\\work\\words.txt']);
  assert.ok(pc.files['C:\\work\\a.pdf']!.equals(a));
  assert.equal((await PDFLib.PDFDocument.load(pc.files['C:\\work\\a (new).pdf']!)).getPageCount(), 2);
  assert.match(pc.files['C:\\work\\words.txt']!.toString(), /First page[\s\S]*Second page/);
});

test('a wrong request, a missing file and an older helper are said in words, and nothing is written', async () => {
  const pc = computer({ '/home/me/a.pdf': await paper('x') });
  assert.match((await pdfTool({ jobs: [{ name: 'x.pdf' }] }, pc.call, work)).error!, /needs files/);
  assert.match((await pdfTool({ files: { F1: '/home/me/a.docx' }, jobs: [] }, pc.call, work)).error!, /not a PDF/);
  assert.match((await pdfTool({ files: { F1: '/home/me/a.pdf' }, jobs: [{ name: 'x.pdf', parts: [{ file: 'F7' }] }] }, pc.call, work)).error!, /F7 is used/);
  assert.match((await pdfTool({ files: { F1: '/home/me/none.pdf' }, jobs: [{ name: 'x.pdf', parts: [{ file: 'F1' }] }] }, pc.call, work)).error!, /not there/);
  assert.match((await pdfTool({ files: { F1: '/home/me/a.pdf' }, jobs: [{ name: 'x.pdf', parts: [{ file: 'F1' }] }] }, async () => ({ ok: true, result: { text: '%PDF' } }), work)).error!, /older/);
  assert.ok(!pc.calls.some(call => call.startsWith('write')));
});

const python = ['python3', 'python'].find(name => spawnSync(name, ['-c', 'print(1)'], { encoding: 'utf8' }).stdout?.trim() === '1');
const helper = (name: string) => fileURLToPath(new URL(`../../../public/connect/${name}`, import.meta.url));
for (const name of ['big.pdf', 'big.FBX']) test(`both helpers give the bytes of ${name} whole over the edge of a piece, and refuse other files`, { skip: process.platform !== 'win32' || !python }, () => {
  const root = mkdtempSync(join(tmpdir(), 'xroga-pdf-')), path = join(root, name), bytes = Buffer.alloc(3 * 1024 * 1024 + 777, 7); bytes.write('%PDF'); bytes[bytes.length - 1] = 200;
  writeFileSync(path, bytes); writeFileSync(join(root, 'note.txt'), 'x');
  try {
    const source = readFileSync(helper('windows.ps1'), 'utf8').replace(/\r\n/g, '\n'), from = source.indexOf("    'read' {\n") + 13, block = source.slice(from, source.indexOf('      # Read piece by piece', from));
    const ran = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', '-'], { encoding: 'utf8', maxBuffer: 30_000_000, timeout: 60_000, input: `& {
$ErrorActionPreference='Stop'; function Resolve-Safe($p){$p}
function Read-It($a) {
${block}
}
$one=Read-It @{path='${path}';from=0;base64=$true}; $two=Read-It @{path='${path}';from=$one.next;base64=$true}
$all=[Convert]::FromBase64String($one.base64)+[Convert]::FromBase64String($two.base64)
$no=try{ $null=Read-It @{path='${join(root, 'note.txt')}';base64=$true}; 'read' }catch{ 'refused' }
"$($one.more) $($two.more) $($all.Length) $($all[0]) $($all[-1]) $no"
}\n\n` });
    assert.equal(ran.stdout.trim().split('\n').at(-1), `True False ${bytes.length} 37 200 refused`, ran.stderr);
    const unix = spawnSync(python!, ['-I', '-c', `
import base64, os, re, sys, textwrap
src = open(sys.argv[1], encoding='utf-8').read()
i = src.index("        # The bytes of a PDF, picture or 3D model"); block = textwrap.dedent(src[i:src.index("        with open(path, encoding='utf-8-sig'", i)])
ns = {}; exec("def f(a, path):\\n    start = int(a.get('from') or 0)\\n" + textwrap.indent(block, '    '), {'base64': base64, 'os': os, 're': re}, ns)
one = ns['f']({'base64': True}, sys.argv[2]); two = ns['f']({'base64': True, 'from': one['next']}, sys.argv[2]); whole = base64.b64decode(one['base64']) + base64.b64decode(two['base64'])
try: ns['f']({'base64': True}, sys.argv[3]); no = 'read'
except ValueError: no = 'refused'
print(one['more'], two['more'], len(whole), whole[0], whole[-1], no)
`, helper('unix.py'), path, join(root, 'note.txt')], { encoding: 'utf8', timeout: 60_000 });
    assert.equal(unix.stdout.trim(), `True False ${bytes.length} 37 200 refused`, unix.stderr);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('both helpers hand over every kind of file the 3D work in the page reads', () => {
  const lists = [/\$path -notmatch '\\\.\(([^)]+)\)\$'\) \{ throw 'Only PDFs/, /re\.search\(r'\(\?i\)\\\.\(([^)]+)\)\$', path\):\n\s+raise ValueError\('Only PDFs/];
  ['windows.ps1', 'unix.py'].forEach((file, i) => {
    const kinds = lists[i]!.exec(readFileSync(helper(file), 'utf8').replace(/\r\n/g, '\n'))?.[1];
    assert.ok(kinds, file);
    for (const kind of ['glb', 'gltf', 'stl', 'obj', 'ply', '3mf', 'fbx', 'dae']) {
      assert.ok(MODEL_FILE.test(`a.${kind}`), kind);
      assert.match(kind, new RegExp(`^(?:${kinds})$`), `${file}: ${kind}`);
    }
  });
});
