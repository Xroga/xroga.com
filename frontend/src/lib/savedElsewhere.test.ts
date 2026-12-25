import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onSavedElsewhere } from './storageSafe';

const saved = (key: string | null) => Object.assign(new Event('storage'), { key });

test('a burst of saves in another tab is read once, and saves under other names are left alone', async () => {
  const tab = new EventTarget() as unknown as Window;
  let reads = 0;
  const stop = onSavedElsewhere(['history'], () => { reads += 1; }, tab);
  for (let i = 0; i < 50; i += 1) { tab.dispatchEvent(saved('history')); tab.dispatchEvent(saved('xroga_offered_pictures')); }
  await new Promise(resolve => setTimeout(resolve, 400));
  assert.equal(reads, 1);
  tab.dispatchEvent(saved('something else'));
  await new Promise(resolve => setTimeout(resolve, 400));
  assert.equal(reads, 1);
  tab.dispatchEvent(saved(null));
  stop();
  await new Promise(resolve => setTimeout(resolve, 400));
  assert.equal(reads, 1);
});
