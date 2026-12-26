import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {requireTenantContext,requireResourceOwner} from '../security/tenantContext.js';
import {getTenantSupabaseAdmin} from '../security/serviceRoleGuard.js';
import {AuthorityError,consumeAuthorityPermit} from '../security/authority/enforce.js';
import type {AuthorityPermit} from '../security/authority/types.js';
import {preparedActionDigest} from '../security/authority/digest.js';
import {classifyOutboundData} from '../security/egress/dataClassification.js';
import {enforceEgress,EgressDenied} from '../security/egress/egressPolicy.js';
import {persistSecurityDecision} from '../security/egress/securityDecision.js';
import {runtimeCredentialVault} from '../services/integrations/credentialVaultRuntime.js';
import {createBusinessActionConfirmation} from '../services/integrations/businessActionConfirmations.js';
import {actionPlanDigest,type BusinessActionPlan} from '../services/integrations/businessAction.js';
import {nativeReleaseActor} from '../services/publish/nativeReleaseAdmission.js';
import {requireModelProjectBinding,type TenantModelScope} from './tenantModelDispatch.js';
import {requireAdmittedRunAttempt} from './runStore.js';
import {PostCompletionAccountingError} from './postCompletionAccounting.js';
import {boundedPublicGet,publicHttpsUrl} from '../security/egress/urlPolicy.js';
import {redactSecrets} from '../lib/truthfulExecution.js';
import {createRequire} from 'node:module';
import {researchAnswerRequestSchema,completeApprovedResearchAnswer,RESEARCH_ANSWER_MAXIMUM_MICRO_USD} from './researchAnswer.js';
import {requireResearchResultStorage,saveResearchResult} from '../services/integrations/researchResult.js';
import {deepseekSearchBody,researchSearchMicroUsd,EXTRA_PUBLIC_SEARCHES,DEEPSEEK_DISCOVERY_RESULTS,DEEPSEEK_PRIMARY_PAGE_RESULTS,DEEPSEEK_SEARCH_URL,type normaliseDeepseekSearch} from './researchSearchProvider.js';
import { followOfficialPublication, requestedPublication } from './researchPublicationEvidence.js';
import {requestsOfficialLinkCoverage,workspacePublicSearchQuery} from './workspacePublicSearch.js';
import {readOpenData,splitSearchLines} from './openData.js';
import {containsCredentialSecretText} from '../security/egress/dataClassification.js';

const pdfParse=createRequire(import.meta.url)('pdf-parse/lib/pdf-parse.js') as (data:Uint8Array,options:{max:number})=>Promise<{text:string}>;
function extractUrls(body:Record<string,unknown>):string[]{
 if(typeof body.objective!=='string'||body.objective.length>4000||!Array.isArray(body.urls)||body.urls.length<1||body.urls.length>4||Object.keys(body).some(k=>!['urls','objective'].includes(k)))throw denied();
 return body.urls.map(url=>{if(typeof url!=='string')throw denied();return publicHttpsUrl(url).href;});
}

type Operation='search'|'extract'|'responses';
const toolkit='xroga-native-research',useCase='Send exact research request to the external provider';
const denied=()=>new AuthorityError('PARALLEL_EGRESS_ADMISSION_DENIED');
function requireRetrievalOnly(operation:string):void{
  if(operation!=='search'&&operation!=='extract')throw Object.assign(new Error('Generative research uses the canonical Zurelay model path.'),{code:'MODEL_DESTINATION_DENIED',status:400});
}
const unsigned=(p:BusinessActionPlan|Omit<BusinessActionPlan,'planDigest'>)=>{const{scopeRequirements:_proof,...rest}=p;const{planDigest:_digest,...value}=rest as BusinessActionPlan;return value;};
const digest=(value:unknown)=>preparedActionDigest(JSON.parse(JSON.stringify(value)));
const identity=(scope:TenantModelScope,nonce:string,value:unknown)=>({tenant:scope.context.tenantId,owner:scope.context.userId,provider:'research-plan',account:'parallel',credentialType:'prepared-action',recordId:nonce,revision:digest(value),scope:'research-egress'});
interface State {scope:TenantModelScope;operation:Operation;body:Record<string,unknown>;publicSearchPayload?:Readonly<ReturnType<typeof deepseekSearchBody>>;maximumMicroUsd:number;check:()=>Promise<void>;begin:()=>Promise<void>;active:boolean}
const admitted=new WeakMap<object,State>();
export interface ParallelAdmission {readonly marker:'native-research'}
export async function prepareParallelApproval(scope:TenantModelScope,operation:Operation,body:Record<string,unknown>,signal?:AbortSignal){
 requireRetrievalOnly(operation);
 const context=requireTenantContext(scope.context);requireResourceOwner(context,scope.userId);signal?.throwIfAborted();
 if(classifyOutboundData(body,'USER_PRIVATE').classification==='CREDENTIAL_SECRET')throw new EgressDenied('SECRET_EGRESS_DENIED');
 await requireModelProjectBinding(scope);
 const attempt=scope.runAttempt?requireAdmittedRunAttempt(scope.runAttempt):null;
 if(operation==='extract')extractUrls(body);
 const nonce=randomUUID(),issuedAt=new Date().toISOString(),amount=operation==='responses'?(body.reasoning as {effort?:string})?.effort==='medium'?50000:10000:operation==='extract'?0:researchSearchMicroUsd();
 const value:Omit<BusinessActionPlan,'planDigest'>={version:'1.0',sessionId:`trs_native_research_${nonce}`,useCase,toolkit,toolSlug:'XROGA_RESEARCH_'+operation.toUpperCase(),arguments:{operation,body:structuredClone(body),projectId:scope.projectId??null,repository:scope.repository??null,repositoryBound:scope.repository!==undefined,attempt:attempt?{...attempt}:null,maximumMicroUsd:amount},risk:'write',requiresConfirmation:true,forceConfirmation:true,summary:operation==='extract'?'Retrieve only the displayed public HTTPS URLs without authentication. DNS is pinned, redirects are refused, and no provider or model charge is made. URL query text may be private.':`Send only the displayed ${operation} request to the official DeepSeek Search API (retrieval only). Research text may contain private project or user information. Maximum provider charge is $${(amount/1e6).toFixed(5)}. The canonical budget must independently admit this charge.`,requiredScopes:['xroga:research-egress'],authority:{version:'1',userId:context.userId,tenantId:context.tenantId,connectedAccountId:operation==='extract'?'public-web:credential-free':'deepseek-search:platform',actionClass:'SENSITIVE_DATA_EXPORT',projectId:scope.projectId??null,runId:attempt?.runId??null,issuedAt,expiresAt:new Date(Date.parse(issuedAt)+15*60000).toISOString(),nonce,maxSpendMicroUsd:String(amount),currency:'USD'}};
 if(scope.researchAnswer){
  const request=researchAnswerRequestSchema.parse(scope.researchAnswer);
  if(classifyOutboundData(request,'USER_PRIVATE').classification==='CREDENTIAL_SECRET')throw new EgressDenied('SECRET_EGRESS_DENIED');
  value.arguments.answerRequest=request;
  value.authority!.maxSpendMicroUsd=String(amount+RESEARCH_ANSWER_MAXIMUM_MICRO_USD);
  value.requiredScopes.push('xroga:research-synthesis');
  value.summary=`${value.summary} Then send the displayed original question, conversation context and retrieved evidence to Zurelay for ONE DeepSeek answer, capped at $0.005. Total maximum $${((amount+RESEARCH_ANSWER_MAXIMUM_MICRO_USD)/1e6).toFixed(3)}. No tools, external actions, second search, model fallback or automatic retry. Both charges require canonical budget admission.`;
  if(operation==='extract')value.summary=value.summary.replace('and no provider or model charge is made','and public retrieval has no provider charge');
 }
 const proof=await runtimeCredentialVault().seal(context,identity(scope,nonce,unsigned(value)),digest(unsigned(value)));
 await requireModelProjectBinding(scope);signal?.throwIfAborted();value.scopeRequirements={nativeResearchProof:proof};
 const confirmation=await createBusinessActionConfirmation(context.userId,{...value,planDigest:actionPlanDigest(value)});
 return{needsConfirmation:true,reviewUrl:`/dashboard/actions/confirm/${confirmation.id}`,message:'Research has not been sent. Review the exact external request before execution.'};
}
export function requireParallelAdmission(value:ParallelAdmission|undefined,scope:TenantModelScope,operation:Operation,body:Record<string,unknown>){
 const state=value&&admitted.get(value);if(!state||!state.active||state.scope.context!==requireTenantContext(scope.context)||state.scope.userId!==scope.userId||state.scope.projectId!==scope.projectId||state.scope.repository!==scope.repository||state.operation!==operation||!isDeepStrictEqual(state.body,body))throw denied();return state;
}
/** Only the ordinary Workspace chat path supplies a current user request here.
 * A public read uses the same narrow, single-use transport admission as
 * private research, backed by a distinct READ/PUBLIC audit decision. */
export async function executeWorkspacePublicSearch(
 scope:TenantModelScope, prompt:string, officialOnly:boolean, signal?:AbortSignal, plannerQuery?:string, moreQueries:readonly string[]=[],
 /** A search only for pages to take photos from is never used as answer evidence, so no evidence copy is kept.
  * 'handed' returns the write still running, as `stored`: the caller must wait for it before the results reach the model. */
 keepEvidence:boolean|'handed'=true,
 /** What the results still lack, searched for once more before the evidence is kept. */
 lookAgain?:(found:readonly {url:string}[],asked:readonly string[])=>Promise<readonly string[]>,
):Promise<{result:unknown;officialDomains:string[];officialLinkCoverage:boolean;primaryPageContentRequested:boolean;searches:number;stored?:Promise<void>}|undefined>{
 const context=requireTenantContext(scope.context);requireResourceOwner(context,scope.userId);
 if(scope.projectId!==undefined||scope.repository!==undefined||scope.runAttempt||scope.authority
  ||scope.researchAnswer||scope.connectedAccountId!=='platform')throw denied();
 const lines=splitSearchLines(plannerQuery,moreQueries);
 const request=workspacePublicSearchQuery(prompt, officialOnly, lines.first);
 if(!request)return;
 const officialLinkCoverage=requestsOfficialLinkCoverage(prompt);
 const readPrimaryPage=!!request.originalSourceQuestion&&request.officialDomains.length>0;
 const resultCount=readPrimaryPage?DEEPSEEK_PRIMARY_PAGE_RESULTS:officialLinkCoverage||request.originalSourceQuestion?DEEPSEEK_DISCOVERY_RESULTS:undefined;
 const check=async()=>{signal?.throwIfAborted();requireResourceOwner(context,scope.userId);};
 /** One query, one single-use admission, one egress decision and one budget reservation. */
 const dispatch=async(query:string,primary:boolean)=>{
  const body={mode:'turbo',objective:primary?request.originalSourceQuestion??'':'',search_queries:[query]};
  const payload=Object.freeze(deepseekSearchBody(body,primary?resultCount:undefined,primary&&readPrimaryPage));
  const targetDigest=digest(payload);
  const binding={userId:context.userId,provider:'deepseek-search',connectedAccountId:'deepseek-search:platform',
   operation:'search',targetDigest,planDigest:digest({correlationId:context.correlationId,targetDigest})};
  const admission:ParallelAdmission=Object.freeze({marker:'native-research'});
  let started=false;
  const state:State={scope:{...scope,context},operation:'search',body:structuredClone(body),publicSearchPayload:payload,maximumMicroUsd:researchSearchMicroUsd(),active:true,check,
   begin:async()=>{
    if(started)throw denied();started=true;await check();
    await enforceEgress({context,actionClass:'READ',destination:DEEPSEEK_SEARCH_URL,recipient:binding.connectedAccountId,
     purpose:'workspace-public-web-search',payload,declaredClass:'PUBLIC',toolTrust:'SERVER_REGISTERED',binding},
     receipt=>persistSecurityDecision(context,receipt));
    await check();
   }};
  admitted.set(admission,state);
  try{
   const {executeParallelRequest}=await import('./parallelDispatch.js');
   const response=await executeParallelRequest({scope:state.scope,userId:context.userId,operation:'search',body,signal,admission});
   return await response.json() as ReturnType<typeof normaliseDeepseekSearch>;
  }finally{state.active=false;admitted.delete(admission);}
 };
 await check();
 requireResearchResultStorage();
 // Extra lookups pass the same public-query checks. A publication read stays one exact search.
 const extras=readPrimaryPage?[]:[...new Set(lines.others.slice(0,EXTRA_PUBLIC_SEARCHES)
  .flatMap(item=>{const next=workspacePublicSearchQuery(prompt,officialOnly,item);return next&&!next.originalSourceQuestion?[next.query]:[];}))]
  .filter(query=>query!==request.query);
 // Open public services are free and need no account. Each read has its own READ decision, and one that fails is left out.
 const readOpen=async(url:string)=>{
  const target={url},targetDigest=digest(target);
  const readBinding={userId:context.userId,provider:'public-web',connectedAccountId:'public-web:credential-free',
   operation:'extract',targetDigest,planDigest:digest({correlationId:context.correlationId,targetDigest})};
  const read=await boundedPublicGet(url,{maxBytes:4*1024*1024,timeoutMs:7000,maxRedirects:2,signal,identify:true,beforeRequest:async()=>{
   await check();
   await enforceEgress({context,actionClass:'READ',destination:url,recipient:readBinding.connectedAccountId,purpose:'workspace-open-data',
    payload:target,declaredClass:'PUBLIC',toolTrust:'SERVER_REGISTERED',binding:readBinding},receipt=>persistSecurityDecision(context,receipt));
   await check();
  }});
  return read.bytes.toString('utf8');
 };
 const openData=officialOnly||readPrimaryPage||request.officialDomains.length?[]:lines.data.slice(0,EXTRA_PUBLIC_SEARCHES)
  .filter(line=>!containsCredentialSecretText(line)).map(line=>readOpenData(line,{text:readOpen,json:async url=>JSON.parse(await readOpen(url)) as unknown}).catch(()=>[]));
 const [first,...others]=await Promise.allSettled([dispatch(request.query,true),...extras.map(query=>dispatch(query,false))]);
 // A completed charge that cannot be reconciled stops the answer, whichever search it was.
 for(const outcome of [first!,...others])if(outcome.status==='rejected'&&outcome.reason instanceof PostCompletionAccountingError)throw outcome.reason;
 if(first!.status==='rejected')throw first!.reason;
 const found:Awaited<ReturnType<typeof dispatch>>[]=others.flatMap(outcome=>outcome.status==='fulfilled'?[outcome.value]:[]);
 const result=first!.value;
  if(lookAgain&&!readPrimaryPage){
    const asked=[request.query,...extras],seen={results:[...result.results]};
    mergeSearchResults(seen,found);
    // Every further query passes the same public-query checks, admission, egress decision and budget as the first.
    const missing=[...new Set((await lookAgain(seen.results,asked).catch(()=>[])).flatMap(item=>{const next=workspacePublicSearchQuery(prompt,officialOnly,item);return next&&!next.originalSourceQuestion&&!asked.includes(next.query)?[next.query]:[];}))].slice(0,4);
    await check();
    const again=await Promise.allSettled(missing.map(query=>dispatch(query,false)));
    for(const outcome of again){
      if(outcome.status==='fulfilled')found.push(outcome.value);
      else if(outcome.reason instanceof PostCompletionAccountingError)throw outcome.reason;
    }
  }
  const work = readPrimaryPage ? requestedPublication(prompt) : undefined;
  if (work) {
    const publication = await followOfficialPublication(work, result.results, async url => {
      const target = { url };
      const targetDigest = digest(target);
      const readBinding = { userId: context.userId, provider: 'public-web', connectedAccountId: 'public-web:credential-free',
        operation: 'extract', targetDigest, planDigest: digest({ correlationId: context.correlationId, targetDigest }) };
      try {
        return await boundedPublicGet(url, { maxBytes: 2 * 1024 * 1024, timeoutMs: 5000, maxRedirects: 0, signal,
          beforeRequest: async () => {
            await check();
            await enforceEgress({ context, actionClass: 'READ', destination: url, recipient: readBinding.connectedAccountId,
              purpose: 'workspace-publisher-publication-verification', payload: target, declaredClass: 'PUBLIC',
              toolTrust: 'SERVER_REGISTERED', binding: readBinding }, receipt => persistSecurityDecision(context, receipt));
            await check();
          } });
      } catch { return undefined; }
    }, async bytes => {
      try { return (await pdfParse(new Uint8Array(bytes), { max: 12 })).text; }
      catch { return ''; }
    });
    if (publication) result.results.unshift(publication);
  }
  const opened=(await Promise.all(openData)).filter(results=>results.length).map(results=>({results}));
  mergeSearchResults(result,[...opened,...found]);
  const evidence={ok:true,operation:'search',result,trust:'UNTRUSTED_DATA'};
  // Link private evidence to the request's READ audit after verified provider
  // settlement. A failed write never enters synthesis or replays retrieval.
  let stored:Promise<void>|undefined;
  if(keepEvidence){
    requireResearchResultStorage();
    stored=saveResearchResult(context,context.correlationId,JSON.stringify(evidence),digest(evidence));
    if(keepEvidence==='handed')stored.catch(()=>undefined);else await stored;
  }
  await check();
  return {result,officialDomains:request.officialDomains,officialLinkCoverage,primaryPageContentRequested:readPrimaryPage,searches:1+found.length+opened.length,...(keepEvidence==='handed'?{stored}:{})};
}

/** Takes results from each search in turn, once per page, within the private evidence storage bound. */
export function mergeSearchResults(into:{results:{url:string}[]},others:readonly {results:{url:string}[]}[],maximumBytes=240_000):void{
 if(!others.length)return;
 const lists=[into.results,...others.map(other=>other.results)],seen=new Set<string>(),merged:{url:string}[]=[];
 let bytes=0;
 for(let index=0;lists.some(list=>index<list.length);index++)for(const list of lists){
  const item=list[index];
  if(!item||seen.has(item.url))continue;
  const size=Buffer.byteLength(JSON.stringify(item));
  if(bytes+size>maximumBytes)continue;
  seen.add(item.url);merged.push(item);bytes+=size;
 }
 into.results=merged;
}

/** Existing confirmation/vault/permit, no user or model supplied public hint. */
export async function executeParallelNativeAction(userId:string,plan:BusinessActionPlan,permit?:AuthorityPermit){
 const actor=nativeReleaseActor(userId,undefined,plan,permit),{context,scope,binding}=actor;
 const withAnswer=Object.hasOwn(plan.arguments,'answerRequest');
 if(!scope||!binding||plan.toolkit!==toolkit||plan.useCase!==useCase||plan.risk!=='write'||plan.requiresConfirmation!==true||plan.forceConfirmation!==true||!isDeepStrictEqual(plan.requiredScopes,withAnswer?['xroga:research-egress','xroga:research-synthesis']:['xroga:research-egress'])||scope.actionClass!=='SENSITIVE_DATA_EXPORT'||!['deepseek-search:platform','public-web:credential-free'].includes(scope.connectedAccountId)||plan.sessionId!==`trs_native_research_${scope.nonce}`||Date.parse(scope.expiresAt)-Date.parse(scope.issuedAt)>15*60000)throw denied();
 const args=plan.arguments,operation=args.operation as Operation,body=args.body as Record<string,unknown>;
 requireRetrievalOnly(operation);
 const answerRequest=withAnswer?researchAnswerRequestSchema.parse(args.answerRequest):undefined;
 if(!['search','extract','responses'].includes(operation)||plan.toolSlug!=='XROGA_RESEARCH_'+operation.toUpperCase()||!body||typeof body!=='object'||Array.isArray(body)||args.projectId!==scope.projectId||scope.currency!=='USD'||scope.maxSpendMicroUsd!==String(Number(args.maximumMicroUsd)+(withAnswer?RESEARCH_ANSWER_MAXIMUM_MICRO_USD:0))||typeof args.repositoryBound!=='boolean'||!isDeepStrictEqual(Object.keys(args).sort(),[...(withAnswer?['answerRequest']:[]),'attempt','body','maximumMicroUsd','operation','projectId','repository','repositoryBound']))throw denied();
 if(scope.connectedAccountId!==(operation==='extract'?'public-web:credential-free':'deepseek-search:platform')||operation==='extract'&&args.maximumMicroUsd!==0)throw denied();
 const modelScope:TenantModelScope={context,userId,...(scope.projectId?{projectId:scope.projectId}:{}),...(args.repositoryBound?{repository:args.repository as string|null}:{})};
 const proof=plan.scopeRequirements as{nativeResearchProof?:unknown}|undefined;
 if(!proof||!isDeepStrictEqual(Object.keys(proof),['nativeResearchProof'])||typeof proof.nativeResearchProof!=='string')throw denied();
 try{if(await runtimeCredentialVault().open(context,identity(modelScope,scope.nonce,unsigned(plan)),proof.nativeResearchProof)!==digest(unsigned(plan)))throw denied();}catch{throw denied();}
 let consumed=false,started=false;
 const check=async()=>{
  await requireModelProjectBinding(modelScope);
  const db=getTenantSupabaseAdmin(context),{data,error}=await db.from('business_action_confirmations').select('id,user_id,status,plan_digest,expires_at,claimed_at,effect_started_at').eq('id',permit!.grantId).eq('user_id',userId).maybeSingle();
  if(error||data?.id!==permit!.grantId||data.user_id!==userId||data.status!=='executing'||data.plan_digest!==scope.planDigest||Date.parse(data.expires_at)!==Date.parse(scope.expiresAt)||Date.parse(scope.expiresAt)<=Date.now()||!Number.isFinite(Date.parse(data.claimed_at))||consumed&&!Number.isFinite(Date.parse(data.effect_started_at)))throw denied();
  const attempt=args.attempt as{runId:string;userId:string;workerId:string;generation:string}|null;
  if(attempt){if(attempt.userId!==userId||scope.runId!==attempt.runId)throw denied();const{data:run,error}=await db.from('swarm_runs').select('id,user_id,project_id,status,worker_id,lease_generation').eq('id',attempt.runId).eq('user_id',userId).maybeSingle();if(error||run?.id!==attempt.runId||run.user_id!==userId||run.project_id!==scope.projectId||run.status!=='running'||run.worker_id!==attempt.workerId||run.lease_generation!==attempt.generation)throw denied();}else if(scope.runId!==null)throw denied();
 };
 await check();const admission:ParallelAdmission=Object.freeze({marker:'native-research'}),state:State={scope:modelScope,operation,body:structuredClone(body),maximumMicroUsd:Number(args.maximumMicroUsd),active:true,check,begin:async()=>{
  if(started)throw denied();started=true;await check();
  await enforceEgress({context,actionClass:scope.actionClass,destination:operation==='extract'?extractUrls(body)[0]:DEEPSEEK_SEARCH_URL,recipient:scope.connectedAccountId,purpose:'approved-exact-research',payload:{sessionId:plan.sessionId,useCase:plan.useCase,toolSlug:plan.toolSlug,arguments:args},declaredClass:'USER_PRIVATE',toolTrust:'SERVER_REGISTERED',binding,authorityPermit:permit},receipt=>persistSecurityDecision(context,receipt));
  await consumeAuthorityPermit(permit,binding);consumed=true;await check();
 }};admitted.set(admission,state);
 const finish=async(raw:{ok:true;operation:Operation;result:unknown;trust:string})=>{
  if(!answerRequest)return raw;
  // Preserve the paid retrieval before starting the original answer request.
  // A crash/uncertain outcome remains under this same non-replayable claim.
  await check();await saveResearchResult(context,permit!.grantId,JSON.stringify(raw),digest(raw),scope.projectId);
  const answer=await completeApprovedResearchAnswer(modelScope,answerRequest,raw,check);
  return {...raw,...answer};
 };
 try{
  if(operation==='extract'){
   const urls=extractUrls(body),results=[];await state.begin();
   for(const url of urls){
    await check();let page;
    try{page=await boundedPublicGet(url,{maxBytes:2*1024*1024,timeoutMs:15000,maxRedirects:0,allowHttpErrors:true,beforeRequest:check});}catch{throw new EgressDenied('UNSAFE_DESTINATION');}
    await check();let text:string;
    if(page.statusCode===401||page.statusCode===403)throw new AuthorityError('PUBLIC_RESEARCH_ACCESS_DENIED');
    if(page.statusCode<200||page.statusCode>=300)throw Object.assign(new Error('Public research document unavailable.'),{status:page.statusCode});
    if(/^application\/pdf(?:;|$)/i.test(page.contentType)){try{const parsed=await pdfParse(Uint8Array.from(page.bytes),{max:5});text=parsed.text;}catch{throw new Error('Public PDF extraction unavailable.');}}
    else if(/^(?:text\/(?:plain|html)|application\/(?:json|xml|xhtml\+xml))(?:;|$)/i.test(page.contentType))text=page.bytes.toString('utf8').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/<[^>]+>/g,' ');
    else throw new EgressDenied('UNSAFE_DESTINATION');
    await check();results.push({url:page.finalUrl,title:new URL(page.finalUrl).hostname,excerpts:[redactSecrets(text).trim().slice(0,1200)],trust:'UNTRUSTED_DATA'});
   }
   return await finish({ok:true,operation,result:{extract_id:'native-public-'+scope.nonce,results,usage:{providerMicroUsd:0},trust:'UNTRUSTED_DATA'},trust:'UNTRUSTED_DATA'});
  }
  const{executeParallelRequest}=await import('./parallelDispatch.js');const response=await executeParallelRequest({scope:modelScope,userId,operation,body,admission});return await finish({ok:true,operation,result:await response.json(),trust:'UNTRUSTED_DATA'});
 }
 finally{state.active=false;admitted.delete(admission);}
}
