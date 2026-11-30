import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CodePanel } from '@/components/native-openui/upstream/components/code-panel';
import { PREVIEW_SANDBOX, previewDocument, runnableKind } from './runPreview';

(globalThis as { React?: unknown }).React = React;

test('web code can be run; code that needs a server or another language cannot', () => {
  assert.equal(runnableKind('<a href="https://wa.me/1">Chat</a>', 'html'), 'page');
  assert.equal(runnableKind('<!DOCTYPE html><p>x</p>'), 'page');
  assert.equal(runnableKind('console.log("<b>hi</b>", 1 < 2)', 'js'), 'script');
  assert.equal(runnableKind('.btn { color: red }', 'css'), 'style');
  for (const [code, language] of [["const x = require('express')", 'js'], ["import axios from 'axios'", 'typescript'], ['fn main() {}', 'rust'], ['class A {}', 'java'], ['', 'html']] as const) {
    assert.equal(runnableKind(code, language), null, code);
  }
});

test('TypeScript, React and SQL run too', () => {
  assert.equal(runnableKind('const n: number = 1; console.log(n < 2)', 'ts'), 'typescript');
  assert.equal(runnableKind("import { useState } from 'react';\nexport default function App() { return <button>Hi</button> }", 'jsx'), 'react');
  assert.equal(runnableKind('function App() { return <div>hi</div> }', 'js'), 'react');
  assert.equal(runnableKind('SELECT 1', 'sql'), 'sql');
});

test('the preview is isolated: scripts only, no own origin, no requests or outside scripts', () => {
  assert.equal(PREVIEW_SANDBOX, 'allow-scripts');
  for (const kind of ['page', 'script', 'style'] as const) {
    const html = previewDocument('x', kind);
    assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<body'));
    assert.match(html, /default-src 'none'; script-src 'unsafe-inline';/);
    assert.match(html, /connect-src 'none'/);
  }
  assert.doesNotMatch(previewDocument('a = "</script><p>escaped</p>"', 'script'), /<\/script><p>escaped/);
});

test('other languages load only their pinned runtimes, and their code cannot break out of its place', () => {
  for (const kind of ['python', 'typescript', 'sql', 'react'] as const) {
    const html = previewDocument('print("</script><p>escaped</p>")', kind);
    const allowed = /connect-src ([^;]+);/.exec(html)![1]!.split(' ');
    assert.ok(allowed.every(from => /^https:\/\/cdn\.jsdelivr\.net\/(?:pyodide\/v[\d.]+|npm\/(?:typescript|sql\.js|react|react-dom)@[\d.]+)\/(?:[a-z]+\/)?$/.test(from)), kind);
    assert.doesNotMatch(html, /<\/script><p>escaped/);
  }
  assert.match(previewDocument('print(1)', 'python'), /new Worker\(/);
});

test('Run is offered beside Copy, and nothing runs before it is chosen', () => {
  const html = renderToStaticMarkup(React.createElement(CodePanel, { code: '<button>Chat on WhatsApp</button>', language: 'html' }));
  assert.match(html, /aria-label="Run code"/);
  assert.doesNotMatch(html, /<iframe/);
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(CodePanel, { code: 'fn main() {}', language: 'rust' })), /Run code/);
});
