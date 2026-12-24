import assert from 'node:assert/strict';
import test from 'node:test';
import { aboutBuild, namesOwnComputer, wantsNewMedia } from './pictures';

test('media about a website is media; a website or app with media is a build', () => {
  for (const yes of ['make a promo video for my website', 'create a 15 second trailer for the app we built', 'generate a reel for my online store', 'make a gif of my product', 'create an intro for my page', 'design a logo for my website', 'make background music for my game', 'render a slideshow for the shop'])
    assert.equal(wantsNewMedia(yes), true, yes);
  for (const no of ['build a video app', 'make a video player', 'create a website with a background video', 'make an app that edits videos', 'create a video editor', 'make a video call app', 'build a landing page with a trailer', 'make a video streaming platform', 'create a logo maker app', 'how to make a video', 'write a script for a video', 'make a clip downloader'])
    assert.equal(wantsNewMedia(no), false, no);
});

test('work named for the person\'s own programs is told apart', () => {
  for (const yes of ['make a video with Blender', 'create a poster in Photoshop', 'record a clip on my computer', 'make a reel from my laptop']) assert.equal(namesOwnComputer(yes), true, yes);
  for (const no of ['make a promo video for my shop', 'create a gif of a cat', 'make an intro about computers']) assert.equal(namesOwnComputer(no), false, no);
  assert.equal(aboutBuild('make a promo video for my website'), true);
  assert.equal(aboutBuild('make a birthday video for my mother'), false);
});
