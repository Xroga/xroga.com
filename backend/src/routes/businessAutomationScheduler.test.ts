import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DUE_WORK, cleanStorage, runEverythingDue, verifyBusinessAutomationSchedulerToken } from './businessAutomationScheduler.js';
import { processDueScheduledTasks } from '../services/integrations/scheduledPrompts.js';

const config = {
  audience: 'https://xroga-api.example.run.app',
  serviceAccountEmail: 'xroga-scheduler@example.iam.gserviceaccount.com',
};
const validClaims = {
  email: config.serviceAccountEmail,
  email_verified: true,
  iss: 'https://accounts.google.com',
};

test('scheduler token check fails closed without configuration or bearer token', async () => {
  let called = false;
  const verify = async () => { called = true; return validClaims; };
  assert.equal(await verifyBusinessAutomationSchedulerToken('Bearer token', { ...config, audience: '' }, verify), false);
  assert.equal(await verifyBusinessAutomationSchedulerToken(undefined, config, verify), false);
  assert.equal(await verifyBusinessAutomationSchedulerToken('Basic token', config, verify), false);
  assert.equal(called, false);
});

test('scheduler token check requires verified exact service identity and issuer', async () => {
  const bearer = 'Bearer signed.token';
  assert.equal(await verifyBusinessAutomationSchedulerToken(bearer, config, async (_token, audience) => {
    assert.equal(audience, config.audience);
    return validClaims;
  }), true);
  for (const payload of [
    { ...validClaims, email: 'other@example.iam.gserviceaccount.com' },
    { ...validClaims, email_verified: false },
    { ...validClaims, iss: 'https://attacker.example' },
  ]) {
    assert.equal(await verifyBusinessAutomationSchedulerToken(bearer, config, async () => payload), false);
  }
  assert.equal(await verifyBusinessAutomationSchedulerToken(bearer, config, async () => { throw new Error('bad signature'); }), false);
});

test('one tick runs the tasks people set in chat too, even when the other kind fails', async () => {
  assert.ok(DUE_WORK.includes(processDueScheduledTasks));
  let ran = false;
  await assert.rejects(runEverythingDue([async () => { throw new Error('down'); }, async () => { ran = true; }]), /down/);
  assert.equal(ran, true);
});

test('unfinished uploads are cleaned every six hours, finished files are not touched, and trouble never stops the tick', async () => {
  const asked: unknown[] = [];
  const report = { expiredReservations: 1, abandonedCleaned: 1, reverified: 0, deletionsFinished: 0, missingObjects: [], orphanKeys: [], usageDrift: [], errors: [] };
  const drive = async () => ({ reconcile: async (options?: unknown) => { asked.push(options); return report; } });
  const start = Date.now(), hour = 3_600_000;
  assert.equal(await cleanStorage(drive, start), true);
  assert.equal(await cleanStorage(drive, start + hour), false);
  assert.equal(await cleanStorage(async () => { throw new Error('no storage'); }, start + 7 * hour), false);
  assert.equal(await cleanStorage(async () => null, start + 14 * hour), false);
  assert.deepEqual(asked, [{ limit: 200, scanOrphans: false, checkReady: false }]);
});

test('tidying follows the work people wait for on every tick, also when that work fails or Google deliveries are off', () => {
  const source = readFileSync(new URL('./businessAutomationScheduler.ts', import.meta.url), 'utf8');
  assert.match(source, /await runEverythingDue\(\);\s*\} finally \{ await tidyAfterTick\(\); \}/);
  const maintenance = readFileSync(new URL('../workers/googleDeliveryMaintenance.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(maintenance.slice(maintenance.indexOf('export async function maintainGoogleDeliveries')), /recoverStaleProviderHolds|sweepChatTurns/);
});
