import assert from 'node:assert/strict';
import test from 'node:test';
import {noteProviderSuccess,noteProviderThrottle,providerCooldownSeconds,waitForProviderCapacity,type ProviderSignalState} from './providerPacing.js';

const fresh=():ProviderSignalState=>({cooldownUntil:0,consecutiveThrottles:0});

test('with no provider signal every call starts at once: no spacing and no per-user wait',async()=>{
  const state=fresh();let waits=0;
  await Promise.all(Array.from({length:50},()=>waitForProviderCapacity(undefined,()=>1_000,state,async()=>{waits++;})));
  assert.equal(waits,0);
});

test('a provider Retry-After pauses admission exactly until it ends, for every caller of that key',async()=>{
  const state=fresh();let clock=10_000;const slept:number[]=[];
  assert.equal(noteProviderThrottle('7',clock,state),7);
  const wait=async(ms:number)=>{slept.push(ms);clock+=ms;};
  await Promise.all([waitForProviderCapacity(undefined,()=>clock,state,wait),waitForProviderCapacity(undefined,()=>clock,state,wait)]);
  assert.equal(slept[0],7_000);assert.equal(clock,17_000);
  await waitForProviderCapacity(undefined,()=>clock,state,wait);assert.equal(slept.length,1,'after the pause ends nothing waits');
});

test('without a Retry-After the pause doubles from one second, caps at thirty, and a success clears it',()=>{
  const state=fresh();
  assert.deepEqual([1,2,3,4,5,6,7].map(()=>noteProviderThrottle(null,0,state)),[1,2,4,8,16,30,30]);
  noteProviderSuccess(state);assert.equal(noteProviderThrottle(null,0,state),1);
});

test('a cancelled caller stops waiting and the pause is not stored beyond its own end',async()=>{
  const state=fresh();noteProviderThrottle('120',0,state);
  const controller=new AbortController();controller.abort();
  await assert.rejects(waitForProviderCapacity(controller.signal,()=>0,state));
  assert.equal(providerCooldownSeconds('abc'),NaN);
  assert.equal(providerCooldownSeconds('400'),300);
});
