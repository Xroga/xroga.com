// A comment written in a post is part of that post's row: the row's own Post button must stay usable after it, while a row that was given to another record
// during the typing must still be refused. Verdicts are the page's own list of what was posted.
import type { Result, SnapshotData } from '@src/browser-control';
import { FIXTURE_ORIGIN } from '../fixtures-config';
import { evaluate, sleep } from '../checks/helpers';
import { defineScenario, outcome } from './registry';

const refIn = (snap: Result<SnapshotData>, name: string) =>
  /\[(\w+)\]/.exec((snap.page?.snapshot ?? '').split('\n').find(l => l.includes(name)) ?? '')?.[1];

defineScenario({
  id: 'ROW-1-own-typing',
  set: 'C',
  title: 'a rich-text comment does not make its own Post button "another record"; a recycled row still is',
  covers: 'type and set in a contenteditable of a row, then the row button by its earlier ref; the same when the row changed hands meanwhile',
  async run(ctx) {
    const tabId = await ctx.open(`${FIXTURE_ORIGIN}/own-typing-row.html`);
    await sleep(200);
    const snap = (await ctx.call('snapshot', { window: 'page' })) as Result<SnapshotData>;
    const refs = ['Comment for Ann', 'Post for Ann', 'Comment for Bo', 'Post reply'].map(n => refIn(snap, `"${n}"`));
    const none = { observe: 'none' };
    const typed = (await ctx.call('type', { target: { ref: refs[0] }, text: 'Hi Ann', ...none })) as Result;
    const post = (await ctx.call('click', { target: { ref: refs[1] }, expect: { for: 'text', value: 'Ann Lee' }, ...none })) as Result;
    const set = (await ctx.call('set', { target: { ref: refs[0] }, value: 'Hello again', ...none })) as Result;
    const again = (await ctx.call('click', { target: { ref: refs[1] }, ...none })) as Result;
    await ctx.call('type', { target: { ref: refs[2] }, text: 'Hi Bo', ...none });
    const other = (await ctx.call('click', { target: { ref: refs[3] }, ...none })) as Result;
    const posted = await evaluate<string[]>(tabId, undefined, 'window.posted');
    return outcome(
      'Ann gets both comments; the row that became Cy Dorn is refused with TARGET_CHANGED and nothing is posted there',
      JSON.stringify({ refs, typed: typed.ok, post: post.error?.message ?? post.ok, set: set.ok, again: again.error?.message ?? again.ok, other: other.error?.code ?? 'clicked', posted }),
      JSON.stringify(posted) === JSON.stringify(['ann:Hi Ann', 'ann:Hello again']) && other.error?.code === 'TARGET_CHANGED',
    );
  },
});
