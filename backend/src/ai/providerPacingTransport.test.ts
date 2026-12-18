import assert from 'node:assert/strict';
import test from 'node:test';
import {chatCompletion} from './openaiCompat.js';
import {registerModelSdkAdmission} from './modelSdkAdmission.js';

test('the transport sends at once with no capacity gate, revalidates authority first, and waits only for a provider 429',async t=>{
  const env={NODE_ENV:'production',SUPABASE_URL:'https://synthetic-pacing.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'synthetic-not-a-real-key',ZURELAY_API_KEY:'synthetic-zurelay-key'};
  const previous=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));Object.assign(process.env,env);
  t.after(()=>{for(const k of Object.keys(env)){if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k];}});
  const events:string[]=[],binding={userId:'11111111-1111-4111-8111-111111111111',reservationId:'22222222-2222-4222-8222-222222222222'};
  const model='deepseek-v4.1-flash-1214';let rejectAuthority=false,limited=false,wires=0;
  t.mock.method(globalThis,'fetch',async(input:string|URL|Request,init?:RequestInit)=>{
    const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
    if(url.hostname==='synthetic-pacing.supabase.co'&&url.pathname==='/rest/v1/model_provider_health')return Response.json(null);
    assert.equal(url.href,'https://api.zurelay.com/v1/chat/completions');events.push('provider');wires++;
    if(limited&&wires<=2)return Response.json({error:{code:'rate_limit_exceeded',message:'fixture rate limit'}},{status:429,headers:{'retry-after':'1'}});
    return Response.json({id:'synthetic-pacing-request',model,usage:{prompt_tokens:2,completion_tokens:2,total_tokens:4},
      choices:[{index:0,message:{role:'assistant',content:'Offline fixture'},finish_reason:'stop'}]},
      {headers:{'x-request-id':'synthetic-pacing-request','x-zurelay-model':model}});
  });
  const run=async()=>{
    const guard=async()=>{events.push('authority');if(rejectAuthority)throw Error('Revoked while waiting');};
    const admission=registerModelSdkAdmission(guard,'deepseek_v4_1_flash_1017',undefined,binding);
    try{return await chatCompletion('deepseek_v4_1_flash_1017',[{role:'user',content:'Offline fixture'}],{maxTokens:20,beforeDispatch:guard});}
    finally{admission.revoke();}
  };
  assert.equal((await run()).text,'Offline fixture');assert.deepEqual(events,['authority','provider']);
  events.length=0;rejectAuthority=true;await assert.rejects(run());
  assert.deepEqual(events,['authority']);assert.equal(wires,1,'Revoked authority sends no provider bytes');
  events.length=0;rejectAuthority=false;limited=true;const started=Date.now();
  assert.equal((await run()).text,'Offline fixture');
  assert.equal(wires,3,'The 429 was asked again once, after the provider\'s own pause');assert.ok(Date.now()-started>=900,'it waited the one second the provider asked for');
});
