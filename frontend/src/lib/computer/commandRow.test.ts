import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { stepLabel } from './narration';

test('looking at a long command again updates its row instead of adding one', () => {
  const agent = readFileSync(new URL('./agent.ts', import.meta.url), 'utf8');
  assert.match(agent, /const watched = name === 'output' \? commands\.get\(args\.id\) : undefined;/);
  assert.match(agent, /const id = watched\?\.id \?\? \+\+stepId;/);
  assert.equal(stepLabel('output', {}).did, 'Read the command output');
});

test('the working line is first and the plan last', () => {
  const view = readFileSync(new URL('../../components/activity/ActivityTimeline.tsx', import.meta.url), 'utf8');
  const running = view.slice(view.indexOf('const work = splitLiveStep'));
  assert.ok(running.indexOf('data-testid="live-line"') < running.indexOf('entries={work.entries}'));
  assert.ok(running.indexOf('entries={work.entries}') < running.indexOf('entries={plan}'));
});
