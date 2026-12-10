import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { headingV2 } from './headingMark';

(globalThis as unknown as { React: typeof React }).React = React;

const drawn = (text: string) => renderToStaticMarkup(React.createElement('h2', null, headingV2(text)));

test('a heading icon mark never shows as text', () => {
  assert.doesNotMatch(drawn('{folder-git-2} Where the files go'), /\{folder-git-2\}/);
  assert.match(drawn('{folder-git-2} Where the files go'), /Where the files go/);
  assert.doesNotMatch(drawn('{tag} Sellers'), /\{tag\}/);
  assert.match(drawn('{not a mark} Kept'), /\{not a mark\}/);
});
