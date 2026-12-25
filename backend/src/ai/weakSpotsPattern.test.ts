import assert from 'node:assert/strict';
import test from 'node:test';
import { slowPatterns, weakSpots } from './weakSpots.js';

const server = (line: string) => "app.post('/x', (req, res) => { const v = req.body.v;\n" + line + "\n});";
test('a pattern that can hang the server is told, and ordinary ones are left alone', () => {
  for (const bad of ['if (/^(\\w+\\s?)*$/.test(v)) ok();', 'const re = /^([a-zA-Z0-9]+)*@x$/;', "new RegExp('^(?:a+)+$').test(v)", 'v.match(/(\\d+)+x/)']) assert.equal(slowPatterns(server(bad)).length, 1, bad);
  for (const good of ['/^(\\w+\\.)*\\w+$/.test(v)', '/^\\d+(?:,\\d+)*$/.test(v)', '/^[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+$/.test(v)', '/^(?:[a-z]+-)+x$/.test(v)', 'const a = b / (c + d) * e / 2;', '/(?:ab?)+$/.test(v)', '/^(?:#?[a-f0-9]{6})$/i.test(v)']) assert.deepEqual(slowPatterns(server(good)), [], good);
  assert.deepEqual(slowPatterns('const re = /^(a+)+$/;'), [], 'nobody else sends the text'); assert.equal(weakSpots('server.js', server('/^(\\w+)*$/.test(v)'))[0]!.line, 2);
  // The told ones really are slow and the others are not.
  const time = (re: RegExp, text: string) => { const from = performance.now(); re.test(text); return performance.now() - from; }; const text = 'a'.repeat(24) + '!'; assert.ok(time(/^(\w+\s?)*$/, text) > time(/^\w+(?:\s\w+)*$/, text) * 5);
});
