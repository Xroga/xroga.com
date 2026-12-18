import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browserSearchResults } from './localBrowserSearch.js';

test('search results keep the page, its title, date and snippet, and only web addresses', () => {
  const out = browserSearchResults([
    { url: 'https://clinic.example/contact', title: ' Clinic ', publish_date: '2026-10-01', excerpts: ['info@clinic.example', 'x'.repeat(3_000)] },
    { url: 'javascript:alert(1)', title: 'No', publish_date: null, excerpts: [] },
    { url: 'http://old.example', publish_date: null, excerpts: [] },
  ]);
  assert.equal(out.length, 2);
  assert.equal(out[0]!.title, 'Clinic');
  assert.equal(out[0]!.date, '2026-10-01');
  assert.ok(out[0]!.snippet.startsWith('info@clinic.example') && out[0]!.snippet.length === 1_500);
  assert.deepEqual(out[1], { title: '', url: 'http://old.example', snippet: '' });
});
