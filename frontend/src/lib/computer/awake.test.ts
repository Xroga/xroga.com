import assert from 'node:assert/strict';
import test from 'node:test';

import { stayAwake } from './awake';

test('the page keeps itself awake while a task runs, and lets go after it', async () => {
  const made: Fake[] = [];
  class Fake {
    localDescription: unknown; closed = false; heard: unknown[] = []; onicecandidate?: (event: unknown) => void;
    constructor() { made.push(this); }
    createDataChannel() { return {}; }
    async setLocalDescription() { this.localDescription = {}; this.onicecandidate?.({ candidate: 'way' }); this.onicecandidate?.({ candidate: null }); }
    async setRemoteDescription() { if (broken) throw new Error('no'); }
    async addIceCandidate(way: unknown) { this.heard.push(way); }
    close() { this.closed = true; }
  }
  let broken = false;
  const scope = globalThis as unknown as Record<string, unknown>;
  scope.RTCPeerConnection = Fake;
  try {
    const rest = await stayAwake();
    assert.deepEqual(made.map(end => [end.closed, end.heard]), [[false, ['way']], [false, ['way']]]);
    rest();
    assert.ok(made.every(end => end.closed));
    broken = true;
    (await stayAwake())();
    assert.ok(made.every(end => end.closed), 'one that could not be made leaves nothing open and never stops a task');
  } finally { delete scope.RTCPeerConnection; }
  (await stayAwake())();
});
