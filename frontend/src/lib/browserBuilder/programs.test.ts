import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checksDocument, programDocument, projectKind, triedFor } from './programs';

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

test('what a Python server run did not try is said', () => {
  assert.match(triedFor({ 'app.py': 'from flask import Flask' }).unchecked[0]!, /not run on a real server/);
  assert.match(triedFor({ 'tool.py': 'from django.db import models' }).unchecked[0]!, /not started/);
});

test('the checks of a site are told which page is open, and a link cannot take the page away from them', () => {
  const document = checksDocument('<html><body><a href="contact.html">Contact</a></body></html>', 'check("a", async () => {}, "contact.html")', 'n', 'contact.html');
  assert.match(document, /window\.__page="contact\.html"/);
  assert.match(document, /e\.preventDefault\(\);window\.__left=to/);
  assert.ok(document.indexOf('window.__page=') < document.indexOf('window.__runChecks='));
});

test('a React project runs with storage, address and cookies stood in, as a plain page does', () => {
  const doc = programDocument({ 'package.json': '{"dependencies":{"react":"18"}}', 'src/main.tsx': "import React from 'react'; localStorage.setItem('a','1');" }, 'preview')!;
  assert.ok(doc.indexOf('defineProperty(window,name') > 0 && doc.indexOf('defineProperty(window,name') < doc.indexOf('localStorage.setItem'));
  assert.match(doc, /replaceState/);
});
