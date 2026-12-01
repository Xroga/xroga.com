import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { previewDocument, showsPage } from './runPreview';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('code keeps its language colours instead of one theme colour', () => {
  const styles = read('../styles/answerExperience.css');
  assert.doesNotMatch(styles, /\.iui-codeblock[^{]*\.iui-code-token[^{]*\{[^}]*color:\s*#/);
  assert.match(styles, /color: var\(--iui-code-dark, inherit\)/);
});

test('what was run takes the place of the code in the same box', () => {
  const panel = read('../components/native-openui/upstream/components/code-panel.tsx');
  assert.match(panel, /\{open \? null : formatted \?/);
  assert.match(panel, /open \? "Code" : runLabel/);
});

test('program output is dark, pages keep their own look, and a missing package is explained', () => {
  assert.match(previewDocument('print(1)', 'python'), /background:#0d1117/);
  assert.match(previewDocument('console.log(1)', 'script'), /background:#0d1117/);
  assert.doesNotMatch(previewDocument('<p>x</p>', 'page'), /background:#0d1117/);
  assert.equal(showsPage('page'), true);
  assert.equal(showsPage('python'), false);
  assert.match(previewDocument('import flask', 'python'), /which the preview in your browser does not include/);
});
