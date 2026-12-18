import assert from 'node:assert/strict';
import { test } from 'node:test';
import JSZip from 'jszip';
import { projectZip, zipName, zipPath } from './projectZip';

test('a project downloads as one archive with the same files', async () => {
  const bytes = await projectZip([{ path: 'index.html', content: '<h1>Hi</h1>' }, { path: 'src\\app.js', content: 'run()' }, { path: '../../escape.txt', content: 'x' }, { path: '', content: 'x' }]);
  const archive = await JSZip.loadAsync(bytes);
  assert.deepEqual(Object.values(archive.files).filter(file => !file.dir).map(file => file.name).sort(), ['escape.txt', 'index.html', 'src/app.js']);
  assert.equal(await archive.file('src/app.js')!.async('string'), 'run()');
});

test('names and paths stay inside the folder', () => {
  assert.equal(zipPath('C:\\x\\..\\y.js'), 'x/y.js');
  assert.equal(zipName('My Shop! (v2)'), 'my-shop-v2.zip');
  assert.equal(zipName('  '), 'project.zip');
});
