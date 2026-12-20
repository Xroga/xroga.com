import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyBuilderIntent } from './intent.ts';

const inProject = (p: string) => classifyBuilderIntent(p, { hasProject: true });

test('a different product in the same chat is a new product, not a change', () => {
  for (const p of ['Build a small Pomodoro timer web app with start, pause, reset and a session counter.', 'Create a landing page for my bakery', 'make a new app for tracking expenses', 'start over', 'Build me a restaurant website', 'Build a modern multi-section website for Oris Dental Center in Mirdif with services, doctors, pricing, a booking form and a map section.', 'Create a website for Align Studio with a pricing table'])
    assert.equal(inProject(p), 'new_product', p);
});
test('changes to the current build continue it', () => {
  for (const p of ['Add a dark mode toggle', 'change the header colour to blue', 'fix the booking form', 'make it faster', 'Build the pricing page with a table', 'translate the site to Arabic', 'now add a map section'])
    assert.equal(inProject(p), 'followup', p);
});
test('a question is not a build at all', () => {
  assert.equal(inProject('how does the booking form work?'), 'other');
});

test('a separate thing asked for after a build is new, whatever it is called', async () => {
  const { classifyBuilderIntent, continuesEarlierBuild } = await import('./intent');
  for (const prompt of ['Now build me an advanced stickman game', 'Build me a realistic stickman fighting game', 'create a 3D solar system simulation', 'Create a chess engine with a board', 'also write a markdown note taking cli']) {
    assert.equal(classifyBuilderIntent(prompt, { hasProject: true }), 'new_product', prompt);
    assert.equal(continuesEarlierBuild(undefined, prompt), false, prompt);
  }
});

test('a change to the build before it still continues it', async () => {
  const { continuesEarlierBuild } = await import('./intent');
  for (const prompt of ['Improve its graphics, animations and combat physics', 'Make the header blue', 'Go back to the website and improve its homepage', 'add a leaderboard to my game']) {
    assert.equal(continuesEarlierBuild(undefined, prompt), true, prompt);
  }
});

test('the planner decision, made in any language, beats the wording', async () => {
  const { continuesEarlierBuild } = await import('./intent');
  // Wording alone would read this as a change; the planner read it as a separate product.
  assert.equal(continuesEarlierBuild('new', 'Improve the layout of a new kind of shop'), false);
  // Wording alone would read this as new; the planner read it as a change to the earlier build.
  // The planner leaned to a change for a request that stands alone (seen live): the wording keeps it a separate build.
  assert.equal(continuesEarlierBuild('earlier', 'Build me a realistic stickman fighting game'), false);
  assert.equal(continuesEarlierBuild('earlier', 'Improve its graphics and make the header blue'), true);
  assert.equal(continuesEarlierBuild('earlier', 'Build me a better header for it'), true);
  assert.equal(continuesEarlierBuild('new', 'अब एक स्टिकमैन गेम बनाओ'), false);
  assert.equal(continuesEarlierBuild('earlier', 'اب اس کا رنگ نیلا کر دو'), true);
});

test('going back to an older build picks that build, not the newest', async () => {
  const { chooseEarlierBuild, buildIndexNote } = await import('./intent');
  const ids = ['site', 'game', 'dash'];
  assert.equal(chooseEarlierBuild(ids, 'earlier', 1, 'Go back to the website and improve its homepage'), 'site');
  assert.equal(chooseEarlierBuild(ids, 'earlier', 2, 'Improve its graphics'), 'game');
  // No number given, or one that names nothing: the newest, as before.
  assert.equal(chooseEarlierBuild(ids, 'earlier', undefined, 'Make the header blue'), 'dash');
  assert.equal(chooseEarlierBuild(ids, 'earlier', 9, 'Make the header blue'), 'dash');
  // A separate product continues nothing, and a chat with no build has nothing to continue.
  assert.equal(chooseEarlierBuild(ids, 'new', 1, 'Build me a calculator'), undefined);
  assert.equal(chooseEarlierBuild([], 'earlier', 1, 'Make the header blue'), undefined);
  assert.equal(buildIndexNote(['site'], () => 'x'), undefined);
  assert.match(buildIndexNote(ids, (id) => `request for ${id}`)!, /1\. request for site\n2\. request for game\n3\. request for dash/);
});
