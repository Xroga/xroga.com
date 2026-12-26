import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withMemoryStorage } from './isolatedPreview';

test('a preview keeps hidden elements hidden even when the page styles them as shown', () => {
  const page = withMemoryStorage('<!doctype html><html><head><style>#fallback{display:grid}</style></head><body><div id="fallback" hidden>No WebGL</div></body></html>');
  assert.match(page, /\[hidden\]:not\(\[hidden="until-found"\]\)\{display:none!important\}/);
});
