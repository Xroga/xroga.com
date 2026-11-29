import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brandColor, brandParts } from './brandMarks';

test('product names in a cell are marked, ordinary words are not', () => {
  assert.deepEqual(brandParts('n8n or Zapier')?.map(part => part.brand), ['n8n', undefined, 'zapier']);
  assert.deepEqual(brandParts('Slack, WhatsApp')?.filter(part => part.brand).map(part => part.brand), ['whatsapp']);
  for (const plain of ['make', 'we react quickly', 'a notion of quality', 'Free tier', '']) assert.equal(brandParts(plain), undefined, plain);
});

test('a mark keeps its brand colour unless it would vanish on the page', () => {
  assert.equal(brandColor('FF4A00'), '#FF4A00');
  for (const hidden of ['000000', 'FFFFFF', '181717']) assert.equal(brandColor(hidden), undefined, hidden);
});
