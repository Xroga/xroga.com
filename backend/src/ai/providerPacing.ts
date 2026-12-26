import {setTimeout as delay} from 'node:timers/promises';

/** Adaptive handling of the provider's own capacity signal. Xroga imposes no request spacing and no per-user cap:
 * independent calls start at once. The only wait is the one the provider asks for with a 429 (its Retry-After, or a short
 * doubling pause when it gives none). A pause applies to the shared provider key, not to one user, lives in this process
 * only, is never stored as a limit, and ends by itself; the first success clears the backoff. */
export interface ProviderSignalState{cooldownUntil:number;consecutiveThrottles:number}
export const providerSignals:ProviderSignalState={cooldownUntil:0,consecutiveThrottles:0};

export function providerCooldownSeconds(value:string|null,now=Date.now()):number{
  const seconds=value&&/^\d+(?:\.\d+)?$/.test(value)?Number(value):value?(Date.parse(value)-now)/1000:NaN;
  return Number.isFinite(seconds)?Math.min(300,Math.max(1,Math.ceil(seconds))):NaN;
}

/** Record a throttle response; returns how many seconds the provider (or the doubling default) asks us to wait. */
export function noteProviderThrottle(retryAfter:string|null,now=Date.now(),state:ProviderSignalState=providerSignals):number{
  state.consecutiveThrottles=Math.min(state.consecutiveThrottles+1,8);
  const asked=providerCooldownSeconds(retryAfter,now);
  const seconds=Number.isFinite(asked)?asked:Math.min(30,2**(state.consecutiveThrottles-1));
  state.cooldownUntil=Math.max(state.cooldownUntil,now+seconds*1000);
  return seconds;
}

export function noteProviderSuccess(state:ProviderSignalState=providerSignals){state.consecutiveThrottles=0;}

/** Resolves immediately unless the provider has asked for a pause that has not ended. */
export async function waitForProviderCapacity(signal?:AbortSignal,now:()=>number=Date.now,state:ProviderSignalState=providerSignals,
  wait:(ms:number,signal?:AbortSignal)=>Promise<void>=async(ms,s)=>{await delay(ms,undefined,{signal:s});}){
  for(;;){
    signal?.throwIfAborted();
    const remaining=state.cooldownUntil-now();
    if(remaining<=0)return;
    await wait(remaining,signal);
  }
}
