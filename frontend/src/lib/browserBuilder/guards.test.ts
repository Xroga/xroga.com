import test from 'node:test';
import assert from 'node:assert/strict';
import { missingImports, staticProblems, filesWithSecrets } from './guards';

const token = (role: string) => ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify({ iss: 'supabase', role })).toString('base64url'), 'signature-signature'].join('.');

test('a table without row level security is a problem', () => {
  const sql = 'create table if not exists public.notes (id int);\ncreate table "tasks" (id int);\nALTER TABLE tasks ENABLE ROW LEVEL SECURITY;\n-- create table commented (id int);';
  const found = staticProblems({ 'supabase.sql': sql });
  assert.equal(found.length, 1);
  assert.match(found[0]!, /“notes”/);
});

test('what the repository already had is not reported, and other SQL is left alone', () => {
  const sql = 'create table notes (id int);';
  assert.deepEqual(staticProblems({ 'supabase.sql': sql + ' ' }, { 'supabase.sql': sql }), []);
  assert.deepEqual(staticProblems({ 'schema.sql': sql }), []);
});

test('the admin key is a secret; the public key is not', () => {
  assert.match(staticProblems({ 'script.js': `const key = "${token('service_role')}"` })[0]!, /secret key/);
  assert.deepEqual(staticProblems({ 'script.js': `const key = "${token('anon')}"` }), []);
});

test('links with no router around them are a problem to repair', () => {
  const page = 'import { Link } from "react-router-dom"; export default () => <Link to="/a">A</Link>';
  assert.match(staticProblems({ 'src/Home.tsx': page })[0]!, /no router is set up/);
  assert.deepEqual(staticProblems({ 'src/Home.tsx': page, 'src/main.tsx': 'root.render(<HashRouter><App /></HashRouter>)' }), []);
});

test('a name imported from a project file that does not export it is a problem', () => {
  const files = {
    'src/App.tsx': "import Card, { total, type Item, missing as m } from './Card';\nimport { x } from '@/lib/all';\nimport React from 'react';",
    'src/Card.tsx': "export type Item = {};\nexport function total() {}",
    'src/lib/all.js': "export * from './other';",
  };
  assert.deepEqual(staticProblems(files), [
    'src/App.tsx imports a default from src/Card.tsx, which has no default export.',
    'src/App.tsx imports “missing” from src/Card.tsx, which does not export it.',
  ]);
  assert.deepEqual(staticProblems(files, files), []);
});

test('SQL that gets round row level security is a problem', () => {
  const sql = [
    'create policy "all" on notes for update using (true)', 'create policy "send" on messages for insert with check (true)',
    'create view totals as select 1', 'create view safe with (security_invoker = true) as select 1',
    'create function f() returns void language plpgsql security definer as $$ begin; end $$',
    "create function g() returns void language sql security definer set search_path = '' as $$ select 1; $$",
  ].join(';\n');
  const found = staticProblems({ 'supabase.sql': sql });
  assert.equal(found.length, 3);
  assert.match(found.join(' '), /notes.*totals.*“f”/);
});

test('a file with a live key is named so it is not saved', () => {
  assert.deepEqual(filesWithSecrets({ 'a.js': `const k = 'sk_live_${'a'.repeat(20)}';`, 'b.js': 'const k = process.env.KEY;' }), ['a.js']);
});

test('other providers\u2019 secret keys are caught, and browser keys meant to be public are not', () => {
  const leaked = ['rk_live_' + 'a'.repeat(20), 'glpat-' + 'b'.repeat(20), 'npm_' + 'c'.repeat(36), 'GOCSPX-' + 'd'.repeat(28), 'https://hooks.slack.com/services/T0000000/B0000000/' + 'e'.repeat(24), '123456789:AA' + 'f'.repeat(33)];
  for (const value of leaked) assert.deepEqual(filesWithSecrets({ 'a.js': `const k = '${value}';` }), ['a.js'], value);
  assert.deepEqual(filesWithSecrets({ 'a.js': `const k = 'AIza${'g'.repeat(35)}'; const p = 'pk_live_${'h'.repeat(24)}';` }), []);
});

test('an import of a file that is not there is found where the project cannot run in the browser', () => {
  const found = (files: Record<string, string>, base = {}, outline = '') => missingImports(files, base, outline);
  assert.deepEqual(found({ 'src/a.ts': "import { b } from './lib/b';\nexport * from '../shared/c.js';" }), [
    'src/a.ts imports ./lib/b, which was never written. Write it, or change the import.', 'src/a.ts imports ../shared/c.js, which was never written. Write it, or change the import.']);
  // There under another ending, as a folder, or among the files of the repository that were not opened.
  assert.deepEqual(found({ 'src/a.ts': "import './lib/b';\nimport x from './c.js';\nconst d = require('./d');\nawait import('./e');", 'src/lib/b/index.tsx': '', 'src/c.ts': '', 'src/d.json': '' }, {}, '- src/e.ts\n  export const e\n- src/f.ts'), []);
  // Packages, pictures, styles, aliases, what a tool writes later, and words in a comment are no mistake.
  assert.deepEqual(found({ 'app/a.tsx': "import React from 'react';\nimport './a.css';\nimport i from './i.svg?url';\nimport z from '@/z';\nimport t from './+types/root';\nimport p from '../generated/client';\n// import q from './q';" }), []);
  // Deleted while another file still uses it, also when that file was not touched; what was already missing is left alone.
  const base = { 'src/a.ts': "import './b';\nimport './old';", 'src/b.ts': '' };
  assert.deepEqual(found({ 'src/a.ts': base['src/a.ts'] }, base), ['src/a.ts imports ./b, which was deleted. Put it back, or change the import.']);
  assert.deepEqual(found({ 'src/a.ts': base['src/a.ts'] + '\n', 'src/b.ts': '' }, base), []);
  // An outline that may be cut short proves nothing.
  assert.deepEqual(found({ 'a.ts': "import './b';" }, {}, '- x\n'.repeat(20_000)), []);
  assert.deepEqual(found({ 'pkg/main.py': 'from .models import User\nfrom ..core.db import connect\nfrom . import helpers', 'core/db/__init__.py': '' }), ['pkg/main.py imports .models, which was never written. Write it, or change the import.']);
});

test('the guard and the server agree on what a secret is', async () => {
  const { readFileSync } = await import('node:fs');
  const samples = JSON.parse(readFileSync(new URL('../../../../backend/src/security/secretSamples.json', import.meta.url), 'utf8')) as Record<'secret' | 'open', Record<string, string[]>>;
  for (const [name, parts] of Object.entries(samples.secret)) assert.deepEqual(filesWithSecrets({ 'a.js': `const k = \`${parts.join('')}\`;` }), ['a.js'], name);
  for (const [name, parts] of Object.entries(samples.open)) assert.deepEqual(filesWithSecrets({ 'a.js': `const k = "${parts.join('')}";` }), [], name);
});

test('a key hidden in pieces, escapes or base64 is still a key in the code', () => {
  const key = 'sk' + '_live_' + 'aB3dE5fG7hJ9kL1mN3pQ5rS7';
  for (const body of [`const k = '${key.slice(0, 6)}' + "${key.slice(6)}";`, `const k = '${Array.from(key, (letter) => `\\u00${letter.charCodeAt(0).toString(16)}`).join('')}';`, `const k = atob('${btoa(key)}');`]) {
    assert.deepEqual(filesWithSecrets({ 'a.js': body }), ['a.js'], body);
  }
  assert.deepEqual(filesWithSecrets({ 'a.js': `const a = 'Hello ' + 'there'; const p = 'data:image/png;base64,${'iVBORw0KGgo'.repeat(400)}';` }), []);
});
