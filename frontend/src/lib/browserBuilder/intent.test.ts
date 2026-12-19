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
