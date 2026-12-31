import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { XROGA_GAME } from '../browserBuilder/helpersGame';

test('a game can build models from node graphs', () => {
  assert.ok(XROGA_GAME.names.includes('nodeModel') && XROGA_GAME.names.includes('nodeHelp'));
  // The engine is one published version, so a graph that cooked once cooks again.
  const source = readFileSync(new URL('./nodes.js', import.meta.url), 'utf8');
  assert.match(source, /import\('https:\/\/esm\.sh\/topotopo@0\.5\.3'\)/);
  assert.match(source, /npm\/topotopo@0\.5\.3\/kernels\//);
  // Code inside a graph is refused unless the app asks for it.
  assert.match(source, /if \(!code\) throw new Error/);
});
