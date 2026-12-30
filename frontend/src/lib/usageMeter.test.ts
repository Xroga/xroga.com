import assert from 'node:assert/strict';
import test from 'node:test';
import { creditsLeft, planLine, usageStatus, usageTone, usedPercent } from '../components/terminal/usageGauge';

test('the gauge is blue, then yellow from three quarters used, then red when it has run out', () => {
  assert.equal(usedPercent(100), 0);
  assert.equal(usedPercent(22), 78);
  assert.equal(usedPercent(0), 100);
  assert.equal(usedPercent(null), undefined);
  assert.equal(usageTone(usedPercent(100)), 'green');
  assert.equal(usageTone(usedPercent(60)), 'yellow');
  assert.equal(usageTone(usedPercent(25)), 'orange');
  assert.equal(usageTone(usedPercent(0)), 'red');
  assert.equal(usageTone(undefined), 'none');
});

test('the meter counts from 100 down and reads 0 when nothing can be used now', () => {
  assert.equal(creditsLeft({ capacityRemainingPercent: 100, availableNowPercent: 20 }), 100);
  assert.equal(creditsLeft({ capacityRemainingPercent: 0.4, availableNowPercent: 0.4 }), 1);
  assert.equal(creditsLeft({ capacityRemainingPercent: 70, availableNowPercent: 0 }), 0);
  assert.equal(creditsLeft({ capacityRemainingPercent: null, availableNowPercent: null }), undefined);
  assert.equal(creditsLeft(null), undefined);
});

test('the panel names the plan and says whether work can start, never calling an ended plan ready', () => {
  assert.match(planLine({ state: 'promotional_active', endsAt: '2027-01-21T15:13:00Z' }), /^Promotional plan · renews or ends /);
  assert.equal(planLine({ state: 'promotional_expired' }), '');
  assert.equal(usageStatus({ state: 'promotional_active', availableNowPercent: 72 }), 'Ready to use');
  assert.equal(usageStatus({ state: 'free_active', availableNowPercent: 0 }), 'Paused until more opens');
  assert.equal(usageStatus({ state: 'promotional_expired', availableNowPercent: 40 }), 'Plan not active');
  assert.equal(usageStatus({ availableNowPercent: null }), '');
});
