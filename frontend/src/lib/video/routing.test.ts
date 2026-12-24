import assert from 'node:assert/strict';
import test from 'node:test';
import { wantsNewMedia } from './pictures';
import { plannedAsPlainAnswer, provisionalGoal, writtenAnswerPlan } from '../writeWhilePlanning';

test('media about a website is media; a website or app with media is a build', () => {
  for (const yes of ['make a promo video for my website', 'create a 15 second trailer for the app we built', 'generate a reel for my online store', 'make a gif of my product', 'create an intro for my page', 'design a logo for my website', 'make background music for my game', 'render a slideshow for the shop'])
    assert.equal(wantsNewMedia(yes), true, yes);
  for (const no of ['build a video app', 'make a video player', 'create a website with a background video', 'make an app that edits videos', 'create a video editor', 'make a video call app', 'build a landing page with a trailer', 'make a video streaming platform', 'create a logo maker app', 'how to make a video', 'write a script for a video', 'make a clip downloader'])
    assert.equal(wantsNewMedia(no), false, no);
});

test('a plan that wants media is never shown as the plain draft, and stands in when no plan came', () => {
  const plan = (media?: string) => ({ dispatch: 'chat', directResponse: '', blockers: [], goalContract: { ...provisionalGoal('x'), ...(media ? { media } : {}) } }) as unknown as Parameters<typeof plannedAsPlainAnswer>[0];
  assert.equal(plannedAsPlainAnswer(plan()), true);
  assert.equal(plannedAsPlainAnswer(plan('make')), false);
  assert.equal(writtenAnswerPlan('make a poster', 'make').goalContract.media, 'make');
  assert.equal(writtenAnswerPlan('hello').goalContract.media, undefined);
});
