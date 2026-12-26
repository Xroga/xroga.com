import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withHelpers } from './helpers';
import { XROGA_WORLD } from './helpersWorld';

test('a page that asks for the world kit is given it, and it reads as a script', () => {
  const files = withHelpers({ 'film.js': "import { openWorld } from './xroga-world.js';" });
  assert.match(files['xroga-world.js'] ?? '', /export \{ openWorld, creature/);
  // three.js is handed in by the page, so the kit must load without it.
  const kit = new Function(`${XROGA_WORLD.body}\nreturn { names: [${XROGA_WORLD.names.join(', ')}], CREATURES };`)() as { names: unknown[]; CREATURES: Record<string, { height: number; leg: number; girth: number }> };
  assert.ok(kit.names.every((entry) => typeof entry === 'function'));
  for (const [kind, shape] of Object.entries(kit.CREATURES)) assert.ok(shape.height > 0 && shape.leg > 0 && shape.girth > 0, kind);
});
