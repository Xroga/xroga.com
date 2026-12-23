import {executeCheckoutWithFixtureClaim} from './fixtures/checkoutApproval.js';
import assert from 'node:assert/strict';
import {test,type TestContext} from 'node:test';
import {BillingService,resetBillingMemoryForTests} from './BillingService.js';

for(const kind of ['payment.succeeded','membership.activated'] as const)test(`billing ${kind} cannot bind a server-issued checkout to the different user claimed by callback metadata`,async t=>{
  const names=['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','WHOP_API_KEY','WHOP_COMPANY_ID','WHOP_PLAN_ID','WHOP_REDIRECT_URL'];
  const prior=names.map(key=>process.env[key]);t.after(()=>{names.forEach((key,i)=>prior[i]===undefined?delete process.env[key]:process.env[key]=prior[i]);resetBillingMemoryForTests();});
  Object.assign(process.env,{SUPABASE_URL:'http://127.0.0.1:49197',SUPABASE_SERVICE_ROLE_KEY:'synthetic',WHOP_API_KEY:'synthetic',WHOP_COMPANY_ID:'biz_qhYONL4RebGX96',WHOP_PLAN_ID:'plan_hlV1A10I5QfSP',WHOP_REDIRECT_URL:'https://xroga.com/workspace?billing=success'});
  resetBillingMemoryForTests();
  const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',checkout='ch_owned_fixture';
  const plan={id:'plan_hlV1A10I5QfSP',account_id:'biz_qhYONL4RebGX96',plan_type:'renewal',renewal_price:25,billing_period:30,trial_period_days:null,currency:'usd'};
  let metadata:Record<string,unknown>={},writes=0;
  const configuration=()=>({id:checkout,account_id:plan.account_id,plan,mode:'payment',metadata,purchase_url:'https://whop.com/checkout/plan_hlV1A10I5QfSP/?fixture=owned'});
  t.mock.method(globalThis,'fetch',async(input:Parameters<typeof fetch>[0],init?:RequestInit)=>{
    const url=new URL(String(input));
    if(url.origin==='https://api.whop.com'){
      if(url.pathname===`/api/v1/plans/${plan.id}`)return Response.json(plan);
      if(url.pathname==='/api/v1/checkout_configurations'&&init?.method==='POST'){
        metadata=JSON.parse(String(init.body)).metadata;assert.equal(metadata.xroga_user_id,owner);return Response.json(configuration());
      }
      if(url.pathname===`/api/v1/checkout_configurations/${checkout}`)return Response.json(configuration());
      throw new Error('No other vendor call is permitted');
    }
    assert.equal(url.origin,'http://127.0.0.1:49197');
    if(url.pathname.endsWith('/whop_payment_fulfillments'))return Response.json(null);
    if(url.pathname.endsWith('/profiles'))return Response.json({id:other});
    if(url.pathname.endsWith('/fulfill_whop_payment')){writes++;return Response.json(true);}
    if(url.pathname.endsWith('/whop_memberships')){
      if(init?.method==='POST'||init?.method==='PATCH'){writes++;return Response.json(init.method==='PATCH'?{whop_membership_id:'mem_fixture'}:null);}
      return Response.json(null);
    }
    throw new Error('Unexpected persistence path');
  });
  const issued=await executeCheckoutWithFixtureClaim(owner);assert.equal(issued.checkoutConfigurationId,checkout);
  const event={type:kind,account_id:plan.account_id,data:{id:kind==='payment.succeeded'?'pay_fixture':'mem_fixture',status:kind==='payment.succeeded'?'succeeded':'active',plan_id:plan.id,account_id:plan.account_id,checkout_configuration_id:checkout,metadata:{...metadata,xroga_user_id:other}}};
  await assert.rejects(BillingService.handleWebhookEvent(event,'synthetic_delivery'),/owner_mismatch/);
  assert.equal(writes,0,'Callback metadata cannot select another app user for an issued checkout');
});

test('billing first claims, stored parents, replay and unavailable owner evidence stay fail closed',async t=>{
  const names=['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','WHOP_API_KEY','WHOP_COMPANY_ID','WHOP_PLAN_ID','WHOP_REDIRECT_URL'];
  const prior=names.map(key=>process.env[key]);t.after(()=>{names.forEach((key,i)=>prior[i]===undefined?delete process.env[key]:process.env[key]=prior[i]);resetBillingMemoryForTests();});
  Object.assign(process.env,{SUPABASE_URL:'http://127.0.0.1:49197',SUPABASE_SERVICE_ROLE_KEY:'synthetic',WHOP_API_KEY:'synthetic',WHOP_COMPANY_ID:'biz_qhYONL4RebGX96',WHOP_PLAN_ID:'plan_hlV1A10I5QfSP',WHOP_REDIRECT_URL:'https://xroga.com/workspace?billing=success'});
  const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
  const account='biz_qhYONL4RebGX96',plan='plan_hlV1A10I5QfSP',checkout='ch_bound_fixture';
  const metadata={xroga_user_id:owner,source:'xroga',plan_tier:'spark',xroga_checkout_id:'fixture_nonce'};
  let stored:Record<string,unknown>|null=null,receipt:Record<string,unknown>|null=null,providerOwner=owner,providerMode='ok',dbMode='ok';
  let writes:Record<string,unknown>[]=[],providerReads=0,rpcResult:unknown=true;
  t.mock.method(globalThis,'fetch',async(input:Parameters<typeof fetch>[0],init?:RequestInit)=>{
    const url=new URL(String(input)),method=init?.method??'GET';
    if(url.origin==='https://api.whop.com'){
      assert.equal(url.pathname,`/api/v1/checkout_configurations/${checkout}`);providerReads++;
      if(providerMode==='outage')return Response.json({error:'synthetic'},{status:503});
      return Response.json({id:checkout,account_id:providerMode==='foreign_account'?'biz_other':account,plan:{id:plan},mode:'payment',metadata:providerMode==='missing_metadata'?null:{...metadata,xroga_user_id:providerOwner}});
    }
    assert.equal(url.origin,'http://127.0.0.1:49197');
    if(dbMode==='outage')return Response.json({message:'synthetic'},{status:503});
    if(url.pathname.endsWith('/whop_payment_fulfillments'))return Response.json(receipt);
    if(url.pathname.endsWith('/profiles'))return Response.json({id:owner});
    if(url.pathname.endsWith('/fulfill_whop_payment')){writes.push(JSON.parse(String(init?.body)));return Response.json(rpcResult);}
    assert.ok(url.pathname.endsWith('/whop_memberships'));
    if(method==='GET')return Response.json(stored);
    const row=JSON.parse(String(init?.body));writes.push(row);
    if(method==='PATCH'){
      assert.equal(url.searchParams.get('user_id'),`eq.${owner}`);
      assert.equal(url.searchParams.get('whop_membership_id'),'eq.mem_bound_fixture');
    }
    return Response.json(method==='PATCH'?{whop_membership_id:'mem_bound_fixture'}:null);
  });
  const event=(kind:'payment.succeeded'|'membership.activated',withCheckout=true)=>({type:kind,account_id:account,data:{id:kind==='payment.succeeded'?'pay_bound_fixture':'mem_bound_fixture',status:kind==='payment.succeeded'?'succeeded':'active',plan_id:plan,...(withCheckout?{checkout_configuration_id:checkout}:{}),metadata:{...metadata}}});
  for(const kind of ['payment.succeeded','membership.activated'] as const){
    writes=[];providerReads=0;
    assert.deepEqual(await BillingService.handleWebhookEvent(event(kind),'fixture'),{fulfilled:kind==='payment.succeeded'});
    assert.equal(providerReads,1);assert.equal(writes.length,kind==='payment.succeeded'?1:2);
    for(const row of writes){assert.equal(row.user_id??row.p_user_id,owner);assert.equal(row.whop_checkout_configuration_id??row.p_checkout_configuration_id,checkout);}
    for(providerMode of ['outage','foreign_account','missing_metadata']){
      writes=[];await assert.rejects(BillingService.handleWebhookEvent(event(kind),'fixture'),/checkout_owner_unavailable/);assert.equal(writes.length,0);
    }
    providerMode='ok';writes=[];providerReads=0;
    await assert.rejects(BillingService.handleWebhookEvent(event(kind,false),'fixture'),/checkout_owner_unavailable/);assert.equal(writes.length,0);assert.equal(providerReads,0);
    dbMode='outage';await assert.rejects(BillingService.handleWebhookEvent(event(kind),'fixture'),/failed/);assert.equal(writes.length,0);assert.equal(providerReads,0);dbMode='ok';
  }
  stored={user_id:owner,whop_membership_id:'mem_bound_fixture',whop_plan_id:plan,whop_account_id:account,whop_checkout_configuration_id:'ch_existing_fixture'};
  providerMode='outage';writes=[];providerReads=0;
  await BillingService.handleWebhookEvent(event('membership.activated',false),'fixture');
  assert.equal(providerReads,0);assert.ok(writes.every(row=>row.whop_checkout_configuration_id==='ch_existing_fixture'),'Partial legacy callbacks retain the known checkout parent');
  providerMode='ok';providerOwner=other;writes=[];
  await assert.rejects(BillingService.handleWebhookEvent(event('membership.activated'),'fixture'),/owner_mismatch/);assert.equal(writes.length,0,'A replacement checkout needs the same canonical owner');
  stored=null;providerOwner=owner;receipt={user_id:owner,whop_payment_id:'pay_bound_fixture'};rpcResult=false;writes=[];providerReads=0;providerMode='outage';
  assert.deepEqual(await BillingService.handleWebhookEvent(event('payment.succeeded',false),'fixture'),{fulfilled:false});assert.equal(providerReads,0,'Durable legacy replay does not require provider metadata access');
  receipt={user_id:other,whop_payment_id:'pay_bound_fixture'};writes=[];
  await assert.rejects(BillingService.handleWebhookEvent(event('payment.succeeded'),'fixture'),/owner_mismatch/);assert.equal(writes.length,0);
  receipt={user_id:owner,whop_payment_id:'pay_bound_fixture'};rpcResult={fulfilled:true};
  await assert.rejects(BillingService.handleWebhookEvent(event('payment.succeeded'),'fixture'),/payment_fulfillment_failed/);
});

test('membership events delivered out of order leave the state Whop holds now, and an unreadable record falls back to the event',async t=>{
  const account='biz_order_fixture',plan='plan_order_fixture',owner='11111111-1111-4111-8111-111111111111';
  const before={...process.env};
  Object.assign(process.env,{SUPABASE_URL:'http://127.0.0.1:49198',SUPABASE_SERVICE_ROLE_KEY:'synthetic-service',WHOP_API_KEY:'synthetic',WHOP_COMPANY_ID:account,WHOP_PLAN_ID:plan});
  t.after(()=>{for(const key of Object.keys(process.env))if(!(key in before))delete process.env[key];Object.assign(process.env,before);});
  const {BillingService}=await import('./BillingService.js');
  let current:Record<string,unknown>|null=null,saved:Record<string,unknown>={};
  t.mock.method(globalThis,'fetch',async(input:Parameters<typeof fetch>[0],init?:RequestInit)=>{
    const url=new URL(String(input)),method=init?.method??'GET';
    if(url.origin==='https://api.whop.com'){assert.equal(url.pathname,'/api/v1/memberships/mem_order');return current?Response.json(current):new Response(null,{status:503});}
    if(!url.pathname.endsWith('/whop_memberships'))return Response.json(null);
    if(method==='GET')return Response.json({user_id:owner,whop_membership_id:'mem_order',whop_plan_id:plan,whop_account_id:account,whop_checkout_configuration_id:null});
    if(method==='PATCH')saved=JSON.parse(String(init?.body));
    return Response.json(method==='PATCH'?{whop_membership_id:'mem_order'}:null);
  });
  const event=(type:'membership.cancel_at_period_end_changed'|'membership.activated'|'payment.failed',data:Record<string,unknown>)=>BillingService.handleWebhookEvent({type,account_id:account,data:{metadata:{},...data}} as never,'fixture');
  const now={id:'mem_order',status:'active',account:{id:account},variant_id:plan,cancel_at_period_end:true,current_period_start:'2026-12-01T00:00:00.000Z',current_period_end:'2027-01-01T00:00:00.000Z',member_id:'mber_order'};
  // The person turned renewal off; the older "activated" event, which says it renews, arrives last.
  current=now;
  await event('membership.cancel_at_period_end_changed',{id:'mem_order',status:'active',plan_id:plan,cancel_at_period_end:true});
  await event('membership.activated',{id:'mem_order',status:'active',plan_id:plan,cancel_at_period_end:false});
  assert.equal(saved.cancel_at_period_end,true,'the late event does not turn renewal back on');
  assert.deepEqual([saved.status,saved.renewal_period_start,saved.renewal_period_end,saved.whop_member_id,saved.user_id,saved.whop_plan_id],['active','2026-12-01T00:00:00.000Z','2027-01-01T00:00:00.000Z','mber_order',owner,plan]);
  // A payment's own status is never taken for the membership's.
  await event('payment.failed',{id:'pay_order',membership_id:'mem_order',status:'open',plan_id:plan});
  assert.equal(saved.status,'active');
  current=null;
  await event('payment.failed',{id:'pay_order',membership_id:'mem_order',status:'open',plan_id:plan});
  assert.equal(saved.status,'payment_failed');
  await event('membership.activated',{id:'mem_order',status:'active',plan_id:plan,cancel_at_period_end:false,current_period_end:'2027-02-01T00:00:00.000Z'});
  assert.deepEqual([saved.status,saved.cancel_at_period_end,saved.renewal_period_end],['active',false,'2027-02-01T00:00:00.000Z']);
  // Whop says it belongs to another account or plan: refused, and nothing is saved.
  for(const other of [{account:{id:'biz_other'}},{variant_id:'plan_other'}]){
    current={...now,...other};saved={};
    await assert.rejects(event('membership.activated',{id:'mem_order',status:'active',plan_id:plan}),/owner_mismatch/);
    assert.deepEqual(saved,{});
  }
  // A record that holds little takes the rest from the event; what nobody mentions is not overwritten.
  current={id:'mem_order',status:'past_due'};
  await event('membership.activated',{id:'mem_order',status:'active',plan_id:plan,cancel_at_period_end:true,renewal_period_end:'2027-03-01T00:00:00.000Z'});
  assert.deepEqual([saved.status,saved.cancel_at_period_end,saved.renewal_period_end],['past_due',true,'2027-03-01T00:00:00.000Z']);
  for(const field of ['renewal_period_start','whop_member_id','manage_url'])assert.equal(field in saved,false,field);
  // What Whop does say wins, also when it says there is none.
  current={id:'mem_order',status:'active',renewal_period_end:null};
  await event('membership.activated',{id:'mem_order',status:'active',plan_id:plan,renewal_period_end:'2027-03-01T00:00:00.000Z'});
  assert.equal(saved.renewal_period_end,null);
});

/** One stored membership that behaves as the table does: an insert that ignores duplicates and an update that matches its filters. */
function membershipTable(t: TestContext, whop: () => Promise<Record<string,unknown>|null>|Record<string,unknown>|null, first: Record<string,unknown>|null) {
  const account='biz_qhYONL4RebGX96',plan='plan_hlV1A10I5QfSP',owner='11111111-1111-4111-8111-111111111111';
  const before={...process.env};
  Object.assign(process.env,{SUPABASE_URL:'http://127.0.0.1:49199',SUPABASE_SERVICE_ROLE_KEY:'synthetic-service',WHOP_API_KEY:'synthetic',WHOP_COMPANY_ID:account,WHOP_PLAN_ID:plan,WHOP_REDIRECT_URL:'https://xroga.com/workspace?billing=success'});
  t.after(()=>{for(const key of Object.keys(process.env))if(!(key in before))delete process.env[key];Object.assign(process.env,before);});
  const table={row:first&&{user_id:owner,whop_membership_id:'mem_race',whop_plan_id:plan,whop_account_id:account,whop_checkout_configuration_id:null,last_synced_at:'2026-12-01T00:00:00.000001+00:00',...first} as Record<string,unknown>|null,reads:0,writes:0};
  t.mock.method(globalThis,'fetch',async(input:Parameters<typeof fetch>[0],init?:RequestInit)=>{
    const url=new URL(String(input)),method=init?.method??'GET';
    if(url.origin==='https://api.whop.com'){
      if(url.pathname.includes('/checkout_configurations/'))return Response.json({id:'ch_race',account_id:account,plan:{id:plan},mode:'payment',metadata:{xroga_user_id:owner,source:'xroga',plan_tier:'spark',xroga_checkout_id:'nonce'}});
      table.reads++;const now=await whop();return now?Response.json({id:'mem_race',...now}):new Response(null,{status:503});
    }
    if(!url.pathname.endsWith('/whop_memberships'))return Response.json(null);
    const matches=()=>table.row&&['user_id','whop_membership_id','last_synced_at'].every(key=>{const want=url.searchParams.get(key);return want===null||want===`eq.${table.row![key]}`;});
    if(method==='GET')return Response.json(matches()?table.row:null);
    table.writes++;
    if(method==='POST'){table.row??=JSON.parse(String(init?.body));return new Response(null,{status:201});}
    if(!matches())return Response.json(null);
    Object.assign(table.row!,JSON.parse(String(init?.body)));return Response.json({whop_membership_id:'mem_race'});
  });
  const event=(type:string,data:Record<string,unknown>)=>BillingService.handleWebhookEvent({type,account_id:account,data:{metadata:{},plan_id:plan,...data}} as never,'fixture');
  return {table,event};
}

for(const first of [{status:'active'},null])test(`two membership events handled at once end at what Whop said last (${first?'known':'new'} membership)`,async t=>{
  let status='active',release=()=>{},slow=true;
  const {table,event}=membershipTable(t,async()=>{
    const seen={status};
    if(slow){slow=false;await new Promise<void>(done=>{release=done;});}
    return seen;
  },first);
  const data={id:'mem_race',status:'active',checkout_configuration_id:'ch_race'};
  const late=event('membership.activated',data);
  while(slow)await new Promise(done=>setTimeout(done,2));
  status='canceled';
  await event('membership.cancel_at_period_end_changed',{...data,status:'canceled'});
  assert.equal(table.row?.status,'canceled');
  release();await late;
  assert.equal(table.row?.status,'canceled','the slow one asked again before it saved');
  assert.equal(table.reads,3);
});

test('a save that lost the race is never replaced by the event, and it does not try for ever',async t=>{
  let answers:Array<Record<string,unknown>|null>=[],touch=true;
  const {table,event}=membershipTable(t,()=>{
    if(touch)table.row!.last_synced_at=`2026-12-02T00:00:00.00000${table.reads}+00:00`;
    return answers.length?answers.shift()!:{status:'active'};
  },{status:'canceled'});
  const data={id:'mem_race',status:'active'};
  answers=[{status:'active'},null];
  await assert.rejects(event('membership.activated',data),/membership_sync_failed/);
  assert.equal(table.row?.status,'canceled');
  table.reads=0;
  await assert.rejects(event('membership.activated',data),/membership_sync_failed/);
  assert.deepEqual([table.reads,table.row?.status],[4,'canceled']);
  // Whop could never be read: the signed event is used, as before.
  touch=false;answers=[null];
  await event('membership.activated',data);
  assert.equal(table.row?.status,'active');
});

test('a failed payment without a membership is not saved as one',async t=>{
  const {table,event}=membershipTable(t,()=>({status:'active'}),null);
  await event('payment.failed',{id:'pay_race',status:'open',checkout_configuration_id:'ch_race'});
  assert.deepEqual([table.row,table.writes,table.reads],[null,0,0]);
});

test('a membership event that names no payment keeps the stored payment id',async t=>{
  const {table,event}=membershipTable(t,()=>({status:'active'}),{status:'active',whop_payment_id:'pay_kept'});
  await event('membership.activated',{id:'mem_race',status:'active'});
  assert.equal(table.writes,1);
  assert.equal(table.row?.whop_payment_id,'pay_kept');
  await event('membership.activated',{id:'mem_race',status:'active',payment_id:'pay_newer'});
  assert.equal(table.row?.whop_payment_id,'pay_newer');
});

test('an old failed payment row is never shown or managed as the plan',async t=>{
  const before={...process.env};
  Object.assign(process.env,{SUPABASE_URL:'http://127.0.0.1:49199',SUPABASE_SERVICE_ROLE_KEY:'synthetic-service'});
  t.after(()=>{for(const key of Object.keys(process.env))if(!(key in before))delete process.env[key];Object.assign(process.env,before);});
  const real={status:'active',renewal_period_end:'2027-03-01T00:00:00.000Z',cancel_at_period_end:false,manage_url:'https://whop.com/manage/real'};
  const stray={status:'payment_failed',renewal_period_end:null,cancel_at_period_end:false,manage_url:null};
  t.mock.method(globalThis,'fetch',async(input:Parameters<typeof fetch>[0])=>{
    const url=new URL(String(input));
    if(url.pathname.endsWith('/whop_memberships'))return Response.json(url.searchParams.get('whop_membership_id')==='not.like.pay\\_%'?real:stray);
    if(url.pathname.endsWith('/xroga_billing_cycles'))return Response.json({cycle_kind:'paid',status:'active',starts_at:new Date(Date.now()-1000).toISOString(),ends_at:new Date(Date.now()+86400000).toISOString(),entitlement_micro_usd:1,pacing:'balanced_month',settled_micro_usd:0,reserved_micro_usd:0,accounting_safety_hold_micro_usd:0,accelerated_unlock_micro_usd:0});
    return Response.json(null);
  });
  const owner='11111111-1111-4111-8111-111111111111';
  const status=await BillingService.getUserBillingStatus(owner);
  assert.deepEqual([status.billingStatus,status.manageAvailable],['active',true]);
  assert.equal((await BillingService.createCustomerPortal(owner)).manageUrl,'https://whop.com/manage/real');
});
