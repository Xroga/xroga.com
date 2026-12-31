import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listedFiles } from './listedFiles';

test('full paths become files with their folder and label', () => {
  const [picture, model] = listedFiles('C:\\Users\\a\\out\\hero.png | finished picture\n/home/a/out/model.blend\n');
  assert.deepEqual(picture, { path: 'C:\\Users\\a\\out\\hero.png', name: 'hero.png', folder: 'C:\\Users\\a\\out', label: 'finished picture', opens: true });
  assert.equal(model!.folder, '/home/a/out');
  assert.equal(model!.opens, true);
});

test('a program is shown in its folder only, and what is not a local path is left out', () => {
  const found = listedFiles('C:\\tmp\\run.exe\nC:\\tmp\\run.cmd\n\\\\server\\share\\a.png\n//server/a.png\nhttps://example.com/a.png\nhero.png\nC:\\tmp\\run.exe');
  assert.deepEqual(found.map(file => [file.name, file.opens]), [['run.exe', false], ['run.cmd', false]]);
});

test('a file at the root of a drive keeps a folder that opens', () => {
  assert.equal(listedFiles('D:\\a.pdf')[0]!.folder, 'D:\\');
});

test('no path can make a button start a program or reach another machine', () => {
  const bad = ['C:\\x\\evil.exe\\a.png', 'C:\\x\\evil.cmd.\\a.png', 'C:\\x\\run.ps1 \\a.png', '/Applications/Bad.app/a.png', '/\\server\\share\\a.png', 'C:\\\\server\\a.png', 'C:\\x\\evil.exe:a.png', 'C:\\x\\evil.exe.'];
  assert.deepEqual(listedFiles(bad.slice(0, -1).join('\n')), []);
  assert.equal(listedFiles(bad.at(-1)!)[0]?.opens ?? false, false);
});
