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

test('out of sight the tab keeps its share of a busy computer, and is silent again in sight and after the task', async () => {
  const open: Sound[] = []; let level = 0;
  class Sound {
    destination = {}; constructor() { if (deaf) throw new Error('no sound'); open.push(this); }
    createOscillator() { return { frequency: { value: 0 }, connect: (to: unknown) => to, start: () => undefined }; }
    createGain() { return { gain: { set value(to: number) { level = to; } }, connect: (to: unknown) => to }; }
    async close() { open.splice(open.indexOf(this), 1); }
  }
  let deaf = false, heard: (() => void) | undefined;
  const page = { hidden: false, addEventListener: (_: string, on: () => void) => { heard = on; }, removeEventListener: () => { heard = undefined; } };
  const turn = (hidden: boolean) => { page.hidden = hidden; heard?.(); };
  const scope = globalThis as unknown as Record<string, unknown>;
  Object.assign(scope, { AudioContext: Sound, document: page });
  try {
    const rest = await stayAwake();
    assert.equal(open.length, 0, 'nothing sounds while the person is looking');
    turn(true); turn(true);
    assert.equal(open.length, 1);
    assert.ok(level > 10 ** (-72 / 20) && level < 0.001);
    turn(false); assert.equal(open.length, 0);
    turn(true); rest(); assert.equal(open.length, 0);
    assert.equal(heard, undefined);
    deaf = true;
    (await stayAwake())();
  } finally { delete scope.AudioContext; delete scope.document; }
});
