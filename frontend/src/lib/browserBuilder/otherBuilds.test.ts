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

test('a second product in a chat is accepted by the server: the other builds are not sent, and unknown fields are no refusal', async () => {
  const { modelSteps } = await import('./modelSteps');
  const { builderStepSchema } = await import('../../../../backend/src/ai/browserBuilderStep');
  const sent: Record<string, unknown>[] = [];
  const steps = modelSteps(async (body) => { sent.push(body); return body.step === 'plan' ? { plan: ['one'] } : { files: { 'index.html': '<p>' } }; }, undefined, false, undefined, { material: 'said', others: [{ name: 'chat-build-1', files: { 'index.html': 'x' } }] });
  await steps.plan!('a dragon game', 'none');
  await steps.write('a dragon game', ['one'], 'none');
  assert.equal(sent.length, 2);
  for (const body of sent) {
    assert.equal('others' in body, false);
    assert.equal(body.material, 'said');
    assert.equal(builderStepSchema.safeParse(body).success, true);
    assert.equal(builderStepSchema.safeParse({ ...body, others: [], later: 1 }).success, true);
  }
});
