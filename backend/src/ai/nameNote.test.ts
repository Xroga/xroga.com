import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameNote } from './browserBuilderStep.js';

test('invented names start from a letter drawn by chance, so builds do not share one name', () => {
  assert.match(nameNote(() => 0), /beginning with B;/);
  assert.match(nameNote(() => 0.999), /beginning with Z;/);
  assert.match(nameNote(), /never Aurelis/);
  assert.match(nameNote(), /use a name the request or the plan already gives/);
});
