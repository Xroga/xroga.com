import test from 'node:test';
import assert from 'node:assert/strict';
import { staticProblems } from './guards';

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
