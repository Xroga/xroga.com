import assert from 'node:assert/strict';
import test from 'node:test';
import { askLocal, downloadAsk, watchDownloadAsk } from './ai';

test('“Not now” is asked once for a piece of work, and again for the next one', async () => {
  // A runner that only ever reports a large model still to be fetched.
  class Runner {
    onmessage?: (event: { data: unknown }) => void;
    postMessage({ id }: { id: number }) { queueMicrotask(() => this.onmessage?.({ data: { id, result: { bytes: 3.2e9, device: { gpu: true, half: true } } } })); }
    terminate() {}
  }
  Object.assign(globalThis, { Worker: Runner });
  let asked = 0;
  const stop = watchDownloadAsk(() => { const ask = downloadAsk(); if (ask) { asked++; ask.answer(false); } });
  const picture = (signal: AbortSignal) => assert.rejects(askLocal('picture', { prompt: 'a wheel', width: 512, height: 512 }, { signal }), /download was declined/);
  const build = new AbortController();
  await picture(build.signal);
  await picture(build.signal);
  assert.equal(asked, 1);
  await picture(new AbortController().signal);
  assert.equal(asked, 2);
  stop();
});
