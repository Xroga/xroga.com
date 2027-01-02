import assert from 'node:assert/strict';
import test from 'node:test';
import { unstyledPages } from './unstyled';

const page = '<link rel="stylesheet" href="styles.css"><div class="hero-word hero-photo hero-copy hero-actions ribbon nav"></div>';

test('a page whose classes no stylesheet defines is a failure that names them', () => {
  const found = unstyledPages({ 'index.html': page, 'styles.css': '.nav{display:flex}.hero__media{width:100%}' });
  assert.equal(found.length, 1);
  assert.match(found[0]!, /^index\.html: .*hero-word.*ribbon/);
});

test('styled classes, script hooks and utility frameworks are left alone', () => {
  const css = '.hero-word,.hero-photo,.hero-copy{}.hero-actions{}.ribbon{}.nav{}';
  assert.deepEqual(unstyledPages({ 'index.html': page, 'styles.css': css }), []);
  assert.deepEqual(unstyledPages({ 'index.html': page, 'styles.css': '.nav{}', 'app.js': "q('.hero-word'); q('.hero-photo'); q('.hero-copy'); q('.hero-actions'); q('.ribbon')" }), []);
  assert.deepEqual(unstyledPages({ 'index.html': '<script src="https://cdn.tailwindcss.com"></script>' + page }), []);
  assert.deepEqual(unstyledPages({ 'index.html': '<style>' + css + '</style>' + page }), []);
});
