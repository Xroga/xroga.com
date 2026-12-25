import assert from 'node:assert/strict';
import test from 'node:test';
import { staticProblems } from './guards';

const flagged = (name: string, body: string) => staticProblems({ [name]: body }).some(problem => problem.includes('pasting a value'));

test('a value pasted into a statement is a build problem, in JavaScript, Python and PHP', () => {
  assert.ok(flagged('server.js', 'db.query(`SELECT * FROM users WHERE id = ${req.params.id}`)'));
  assert.ok(flagged('server.ts', "await pool.query(\"SELECT * FROM users WHERE name = '\" + name + \"'\")"));
  assert.ok(flagged('server.js', "db.prepare(`SELECT * FROM t WHERE title LIKE '%${q}%'`).all()"));
  assert.ok(flagged('app.py', 'cursor.execute(f"DELETE FROM notes WHERE id = {note_id}")'));
  assert.ok(flagged('index.php', '$db->query("SELECT * FROM users WHERE email = \'$email\'");'));
});

test('parameters, placeholder lists, tagged templates and unchanged files are left alone', () => {
  assert.ok(!flagged('server.js', "db.query('SELECT * FROM users WHERE id = $1', [id])"));
  assert.ok(!flagged('server.js', 'db.query(`SELECT * FROM t WHERE id IN (${marks})`, ids)'));
  assert.ok(!flagged('server.js', 'db.query(`SELECT * FROM ${table} ORDER BY ${column}`)'));
  assert.ok(!flagged('server.js', 'await sql`SELECT * FROM users WHERE id = ${id}`'));
  assert.ok(!flagged('app.py', 'cursor.execute("SELECT * FROM notes WHERE id = ?", (note_id,))'));
  assert.ok(!flagged('server.js', 'map.get(`select-${id}`)'));
  const old = 'db.query(`SELECT * FROM a WHERE id = ${id}`)';
  assert.deepEqual(staticProblems({ 'server.js': old }, { 'server.js': old }), []);
});
