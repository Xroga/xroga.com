import assert from 'node:assert/strict';
import { test } from 'node:test';
import { programDocument, projectKind, triedFor } from './programs';

const react = { 'index.html': '<div id="root"></div>', 'src/main.tsx': 'x', 'package.json': '{"dependencies":{"react":"^18"}}' };

test('each project is run by the right runtime, and frameworks with their own tooling are not claimed', () => {
  assert.equal(projectKind({ 'index.html': '<p>x</p>', 'script.js': '1' }), 'site');
  assert.equal(projectKind(react), 'react');
  assert.equal(projectKind({ 'main.py': 'print(1)' }), 'python');
  assert.equal(projectKind({ 'package.json': '{"dependencies":{"next":"15"}}', 'src/main.tsx': 'x' }), 'other');
  assert.equal(projectKind({ 'package.json': '{"dependencies":{"express":"4"}}', 'index.html': 'x' }), 'other');
});

test('a document never lets project text close its script', () => {
  const html = programDocument({ 'main.py': 'print("</script><b>")' }, 'n')!;
  assert.doesNotMatch(html, /<\/script><b>/);
  assert.equal(programDocument({ 'index.html': 'x' }, 'n'), undefined);
});

test('a Python server is reported as not started', () => {
  assert.match(triedFor({ 'app.py': 'from flask import Flask' }).unchecked[0]!, /not started/);
});
