import assert from 'node:assert/strict';
import test from 'node:test';
import { fileName, projectPage } from './answerProject';

test('a block is named from its fence or the line that introduces it', () => {
  assert.equal(fileName('', '**src/main.jsx**: mounts React with the router.'), 'src/main.jsx');
  assert.equal(fileName('', '### package.json'), 'package.json');
  assert.equal(fileName('path=src/App.tsx'), 'src/App.tsx');
  assert.equal(fileName('', 'You can change the colours in styles.css later.'), undefined);
});

test('files written in an answer run together', () => {
  assert.match(projectPage({ 'index.html': '<link rel="stylesheet" href="a.css"><script src="./a.js"></script>', 'a.css': 'p{}', 'a.js': 'go()' }, 'preview')!, /<style>p\{\}<\/style><script>go\(\)<\/script>/);
  assert.ok(projectPage({ 'src/main.jsx': "import React from 'react';", 'index.html': '<div id="root"></div>' }, 'preview'));
  assert.equal(projectPage({ 'a.js': 'x' }, 'preview'), undefined);
});
