import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createScreenAwake, type ScreenLock} from './voiceScreenAwake';

const settle = () => new Promise(resolve => setImmediate(resolve));
function setup(request?: () => Promise<ScreenLock>) {
  const state = {requests: 0, released: 0, visible: true, listener: undefined as undefined | (() => void)};
  const awake = createScreenAwake({
    request: request ?? (async () => { state.requests++; return {release: async () => { state.released++; }}; }),
    visible: () => state.visible,
    onVisibility: listener => { state.listener = listener; return () => { state.listener = undefined; }; },
  });
  return {state, awake};
}

test('the screen is kept on while recording and let go afterwards', async () => {
  const {state, awake} = setup();
  awake.hold(); await settle();
  assert.equal(state.requests, 1); assert.equal(state.released, 0);
  awake.release(); await settle();
  assert.equal(state.released, 1); assert.equal(state.listener, undefined);
});

test('holding twice asks once, and releasing twice releases once', async () => {
  const {state, awake} = setup();
  awake.hold(); awake.hold(); await settle(); awake.release(); awake.release(); await settle();
  assert.equal(state.requests, 1); assert.equal(state.released, 1);
});

test('the lock the system takes from a hidden page is asked for again on return, only while recording', async () => {
  const {state, awake} = setup();
  awake.hold(); await settle();
  state.visible = false; state.listener!(); await settle();
  assert.equal(state.requests, 1, 'nothing is asked while hidden');
  state.visible = true; state.listener!(); await settle();
  assert.equal(state.requests, 2);
  const listener = state.listener!; awake.release(); await settle(); listener(); await settle();
  assert.equal(state.requests, 2, 'nothing after the recording ended');
  assert.equal(state.released, 2);
});

test('a lock that arrives after recording ended is released at once', async () => {
  let grant!: (lock: ScreenLock) => void, released = 0;
  const {awake} = setup(() => new Promise<ScreenLock>(resolve => { grant = resolve; }));
  awake.hold(); awake.release(); grant({release: async () => { released++; }}); await settle();
  assert.equal(released, 1);
});

test('a browser without the feature, or one that refuses it, never affects recording', async () => {
  for (const request of [async () => { throw new DOMException('low battery', 'NotAllowedError'); }, () => { throw new TypeError('unsupported'); }]) {
    const {awake} = setup(request as () => Promise<ScreenLock>);
    assert.doesNotThrow(() => awake.hold()); await settle(); assert.doesNotThrow(() => awake.release());
  }
  assert.doesNotThrow(() => { const awake = createScreenAwake(); awake.hold(); awake.release(); });
});

test('the microphone control holds the screen only for the life of a recording', () => {
  const component = readFileSync(new URL('../components/terminal/XrogaVoiceControl.tsx', import.meta.url), 'utf8');
  assert.match(component, /if \(mode === 'listening'\) screen\.hold\(\);/);
  assert.match(component, /return \(\) => screen\.release\(\);/);
});
