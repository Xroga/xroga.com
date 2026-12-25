import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFile, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import * as PDFLib from 'pdf-lib';
import * as pdfEngine from '../papers/engine';
import { runPaperRequest } from '../papers/make';
import { describeCall, type ToolAnswer } from './agent';
import { describePaperCall } from './paperCall';
import { runPaperTool, type PaperDeps } from './papers';

const tools = import('pdfjs-dist/legacy/build/pdf.mjs').then((pdfjs) => ({ engine: pdfEngine, PDFLib, pdfjs }));
const engine: PaperDeps['engine'] = {
  run: async (request, files) => runPaperRequest(request, files, await tools as unknown as Parameters<typeof runPaperRequest>[2]),
  index: async (papers) => papers.map(({ id, file }) => `${id} "${file.name}"`).join('\n'),
};

async function paper(lines: string[]): Promise<Uint8Array> {
  const doc = await PDFLib.PDFDocument.create(), font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
  for (const line of lines) doc.addPage([600, 800]).drawText(line, { x: 50, y: 740, size: 12, font });
  return doc.save();
}
const wordsOf = async (path: string) => (await pdfEngine.wordsOf((await tools).pdfjs, new Uint8Array(await readFile(path)))).map((page) => page.words.map((word) => word.text).join(' '));

/** The helper's own three tools as the connect programs do them: a real command, a read in pieces, an encoded write. */
function helper(windows: boolean, change: (tool: string, args: Record<string, unknown>, answer: ToolAnswer) => ToolAnswer = (_tool, _args, answer) => answer) {
  const calls: string[] = [];
  const call: PaperDeps['call'] = async (tool, args, approved) => {
    calls.push(tool);
    const answer = await (async (): Promise<ToolAnswer> => {
      if (tool === 'run') {
        if (!approved) return { ok: false, needsApproval: true };
        const [program, given] = windows ? ['powershell', ['-NoProfile', '-NonInteractive', '-Command', String(args.command)]] as const : ['bash', ['-c', String(args.command)]] as const;
        return new Promise((resolve) => execFile(program, [...given], { encoding: 'utf8' }, (error, out, err) => resolve({ ok: true, result: { id: 1, running: false, exitCode: error ? 1 : 0, output: `${out}${err}` } })));
      }
      if (tool === 'read') {
        const text = await readFile(String(args.path), 'utf8'), from = Number(args.from ?? 0);
        return { ok: true, result: { text: text.slice(from, from + 60_000), more: from + 60_000 < text.length } };
      }
      if (tool === 'write') {
        const bytes = Buffer.from(String(args.base64), 'base64');
        await (args.append ? appendFile : writeFile)(String(args.path), bytes);
        return { ok: true, result: { path: args.path, bytes: (await readFile(String(args.path))).length } };
      }
      return { ok: false, error: `unknown tool ${tool}` };
    })();
    return change(tool, args, answer);
  };
  return { calls, deps: { call, windows, engine } satisfies PaperDeps };
}
const temporary = async () => (await readdir(tmpdir())).filter((name) => name.startsWith('xroga-pdf-'));

// The commands for each system are really run where that system's shell is there.
const windows = process.platform === 'win32';

test('PDFs in a folder with a quote and spaces in its name are read, joined, signed for and saved, and the originals stay', async () => {
  const folder = await mkdtemp(join(tmpdir(), "x r'oga ü ")), before = await temporary();
  try {
    const first = await paper(['Lease page one', 'Signature:']), second = await paper(['Annex']);
    const a = join(folder, 'lease 1.pdf'), b = join(folder, 'annex.pdf');
    await writeFile(a, first); await writeFile(b, second); await writeFile(join(folder, 'signed.pdf'), 'older file');
    const { deps, calls } = helper(windows);

    const asked = await runPaperTool({ files: [a, b] }, false, deps);
    assert.equal(asked.needsApproval, true);
    assert.deepEqual(calls, ['run'], 'nothing is read before the person agrees');

    const read = await runPaperTool({ files: [a, b] }, true, deps);
    assert.equal(read.ok, true, read.error);
    assert.match(String((read.result as { text: string }).text), /F1 "lease 1\.pdf" says:[\s\S]*Lease page one[\s\S]*F2 "annex\.pdf" says:[\s\S]*Annex/);

    const made = await runPaperTool({ files: [a, b], job: { files: [{ name: 'signed.pdf', parts: [{ file: 'F1' }, { file: 'F2' }], stamp: [{ text: 'Ali Khan', after: 'Signature:' }] }] } }, true, deps);
    assert.equal(made.ok, true, made.error);
    const [file] = (made.result as { files: Array<{ path: string; pages: number }> }).files;
    assert.match(file!.path, /signed 2\.pdf$/, 'a taken name is never written over');
    assert.equal(file!.pages, 3);
    assert.match((await wordsOf(file!.path)).join('|'), /Lease page one\|Signature:.*Ali Khan.*\|Annex/);
    assert.deepEqual(new Uint8Array(await readFile(a)), first);
    assert.equal(await readFile(join(folder, 'signed.pdf'), 'utf8'), 'older file');
    assert.match(String((made.result as { output: string }).output), /^SAVED .*signed 2\.pdf$/);
    assert.deepEqual(await temporary(), before, 'no encoded copy is left behind');
  } finally { await rm(folder, { recursive: true, force: true }); }
});

test('several files come out of one job into the folder that was named, also a long one read in many pieces', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'xroga-tool-'));
  try {
    const doc = await PDFLib.PDFDocument.load(await paper(['one', 'two']));
    await doc.attach(randomBytes(300_000), 'filler.bin');
    const source = join(folder, 'big.pdf');
    await writeFile(source, await doc.save());
    const { deps, calls } = helper(windows);
    const made = await runPaperTool({ files: { F1: source }, to: folder, job: { files: [{ name: 'part.pdf', parts: [{ file: 'F1' }], each: 'page' }, { name: 'words.txt', parts: [{ file: 'F1' }] }] } }, true, deps);
    assert.equal(made.ok, true, made.error);
    assert.deepEqual((await readdir(folder)).sort(), ['big.pdf', 'part page 1.pdf', 'part page 2.pdf', 'words.txt']);
    assert.match(await readFile(join(folder, 'words.txt'), 'utf8'), /one[\s\S]*two/);
    assert.ok(calls.filter((tool) => tool === 'read').length > 3);
  } finally { await rm(folder, { recursive: true, force: true }); }
});

test('a file that arrives changed, a missing file and a job that cannot be read make nothing', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'xroga-tool-')), before = await temporary();
  try {
    const source = join(folder, 'a.pdf'), job = { files: [{ name: 'b.pdf', parts: [{ file: 'F1' }] }] };
    await writeFile(source, await paper(['one']));
    const broken = helper(windows, (tool, _args, answer) => tool === 'read' ? { ok: true, result: { text: `AAAA${String((answer.result as { text: string }).text).slice(4)}`, more: false } } : answer);
    assert.match(String((await runPaperTool({ files: [source], job }, true, broken.deps)).error), /did not arrive whole/);
    const { deps, calls } = helper(windows);
    const missing = await runPaperTool({ files: [join(folder, 'none.pdf')], job }, true, deps);
    assert.equal(missing.ok, false);
    calls.length = 0;
    assert.match(String((await runPaperTool({ files: [source], job: { files: [{ name: 'b.pdf' }] } }, true, deps)).error), /names no file/);
    assert.match(String((await runPaperTool({ files: [join(folder, 'id_rsa')] }, true, deps)).error), /not a PDF/);
    assert.match(String((await runPaperTool({}, true, deps)).error), /which files/);
    assert.deepEqual(calls, []);
    assert.deepEqual(await readdir(folder), ['a.pdf']);
    assert.deepEqual(await temporary(), before);
  } finally { await rm(folder, { recursive: true, force: true }); }
});

test('the approval question names every file and where the result goes', () => {
  const args = { files: ['C:\\a.pdf', 'C:\\sign.png'], job: { files: [] }, to: 'C:\\out' };
  assert.equal(describePaperCall(args), 'Make C:\\out from C:\\a.pdf, C:\\sign.png. The originals stay as they are');
  assert.equal(describeCall('pdf', { files: ['C:\\a.pdf'] }), 'Read C:\\a.pdf');
});
