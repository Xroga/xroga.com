import assert from 'node:assert/strict';
import test from 'node:test';
import { composerMaxHeightForViewport } from './chatComposerSizing';

test('the box being written in grows a few lines and then scrolls', () => {
  assert.equal(composerMaxHeightForViewport(1440, 700), 196);
  assert.equal(composerMaxHeightForViewport(1920, 1200), 220);
  assert.equal(composerMaxHeightForViewport(800, 900), 200);
  assert.equal(composerMaxHeightForViewport(800, 300), 128);
});

test('mobile composer follows the keyboard-adjusted visual viewport', () => {
  assert.equal(composerMaxHeightForViewport(390, 800), 180);
  assert.equal(composerMaxHeightForViewport(390, 600), 144);
  assert.equal(composerMaxHeightForViewport(390, 300), 112);
});
