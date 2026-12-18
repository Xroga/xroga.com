import assert from 'node:assert/strict';
import test from 'node:test';
import { usageTone, usedPercent } from '../components/terminal/usageGauge';

test('the gauge is blue, then yellow from three quarters used, then red when it has run out', () => {
  assert.equal(usedPercent(100), 0);
  assert.equal(usedPercent(22), 78);
  assert.equal(usedPercent(0), 100);
  assert.equal(usedPercent(null), undefined);
  assert.equal(usageTone(usedPercent(60)), 'blue');
  assert.equal(usageTone(usedPercent(25)), 'yellow');
  assert.equal(usageTone(usedPercent(22)), 'yellow');
  assert.equal(usageTone(usedPercent(0)), 'red');
  assert.equal(usageTone(undefined), 'none');
});
