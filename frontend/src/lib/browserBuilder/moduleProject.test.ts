import assert from 'node:assert/strict';
import test from 'node:test';
import { sitePage } from './browserCheck';
import { needsEngineFrame } from '@/lib/isolatedPreview';

const files = {
  'index.html': '<!DOCTYPE html><html><head><script type="importmap">{"imports":{"three":"https://esm.sh/three"}}</script></head><body><div id="out"></div><script type="module" src="script.js"></script></body></html>',
  'script.js': "import { zoo } from './zoo.js';\ndocument.getElementById('out').textContent = zoo('lion');",
  'zoo.js': "import './sound.js';\nexport const zoo = (name) => `${name} </script> ${window.roar}`;",
  'sound.js': "window.roar = 'roar';",
};

test('a project of module files runs as written, with no module pasted in as a plain script', () => {
  const page = sitePage(files)!;
  assert.match(page, /<script data-xroga-modules>/);
  assert.match(page, /import '@xroga\/script\.js';/);
  assert.match(page, /@xroga\/zoo\.js/);
  assert.match(page, /@xroga\/sound\.js/);
  assert.equal(/<script>\s*export |<script>\s*import /.test(page), false);
  assert.equal((page.match(/type="importmap"/g) ?? []).length, 1);
  assert.equal(needsEngineFrame(page), true);
});

test('plain scripts are pasted in as before', () => {
  const page = sitePage({ 'index.html': '<html><head></head><body><script src="a.js"></script></body></html>', 'a.js': 'window.x = 1;' })!;
  assert.equal(page.includes('data-xroga-modules'), false);
  assert.match(page, /window\.x = 1;/);
});
