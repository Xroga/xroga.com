import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CapabilityRegistry, capabilityId, type CapabilityDescriptor, type CapabilityDiscoveryMetadata } from './capabilityRegistry.js';
import { universalCapabilityRegistry } from '../../capabilities/index.js';

function descriptor(id: string, title: string, description: string, discovery?: CapabilityDiscoveryMetadata, execute?: CapabilityDescriptor['execute']): CapabilityDescriptor {
  return {
    id: capabilityId(id), version: '1.0.0', title, description,
    inputMediaTypes: ['application/json'], outputMediaTypes: ['application/json'], effects: ['compute'],
    requiredAuthorities: [], risk: 'low', health: () => 'available',
    cost: { meterId: 'test', estimateMicroUsd: () => 0 },
    validateInput: () => true, validateOutput: () => true,
    execute: execute ?? (async () => 'ok'), ...(discovery ? { discovery } : {}),
  };
}

function sampleRegistry(): CapabilityRegistry {
  const registry = new CapabilityRegistry();
  registry.register(descriptor('conversation.respond', 'Conversation response', 'Answer, explain or advise.', { core: true }));
  registry.register(descriptor('data.local-analytics', 'Local data analysis', 'Query and summarise large CSV, Parquet or JSON files on the device.',
    { keywords: ['spreadsheet', 'dataset', 'sql', 'duckdb'], operations: ['query csv', 'aggregate rows'] }));
  registry.register(descriptor('deploy.worker', 'Worker deployment', 'Deploy and preview a Cloudflare Worker.', { keywords: ['wrangler', 'edge'] }));
  registry.register(descriptor('media.video-edit', 'Video editing', 'Cut, trim, caption and export a video file.', { keywords: ['ffmpeg', 'clip', 'render'] }));
  return registry;
}

test('a greeting or small talk discovers nothing, so it carries no extra capability', () => {
  const registry = sampleRegistry();
  for (const prompt of ['Hello', 'hi there!', 'thanks', 'How are you?']) assert.deepEqual(registry.discover(prompt), [], prompt);
});

test('a request finds the capabilities that bear on it, best first', () => {
  const registry = sampleRegistry();
  assert.equal(registry.discover('Analyze this large CSV dataset and aggregate the rows by month')[0]?.id, 'data.local-analytics');
  assert.equal(registry.discover('trim the clip and export the video with captions')[0]?.id, 'media.video-edit');
  assert.equal(registry.discover('deploy my worker to the edge')[0]?.id, 'deploy.worker');
});

test('one shared word is never enough to select a capability', () => {
  const registry = sampleRegistry();
  assert.deepEqual(registry.discover('video'), []);
  assert.equal(registry.discover('video', { minimumShared: 1 })[0]?.id, 'media.video-edit');
});

test('a small registry shows the planner the whole catalog, exactly as before', () => {
  const registry = sampleRegistry();
  assert.deepEqual(registry.forPlanner('Hello').map((item) => item.id), registry.list().map((item) => item.id));
  assert.deepEqual(universalCapabilityRegistry.forPlanner('Hello').map((item) => item.id), universalCapabilityRegistry.list().map((item) => item.id));
});

test('with 5,000 capabilities a simple prompt sees only core capabilities and discovery stays fast', () => {
  const registry = sampleRegistry();
  for (let index = 0; index < 5_000; index++) {
    registry.register(descriptor(`donor.cap-${index}`, `Donor capability ${index}`, `Synthetic operation number ${index} for scale testing of widget${index % 97}.`,
      { keywords: [`term${index}`, `group${index % 50}`] }));
  }
  assert.equal(registry.size, 5_004);
  assert.deepEqual(registry.forPlanner('Hello').map((item) => item.id), ['conversation.respond']);
  const csv = registry.forPlanner('Analyze this large CSV dataset and aggregate the rows').map((item): string => item.id);
  assert.ok(csv.includes('conversation.respond') && csv.includes('data.local-analytics'));
  assert.ok(csv.length <= 13, `planner list stays bounded, got ${csv.length}`);
  const started = performance.now();
  for (let index = 0; index < 200; index++) registry.discover('Analyze this large CSV dataset and aggregate the rows');
  const perCall = (performance.now() - started) / 200;
  assert.ok(perCall < 5, `discovery took ${perCall.toFixed(3)} ms per request with 5,004 capabilities`);
});

test('a heavy implementation is loaded only on first use, once, even when asked concurrently', async () => {
  let loads = 0;
  const registry = new CapabilityRegistry();
  registry.register(descriptor('data.heavy-engine', 'Heavy engine', 'A large engine.', { load: async () => { loads++; return 'engine'; } }));
  assert.equal(registry.isLoaded('data.heavy-engine'), false, 'registering does not load anything');
  const [a, b] = await Promise.all([registry.load('data.heavy-engine'), registry.load('data.heavy-engine')]);
  assert.equal(a, 'engine');
  assert.equal(b, 'engine');
  assert.equal(loads, 1);
});

test('a failed load is tried again next time instead of being cached', async () => {
  let attempts = 0;
  const registry = new CapabilityRegistry();
  registry.register(descriptor('data.flaky-engine', 'Flaky engine', 'Fails once.', { load: async () => { attempts++; if (attempts === 1) throw new Error('first'); return 'ok'; } }));
  await assert.rejects(registry.load('data.flaky-engine'), /first/);
  assert.equal(await registry.load('data.flaky-engine'), 'ok');
});

test('runs are timed and reported as P50, P90 and P95, failures counted', async () => {
  const registry = new CapabilityRegistry();
  registry.register(descriptor('data.timed', 'Timed', 'Timed runs.'));
  for (let ms = 1; ms <= 100; ms++) registry.recordRun('data.timed', ms, ms !== 50);
  assert.deepEqual(registry.performance('data.timed'), { runs: 100, failures: 1, p50Ms: 50, p90Ms: 90, p95Ms: 95 });
  assert.deepEqual(registry.performance('data.never-run'), { runs: 0, failures: 0, p50Ms: null, p90Ms: null, p95Ms: null });
});

test('run checks readiness and output, loads first, and records failures too', async () => {
  const registry = new CapabilityRegistry();
  const order: string[] = [];
  registry.register(descriptor('data.good', 'Good', 'Works.', { load: async () => { order.push('load'); } }, async () => { order.push('execute'); return 1; }));
  registry.register(descriptor('data.bad', 'Bad', 'Throws.', undefined, async () => { throw new Error('boom'); }));
  assert.equal(await registry.run('data.good', {}, { authorities: new Set() }), 1);
  assert.deepEqual(order, ['load', 'execute']);
  await assert.rejects(registry.run('data.bad', {}, { authorities: new Set() }), /boom/);
  assert.equal(registry.performance('data.bad').failures, 1);
  await assert.rejects(registry.run('data.missing', {}, { authorities: new Set() }), /not ready/);
});
