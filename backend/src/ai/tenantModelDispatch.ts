import {isDeepStrictEqual} from 'node:util';
import {randomUUID} from 'node:crypto';
import {requireTenantContext,requireResourceOwner,type TenantContext} from '../security/tenantContext.js';
import {requireOwnedProject} from '../security/ownership.js';
import {getTenantSupabaseAdmin} from '../security/serviceRoleGuard.js';
import {getUserProviderKey} from '../services/integrations/userProviderKeys.js';
import {assertAuthorityPermit, consumeAuthorityPermit} from '../security/authority/enforce.js';
import {assertModelSelection, type ModelEscalation} from './providerPolicy.js';
import {estimateProviderReservationMicroUsd} from './providerBudget.js';
import type {AuthorityPermit,AuthorityDispatchBinding} from '../security/authority/types.js';
import {preparedActionDigest} from '../security/authority/digest.js';
import {MODELS,assertActiveModelId,resolveModelSpec,type ModelId} from './models.js';
import {poolRoleFor} from './quota.js';
import {persistUsageAccounting} from './usageAccounting.js';
import {PostCompletionAccountingError} from './postCompletionAccounting.js';
import {registerModelSdkAdmission} from './modelSdkAdmission.js';
import {withProviderReservation,actualProviderCostMicroUsd,type ProviderUsageResult,type BudgetPurpose} from './providerBudget.js';
import {wasSuperseded} from '../workers/stallRace.js';
import {requireAdmittedRunAttempt,type AdmittedRunAttempt} from './runStore.js';
import type {ResearchAnswerRequest} from './researchAnswer.js';

function denied():never{throw Object.assign(Error('Model dispatch binding is no longer valid.'),{code:'MODEL_DISPATCH_BINDING_DENIED',status:400});}
export interface ModelPayload {messages:unknown;tools?:unknown;responseFormat?:unknown}
function containsImageInput(messages: unknown): boolean {
  if (!Array.isArray(messages)) return false;
  return messages.some(message => message && typeof message === 'object'
    && Array.isArray(message.content) && message.content.some((part: unknown) => part && typeof part === 'object'
      && 'type' in part && (part.type === 'image_url' || part.type === 'input_image' || part.type === 'image')));
}
export interface TenantModelScope {
  /** Server-only continuation bound into the exact native research approval. */
  researchAnswer?:ResearchAnswerRequest;
  /** Restrictive server-owned task subcap, never a substitute for ledger admission. */
  maximumCostMicroUsd?:number;
  /** Original server-issued continuation's current owner/approval/lease check. */
  revalidateBeforeDispatch?:()=>Promise<void>;
  escalation?: ModelEscalation;
  context:TenantContext;
  userId:string;
  /** A real database project UUID, never a logical workspace/repository key. */
  projectId?:string;
  /** Expected canonical projects.github_repo_name, null for a local project. */
  repository?:string|null;
  runAttempt?:AdmittedRunAttempt;
  /** Omit to select the current canonical user key, otherwise platform. */
  connectedAccountId?:string;
  authority?:{permit:AuthorityPermit;binding:AuthorityDispatchBinding};
}
export interface BoundModelDispatch {
  readonly payload:ModelPayload;
  readonly credentialOverride:string|undefined;
  readonly beforeDispatch:(wireBody:string)=>Promise<void>;
}
type CredentialRow={user_id:string;provider:string;access_token:string;metadata:Record<string,unknown>;credential_revision:string};

/** Namespace only, never an identity issuer or a second context store. */
export function modelContextNamespace(projectId:string|undefined,repository:string|null|undefined):string|null{
  return projectId?`_project/${projectId}/${repository?.includes('/')?repository:'_local'}`:repository??null;
}

export async function requireModelProjectBinding(scope:TenantModelScope):Promise<void>{
  const context=requireTenantContext(scope.context);requireResourceOwner(context,scope.userId);
  if(scope.projectId===undefined)return;
  if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(scope.projectId))denied();
  const db=getTenantSupabaseAdmin(context);
  if(scope.repository===undefined){try{await requireOwnedProject(context,scope.projectId,db);}catch{denied();}return;}
  const {data,error}=await db.from('projects').select('id,user_id,github_repo_name').eq('id',scope.projectId).eq('user_id',context.userId).maybeSingle();
  if(error||!data||data.id!==scope.projectId||data.user_id!==context.userId||data.github_repo_name!==scope.repository)denied();
}

/** Carries existing tenant, credential-revision and budget authority through one
 * model request. No new grants, ledger, vault or model-selected authority.
 * This boundary cannot certify arbitrary upstream payload provenance or URLs
 * fetched internally by a provider. Other callers must migrate explicitly.
 */
export async function withTenantModelReservation<T extends ProviderUsageResult>(input:{
  scope:TenantModelScope;modelId:ModelId;payload:ModelPayload;
  estimatedInputTokens:number;maximumOutputTokens:number;
  purpose?:BudgetPurpose;
  idempotencyKey?:string;
  releaseUncertain?:boolean;
  /** The signal of one raced copy (stallRace.ts). A copy that lost is given back: the person asked once and pays once. */
  raced?:AbortSignal;
  validateResponse?:(result:T)=>void;
  execute:(dispatch:BoundModelDispatch)=>Promise<T>;
}):Promise<T>{
  assertActiveModelId(input.modelId);
  const context=requireTenantContext(input.scope?.context);
  requireResourceOwner(context,input.scope.userId);
  const scope={...input.scope,context,authority:input.scope.authority?{...input.scope.authority,binding:{...input.scope.authority.binding}}:undefined};
  const modelId=input.modelId,model=resolveModelSpec(modelId),provider=MODELS[modelId].provider;
  // An advertised modality remains unavailable until verified for this exact
  // endpoint. Reject before reservation instead of dropping the attachment.
  if (containsImageInput(input.payload.messages) && !model?.supportsImages) {
    throw Object.assign(new Error('Image input is not yet verified for the configured model.'), {code:'MODEL_DESTINATION_DENIED',status:400});
  }
  const attempt=scope.runAttempt?requireAdmittedRunAttempt(scope.runAttempt):undefined;
  if(attempt)requireResourceOwner(context,attempt.userId);
  if(!model)denied();
  const apiModel=model.apiModel,maximumOutputTokens=input.maximumOutputTokens;
  const estimatedInputTokens=input.estimatedInputTokens,purpose=input.purpose;
  const reservationCeiling = estimateProviderReservationMicroUsd(input);
  if(scope.maximumCostMicroUsd!==undefined&&(!Number.isSafeInteger(scope.maximumCostMicroUsd)||scope.maximumCostMicroUsd<=0
    ||reservationCeiling>scope.maximumCostMicroUsd))denied();
  assertModelSelection(modelId, reservationCeiling, scope.escalation);
  const payload=structuredClone(input.payload),execute=input.execute,validateResponse=input.validateResponse;
  // Bind the exact JSON wire representation. Optional tool-schema properties
  // with undefined values are omitted by the SDK, not changed user content.
  let expectedPayload:unknown;
  try{expectedPayload=JSON.parse(JSON.stringify({messages:payload.messages,tools:payload.tools??[]}));}
  catch{denied();}
  const expectedAccount=`apikey_${provider}`;
  if(scope.connectedAccountId!==undefined&&!['platform',expectedAccount].includes(scope.connectedAccountId))denied();
  const db=getTenantSupabaseAdmin(context);
  const execution=async()=>{
    if(!attempt)return;
    const {data,error}=await db.from('swarm_runs').select('id,user_id,project_id,status,worker_id,lease_generation')
      .eq('id',attempt.runId).eq('user_id',context.userId).maybeSingle();
    if(error||!data||data.id!==attempt.runId||data.user_id!==context.userId||data.status!=='running'
      ||data.worker_id!==attempt.workerId||data.lease_generation!==attempt.generation
      ||data.project_id!==(scope.projectId??null))denied();
  };
  const project=()=>requireModelProjectBinding(scope);
  const read=async():Promise<CredentialRow|null>=>{
    const {data,error}=await db.from('user_integrations').select('user_id,provider,access_token,metadata,credential_revision')
      .eq('user_id',context.userId).eq('provider',expectedAccount).maybeSingle();
    if(error)denied();
    if(!data)return null;
    if(data.user_id!==context.userId||data.provider!==expectedAccount)denied();
    return structuredClone(data) as CredentialRow;
  };
  // Three independent reads of far-away state: run them together, all must pass before anything is reserved.
  // Platforms remain explicit and don't inherit a user key discovered later.
  const [,,selected]=await Promise.all([project(),execution(),scope.connectedAccountId==='platform'?Promise.resolve(null):read()]);
  const connected=scope.connectedAccountId===expectedAccount||Boolean(selected?.access_token&&selected.metadata?.revoked!==true);
  if(connected&&(typeof selected?.access_token!=='string'||!selected.access_token||selected.metadata?.revoked===true||!selected.access_token.startsWith('vault:v3:')
    ||typeof selected.credential_revision!=='string'||! /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(selected.credential_revision)))denied();
  const account=connected?expectedAccount:'platform';
  const checkAuthority=()=>{
    if (modelId === 'claude_sonnet_5_5' && (!scope.authority || scope.escalation?.permit !== scope.authority.permit
      || !isDeepStrictEqual(scope.escalation.binding, scope.authority.binding)
      || scope.escalation.binding.userId !== context.userId)) denied();
    if(!scope.authority)return;
    const binding=scope.authority.binding;
    const target = modelId === 'claude_sonnet_5_5'
      ? {modelId,apiModel,provider,baseUrl:model.baseUrl,maximumOutputTokens,reason:scope.escalation!.reason,taskId:scope.escalation!.taskId,payload}
      : payload;
    if(binding.userId!==context.userId||binding.provider!==provider||binding.connectedAccountId!==account
      ||binding.targetDigest!==preparedActionDigest(target))denied();
    assertAuthorityPermit(scope.authority.permit,binding);
  };
  checkAuthority();
  let sdk:ReturnType<typeof registerModelSdkAdmission>|undefined;
  const recordUsage=(usage:{inputTokens:number;outputTokens:number;cachedInputTokens?:number;reasoningTokens?:number;providerCostMicroUsd?:number})=>
    persistUsageAccounting(context,{receiptId:randomUUID(),modelId,poolRole:poolRoleFor(modelId),
      inputTokens:usage.inputTokens,outputTokens:usage.outputTokens,
      costUsd:actualProviderCostMicroUsd({ ...usage, modelId })/1_000_000}).then(()=>true,()=>false);
  // The usage meter of a delivered answer is written while the reservation is settled: two far database calls side by side.
  // It never rejects (false means it failed), so a failed settlement cannot leave it unhandled.
  let usageWrite:Promise<boolean>|undefined;
  // Set by the last check before the bytes leave. Until then a failure can have cost nothing.
  let admittedToWire=false;
  const accounted = await withProviderReservation<ProviderUsageResult & (
    { accepted: true; value: T } | { accepted: false; error: unknown }
  )>({userId:context.userId,modelId,
    escalation: scope.escalation,
    estimatedInputTokens,maximumOutputTokens,purpose,idempotencyKey:input.idempotencyKey,
    ...(input.releaseUncertain?{releaseUncertain:true}:{}),
    giveBack:()=>wasSuperseded(input.raced)?'superseded':admittedToWire?undefined:'not_sent',
    execute:async(reservation)=>{
      let active=true;
      try{
        // Read/decrypt through the canonical vault consumer only AFTER budget
        // admission. A revocation/rotation during reservation cannot reuse cache.
        const credential=connected?await getUserProviderKey(context.userId,provider):undefined;
        if(connected&&(!credential||!isDeepStrictEqual(await read(),selected)))denied();
        const beforeDispatch=async(wireBody:string)=>{
          if(!active)denied();
          const current = resolveModelSpec(modelId);
          assertActiveModelId(modelId);
          if (!current || !isDeepStrictEqual(current, model)) denied();
          const wire=JSON.parse(wireBody);
          if(wire.model!==apiModel||wire.max_tokens!==maximumOutputTokens
            ||!isDeepStrictEqual({messages:wire.messages,tools:wire.tools??[]},expectedPayload))denied();
          // A structured answer's schema is part of the admitted request, not
          // an SDK option that may be retargeted after budget/approval waits.
          if(payload.responseFormat!==undefined
            ? !isDeepStrictEqual(wire.response_format,payload.responseFormat)
            : wire.response_format?.type==='json_schema')denied();
          // One pass of every pre-send check, side by side (they were two sequential passes of the same reads).
          // Nothing is sent until all of them have passed.
          const [,,again]=await Promise.all([project(),execution(),connected?read():Promise.resolve(null),scope.revalidateBeforeDispatch?.()]);
          if(connected&&!isDeepStrictEqual(again,selected))denied();
          checkAuthority();
          assertModelSelection(modelId, reservationCeiling, scope.escalation);
          if (modelId === 'claude_sonnet_5_5') await consumeAuthorityPermit(scope.escalation!.permit, scope.escalation!.binding);
          if(!active)denied();
          admittedToWire=true;
        };
        sdk=registerModelSdkAdmission(beforeDispatch,modelId,credential??undefined,{userId:context.userId,reservationId:reservation.id});
        const attempt = await execute({payload:structuredClone(payload),credentialOverride:credential??undefined,beforeDispatch}).then(
          value => ({ accepted: true as const, value }),
          error => ({ accepted: false as const, error }),
        );
        // Only the admitted, verified SDK result can settle an empty answer.
        // Keep the original delivery failure separate from the accounting data.
        const empty = sdk.emptyCompletion();
        if (empty) return { ...empty.result, accepted: false, error: attempt.accepted ? empty.error : attempt.error };
        if (!attempt.accepted) throw attempt.error;
        const result = attempt.value;
        const completed=sdk.completion()?.result;
        if(completed&&['inputTokens','outputTokens','cachedInputTokens','reasoningTokens','providerRequestId','providerCostMicroUsd'].some(key=>
          result[key as keyof ProviderUsageResult]!==completed[key as keyof ProviderUsageResult]))throw new PostCompletionAccountingError();
        if(completed&&(!('modelId' in result)||result.modelId===modelId))usageWrite=recordUsage(completed);
        return { ...result, accepted: true, value: result };
      }finally{active=false;sdk?.revoke();}
    }}).catch(async error=>{await usageWrite;throw error;});
  const completion=sdk?.completion();
  try {
    if (accounted.accepted && completion) {
      const result = accounted.value;
      if(result.inputTokens!==completion.result.inputTokens||result.outputTokens!==completion.result.outputTokens
        ||result.providerCostMicroUsd!==completion.result.providerCostMicroUsd
        ||('modelId' in result&&result.modelId!==modelId))throw Error('Changed completion usage');
    }
    const usage = accounted.accepted ? completion?.result : accounted;
    if (usage && !await (usageWrite ?? recordUsage(usage))) throw Error('Usage was not recorded');
  } catch { throw new PostCompletionAccountingError(); }
  if (!accounted.accepted) {
    const empty = sdk?.emptyCompletion();
    // Preserve a caller's timeout or cancellation when it already won.
    if (empty && accounted.error === empty.error) empty.checkCancellation();
    throw accounted.error;
  }
  const result = accounted.value;
  if (completion) {
    completion.checkCancellation();validateResponse?.(result);completion.publish();
  }
  return result;
}
