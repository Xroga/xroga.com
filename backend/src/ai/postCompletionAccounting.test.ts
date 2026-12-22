import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PostCompletionAccountingError } from './postCompletionAccounting.js';
import { executeWithProviderFallback } from './providerRuntime.js';
import { executeHedgedPlannerFallback, resolveStructuredGoalContract } from './universal/semanticRequestPlanner.js';

test('provider fallback preserves post-completion accounting uncertainty without another attempt', async () => {
  const failure = new PostCompletionAccountingError(); let calls = 0;
  await assert.rejects(executeWithProviderFallback({ routes: ['deepseek_v4_1_flash_1017','claude_sonnet_5_5'], maximumAttemptsPerRoute: 3,
    recordHealth: false, execute: async () => { calls++; throw failure; } }), error => error === failure);
  assert.equal(calls, 1);
});

test('semantic planner does not repair or start a fallback for completed-provider accounting failure', async () => {
  const failure = new PostCompletionAccountingError(); let calls = 0;
  await assert.rejects(executeHedgedPlannerFallback({ routes: ['deepseek_v4_1_flash_1017','claude_sonnet_5_5'], signal: new AbortController().signal,
    routeTimeoutMs: 1000, hedgeDelayMs: 100,
    execute: () => resolveStructuredGoalContract(async () => { calls++; throw failure; }, 2),
  }), error => error === failure);
  assert.equal(calls, 1);
});

test('accounting uncertainty cannot start a hedge or a premium request',async()=>{
 const failure=new PostCompletionAccountingError();let calls=0;
 await assert.rejects(executeHedgedPlannerFallback({routes:['deepseek_v4_1_flash_1017','claude_sonnet_5_5'],signal:new AbortController().signal,routeTimeoutMs:1000,hedgeDelayMs:50,
 execute:async()=>{calls++;await new Promise(resolve=>setTimeout(resolve,10));throw failure;}}),error=>error===failure);
 await new Promise(resolve=>setTimeout(resolve,80));
 assert.equal(calls,1);
});
test('accounting uncertainty ends a race at once: the other request is cancelled and never stands in for it',async()=>{
 const failure=new PostCompletionAccountingError();const models:string[]=[];let cancelled=false;
 await assert.rejects(executeHedgedPlannerFallback({routes:['deepseek_v4_1_flash_1017','claude_sonnet_5_5'],signal:new AbortController().signal,routeTimeoutMs:1000,hedgeDelayMs:5,
 execute:async(model,signal)=>{const index=models.push(model)-1;
  if(index===0){await new Promise(resolve=>setTimeout(resolve,30));throw failure;}
  return new Promise<string>((resolve,reject)=>{const timer=setTimeout(()=>resolve('plan'),200);signal.addEventListener('abort',()=>{clearTimeout(timer);cancelled=true;reject(Error('cancelled'));},{once:true});});}}),
  error=>error===failure);
 assert.deepEqual(models,['deepseek_v4_1_flash_1017','deepseek_v4_1_flash_1017']);
 assert.equal(cancelled,true);
});
