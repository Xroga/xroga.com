import assert from 'node:assert/strict';
import test from 'node:test';
import { SETTLE } from './browserCheck';

test('the picture waits for what the page is still fetching', async () => {
  let arrive!: () => void;
  const body = new Promise<ArrayBuffer>((done) => { arrive = () => done(new ArrayBuffer(1)); });
  type Fetched = { clone(): { arrayBuffer(): Promise<ArrayBuffer> } };
  const window: { fetch(address: string): Promise<Fetched>; __settled?: (least: number, most: number) => Promise<void> } = { fetch: () => Promise.resolve({ clone: () => ({ arrayBuffer: () => body }) }) };
  new Function('window', SETTLE)(window);
  await window.fetch('car.glb');
  let settled = false;
  const waiting = window.__settled!(10, 20_000).then(() => { settled = true; });
  await new Promise((done) => setTimeout(done, 1_800));
  assert.equal(settled, false);
  arrive();
  await waiting;
  assert.equal(settled, true);
});
