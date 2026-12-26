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

test('a fact from the web is looked up by search, beside the other look-ups', async () => {
  const get = (async () => new Response('', { status: 404 })) as unknown as typeof fetch;
  const asked: string[][] = [];
  const text = await lookUpForComputer(['web: driver for USB\\VID_0951', 'WEB: gold price today', 'docs: three x'], get, async (list) => { asked.push([...list]); return 'From the web'; });
  assert.deepEqual(asked, [['driver for USB\\VID_0951', 'gold price today']]);
  assert.match(text, /From the web/);
});
