import assert from 'node:assert/strict';
import test from 'node:test';
import { lookUpForComputer } from './computerLookUp.js';

test('a computer task reads services and projects through the look-ups the Builder has, side by side', async () => {
  const asked: string[] = [];
  const get = (async (address: string) => { asked.push(String(address)); return new Response('', { status: 404 }); }) as unknown as typeof fetch;
  const text = await lookUpForComputer(['open: service stripe', 'docs: database', 'weather'], get);
  assert.match(text, /stripe/i);
  assert.match(text, /Not looked up: docs: database; weather/);
  await lookUpForComputer(['docs: three GLTFLoader', 'open: compare a/b c/d'], get);
  assert.ok(asked.some((one) => one.includes('three')) && asked.some((one) => one.includes('a/b')));
  assert.equal(await lookUpForComputer([]), '');
});
