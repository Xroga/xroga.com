import assert from 'node:assert/strict';
import { test } from 'node:test';
import { programDocument } from './programs';

test('a React page keeps the stylesheet its index.html links to', () => {
  const html = programDocument({
    'index.html': '<!doctype html><html><head><link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter"></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>',
    'styles.css': 'body{background:#123456}',
    'package.json': '{"dependencies":{"react":"18.3.1","react-dom":"18.3.1"}}',
    'src/main.tsx': 'import React from "react";import {createRoot} from "react-dom/client";createRoot(document.getElementById("root")!).render(<p>hi</p>);',
  }, 'n1');
  assert.ok(html);
  assert.match(html!, /<style>body\{background:#123456\}<\/style>/);
  assert.match(html!, /<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css2\?family=Inter">/);
});
