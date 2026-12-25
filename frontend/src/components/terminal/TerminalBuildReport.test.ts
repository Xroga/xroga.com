import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TerminalBuildReport } from './TerminalBuildReport';

Object.assign(globalThis, { React });

test('a build result reads like an answer, with its files, open points and details folded away', () => {
  const html = renderToStaticMarkup(React.createElement(TerminalBuildReport, {
    headline: 'Todo is ready to preview', completionNote: 'Nothing was sent anywhere.',
    files: [{ path: 'index.html', before: '', after: '<main></main>', added: 1, removed: 0 }],
    changes: ['Structure: ok', 'QA notes: raw'], statusLines: ['Preview only · nothing was published'], qaIssues: ['The empty list stays visible.'],
  }));
  assert.match(html, /Todo is ready to preview/);
  assert.match(html, /1 file created/);
  assert.match(html, /Still open after review/);
  assert.match(html, /<details[^>]*><summary[^>]*>Build details/);
  assert.doesNotMatch(html, /QA notes: raw|## /);
});
