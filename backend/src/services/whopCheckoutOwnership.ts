/** Exact first-owner readback from the existing Whop checkout resource.
 * No credential persistence, new billing ledger or authority grant is issued.
 * Official SDK at ecd8343370e753b3767ae1f0e126296d8014257c documents GET
 * checkout_configurations/{id}; metadata requires checkout_configuration:basic:read.
 */
type CheckoutScope={checkoutId:string;accountId:string;planId:string;expectedCheckoutNonce?:string};
type CheckoutOwner=CheckoutScope&{userId:string};
const unavailable=()=>new Error('checkout_owner_unavailable');
const record=(row:unknown):Record<string,unknown>|null=>row&&typeof row==='object'&&!Array.isArray(row)?row as Record<string,unknown>:null;

export function whopCheckoutOwnerFromResponse(value:unknown,{checkoutId,accountId,planId,expectedCheckoutNonce}:CheckoutScope):CheckoutOwner{
  if(!/^ch_[A-Za-z0-9_-]{1,180}$/.test(checkoutId)||!accountId||!planId)throw unavailable();
  const checkout=record(value),metadata=record(checkout?.metadata),plan=record(checkout?.plan);
  if(!checkout||checkout.id!==checkoutId||checkout.mode!=='payment'||plan?.id!==planId
    ||(checkout.account_id??checkout.company_id)!==accountId
    ||(checkout.account_id!==undefined&&checkout.account_id!==accountId)
    ||(checkout.company_id!==undefined&&checkout.company_id!==accountId)
    ||metadata?.source!=='xroga'||metadata.plan_tier!=='spark'
    ||typeof metadata.xroga_user_id!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(metadata.xroga_user_id)
    ||typeof metadata.xroga_checkout_id!=='string'||!metadata.xroga_checkout_id||metadata.xroga_checkout_id.length>200
    ||expectedCheckoutNonce!==undefined&&metadata.xroga_checkout_id!==expectedCheckoutNonce)throw unavailable();
  return{userId:metadata.xroga_user_id,checkoutId,accountId,planId};
}

/** One bounded read of a Whop resource: no redirect, a time limit and a size limit. */
async function readWhop(path:string,apiKey:string,apiVersion:string,timeoutMs:number):Promise<unknown>{
  const response=await fetch(`https://api.whop.com/api/v1/${path}`,{
    method:'GET',redirect:'error',signal:AbortSignal.timeout(timeoutMs),headers:{Authorization:`Bearer ${apiKey}`,Accept:'application/json','Api-Version-Date':apiVersion},
  });
  if(!response.ok){await response.body?.cancel().catch(()=>undefined);throw unavailable();}
  const reader=response.body?.getReader(),chunks:Uint8Array[]=[];let bytes=0;
  try{if(reader)for(;;){const next=await reader.read();if(next.done)break;bytes+=next.value.length;if(bytes>65536)throw unavailable();chunks.push(next.value);}}
  finally{await reader?.cancel().catch(()=>undefined);reader?.releaseLock();}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

/**
 * The membership as Whop holds it now. Whop can deliver events late or out of order, so the event says that something
 * changed and this says what is true. GET memberships/{id} needs member:basic:read. Null when it cannot be read: the
 * caller then uses the signed event. A record that Whop says belongs to another account or plan is refused, not ignored.
 */
export async function readWhopMembership({membershipId,accountId,planId,apiKey,apiVersion}:{membershipId:string;accountId:string;planId:string;apiKey:string;apiVersion:string}):Promise<Record<string,unknown>|null>{
  if(!/^mem_[A-Za-z0-9_-]{1,180}$/.test(membershipId)||!accountId||!planId||!apiKey.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(apiVersion))return null;
  const row=record(await readWhop(`memberships/${encodeURIComponent(membershipId)}`,apiKey,apiVersion,5_000).catch(()=>null));
  if(!row||row.id!==membershipId||typeof row.status!=='string'||!row.status)return null;
  const other=(expected:string,...found:unknown[])=>found.some(value=>value!==undefined&&value!==null&&value!==expected);
  if(other(accountId,row.account_id,row.company_id,record(row.account)?.id,record(row.company)?.id)
    ||other(planId,row.plan_id,row.variant_id,record(row.plan)?.id))throw new Error('membership_owner_mismatch');
  return row;
}

export async function readWhopCheckoutOwner(input:CheckoutScope&{apiKey:string;apiVersion:string}):Promise<CheckoutOwner>{
  const {checkoutId,accountId,planId,apiKey,apiVersion,expectedCheckoutNonce}={...input};
  if(!/^ch_[A-Za-z0-9_-]{1,180}$/.test(checkoutId)||!accountId||!planId||!apiKey.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(apiVersion))throw unavailable();
  let value:unknown;
  try{value=await readWhop(`checkout_configurations/${encodeURIComponent(checkoutId)}`,apiKey,apiVersion,10_000);}
  catch{throw unavailable();}
  return whopCheckoutOwnerFromResponse(value,{checkoutId,accountId,planId,expectedCheckoutNonce});
}
