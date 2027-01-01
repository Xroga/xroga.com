import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { AWAKE_PATH, createStayAwake } from './stayAwake.js';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function serve(handlerMs: number) {
  let base: string | undefined;
  const held: number[] = [];
  const awake = createStayAwake({
    url: () => base, settleMs: 20, retryMs: 10,
    fetch: async (input, init) => { const reply = await fetch(input, init); held.push(reply.status); return reply; },
  });
  const app = express();
  app.post(AWAKE_PATH, awake.answer);
  app.use(awake.watch);
  app.get('/work', (_req, res) => { setTimeout(() => res.json({ done: true }), handlerMs); });
  const server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { awake, held, base, close: () => { server.closeAllConnections(); server.close(); } };
}

test('work that goes on after the client leaves holds one request until it replies', async () => {
  const site = await serve(200);
  try {
    const leaving = new AbortController();
    const asked = fetch(`${site.base}/work`, { signal: leaving.signal }).catch(() => 'left');
    await wait(50);
    leaving.abort();
    await asked;
    await wait(60);
    assert.equal(site.awake.working, 1);
    assert.deepEqual(site.held, [], 'the held request is still open');
    await wait(300);
    assert.equal(site.awake.working, 0);
    assert.deepEqual(site.held, [204]);
  } finally { site.close(); }
});

test('a client that waits for its reply costs no held request', async () => {
  const site = await serve(20);
  try {
    assert.equal((await fetch(`${site.base}/work`)).status, 200);
    await wait(40);
    assert.equal(site.awake.working, 0);
    assert.deepEqual(site.held, []);
  } finally { site.close(); }
});

test('the held address answers nobody without the token', async () => {
  const site = await serve(20);
  try {
    assert.equal((await fetch(`${site.base}${AWAKE_PATH}`, { method: 'POST' })).status, 404);
  } finally { site.close(); }
});
