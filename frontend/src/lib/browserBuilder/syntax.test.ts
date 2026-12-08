import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
import { syntaxDocument, syntaxFiles } from './programs';

/** Runs the sealed frame's own script with the real compiler, and returns what it reports. */
function reported(files: Record<string, string>): string[] {
  const document = syntaxDocument(syntaxFiles(files), 'n');
  const body = [...document.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)![1]!;
  let problems: string[] = [];
  new Function('window', 'ts', 'parent', body)({ ts }, ts, { postMessage: (message: { problems: string[] }) => { problems = message.problems; } });
  return problems;
}

test('a mistake in a project that cannot be run is found with its file and line', () => {
  const problems = reported({ 'server.ts': 'const a = 1;\nfunction broken( {\n', 'package.json': '{}' });
  assert.equal(problems.length > 0, true);
  assert.match(problems[0]!, /^server\.ts line \d+: /);
});

test('valid server, component and decorator code raises nothing', () => {
  assert.deepEqual(reported({
    'api.js': "const express = require('express');\nmodule.exports = express();",
    'app/page.tsx': 'import type { T } from "./t";\nexport default function P() { return <main>{1 as number}</main>; }',
    'user.service.ts': '@Injectable()\nexport class UserService { constructor(@Inject("x") private x: string) {} }',
    'lib.mjs': 'export const a = await Promise.resolve(1);',
  }), []);
});

test('built output and type declarations are not read', () => {
  assert.deepEqual(Object.keys(syntaxFiles({ 'dist/a.js': '(', 'x.d.ts': '(', 'a.min.js': '(', 'tool.py': 'x=1' })), ['tool.py']);
});
