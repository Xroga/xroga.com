import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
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
  for (const [code, language] of [["const x = require('express')", 'js'], ["import axios from 'axios'", 'typescript'], ['fn main() {}', 'rust'], ['class A {}', 'java'], ['int add(int a) { return a; }', 'cpp'], ['', 'html']] as const) {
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
  for (const kind of ['python', 'typescript', 'sql', 'react', 'java', 'cpp', 'c', 'ruby', 'lua'] as const) {
    const html = previewDocument('print("</script><p>escaped</p>")', kind);
    const allowed = /connect-src ([^;]+);/.exec(html)![1]!.split(' ');
    assert.ok(allowed.every(from => /^https:\/\/cdn\.jsdelivr\.net\/(?:pyodide\/v[\d.]+\/(?:[a-z]+\/)?|npm\/(?:typescript|sql\.js|react|react-dom|wasmoon|@ruby\/(?:wasm-wasi|3\.4-wasm-wasi)|@yowasp\/clang|@bjorn3\/browser_wasi_shim|@live-codes\/java-wasm)@[\w.-]+\/(?:[a-z]+\/)?)$/.test(from)), kind);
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

test('whole programs in compiled and scripting languages run on the reader computer', () => {
  assert.equal(runnableKind('public class Main { public static void main(String[] a) { System.out.println(1); } }', 'java'), 'java');
  assert.equal(runnableKind('#include <iostream>\nint main() { std::cout << 1; }', 'c++'), 'cpp');
  assert.equal(runnableKind('int main(void) { return 0; }', 'c'), 'c');
  assert.equal(runnableKind('puts 1', 'ruby'), 'ruby');
  assert.equal(runnableKind('print(1)', 'lua'), 'lua');
});

test('only kinds that load an engine use the run frame, and its policy allows nothing but the engine source', async () => {
  const { needsRunFrame, RUN_FRAME } = await import('./runPreview');
  assert.equal(needsRunFrame('page'), false);
  assert.equal(needsRunFrame('python'), true);
  const config = readFileSync(new URL('../../next.config.mjs', import.meta.url), 'utf8');
  const policy = /const RUN_FRAME_POLICY =([^;]*(?:;[^"]*"[^;]*)*?)\n\n/.exec(config)?.[0] ?? config;
  assert.match(policy, /sandbox allow-scripts allow-forms; default-src 'none'/);
  assert.match(policy, /frame-ancestors 'self'/);
  assert.doesNotMatch(policy, /allow-same-origin/);
  assert.ok(config.includes(RUN_FRAME.split('?')[0]!));
});

test('a Java program runs under any class name', async () => {
  const { javaProgram } = await import('./runPreview');
  const found = javaProgram('package demo;\npublic class Primes {\n  static class Helper {}\n  public static void main(String[] a) { System.out.println("class Fake {"); }\n}');
  assert.equal(found.mainClass, 'Primes');
  assert.match(found.source, /^\s*class Primes \{/);
  assert.doesNotMatch(found.source, /public class|package demo/);
  assert.match(found.source, /public static void main/);
  assert.equal(javaProgram('class Other {}\nclass App { public static void main(String[] a) {} }').mainClass, 'App');
});
