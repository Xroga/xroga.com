import assert from 'node:assert/strict';
import { test } from 'node:test';
import { givenWithBuild, readFromOtherBuilds } from './given';

const game = { name: 'chat-build-2', files: { 'game.js': 'function jump() {}', 'index.html': '<canvas></canvas>' } };

test('the other builds of a chat are listed to the builder as separate projects it may read', () => {
  const given = givenWithBuild([{ role: 'user', content: 'Add the game to the website' }], undefined, undefined, [game, { name: 'chat-build-3', files: {} }]);
  assert.match(given!.material!, /separate projects/);
  assert.match(given!.material!, /chat-build-2: game\.js, index\.html/);
  assert.doesNotMatch(given!.material!, /chat-build-3/);
  assert.equal(given!.others!.length, 1);
});

test('a read of another build is answered as notes from the browser, never as files of this build', () => {
  const { rest, notes } = readFromOtherBuilds({ read: ['chat-build-2/game.js', 'chat-build-2/missing.css'], search: [], web: [] }, [game]);
  assert.equal(rest, undefined, 'nothing is left to ask the server');
  assert.match(notes, /File game\.js of chat-build-2[\s\S]*function jump/);
  assert.match(notes, /no file missing\.css/);
});

test('other reads still go to the server', () => {
  const { rest } = readFromOtherBuilds({ read: ['chat-build-2/game.js', 'src/app.ts'], search: ['header'], web: [] }, [game]);
  assert.deepEqual(rest!.read, ['src/app.ts']);
  assert.deepEqual(rest!.search, ['header']);
});
