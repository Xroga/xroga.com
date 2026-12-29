import assert from 'node:assert/strict';
import test from 'node:test';
import { withHelpers } from './helpers';
import { withoutRows } from './modelSteps';

test('a ready library is sent as the names it exports, not as its whole code', () => {
  const files = withHelpers({ 'main.js': "import { jungleWorld } from './xroga-game.js';\n" });
  const sent = withoutRows(files);
  assert.ok(files['xroga-game.js']!.length > 100_000);
  assert.ok(sent['xroga-game.js']!.length < 20_000);
  assert.match(sent['xroga-game.js']!, /jungleWorld/);
  assert.equal(sent['main.js'], files['main.js']);
});
