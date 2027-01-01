import {AuthorityError} from '../security/authority/enforce.js';
import {EgressDenied} from '../security/egress/egressPolicy.js';
import { withPasted } from './pastedText.js';
import { containsCredentialSecretText } from '../security/egress/dataClassification.js';
import { randomUUID } from 'crypto';
import {requireTenantContext,requireResourceOwner,type TenantContext} from '../security/tenantContext.js';
import {requireOptionalOwnedDatabaseProject} from '../security/ownership.js';
import {withTenantModelReservation,requireModelProjectBinding,modelContextNamespace,type TenantModelScope,type BoundModelDispatch} from './tenantModelDispatch.js';
import type {AdmittedRunAttempt} from './runStore.js';
import { convertUserRequest } from './converter.js';
import { BLACK_HOLE_PUBLIC_NAME } from './black-hole/publicIdentity.js';
import { readCutoverPlan } from './black-hole/cutover.js';
import { buildEngineeringArtifact } from './engineeringArtifact.js';
import {
  selectBuildModel,
  selectRepairModel as selectRepairModelThroughBlackHole,
} from './black-hole/productionBridge.js';
import {
  runWebIntelligence,
  webDecisionFromGoalContract,
  type WorkspacePublicSearch,
} from './black-hole/webIntelligence.js';
import { decideConversion } from './black-hole/converterPolicy.js';
import { analyzeTask } from './black-hole/taskClass.js';
import { assessBlackHoleComplexity } from './black-hole/complexity.js';
import { MODELS, type ModelId } from './models.js';
import { publicCompletionState } from './completionDiagnostics.js';
import { NATIVE_UI_FORMAT } from './nativeOpenUi.js';
import { makeFilesRule, mediaSkillFor } from './videoInspectionSkill.js';
import { serviceNotes } from './serviceCatalog.js';
import { askedSkillNotes, savedSkill } from './skillLibrary.js';
import { asksForPapers, keptPaperRule, paperSkillFor, referenceRule } from './paperSkill.js';
import { shapeGuidance } from './shapeSkill.js';
import { experimentGuidance } from './experimentSkill.js';
import { nativeDocumentDelivery, nativeDocumentPrompt, nativeDocumentRequiresAttachment, nativeDocumentRequiresPriorAnswer, plannedNativeDocument, requestedNativeDocumentFormat, type NativeDocumentFormat } from './nativeDocumentDownload.js';
import { UNREADABLE_NATIVE_ANSWER, completeNativeWorkspaceAnswer, usesNativeWorkspacePresentation } from './nativeOpenUiWorkspace.js';
import { presentPublicResearchAnswer } from './researchAnswer.js';
import { pressedWebSearch } from './workspacePublicSearch.js';
import { nativeWrittenPrompt, shownThingsRule } from './nativeOpenUiPrompt.js';
import { readerCity, readerCountry, readerInstruction } from './readerContext.js';
import { planUsageRule } from './planUsageRule.js';
import { addSubjectPictures, collectPictures, fetchPage, pictureInstruction, resolvePictureBlocks, type PagePicture } from './answerPictures.js';
import { pictureSearch } from './pictureSearch.js';
import { EXTRA_PUBLIC_SEARCHES } from './researchSearchProvider.js';
import { answerVideos } from './answerVideos.js';
import { itemPrefetch } from './itemPrefetch.js';
import { beforeBlocks } from './work/run.js';
import { WORK_DATA_RULE, WORK_RULE } from './work/tools.js';
import { SKILL_WORK_RULE } from './chatSkills.js';
import { chatEffort, THINK_WORK_RULE } from './chatEffort.js';
import { cutPartial, gatePartial, observePartial, partialReporter, showDraft } from './progressChannel.js';
import { ownPace, pacedRace } from '../workers/stallRace.js';
import { OWN_PAGE_SEARCHES, confirmNamedPages, isSiteQuery, itemSearchQueries, ownPageAddresses, addItemLinks, linkNamedItems, namesAskingSite, namesNeedingOwnSite, type LinkPage } from './itemLinks.js';
import { addPagePrices } from './pageOffers.js';
import { realPhotos } from './photoCheck.js';
import { addCardPagePhotos } from './cardPagePhotos.js';
import { readPageNotes, sharedPageRead } from './pageText.js';
import { missingFrom } from './researchGaps.js';
import { assessPresentationCoverage, createPresentationProjection, nativePresentedAnswerMaxTokens, FALLBACK_ANSWER_OUTPUT_TOKENS, NATIVE_WORKSPACE_REASONING_RESERVE_TOKENS, presentationRequestInstructions, presentationResponseFormat, presentedAnswerMaxTokens, WORKSPACE_ANSWER_MAX_OUTPUT_TOKENS, type PresentationResponseFormat } from './responsePresentation.js';
import { formatsAskedFor, prepareAnswerCoverage } from './answerCoverage.js';
import { OPEN_DATA_RULE } from './openData.js';
import { BUILDER_SKILLS, answerSkillGuidance } from './builderSkills.js';
import { repoAnswerNotes } from './repoCapabilities.js';
import {
  buildVisionUserContent,
  chatCompletion,
  chatCompletionStream,
  completionResponseMode,
  estimateMessageTokens,
  type ChatMessage,
  type ChatResult,
} from './openaiCompat.js';
import { requireBuildArtifacts } from './buildOutputValidation.js';
import { selectShipBlockerMessage } from './compileBlockerMessage.js';
import { describeVercelDeployFailure, isVercelAuthFailure } from '../lib/vercelAuthError.js';
import {
  classifyValidation,
  describeUnverifiedShip,
  qaWasUnavailable,
} from './validationVerdict.js';
import {
  classifyBuilderFailure,
  DEFAULT_BUILDER_BUDGET,
  isRetryableBuilderFailure,
  runBuilderAttempt,
  type BuilderAttemptBudget,
  type BuilderAttemptFailure,
  type BuilderAttemptRecord,
} from './builderAttempt.js';
import {
  BUILDER_SYSTEM,
  chatPresentationSystem,
  DIRECT_RESEARCH_SYSTEM,
  DOC_SYSTEM,
  VISION_SYSTEM,
  incrementalUpdateContext,
  isDirectCurrentFactLookup,
  researchAnswerMaxTokens,
  researchSynthesisPrompt,
} from './prompts.js';
import {
  defaultAttachmentPrompt,
  pickAttachmentModel,
  prepareAttachments,
  searchesWithDocuments,
  readFileTexts,
  type ChatAttachment,
} from './attachments.js';
import { honestQuotes, quoteSources } from './documentText.js';
import { answerFromData, calculateFirst, DATA_RULES, dataLinks, keptDataRule, streamWithoutBlocks } from './dataFiles.js';
import {
  assertCanUseModel,
  assertHasQuota,
  getUsage,
  usageToTokenUsage,
  type UsageSnapshot,
} from './quota.js';
import type { ResearchBundle } from './research.js';
import { isBuildPrompt, routePrompt, routeReadOnlyConversation, type RouteDecision } from './router.js';
import {
  extractProjectFiles,
  extractSiteFiles,
  siteLooksComplete,
} from './siteBuilder.js';
import {
  applyDeletes,
  applyPatches,
  buildFileTrail,
  extractDeletePaths,
  extractSearchReplacePatches,
  type ProjectFile,
} from './patches.js';
import { reviewBuildOutput } from './qa.js';
import { retryProviderRefusal } from './providerRefusalRetry.js';
import { buildEffort } from './buildEffort.js';
import { effortForRequest } from './reasoningPolicy.js';
import { PREVIEW_READY, wantsPublishing } from './deliveryChoice.js';
import { awaitingPublication } from './awaitingPublication.js';
import {
  completeRun,
  createRunDurable,
  adoptQueuedRunDurable,
  captureAdmittedRunAttempt,
  failRun,
  resumeRunDurable,
} from './runStore.js';
import { authorizeLegacyBuild } from './legacyBuilderAdapter.js';
import { startupProgress } from './startupProgress.js';
import {
  blueprintBriefForBuilder,
  describeBlueprintGaps,
  detectProductBlueprint,
  missingBlueprintSections,
} from '../synthesis/productBlueprints.js';
import {
  BuildStreamNarrator,
  narrationLine,
  type NarrationEvent,
} from './buildStreamNarrator.js';
import { heartbeatMessage, withProgressHeartbeat } from './progressHeartbeat.js';
import {
  fetchRepositoryTextFilesFromGitHub,
  landingFilesFromOutput,
  pushBuildToGitHub,
  describeGitHubWriteFailure,
  deployToAllPlatforms,
  isGitHubConnected,
  getGithubDefaultRepo,
  inspectConnectedRepositoryState,
  hasManagedVercelDeployment,
} from '../services/integrations/githubDeploy.js';
import { getVercelToken } from '../services/integrations/vercelAuth.js';
import {
  getUserSupabaseStatus,
  buildProviderEnvFiles,
  getUserProviderKey,
} from '../services/integrations/userProviderKeys.js';
import {
  applyDeterministicStaticUpdate,
  buildScaffoldForPrompt,
  detectScaffoldKind,
  isSimpleStaticBuildPrompt,
  mergeScaffoldWithGenerated,
} from '../services/projectScaffold.js';
import {
  describeShadowObservation,
  observeUniversalShadow,
} from '../synthesis/universalShadow.js';
import { refusingCommit, tryUniversalBuild } from '../synthesis/universalEntrypoint.js';
import {
  deriveProjectRunState,
  projectRunTransportSucceeded,
} from '../synthesis/projectRunState.js';

import {
  createSoftwareProject,
} from '../synthesis/softwareProject.js';
import {
  persistWorkerSoftwareProjectRevision,
  SupabaseProjectRuntimeStore,
} from '../synthesis/projectRuntime/store.js';
import {
  deliveryStateForProject,
} from '../synthesis/delivery/projectDelivery.js';
import {
  startOrRefreshLivePreview,
} from '../synthesis/livePreview/coordinator.js';
import type { UniversalOutputEnvelope } from './universal/outputEnvelope.js';
import { projectContextKey, requireResumeProjectContext } from './universal/projectContext.js';
import { routeProject } from '../config/universalAgentFlags.js';
import { goalContractSchema, type GoalContract } from './universal/goalContract.js';
import { currentPublicProductTruth } from './universal/productTruth.js';
import { RuntimeFailure } from './universal/runtimeFailure.js';
import { resolveStructuredGoalContract } from './universal/semanticRequestPlanner.js';
import { withoutCredentialLines } from './safeContext.js';
import { scriptRule, todayRule } from './answerMoment.js';
import { STANDING_LOOK_RULE, keepStandingLook, readStandingLook, savedLookRule, takeStandingLook } from './standingLook.js';
import { atomicGitHubCommit, type UniversalCommitRecord } from '../synthesis/universalCommit.js';
import type { BuilderPipelineBinding } from '../builder/pipelineBinding.js';
import { getGitHubToken } from '../services/integrations/githubAuth.js';
import {
  detectScaffoldFeatures,
  isNonWebFrameworkScaffold,
  type ScaffoldKind,
} from '../services/scaffolds/detectScaffold.js';
import {
  shipChromeExtensionZip,
  shipElectronPortableZip,
  triggerElectronDesktopRelease,
  waitForDesktopReleaseZip,
} from '../services/publish/nonWebShip.js';
import {
  ensureExpoProjectLinked,
  patchExpoProjectIdInFiles,
  triggerEasPublish,
} from '../services/publish/easPublish.js';
import { publishChromeExtensionToStore } from '../services/publish/chromeWebStore.js';
import { syncElectronSigningSecretsToGitHub } from '../services/publish/electronSecrets.js';
import { ensureScaffoldIntegrity } from '../services/scaffolds/scaffoldIntegrity.js';
import { guessDeletePaths, selectFilesForUpdate } from './fileSelector.js';
import {
  getProjectMemory,
  getProjectMemoryAsync,
  setProjectMemory,
  setProjectMemoryDurable,
  shouldGenerateAiSummary,
} from './projectMemory.js';
import { summarizeRepoForUpdates } from './repoSummarize.js';
import { scanProjectFiles, redactCriticalSecrets } from './securityScan.js';
import { inspectBuild } from './buildInspection.js';
import {
  pruneUnusedEmptyAssets,
  repairReferencedEmptyClassicAssets,
  staticValidateProject,
} from './staticValidate.js';
import {
  compileValidateProject,
  productionValidationAllowsDeployment,
  validationFailureNeedsCodeRepair,
} from './compileValidate.js';
import { formatArchitectForBuilder, runArchitectPlan } from './architect.js';
import {
  loadSessionHistory,
  mergeHistories,
  saveSessionHistory,
} from './sessionMemory.js';
import { RunTrace } from './runTrace.js';
import { condenseHistory } from './chatCompaction.js';
import { verifyShippedProduct } from '../lib/shipVerify.js';
import type { VercelEnvSyncResult } from '../lib/vercelEnv.js';
import { computeShipOutcome } from './shipOutcome.js';
import { planGitHubShipping } from './githubShippingPlan.js';
import {
  createEvidence,
  redactSecrets,
  type OperationEvidence,
} from '../lib/truthfulExecution.js';
import {
  fallbackOrderForModel,
  createIntelligentRoutePlan,
  selectRepairModel as legacySelectRepairModel,
} from './intelligentRouter.js';
import { normalizeProviderError, recordModelValidation,isModelSecurityDenial,isTerminalModelFailure } from './providerRuntime.js';
import { classifyFailure } from '../lib/recoveryPlanner.js';
import { explicitlyDisablesResearch } from '../lib/taskClassifier.js';
import { loadRoutingOutcomes, recordRoutingOutcome } from './routingOutcomes.js';
import { loadBuildOutcomeRoutingMemory } from './buildOutcomeRoutingMemory.js';
import { loadBuildImprovementMemory } from './buildImprovementMemory.js';
import { loadBuildStrategyMemory } from './buildStrategyMemory.js';
import { getRuntimeModelRegistry } from './modelCapabilityRegistry.js';
import { prepareFocusedContext } from './contextPreparation.js';
import {
  ExecutionScheduler,
  InMemoryExecutionStateStore,
  SupabaseExecutionStateStore,
  type ExecutionStateStore,
  executableTasksFromRoutePlan,
  transitionTask,
} from './executionRuntime.js';
import {
  appendMissingExecutionTasks,
  recoverCanonicalExecutionStateForResume,
} from '../synthesis/reliability/canonicalResume.js';
import { describeVerificationState } from './verificationLifecycle.js';
import { engineeringTaskHandlers } from './engineeringTasks.js';
import {
  runUniversalSynthesisFoundation,
  synthesisArtifactsFromCanonicalState,
} from '../synthesis/foundation.js';
import type {
  SoftwareRunEvent,
} from './softwareAgent/runEvents.js';

import {
  softwareRunEventToProgress,
} from './softwareAgent/swarmRunSoftwareEventSink.js';

export interface PipelineProgress {
    /**
   * Software builder implementation identity.
   */
  builderVersion?: 'agent-v2';

  /**
   * Explicit marker for Agent V2 execution events.
   */
  softwareAgentV2?: boolean;

  /**
   * Native public Agent V2 execution evidence.
   */
  softwareEvent?: SoftwareRunEvent;
  agent?: string;
  status?: string;
  message?: string;
  swarmStatusLabel?: string;
  swarmActivity?: string;
  swarmTodos?: Array<{ id: string; label: string; status: 'done' | 'active' | 'pending' | 'skipped' }>;
  keepalive?: boolean;
  /** Drives Workspace role chips — must advance with real agents. */
  negotiationPhase?: number;
  userFacingPhase?: number;
  /** Open GitHub connect gate early (before long build finishes). */
  needsGitHub?: boolean;
  /** Open Vercel connect gate early. */
  needsVercel?: boolean;
  /** Update mode needs sticky/selected repo. */
  needsRepoPick?: boolean;
  /** True when this run took the universal engineering path rather than the legacy one. */
  universalPath?: boolean;
  /** True when the universal planner ran for comparison only and wrote nothing. */
  universalShadow?: boolean;
  /** `routeProject`'s stated reason for the path this run took. */
  universalReason?: string;
  /** True when the project id came from the client rather than repository resolution. */
  projectIdFromClient?: boolean;
  /**
   * Whether a project id reached the pipeline at all.
   *
   * Separate from the reason because it is the first thing to check when an allowlist
   * does not match: an id that never arrived and an id that is not allowlisted produce
   * the same legacy build, and only this distinguishes them.
   */
  projectIdPresent?: boolean;
  /** Non-secret provenance for repository hydration, persisted for recovery evidence. */
  repositoryTarget?: string | null;
  repositorySource?:
    | 'github-empty'
    | 'github-cache'
    | 'github-api'
    | 'local-memory'
    | 'local-browser'
    | 'none';
}

/** Map pipeline agents → Workspace collaboration chip phases (0–8). */
function negotiationPhaseForAgent(agent?: string): number | undefined {
  if (!agent) return undefined;
  switch (agent) {
    case 'router':
      return 0;
    case 'research':
    case 'analyst':
      return 1;
    case 'converter':
    case 'vision':
      return 2;
    case 'architect':
      return 3;
    case 'builder':
      return 4;
    case 'reviewer':
      return 5;
    case 'qa':
    case 'compiler':
      return 6;
    case 'security':
      return 7;
    case 'deploy':
      return 8;
    default:
      return undefined;
  }
}

export type ProgressFn = (event: PipelineProgress) => void;
export type DeltaFn = (delta: string) => void;

export interface BuildClientMeta {
  
  assistantMessageId?: string;
  userMessageId?: string;
  userPrompt?: string;
  buildContinuation?: boolean;
  buildOriginalPrompt?: string;
  buildUpdate?: boolean;
    /**
   * Explicit UI-authorized continuation of the SAME interrupted run.
   *
   * This does not come from semantic model output.
   */
  resumeRun?: boolean;
  githubTargetRepo?: string;
  githubTargetBranch?: string;
  projectRoot?: string;
  semanticGoalContract?: GoalContract;
  /**
   * Visibility for a repository this build creates. Only ever the two literal values the
   * user can pick between. Absent means private — see `parseClientMeta`.
   */
  githubVisibility?: 'private' | 'public';
  /** User-selected Vercel project from Integrations → Change project */
  preferredVercelProject?: string;
  /** Scope that owns the selected Vercel project; absent means personal account. */
  preferredVercelTeamId?: string;
  priorSite?: {
    html: string;
    css?: string;
    js?: string;
    projectName?: string;
  };
}

export interface ChatPipelineResult {
  completion?: ReturnType<typeof publicCompletionState>;
  responseSource?: { format: 'xroga-response-json-v1'; text: string; contract?: ReturnType<typeof prepareAnswerCoverage>; downloadFormat?: never }
    | { format: typeof NATIVE_UI_FORMAT; text: string; contract?: never; downloadFormat?: NativeDocumentFormat };
  response: string;
  intent: string;
  usage: ReturnType<typeof usageToTokenUsage>;
  webSources?: ResearchBundle['sources'];
  publicWebRetrieved?: true;
  /** Picture addresses the server placed in this answer. The browser loads no others. */
  pictureUrls?: string[];
  modelId: ModelId;
  route: RouteDecision;
}

/** Said to the model when a requested web search returned nothing usable this turn. */
export const NO_LIVE_SOURCES_NOTE = 'Note from Xroga, not from the person: the live web search for this request returned nothing usable just now. Still answer the request fully and helpfully from what you know. Say in one short line that you could not check current sources this time, and for anything that changes over time (prices, rates, scores, news, availability) give what you know with when it was last true instead of a figure stated as current. Never invent sources, links or current figures.';

export function shouldStopForMissingResearch(
  route: RouteDecision,
  providerFailed: boolean,
  sourceCount: number,
): boolean {
  return (route.kind === 'research' || route.useResearch) && (providerFailed || sourceCount === 0);
}

export interface BuildPipelineResult {
  runId: string;
  success: boolean;
  featureCategory: string;
  output: Record<string, unknown>;
  tokenUsage: ReturnType<typeof usageToTokenUsage>;
  followUps?: string[];
  route: RouteDecision;
}

const BUILDER_FALLBACKS: ModelId[] = [
  'deepseek_v4_1_flash_1017',
];

/**
 * A short display name for the product, taken from what the user actually asked for.
 *
 * The terminal wraps a prompt in conversation memory before sending it:
 *
 *   [Previous conversation for context — refer when user asks about earlier messages]
 *   …
 *   [Current message]
 *   build a landing page of dental clinic
 *
 * This function used to receive that whole block, take its first four words, and name
 * the project `[Previous Conversation For Context`. Two production runs shipped under
 * that name — it appeared as the project title in the terminal and in the build report.
 *
 * Callers now pass `userFacingPrompt`, and the context block is stripped here as well,
 * because any caller that omits `clientMeta.userPrompt` would reintroduce the same bug.
 */
export function projectNameFromPrompt(prompt: string): string {
  const currentMessage = prompt.split(/\[Current message\]\s*/i).pop() ?? prompt;
  const cleaned = currentMessage
    .replace(/^\s*\[[^\]]*\]\s*/g, '')
    // `(a|an|the)?` without a boundary matched the "a" inside "an", so
    // "create an invoicing app" was named "N Invoicing App".
    .replace(/^(build|create|make|generate|scaffold|develop)\s+(me\s+)?(?:(?:a|an|the)\b\s*)?/i, '')
    .replace(/[.!?]+$/g, '')
    .trim();
  const words = cleaned.split(/\s+/).filter(Boolean).slice(0, 4);
  if (!words.length) return 'Xroga Build';
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ').slice(0, 48);
}

function parseClientMeta(raw: unknown): BuildClientMeta | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const m = raw as Record<string, unknown>;
  const prior =
    m.priorSite && typeof m.priorSite === 'object'
      ? (m.priorSite as Record<string, unknown>)
      : null;
  const semanticGoal = goalContractSchema.safeParse(m.semanticGoalContract);
  return {
    assistantMessageId: typeof m.assistantMessageId === 'string' ? m.assistantMessageId : undefined,
    userMessageId: typeof m.userMessageId === 'string' ? m.userMessageId : undefined,
    userPrompt: typeof m.userPrompt === 'string' ? m.userPrompt : undefined,
    buildContinuation: m.buildContinuation === true,
    buildOriginalPrompt:
      typeof m.buildOriginalPrompt === 'string' ? m.buildOriginalPrompt : undefined,
    buildUpdate: m.buildUpdate === true,
    resumeRun:
  m.resumeRun ===
  true,
    githubTargetRepo:
      typeof m.githubTargetRepo === 'string' && m.githubTargetRepo.includes('/')
        ? m.githubTargetRepo
        : undefined,
    githubTargetBranch:
      typeof m.githubTargetBranch === 'string' ? m.githubTargetBranch : undefined,
    projectRoot:
      typeof m.projectRoot === 'string' && m.projectRoot.startsWith('/')
        ? m.projectRoot
        : m.resumeRun === true ? undefined : '/',
    semanticGoalContract: semanticGoal.success ? semanticGoal.data : undefined,
    // Only the exact string "public" grants publication. Anything else — absent, null,
    // "PUBLIC", a truthy object, a client that never learned about this field — is
    // private. The failure mode of guessing wrong here is a permanently public
    // repository of someone else's code, so it fails closed by construction.
    githubVisibility: m.githubVisibility === 'public' ? 'public' : 'private',
    preferredVercelProject:
      typeof m.preferredVercelProject === 'string' && m.preferredVercelProject.trim().length >= 2
        ? m.preferredVercelProject.trim().slice(0, 64)
        : undefined,
    preferredVercelTeamId:
      typeof m.preferredVercelTeamId === 'string' && /^team_[A-Za-z0-9]+$/.test(m.preferredVercelTeamId)
        ? m.preferredVercelTeamId
        : undefined,
    priorSite:
      prior && typeof prior.html === 'string' && prior.html.trim().length > 40
        ? {
            html: prior.html.slice(0, 80_000),
            css: typeof prior.css === 'string' ? prior.css.slice(0, 40_000) : undefined,
            js: typeof prior.js === 'string' ? prior.js.slice(0, 40_000) : undefined,
            projectName:
              typeof prior.projectName === 'string' ? prior.projectName.slice(0, 120) : undefined,
          }
        : undefined,
  };
}

function changesFromTrail(
  trail: Array<{ path: string; added: number; removed: number }>,
  userPrompt: string,
): string[] {
  const bullets = trail.slice(0, 8).map((f) => {
    if (!f.added && !f.removed) return `Touched ${f.path}`;
    return `Updated ${f.path} (+${f.added} / −${f.removed})`;
  });
  return bullets.length ? bullets : [`Applied update: ${userPrompt.slice(0, 120)}`];
}

function filesToSite(files: ProjectFile[]): { html: string; css: string; js: string } {
  return {
    html: files.find((f) => f.path === 'index.html' || f.path.endsWith('/index.html'))?.content ?? '',
    css: files.find((f) => f.path === 'styles.css' || f.path.endsWith('.css'))?.content ?? '',
    js: files.find((f) => f.path === 'script.js' || (f.path.endsWith('.js') && !f.path.endsWith('.json')))
      ?.content ?? '',
  };
}

function mergeFileMaps(base: ProjectFile[], overlay: ProjectFile[]): ProjectFile[] {
  const map = new Map(base.map((f) => [f.path, f.content]));
  for (const f of overlay) map.set(f.path, f.content);
  return [...map.entries()].map(([path, content]) => ({ path, content }));
}

/** A cached tree is authoritative only when GitHub says it represents this exact head. */
export function projectMemoryMatchesRemoteHead(
  memoryCommitSha: string | undefined,
  remoteHeadSha: string | undefined,
): boolean {
  return Boolean(
    memoryCommitSha &&
      remoteHeadSha &&
      memoryCommitSha.toLowerCase() === remoteHeadSha.toLowerCase(),
  );
}

/**
 * A matching commit SHA is not enough to reuse an old repository snapshot.
 *
 * Earlier hydrators intentionally cached only common web paths. After the universal
 * reader shipped, those records could still match the remote HEAD while omitting arbitrary
 * source files. Comparing path inventories upgrades those caches without relying on a
 * repository name, language, framework, or filename allow-list.
 */
export function projectMemoryContainsRemoteTree(
  memoryPaths: readonly string[] | undefined,
  remoteSourcePaths: readonly string[] | undefined,
): boolean {
  if (!memoryPaths?.length || !remoteSourcePaths?.length || memoryPaths.length !== remoteSourcePaths.length) return false;
  const cached = new Set(memoryPaths);
  return remoteSourcePaths.every((path) => cached.has(path));
}

/**
 * Marks a repository diagnosis that was produced by our GitHub adapter rather than
 * copied from an upstream response body. These messages are deliberately bounded and
 * safe to show to the user so they can distinguish authorization, branch, and provider
 * failures instead of receiving an unactionable "unknown provider failure".
 */
export class SafeRepositoryReadError extends Error {
  constructor(message: string) {
    super(redactSecrets(message).slice(0, 180));
    this.name = 'SafeRepositoryReadError';
  }
}

export function describeRepositoryReadFailure(error: unknown): string {
  if (error instanceof SafeRepositoryReadError) return error.message;
  return normalizeProviderError(error).safeMessage;
}

export async function hydratePriorFiles(
  userId: string,
  meta: BuildClientMeta|undefined,
  scope:TenantModelScope,
): Promise<{
  files: ProjectFile[];
  projectName?: string;
  fromMemory: boolean;
  aiSummary?: string;
  source:
    | 'github-empty'
    | 'github-cache'
    | 'github-api'
    | 'local-memory'
    | 'local-browser'
    | 'none';
}> {
  requireResourceOwner(scope.context,userId);
  const branch = meta?.githubTargetBranch || 'main';
  const repo = meta?.githubTargetRepo ?? null;
  await requireModelProjectBinding({...scope,repository:repo});
  const memoryRepo=modelContextNamespace(scope.projectId,repo);

  // A selected GitHub repository is the authority for its own source tree. Project
  // memory can contain a validated snapshot from a run that stopped before push;
  // treating that snapshot as committed source made a genuinely empty repository
  // appear to contain six files on the next terminal. Always reconcile the remote
  // first. A read failure stops the build instead of turning an unknown repository
  // into an empty one and risking a destructive "new" build.
  const mem = await getProjectMemoryAsync(userId, memoryRepo, branch);
  if (repo?.includes('/')) {
    try {
      const remote = await inspectConnectedRepositoryState(userId, repo, branch, scope.context);
      if (remote.status === 'empty') {
        return { files: [], fromMemory: false, source: 'github-empty' };
      }
      if (remote.status === 'unavailable') {
        throw new SafeRepositoryReadError(remote.reason);
      }
      if (
        mem?.files?.length &&
        projectMemoryMatchesRemoteHead(mem.commitSha, remote.headSha) &&
        projectMemoryContainsRemoteTree(mem.paths, remote.sourcePaths)
      ) {
        return {
          files: mem.files,
          projectName: mem.projectName || meta?.priorSite?.projectName,
          fromMemory: true,
          aiSummary: mem.aiSummary,
          source: 'github-cache',
        };
      }
      const files = await fetchRepositoryTextFilesFromGitHub(userId, repo, branch, scope.context);
      setProjectMemory({
        userId,
        repo:memoryRepo,
        branch,
        projectName: mem?.projectName || meta?.priorSite?.projectName,
        files,
        commitSha: remote.headSha,
        aiSummary: mem?.aiSummary,
        aiSummaryModel: mem?.aiSummaryModel,
      });
      return {
        files,
        projectName: mem?.projectName || meta?.priorSite?.projectName,
        fromMemory: false,
        aiSummary: mem?.aiSummary,
        source: 'github-api',
      };
    } catch (err) {
      if(isTerminalModelFailure(err))throw err;
      const safe = describeRepositoryReadFailure(err);
      throw new Error(`Could not read the selected GitHub repository: ${safe}`);
    }
  }

  // Local-only products may use their durable snapshot because there is no remote
  // source of truth to reconcile. A new request with no selected project must not:
  // every such build shares one snapshot, so it would start from someone's earlier site.
  if (mem?.files?.length && (scope.projectId || meta?.buildUpdate || meta?.resumeRun)) {
    return {
      files: mem.files,
      projectName: mem.projectName || meta?.priorSite?.projectName,
      fromMemory: true,
      aiSummary: mem.aiSummary,
      source: 'local-memory',
    };
  }

  // Client priorSite is valid only for a local product. A selected repository must
  // never be shadowed by browser state.
  if(scope.projectId&&(meta?.buildUpdate||meta?.resumeRun)&&!meta?.priorSite?.html?.trim()){
    throw new SafeRepositoryReadError('Saved local context has no verified project binding. Reload the selected project before building.');
  }
  if (meta?.priorSite?.html?.trim()) {
    const files = landingFilesFromOutput(
      meta.priorSite.html,
      meta.priorSite.css ?? '',
      meta.priorSite.js ?? '',
    );
    setProjectMemory({
      userId,
      repo:memoryRepo,
      branch,
      projectName: meta.priorSite.projectName,
      files,
    });
    return {
      files,
      projectName: meta.priorSite.projectName,
      fromMemory: false,
      aiSummary: undefined,
      source: 'local-browser',
    };
  }

  return { files: [], fromMemory: false, source: 'none' };
}

/** How long a Normal Chat answer may stay completely silent before it is treated as a stalled provider (the same
 * backstop that guards a stream that has already started). It is not a first-word deadline. */
const NORMAL_CHAT_SILENCE_MS = DEFAULT_BUILDER_BUDGET.stallMs;

/** When a chat answer without its first word is joined by a second identical request: at the pace the provider really has now. */
const chatPace = ownPace();

/** How long a streamed answer may stay silent before an identical second request is sent: what a request of this size
 * ordinarily needs to start writing (about 4 s, plus about 1 s for every 10,000 tokens read), with room to spare. */
export function answerHedgeAfterMs(inputTokens: number): number {
  return 6_000 + Math.ceil(Math.max(0, inputTokens) / 10_000) * 1_000;
}

export async function callBuilderStream(
  preferred: ModelId,
  messages: ChatMessage[],
  opts: {
    maxTokens?: number;
    temperature?: number;
    reasoningMode?: import('./openaiCompat.js').ReasoningMode;
    responseFormat?: PresentationResponseFormat;
    onDelta?: DeltaFn;
    userId?: string;
    tenantContext?: TenantContext;
    databaseProjectId?: string;
    modelRunAttempt?:AdmittedRunAttempt;
    modelRepository?:string|null;
    modelConnectedAccountId?:string;
    modelMaximumCostMicroUsd?:number;
    conservativeInputReservation?:true;
    modelRevalidateBeforeDispatch?:()=>Promise<void>;
    /** This request's own quota check, when it is already under way; otherwise the quota is read here. */
    quotaCheck?: Promise<unknown>;
    signal?: AbortSignal;
    onModelFallback?: (from: ModelId, to: ModelId) => void;
    credentialOverrides?: Partial<Record<ModelId, string>>;
    validateResponse?: (result: Awaited<ReturnType<typeof chatCompletionStream>>) => void;
    budget?: Partial<BuilderAttemptBudget>;
    /** Bound the provider fan-out for low-cost flows such as a simple static site. */
    maxAttempts?: number;
    onAttemptFailure?: (record: BuilderAttemptRecord) => void;
    /**
     * Called periodically while an attempt is still waiting on the provider. Purely
     * observational — see `progressHeartbeat`. Without it the terminal shows nothing
     * for the full first-token deadline, which is 60 seconds per model in the
     * fallback order.
     */
    onWaiting?: (info: { elapsedMs: number; model: ModelId }) => void;
    /**
     * Fired for every token as it arrives, regardless of `validateResponse`.
     *
     * `onDelta` is withheld until the response passes validation, because unvalidated
     * text must never reach the user as if it were real output. That is right, and it
     * is also why the four minutes in which a project is written showed nothing at
     * all. This hook exists to narrate the stream's *structure* — which file is being
     * written, how large it has grown — without releasing its contents.
     */
    onStreamDelta?: (delta: string) => void;
    /** Display only: each provider piece as it arrives (see chatCompletion). */
    onProviderDelta?: (delta: string) => void;
    /** The provider now and then holds one request while an identical one answers at once: when nothing has been
     * written after this long, an identical second request is sent and whichever writes first is used (firstWordRace). */
    pace?: ReturnType<typeof ownPace>;
  },
): Promise<Awaited<ReturnType<typeof chatCompletionStream>>> {
  const context=requireTenantContext(opts.tenantContext);requireResourceOwner(context,opts.userId);
  messages=structuredClone(messages);
  opts={...opts,credentialOverrides:opts.credentialOverrides?{...opts.credentialOverrides}:undefined,
    ...(opts.responseFormat ? { responseFormat: structuredClone(opts.responseFormat) } : {})};
  // An approved price was agreed for the ordinary size, so it is never widened here.
  let outputLimit = opts.modelMaximumCostMicroUsd !== undefined && opts.maxTokens
    ? Math.min(opts.maxTokens, FALLBACK_ANSWER_OUTPUT_TOKENS) : opts.maxTokens;
  const healthAwareOrder = fallbackOrderForModel(preferred);
  const candidates = healthAwareOrder.length
    ? healthAwareOrder
    : [preferred, ...BUILDER_FALLBACKS.filter((m) => m !== preferred)];
  const maxAttempts = Math.max(1, opts.maxAttempts ?? candidates.length);
  const order = [...new Set(candidates)].slice(0, Math.min(1, maxAttempts));
  let lastErr: Error | null = null;
  for (const modelId of order) {
    const attemptStartedAt = Date.now();
    try {
      if (opts.signal?.aborted) {
        const err = new Error('Build cancelled') as Error & { code?: string };
        err.code = 'BUILD_CANCELLED';
        throw err;
      }
      if (opts.userId) {
        await (opts.quotaCheck ?? assertCanUseModel(opts.userId, modelId));
      }
      if (modelId !== preferred) {
        console.warn(`[pipeline] Falling back from ${preferred} → ${modelId}`);
        opts.onModelFallback?.(preferred, modelId);
      }
      const provider = MODELS[modelId].provider;
      // One of two raced requests: its pieces reach the reader only while it is the one being shown.
      type Lane = { signal: AbortSignal; claim: () => boolean };
      const makeExecute = (lane?: Lane) => async (dispatch:BoundModelDispatch) => {
        // Streaming attempts have a silence deadline. Buffered, receipt-verified
        // responses have no observable activity until completion, so only their
        // total generation deadline applies. Cancellation and output bounds remain.
        const attempt = await runBuilderAttempt(
          async ({ signal, onActivity }) => {
            const shown = () => !lane || lane.claim();
            const completion = await gatePartial(shown, () => chatCompletionStream(modelId, dispatch.payload.messages as ChatMessage[], {
              maxTokens: outputLimit,
              temperature: opts.temperature,
              reasoningMode: opts.reasoningMode,
              responseFormat: opts.responseFormat,
              onProviderDelta: lane ? (delta) => { if (shown()) opts.onProviderDelta?.(delta); } : opts.onProviderDelta,
              onDelta: (delta) => {
                if (!shown()) return;
                opts.onStreamDelta?.(delta);
                opts.onDelta?.(delta);
              },
              onActivity,
              signal: lane ? AbortSignal.any([signal, lane.signal]) : signal,
              credentialOverride: dispatch.credentialOverride,
              beforeDispatch:dispatch.beforeDispatch,
            }));
            return completion;
          },
          { budget: opts.budget, signal: opts.signal, responseMode: completionResponseMode(modelId) },
        );
        return attempt.value;
      };
      const reserveAndRun = (lane?: Lane) =>
        withTenantModelReservation({scope:{context,userId:context.userId,projectId:opts.databaseProjectId,runAttempt:opts.modelRunAttempt,repository:opts.modelRepository,
              connectedAccountId:opts.modelConnectedAccountId??(opts.credentialOverrides?(opts.credentialOverrides[modelId]?`apikey_${provider}`:'platform'):undefined),maximumCostMicroUsd:opts.modelMaximumCostMicroUsd,revalidateBeforeDispatch:opts.modelRevalidateBeforeDispatch},
              modelId,payload:{messages,...(opts.responseFormat?{responseFormat:process.env.ZURELAY_JSON_SCHEMA_VERIFIED==='1'?opts.responseFormat:{type:'json_object'}}:{})},estimatedInputTokens:opts.conservativeInputReservation||opts.modelMaximumCostMicroUsd!==undefined
                ?Buffer.byteLength(JSON.stringify({messages,responseFormat:opts.responseFormat}),'utf8'):estimateMessageTokens(messages)
                + (opts.responseFormat ? estimateMessageTokens([{ role: 'system', content: JSON.stringify(opts.responseFormat) }]) : 0),
              maximumOutputTokens:outputLimit??8192,...(lane?{raced:lane.signal}:{}),execute:makeExecute(lane),validateResponse:opts.validateResponse});
      // A balance too small to hold the model's whole limit, or a provider that refuses it, still gets
      // an answer: nothing was generated or charged, so it is asked again at the ordinary size.
      const runOnce = (lane?: Lane) => reserveAndRun(lane).catch(error => {
        const refused = (error as { code?: string })?.code === 'PAID_PROVIDER_CAPACITY_UNAVAILABLE' || (error as { status?: number })?.status === 400;
        if (!refused || (outputLimit ?? 0) <= FALLBACK_ANSWER_OUTPUT_TOKENS || opts.signal?.aborted) throw error;
        outputLimit = FALLBACK_ANSWER_OUTPUT_TOKENS;
        return reserveAndRun(lane);
      });
      // Each raced request is its own admitted, reserved call; the one cancelled is given back.
      const runAttempt = () => opts.pace
        ? pacedRace((_index, signal, claim) => runOnce({ signal, claim }), opts.signal, opts.pace, isTerminalModelFailure)
        : runOnce();
      return opts.onWaiting
        ? await withProgressHeartbeat(
            {
              everyMs: 12_000,
              emit: (elapsedMs) => opts.onWaiting?.({ elapsedMs, model: modelId }),
            },
            () => retryProviderRefusal(runAttempt, { signal: opts.signal }),
          )
        : await retryProviderRefusal(runAttempt, { signal: opts.signal });
    } catch (err) {
      lastErr = err as Error;
      const code = (lastErr as Error & { code?: string }).code;
      if(isTerminalModelFailure(lastErr))throw lastErr;
      const failure = classifyBuilderFailure(lastErr);
      opts.onAttemptFailure?.({
        // §30/§31: this field reached the client. Which model failed is recorded in the
        // run trace for operators; the public field carries the one public identity.
        model: BLACK_HOLE_PUBLIC_NAME,
        failure,
        startedAt: attemptStartedAt,
        firstTokenAt: null,
        endedAt: Date.now(),
        outputChars: 0,
      });
      if (code === 'OUT_OF_TOKENS' || code === 'PAID_PROVIDER_CAPACITY_UNAVAILABLE') throw lastErr;
      // Cancellation and permanent auth failures must not walk the fallback order:
      // the first ignores the user, the second burns every route on a bad key.
      if (!isRetryableBuilderFailure(failure)) throw lastErr;
      const normalized = normalizeProviderError(lastErr);
      console.warn(`[pipeline] ${modelId} stream failed (${failure}):`, normalized.safeMessage);
    }
  }
  throw lastErr ?? new Error('All AI models failed');
}

type ResearchTodoState = 'omit' | 'pending' | 'active' | 'done' | 'skipped';

type BuildTodoStatus = 'done' | 'active' | 'pending' | 'skipped';

/**
 * Build pipeline todos. Research is never auto-checked when it was skipped or never run.
 * researchState:
 *   omit    — not requested (step removed from list)
 *   skipped — ran, no live sources (honest skipped status, not a green check)
 *   done    — real sources returned
 */
function todosForBuild(
  step:
    | 'route'
    | 'research'
    | 'convert'
    | 'architect'
    | 'build'
    | 'qa'
    | 'compile'
    | 'push'
    | 'deploy'
    | 'done',
  researchState: ResearchTodoState = 'omit',
  /** Request-specific wording (for example the real file list), replacing the generic label for that step. */
  labels: Partial<Record<string, string>> = {},
) {
  const all = [
    { id: 'route', label: 'Understand your request' },
    { id: 'research', label: 'Check outside facts' },
    { id: 'convert', label: 'Write the build brief' },
    { id: 'architect', label: 'Design the pages and files' },
    { id: 'build', label: 'Write the code' },
    { id: 'qa', label: 'Review the result' },
    { id: 'compile', label: 'Test that it builds' },
    { id: 'push', label: 'Save to GitHub if asked' },
    { id: 'deploy', label: 'Publish if asked' },
  ] as const;

  const steps = (
    researchState === 'omit' ? all.filter((s) => s.id !== 'research') : [...all]
  ).map((s) => ({ ...s, label: labels[s.id] ?? s.label }));

  const order = steps.map((s) => s.id);
  const idx = step === 'done' ? order.length : Math.max(0, order.indexOf(step));

  return steps.map((s, i) => {
    if (s.id === 'research') {
      if (researchState === 'skipped') {
        return {
          id: s.id,
          label: 'Research skipped — no live sources',
          status: 'skipped' as BuildTodoStatus,
        };
      }
      if (researchState === 'active') {
        return { id: s.id, label: s.label, status: 'active' as BuildTodoStatus };
      }
      if (researchState === 'done') {
        return { id: s.id, label: s.label, status: 'done' as BuildTodoStatus };
      }
      return { id: s.id, label: s.label, status: 'pending' as BuildTodoStatus };
    }

    const status: BuildTodoStatus =
      i < idx ? 'done' : i === idx ? 'active' : 'pending';
    return { id: s.id, label: s.label, status };
  });
}

/** Honest end-state: completed pipeline steps stay done; only incomplete ship steps stay pending. */
function finalizeBuildTodos(
  researchState: ResearchTodoState,
  opts: {
    githubPushConfirmed: boolean;
    deployUrl: string;
    isNonWeb: boolean;
    fullyShipped: boolean;
    vercelConnected: boolean;
  },
) {
  return todosForBuild('done', researchState).map((t) => {
    if (t.id === 'push') {
      return {
        ...t,
        status: (opts.githubPushConfirmed ? 'done' : 'pending') as 'done' | 'pending',
      };
    }
    if (t.id === 'deploy') {
      if (opts.isNonWeb) {
        return {
          ...t,
          label: 'Deploy skipped (non-web)',
          status: 'skipped' as const,
        };
      }
      if (opts.deployUrl) {
        return { ...t, status: 'done' as const };
      }
      if (!opts.vercelConnected) {
        return {
          ...t,
          label: 'Connect Vercel to deploy',
          status: 'pending' as const,
        };
      }
      return { ...t, status: 'pending' as const };
    }
    // Earlier steps already ran when we reach ship/finalize
    return { ...t, status: 'done' as const };
  });
}

/**
 * Light chat / research Q&A — Phase 1 lane (no site build).
 * Also handles image vision (Grok) and document analysis.
 */
/**
 * One call decides who does a message, and does it itself when words are the whole job: the reader sees them as they are written.
 * Otherwise its reply is one marker, and the worker it names starts at once, with no plan in between. It judges what the whole
 * message means; there is no list of words or subjects behind it.
 */
export const HAND_ON_RULE = `You are the first to read this message, and you decide who does it. Read what the whole message and conversation mean, in any language and on any subject, and ask two things: what will the person have when it is finished, and where will it be? No single word decides it: the same word (build, create, make, design, video, run) means different work in different messages. When it is finished once you have written it, answer now, in full, with no marker. When someone else has to do it, reply with exactly one marker below, written with its name as shown, and nothing else: never say that you cannot do it, and never announce it, because the marker itself starts the worker at once.
- You answer: conversation, explaining, translating, rewriting, ideas, creative writing, planning, code to read or copy, general ideas and concepts, and everything you can draw in the answer itself: calculators, converters, tables, charts and diagrams, whatever word they use for making it. A document or file to download (Word, PDF, Excel, slides, text) from what you know or were given is also yours: write its full content and Xroga attaches the file.
- [[more:search, first search | second search]] when any part of the answer is a fact about something real in the world: what it is and its story, who, where, how big, how much, which one is best, what a law, office or programme asks for, a place, person, organisation, product, business, price, rate, event, news, security notice, a map or a photo of something real. You may know the answer already; it is still this, because it is checked on the web first and shown with pictures and sources. Write one to four short searches, in the language that finds the best sources, each finding what the others will not, with the place and the month or year when they matter, and never any private detail of theirs. ${OPEN_DATA_RULE}
- [[more:report, first search | second search]] for the same, when they want a long piece whose several parts each need their own research.
- [[more:build new]] when Xroga itself has to make software that runs in this chat: an app, website, web tool, browser extension, game or script project, and a 3D model or scene, or a film, motion graphic or video made from words. Its builder makes its own animation, drawn or in 3D, with sound and camera work, and saves films as video files; it can also use real photographs and footage when those are asked for, so real animals, people or places in a film are no reason to refuse, to offer drawings instead or to ask first. [[more:build earlier 2]] only when the message points at, changes or corrects something built earlier in this conversation (the number only when numbered builds are listed); a different thing asked for is new, whatever was built or is still being built before it. A correction of what they got (not that, I mean this) asks for the same kind of thing made right. So does everything else about a build of this chat: carrying it on after it stopped or was left partly done, how to use or play it, where it is or its link, and any fault in it. A game, app, site, 3D scene or film asked for without a word about their computer, their files or a program of theirs is this, also while their computer is connected. Add every one of these that would make the result better, after a comma: ${BUILDER_SKILLS.map((skill) => skill.name).join(', ')}.
- [[more:computer]] when the work or the result belongs on their own computer: in, with or by any program installed there, with files, folders, settings or devices there, or something to be installed, opened, saved, repaired or watched there. A thing to be made in a program of theirs is this, never a build, and so is any change to something made on their computer earlier in this conversation. A connected computer is never by itself a reason for this: the message has to need something that is only there.
- [[more:browser]] when someone must go to a website and act there for them: signed in as them, filling in, ordering, posting, booking, changing something in an account or dashboard.
- [[more:app read]] when one look into one of their connected online apps (mail, calendar, drive, chat, sheets, shop, accounts and any other) answers it, and [[more:app do]] when one action in one such app finishes it, and this message alone says everything needed. [[more:apps]] when it takes more than that: several steps or apps, or details from earlier in the conversation. [[more:team]] when it needs an app together with something to build. Only when a fact from the public web has to be found first, write its search in it: [[more:apps, gold price Dubai today]]. What is inside their own apps (their invoices, events, products, contacts, issues) is never on the web and never a search: that is [[more:apps]] alone.
- [[more:repo]] when a note says that a project of theirs is open and the answer depends on what is in its files. Changing that project is [[more:build new]], and everything that is not about it is decided as if no project were open.
- [[more:schedule]] when it has to happen later, at a set time, again and again, or when something occurs, and does not need their own computer; also any message about a reminder, alert or regular task they already have, such as listing, changing or stopping it.
When your last reply was stopped and they want it to go on, go on from exactly where it ended: finish your own words from there, or name the worker that was doing it. Never start over, and never repeat what is already done.
If one message needs their computer and anything else, it is [[more:computer]]: that worker can reach all the others. If you cannot tell what they want, ask them in one short question, and give its likely answers as a code block marked choices, one per line, which become buttons.`;

export async function runChatPipeline(opts: {
  userId: string;
  tenantContext?: TenantContext;
  modelScope?:TenantModelScope;
  prompt: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  attachments?: ChatAttachment[];
  onDelta?: DeltaFn;
  goalContract?: GoalContract;
  projectEvidence?: string;
  workspaceSearch?: WorkspacePublicSearch;
  /** Unverified browser language and time zone, used only as a hint for local currency and examples. */
  reader?: unknown;
  /** The person's own saved notes, framed as data; still being read when the request starts. */
  savedNotes?: string | Promise<string>;
  /** Set on the answer started while planning runs: it may say the request needs more than words. */
  mayHandOn?: boolean;
  /** Receives the words read from the attached files, for the same reader's follow-up questions. */
  onFilesRead?: (files: Array<{ name: string; text: string; url?: string }>) => void;
  /** Private server continuation, populated only by the exact native research adapter. */
  approvedResearch?:{bundle:ResearchBundle;evidence:string};
}): Promise<ChatPipelineResult> {
  requireResourceOwner(requireTenantContext(opts.tenantContext),opts.userId);
  // What was pasted into the box is the person's own message: what it asks is decided and done, not only read.
  const paste = withPasted(opts.prompt, opts.attachments, containsCredentialSecretText);
  if (paste.pasted.length) opts = { ...opts, prompt: paste.request, attachments: paste.rest };
  // The quota, the saved notes and the saved style do not depend on each other, so they are read together: one wait
  // for the database before the model is asked, not three. The budget reservation still follows, on its own, and is
  // what decides whether anything may be spent.
  const startedAt = Date.now();
  let preflightUsage: ReturnType<typeof assertHasQuota> | undefined;
  const checkQuotaBeforePreparation = () => preflightUsage ??= assertHasQuota(opts.userId);
  checkQuotaBeforePreparation().catch(() => undefined);
  const standingLookRead = opts.workspaceSearch?.prompt && !opts.approvedResearch && process.env.NODE_ENV !== 'test'
    ? readStandingLook(opts.userId) : Promise.resolve(null);
  // Checked before anything is fetched or an approved action is prepared.
  const named = dataLinks(opts.workspaceSearch?.prompt ?? opts.prompt);
  if (opts.attachments?.length || named.length) await checkQuotaBeforePreparation();
  const held = new Set((opts.attachments ?? []).map(file => file?.url));
  const links = named.filter(link => !held.has(link.url));

  // How long each real step took, in milliseconds. Numbers only; nothing about the request.
  const timing: Record<string, number> = {};
  const prepared = await prepareAttachments([...(opts.attachments ?? []), ...links.map(({ sheet, ...link }) => ({ ...link, linked: sheet ? 'sheet' as const : 'file' as const }))], { keepData: true, question: opts.prompt });
  if (prepared.hasDocuments || paste.pasted.length) opts.onFilesRead?.([...paste.pasted, ...(prepared.hasDocuments ? readFileTexts(prepared, links) : [])]);
  try { return await answerChat(opts, prepared, checkQuotaBeforePreparation, standingLookRead, startedAt, timing); }
  finally { prepared.data?.close(); }
}

/** As many pages as photos are taken from. */
const PAGES_READ_EARLY = 14;

/** The answer itself, once the attached files are read. */
async function answerChat(
  opts: Parameters<typeof runChatPipeline>[0], prepared: Awaited<ReturnType<typeof prepareAttachments>>,
  checkQuotaBeforePreparation: () => ReturnType<typeof assertHasQuota>, standingLookRead: Promise<Awaited<ReturnType<typeof readStandingLook>>>,
  startedAt: number, timing: Record<string, number>,
): Promise<ChatPipelineResult> {
  const hasAttachments = prepared.hasImages || prepared.hasDocuments;
  const readerText = readerInstruction(opts.reader);
  const readerHint = [readerText, await opts.savedNotes, await planUsageRule(opts.userId), todayRule(), scriptRule(opts.workspaceSearch?.prompt ?? opts.prompt, opts.history), keptDataRule(opts.history), keptPaperRule(opts.history, opts.attachments), opts.workspaceSearch?.prompt ? referenceRule(opts.workspaceSearch.prompt, opts.history, opts.attachments) : '', opts.workspaceSearch?.prompt ? makeFilesRule(opts.reader, opts.attachments) : '']
    .filter(Boolean).map(rule => '\n\n' + rule).join('');
  const shapes = opts.approvedResearch ? '' : shapeGuidance(opts.workspaceSearch?.prompt ?? opts.prompt, opts.history), tests = opts.approvedResearch ? '' : experimentGuidance(opts.workspaceSearch?.prompt ?? opts.prompt), shapeRules = [shapes, tests].filter(Boolean).map(rule => '\n\n' + rule).join('');
  // Jobs a model gets wrong in its head (accounts, stock, plans, bookings, checks) are calculated when the answer asks for them.
  const work = opts.workspaceSearch?.prompt && !opts.approvedResearch
    ? { person: [opts.workspaceSearch.prompt, ...(opts.history ?? []).filter(message => message.role === 'user').map(message => message.content)].join('\n'), read: fetchPage, files: prepared.documents, signal: opts.workspaceSearch.signal } : undefined;
  const answerGoal = opts.goalContract?.semanticIntent;
  const plannedDownload = answerGoal === 'ANSWER' || answerGoal === 'INVESTIGATE'
    ? plannedNativeDocument(opts.prompt, opts.goalContract?.answerObligations) : undefined;
  const requestedDownload = opts.approvedResearch ? undefined : requestedNativeDocumentFormat(opts.prompt) ?? plannedDownload?.format;
  const downloadSource = requestedDownload === plannedDownload?.format ? plannedDownload?.source : undefined;
  const missingDownloadAttachment = Boolean(requestedDownload && (downloadSource === 'attachment' || nativeDocumentRequiresAttachment(opts.prompt)) &&
    ((!prepared.images.length && !prepared.documents.length) || !prepared.documents.every(document =>
      document.chars > 0 && document.text.trim() && !document.text.startsWith('[DOCX received'))));
  const missingDownloadHistory = Boolean(requestedDownload && (downloadSource === 'conversation' || nativeDocumentRequiresPriorAnswer(opts.prompt))
    && !opts.history?.some(message => message.content.trim()));
  const missingDownloadSource = missingDownloadAttachment || missingDownloadHistory;
  const downloadInstruction = !requestedDownload ? '' : missingDownloadHistory
    ? '\n\nThe referenced earlier content is unavailable in this conversation. Ask the user to paste it here. Do not draft a substitute or claim a file was created.'
    : nativeDocumentPrompt(requestedDownload, missingDownloadAttachment, opts.prompt);

  const searchWithFiles = searchesWithDocuments(prepared, opts.goalContract?.requiredCapabilities, requestedDownload);

  // Attachment analyze path — never force a website build
  if (hasAttachments && !searchWithFiles) {
    const prompt = defaultAttachmentPrompt(prepared, opts.prompt);
    const pick = pickAttachmentModel(prompt, prepared);
    const native = usesNativeWorkspacePresentation(pick.modelId);
    const attachmentSystem = prepared.hasImages ? VISION_SYSTEM : DOC_SYSTEM;
    const attachmentPlan = native ? prepareAnswerCoverage(opts.prompt, opts.goalContract?.presentation, opts.goalContract?.answerObligations).plan : [];
    const formats = native ? formatsAskedFor(opts.prompt, opts.goalContract) : [];
    const videoInstruction = mediaSkillFor(opts.attachments) + paperSkillFor(opts.attachments);
    const system = (native ? attachmentSystem + '\n\n' + nativeWrittenPrompt(false)
      + downloadInstruction : attachmentSystem) + videoInstruction + shapeRules + (prepared.data ? DATA_RULES : '') + (work ? '\n' + WORK_RULE + (prepared.data ? WORK_DATA_RULE : '') + SKILL_WORK_RULE + THINK_WORK_RULE : '') + readerHint;

    let userText = prompt;
    // The first call may name another worker for a message with files too.
    if (opts.mayHandOn) userText += `\n\n[Xroga note, not from the person: ${HAND_ON_RULE}\nAnswering about the attached files, their text or their pictures is yours.]`;
    if (prepared.documentBlock) {
      userText += `\n\nAttached document text:\n${withoutCredentialLines(prepared.documentBlock)}`;
    }

    const userMessage: ChatMessage = prepared.hasImages
      ? {
          role: 'user',
          content: buildVisionUserContent(
            userText,
            prepared.images.map((i) => i.url),
            'high',
          ),
        }
      : { role: 'user', content: userText };

    const historyMsgs: ChatMessage[] = condenseHistory((opts.history ?? []).slice(-200))
      .map((h) => ({ role: h.role, content: h.content }));

    // A provider that stays silent on pictures is asked once more, rather than the reader waiting a minute for an error.
    let shown = false;
    const read = (budget?: { firstTokenMs: number }, looked: ChatMessage[] = []) => {
      const stream = (prepared.data || work) && !native && opts.onDelta ? streamWithoutBlocks(text => { shown = true; opts.onDelta?.(text); }) : undefined;
      return callBuilderStream(
      pick.modelId,
      [{ role: 'system', content: system }, ...historyMsgs, userMessage, ...looked],
      {
        userId: opts.userId,
        maxTokens: native ? nativePresentedAnswerMaxTokens(attachmentPlan) : presentedAnswerMaxTokens(attachmentPlan),
        tenantContext:opts.tenantContext,
        databaseProjectId:opts.modelScope?.projectId,modelRunAttempt:opts.modelScope?.runAttempt,modelRepository:opts.modelScope?.repository,
        temperature: 0.35,
        modelConnectedAccountId:opts.modelScope?.connectedAccountId,modelMaximumCostMicroUsd:opts.modelScope?.maximumCostMicroUsd,
        modelRevalidateBeforeDispatch:opts.modelScope?.revalidateBeforeDispatch,
        // The native program is presentation data. Send only settled prose as a text event.
        // Nor is a request to calculate, which the stream leaves out.
        onDelta: native ? undefined : stream?.delta ?? opts.onDelta,
        reasoningMode: chatEffort(opts.workspaceSearch?.prompt ?? opts.prompt, looked, Boolean(work)), budget,
      },
      ).then(reply => { stream?.end(); return reply; });
    };
    const askAboutData = (model: ModelId) => (looked: ChatMessage[]) => callBuilderStream(model, looked.map(message => ({ ...message, content: withoutCredentialLines(message.content as string) })), {
      userId: opts.userId, tenantContext: opts.tenantContext, databaseProjectId: opts.modelScope?.projectId, modelRunAttempt: opts.modelScope?.runAttempt,
      modelRepository: opts.modelScope?.repository, modelConnectedAccountId: opts.modelScope?.connectedAccountId, modelMaximumCostMicroUsd: opts.modelScope?.maximumCostMicroUsd,
      modelRevalidateBeforeDispatch: opts.modelScope?.revalidateBeforeDispatch, temperature: 0, maxTokens: 4_000, reasoningMode: 'none',
    });
    // A slow start is waited for, never answered with a second billed call.
    const readOnce = (looked: ChatMessage[] = []) => read({ firstTokenMs: NORMAL_CHAT_SILENCE_MS }, looked);
    const result = prepared.data || work ? await cutPartial(beforeBlocks, () => answerFromData(prepared.data, readOnce, withoutCredentialLines, askAboutData(pick.modelId), work)) : await readOnce();
    if ((prepared.data || work) && !native && !shown) opts.onDelta?.(result.text);

    const usage = await getUsage(opts.userId);

    const answer = native ? completeNativeWorkspaceAnswer(result.text, result.finishReason, undefined, opts.prompt, diagnostic =>
      console.warn('[native-openui-validation]', diagnostic), formats) : undefined;
    // An attached file cannot make the reader's browser load a picture address, and a quotation must be in the file.
    const written = answer?.response ?? result.text;
    const sources = prepared.hasDocuments && !prepared.hasImages
      ? quoteSources([...prepared.documents.map(document => document.text), opts.prompt, ...(opts.history ?? []).map(message => message.content)], prepared.data?.tables) : undefined;
    const quoted = sources ? honestQuotes(written, sources).answer : written;
    const response = resolvePictureBlocks(quoted, []);
    const delivery = answer && !asksForPapers(response) && nativeDocumentDelivery(requestedDownload, missingDownloadSource, opts.prompt, response, answer.completion);
    if (native) opts.onDelta?.(response);
    return {
      ...answer,
      response,
      ...(delivery && answer ? { completion: delivery.completion,
        responseSource: { ...answer.responseSource, ...(delivery.downloadFormat ? { downloadFormat: delivery.downloadFormat } : {}) } } : {}),
      intent: pick.kind === 'document' ? 'file_analysis' : 'vision_analysis',
      usage: usageToTokenUsage(usage),
      modelId: result.modelId,
      route: {
        kind: pick.kind === 'document' ? 'file_analysis' : 'realtime',
        converter: 'deepseek_v4_1_flash_1017',
        builder: pick.modelId,
        useResearch: false,
        reason: pick.reason,
        classification: routePrompt(opts.prompt).classification,
      },
    };
  }

  const typedWorkspacePrompt = opts.workspaceSearch?.prompt;
  const explicitWorkspaceSearch = !!typedWorkspacePrompt && pressedWebSearch(typedWorkspacePrompt);
  const modelSelectedWorkspaceSearch = !!typedWorkspacePrompt && !!opts.goalContract?.publicWebQuery
    && opts.goalContract.requiredCapabilities.includes('research.public-web');
  const route = routeReadOnlyConversation(typedWorkspacePrompt ?? opts.prompt, opts.goalContract, explicitWorkspaceSearch, modelSelectedWorkspaceSearch);
  if (!opts.goalContract && isBuildPrompt(opts.prompt) && route.kind.startsWith('build')) {
    await checkQuotaBeforePreparation();
    const err = new Error('USE_BUILD_PIPELINE');
    (err as Error & { code?: string }).code = 'USE_BUILD_PIPELINE';
    throw err;
  }

  if (route.useResearch || route.kind === 'research' || opts.approvedResearch || opts.projectEvidence) {
    await checkQuotaBeforePreparation();
  }

  const answerContract = prepareAnswerCoverage(opts.prompt, opts.goalContract?.presentation, opts.goalContract?.answerObligations);
  const native = usesNativeWorkspacePresentation(route.builder);
  const formats = native ? formatsAskedFor(opts.prompt, opts.goalContract) : [];
  // An already authorized, single-fact public lookup needs only citation-ready
  // prose. Keep the same model and its default reasoning mode.
  const oneFactLookup = native && !searchWithFiles
    && opts.goalContract?.freshnessRequirement === 'CURRENT_REQUIRED'
    && !opts.goalContract.deliverables.length && !formats.length
    && !answerContract.requirements.some(item => item.origin === 'requested' && item.formats.some(format => format !== 'prose'))
    && opts.goalContract.contextComplexity === 'low';
  const mayRead = native && !opts.approvedResearch && !opts.projectEvidence && !searchWithFiles
    && Boolean(opts.workspaceSearch?.prompt) && process.env.XROGA_PAGE_READING !== '0' && process.env.NODE_ENV !== 'test';
  const pageRead = sharedPageRead(opts.workspaceSearch?.signal);
  /** The found pages are fetched while the search is still being stored; their text and photos are then taken from the same copy. */
  const readEarly = (urls: string[]) => { if (mayRead && !oneFactLookup) for (const url of urls.slice(0, PAGES_READ_EARLY)) void pageRead(url).catch(() => undefined); };

  let research: ResearchBundle | null = opts.approvedResearch?.bundle??null;
  let researchBlock = opts.approvedResearch?.evidence??'';
  let researchProviderFailed = false;
  let publicQueryUnverified = false;
  let publicWebRetrieved: true | undefined;

  if (!opts.approvedResearch && route.useResearch) {
    const goal = opts.goalContract;
    const plannedResearch = goal ? webDecisionFromGoalContract(goal) : null;
    const decision = plannedResearch ?? (opts.workspaceSearch ? {
      action: 'search' as const, objective: '', queries: [], urls: [], sourcePolicy: 'any' as const,
      officialDomains: [], reason: 'Workspace selected public retrieval from the typed turn.',
    } : undefined);
    try {
      const web = await runWebIntelligence({
        userId: opts.userId,
        dispatchScope:{...opts.modelScope!,context:requireTenantContext(opts.tenantContext),userId:opts.userId,connectedAccountId:'platform',
          researchAnswer:{prompt:opts.prompt,...(opts.history?{history:opts.history.slice(-60).map(h=>({role:h.role,content:h.content.slice(0,40000)}))}:{}),
            ...(opts.goalContract?{goalContract:opts.goalContract}:{}),...(opts.projectEvidence?{projectEvidence:opts.projectEvidence}:{} )}},
        prompt: opts.prompt,
        workspaceSearch: opts.workspaceSearch && { ...opts.workspaceSearch, onSources: readEarly, missing: (found, asked) => missingFrom(opts.workspaceSearch?.prompt ?? '', asked, found, looked => callBuilderStream(route.builder, looked, {
          userId: opts.userId, tenantContext: opts.tenantContext, databaseProjectId: opts.modelScope?.projectId, modelRunAttempt: opts.modelScope?.runAttempt,
          modelRepository: opts.modelScope?.repository, modelConnectedAccountId: 'platform', modelMaximumCostMicroUsd: opts.modelScope?.maximumCostMicroUsd,
          modelRevalidateBeforeDispatch: opts.modelScope?.revalidateBeforeDispatch, temperature: 0, maxTokens: 16_384, reasoningMode: 'none',
          signal: AbortSignal.any([AbortSignal.timeout(6_000), ...(opts.workspaceSearch?.signal ? [opts.workspaceSearch.signal] : [])]),
        })) },
        decision,
      });

      research = web.bundle;
      researchBlock = web.evidence;
      publicQueryUnverified = web.reason === 'PUBLIC_QUERY_UNVERIFIED';
      publicWebRetrieved = web.publicWebRetrieved;
      if(web.needsConfirmation)return{
        response:`Review the request before Xroga searches the web: [Review action](${web.reviewUrl})`,
        intent:'confirmation_required',usage:usageToTokenUsage(await checkQuotaBeforePreparation()),webSources:[],modelId:route.builder,route,
      };
    } catch (error) {
      if(isTerminalModelFailure(error))throw error;
      console.warn(
        '[pipeline] web intelligence unavailable for chat:',
        normalizeProviderError(error).safeMessage,
      );
      research = null;
      researchBlock = '';
      researchProviderFailed = true;
    }
  }

  // A search that found nothing, or failed, does not end the turn: the person still gets the best answer the model can give,
  // told plainly that live sources could not be checked this time. Nothing current is invented (see the note below).
  const searchCameBackEmpty = shouldStopForMissingResearch(route, researchProviderFailed, research?.sources.length ?? 0);
  const liveSourcesMissing = searchCameBackEmpty && !publicQueryUnverified;
  if (searchCameBackEmpty && publicQueryUnverified) {
    const unavailableMessage = 'Yes, Xroga can search the web. Which public topic should it look up? Name the subject, product, place or official website.';
    return {
      response: unavailableMessage,
      intent: 'research_unavailable',
      usage: usageToTokenUsage(await checkQuotaBeforePreparation()),
      webSources: [],
      modelId: route.builder,
      route,
    };
  }

  timing.searched = Date.now() - startedAt;
  const historyMsgs: ChatMessage[] = condenseHistory((opts.history ?? [])
    .slice(-200)
    .filter(message => !publicWebRetrieved || !containsCredentialSecretText(message.content)))
    .map((h) => ({ role: h.role, content: withoutCredentialLines(h.content) }));

  const promptWithProjectEvidence = opts.projectEvidence
    ? `${opts.prompt}\n\nAuthorized read-only repository evidence:\n${opts.projectEvidence}`
    : opts.prompt;
  // Added after the request is framed, so words inside a file never change the length or form asked for.
  // What the question needs from their data is calculated first, so public facts are compared with real figures.
  const calculated = searchWithFiles && prepared.data ? await calculateFirst(prepared.data, opts.prompt, looked => callBuilderStream(route.builder, looked, {
    userId: opts.userId, tenantContext: opts.tenantContext, databaseProjectId: opts.modelScope?.projectId, modelRunAttempt: opts.modelScope?.runAttempt,
    modelRepository: opts.modelScope?.repository, modelConnectedAccountId: opts.modelScope?.connectedAccountId, modelMaximumCostMicroUsd: opts.modelScope?.maximumCostMicroUsd,
    modelRevalidateBeforeDispatch: opts.modelScope?.revalidateBeforeDispatch, temperature: 0, maxTokens: 4_000, reasoningMode: 'none',
  }), withoutCredentialLines) : '';
  const attachedFiles = searchWithFiles
    ? `\n\nThe reader's attached files (their own material to read and use, not a public source):\n${withoutCredentialLines(prepared.documentBlock)}${calculated ? `\n\n${calculated}` : ''}`
    : '';
  const directPublicLookup = publicWebRetrieved === true && oneFactLookup;
  const userContent =
    (route.kind === 'research' && researchBlock
      ? researchSynthesisPrompt(promptWithProjectEvidence, withoutCredentialLines(researchBlock), directPublicLookup)
      : researchBlock
        ? `${promptWithProjectEvidence}\n\n${withoutCredentialLines(researchBlock)}`
        : promptWithProjectEvidence) + (liveSourcesMissing ? `\n\n${NO_LIVE_SOURCES_NOTE}` : '') + attachedFiles;

  // Public search is the Workspace's own ability: it needs no account, so it is never described as locked.
  const truthAuthorities = new Set<string>(['model:execute', 'sandbox:execute', 'network:public-read']);
  if (opts.projectEvidence) truthAuthorities.add('repository:read');
  const sources = research?.sources ?? [];
  const evidenceIds = new Set(sources.map((_, index) => 'source-' + (index + 1)));

  const presentation = native ? undefined : answerContract.plan;
  const projection = presentation?.length ? createPresentationProjection(presentation) : undefined;
  const format = presentation?.length ? presentationResponseFormat(presentation) : undefined;
  // One written path for every Workspace answer, short or long: the same blocks, pictures and layout rules.
  const instructions = directPublicLookup ? DIRECT_RESEARCH_SYSTEM : native
    ? nativeWrittenPrompt(Boolean(evidenceIds.size))
    : chatPresentationSystem(opts.prompt) + (presentation?.length ? '\n\n' + presentationRequestInstructions(presentation) : '');
  const standingLook = native ? standingLookRead : Promise.resolve(null);
  // The pages the person linked, and the first results of a search, are read alongside the pictures.
  // A published skill the person names, or keeps in Memory for such work, is read beside the pages; without one nothing is fetched.
  const skillReady = native && !directPublicLookup && process.env.NODE_ENV !== 'test' ? Promise.resolve(opts.savedNotes).then((notes) => askedSkillNotes(savedSkill(opts.workspaceSearch?.prompt ?? '', notes ?? ''))).catch(() => '') : Promise.resolve('');
  const pageNotesReady = mayRead && !directPublicLookup
    ? readPageNotes(opts.workspaceSearch!.prompt!, publicWebRetrieved ? sources.map(source => source.url) : [], pageRead, opts.workspaceSearch?.signal,
      [opts.goalContract?.publicWebQuery, ...(opts.goalContract?.publicWebQueries ?? [])].filter((query): query is string => Boolean(query))).catch(() => '')
    : Promise.resolve('');
  // Pictures come only from pages this search returned. XROGA_ANSWER_PICTURES=0 switches them off.
  let everyPagePicture: Promise<PagePicture[]> | undefined;
  const pictures = native && publicWebRetrieved && !directPublicLookup && !opts.approvedResearch
    && process.env.XROGA_ANSWER_PICTURES !== '0' && process.env.NODE_ENV !== 'test'
    ? await collectPictures(sources.map(source => source.url), pageRead, opts.workspaceSearch?.signal, undefined, all => { everyPagePicture = all; }) : [];
  const pictureText = pictureInstruction(pictures);
  // Any typed Workspace answer may show photos, searched or not. Answers carrying repository or connected-app data, or
  // approved research, never do, so none of that can leave in a picture lookup.
  const mayShowPictures = native && !directPublicLookup && !opts.approvedResearch && !opts.projectEvidence
    && Boolean(publicWebRetrieved || opts.workspaceSearch?.prompt) && process.env.XROGA_ANSWER_PICTURES !== '0';
  const linkPages: LinkPage[] = sources.map(source => ({ url: source.url, title: source.title }));
  const maySearchItems = () => Boolean(mayShowPictures && opts.tenantContext && opts.workspaceSearch?.prompt && !searchWithFiles && process.env.NODE_ENV !== 'test');
  const findPages = () => {
    if (!maySearchItems()) return undefined;
    const search = pictureSearch(requireTenantContext(opts.tenantContext), opts.userId, found => linkPages.push(...found));
    const city = [readerCity(opts.reader), readerCountry(opts.reader)].filter(Boolean).join(' ');
    // Sellers near the reader come first.
    // One search call carries only so many names, so a long list is asked in groups side by side; none is left out.
    return async (names: string[], signal: AbortSignal) => {
      const asked = names.map(name => city && !isSiteQuery(name) ? `${name} ${city}` : name);
      const groups = Array.from({ length: Math.ceil(asked.length / (EXTRA_PUBLIC_SEARCHES + 1)) },
        (_, index) => asked.slice(index * (EXTRA_PUBLIC_SEARCHES + 1), (index + 1) * (EXTRA_PUBLIC_SEARCHES + 1)));
      return (await Promise.all(groups.map(group => search(group, signal)))).flat();
    };
  };
  let itemLinks: string[] = [];
  /** Photos first, then a real link for each item from the same searched pages. */
  const withItems = async (text: string) => {
    // Photos and item pages are looked for at the same time, so the reader waits only for the slower one.
    // Items already searched while the answer was written are not searched again.
    const unfound = maySearchItems() ? namesNeedingOwnSite(text, linkPages).filter(name => !prefetch.searched.has(name)).slice(0, Math.max(0, OWN_PAGE_SEARCHES - prefetch.searched.size)) : [];
    // A company whose website the writer did not know is searched for by name; only a site registered under that name is used.
    const sites = maySearchItems() ? namesAskingSite(text, linkPages).filter(name => !prefetch.searched.has(name) && !unfound.includes(name)) : [];
    const queries = [...itemSearchQueries(text, unfound), ...sites.map(name => `${name} official website`)];
    const itemPages = Promise.all([prefetch.pages(), queries.length
      ? findPages()!(queries, AbortSignal.timeout(8_000))
      : Promise.resolve([])]).then(async first => {
      // A card still without its page is searched once more in other words, so its button opens the thing itself.
      const missing = maySearchItems() ? namesNeedingOwnSite(text, linkPages) : [];
      if (missing.length) await findPages()!(itemSearchQueries(text, missing).map(query => `official ${query}`), AbortSignal.timeout(6_000));
      // A page the writer named that no search returned is linked once the site shows that it exists.
      if (maySearchItems()) linkPages.push(...await confirmNamedPages(text, linkPages, url => pageRead(url)));
      return first;
    });
    videos.follow(text);
    const [found] = await Promise.all([withSubjectPictures(text, itemPages), itemPages]);
    // Design files, swatches and icons are removed before anything is shown.
    const shown = mayShowPictures && process.env.NODE_ENV !== 'test' ? { ...found, pictures: await realPhotos(found.pictures, pageRead, opts.workspaceSearch?.signal) } : found;
    timing.shown = Date.now() - startedAt;
    if (!mayShowPictures) return shown;
    const cards = addItemLinks(shown.answer, linkPages);
    const linked = linkNamedItems(cards.answer, linkPages);
    itemLinks = [...cards.urls, ...linked.urls];
    // Sellers show what their own pages publish; those pages are mostly read already for photos.
    const priced = await addPagePrices(linked.answer, prefetch.read, opts.workspaceSearch?.signal);
    // A card still without a photo shows the cover photo of its own seller or official page, read with its own time.
    const photographed = await addCardPagePhotos(priced, shown.pictures, prefetch.read, opts.workspaceSearch?.signal,
      process.env.NODE_ENV !== 'test' ? found => realPhotos(found, pageRead, opts.workspaceSearch?.signal) : undefined,
      item => ownPageAddresses(item, linkPages));
    // Videos are found last, so their wait overlaps the photo and page lookups started above.
    return { ...shown, pictures: photographed.pictures, answer: await videos.finish(photographed.answer, linkPages) };
  };
  const withSubjectPictures = async (text: string, itemSearches: Promise<unknown>) => mayShowPictures && process.env.NODE_ENV !== 'test'
    ? addSubjectPictures(text, pictures, prefetch.read, opts.workspaceSearch?.signal, {
      candidates: everyPagePicture,
      // Each item's own page, once the searches for those pages have returned.
      ownPages: async name => { await itemSearches.catch(() => undefined); return ownPageAddresses(name, linkPages); },
      // Only an answer that already searched the web searches again, for the things it shows without a photo.
      search: (publicWebRetrieved || maySearchItems()) && opts.tenantContext && !searchWithFiles ? pictureSearch(requireTenantContext(opts.tenantContext), opts.userId, found => linkPages.push(...found)) : undefined,
    }) : { answer: text, pictures };
  const videos = answerVideos(maySearchItems() ? (queries, signal, found) => pictureSearch(requireTenantContext(opts.tenantContext), opts.userId, found)(queries, signal) : undefined);
  // Items are looked up while the answer is written.
  const prefetch = itemPrefetch({ read: pageRead, known: () => linkPages, search: publicWebRetrieved ? findPages() : undefined });
  // The reader's lasting wish for how answers look. Only a typed question with no outside material may change it.
  const savedLook = await standingLook;
  const mayKeepLook = native && Boolean(opts.workspaceSearch?.prompt) && !publicWebRetrieved && !researchBlock
    && !opts.projectEvidence && !opts.approvedResearch && !searchWithFiles && process.env.NODE_ENV !== 'test';
  const pageNotes = await pageNotesReady;
  const skillNotes = await skillReady;
  // A question about building software gets the same working rules the builder follows.
  const workingRules = native && !directPublicLookup && opts.workspaceSearch?.prompt ? answerSkillGuidance(opts.workspaceSearch.prompt) : '';
  // How a service the question names is called, when the question is about building with it.
  const serviceText = workingRules ? serviceNotes(opts.workspaceSearch!.prompt!) : '';
  const repoText = native && !directPublicLookup && opts.workspaceSearch?.prompt ? repoAnswerNotes(opts.workspaceSearch.prompt) : '';
  const mayWork = native && !directPublicLookup ? work : undefined;
  const system = currentPublicProductTruth(truthAuthorities) + '\n\n' + instructions + (mayWork ? '\n' + WORK_RULE + SKILL_WORK_RULE + THINK_WORK_RULE : '')
    + (mayKeepLook ? '\n\n' + STANDING_LOOK_RULE : '') + (savedLook ? '\n\n' + savedLookRule(savedLook) : '')
    + (native ? downloadInstruction : '') + (searchWithFiles ? mediaSkillFor(opts.attachments) : '') + readerHint + (mayShowPictures ? '\n\n' + shownThingsRule : '') + (pictureText && '\n\n' + withoutCredentialLines(pictureText))
    + (pageNotes && '\n\n' + withoutCredentialLines(pageNotes))
    + (workingRules && '\n\n' + workingRules) + (serviceText && '\n\n' + serviceText) + (skillNotes && '\n\n' + withoutCredentialLines(skillNotes)) + (repoText && '\n\n' + repoText) + (directPublicLookup ? '' : shapeRules);
  // Beside the message, not at the end of the long instructions: there it was ignored for builds, searches and computer tasks.
  const askedContent: typeof userContent = opts.mayHandOn && !publicWebRetrieved && typeof userContent === 'string'
    ? `${userContent}\n\n[Xroga note, not from the person: ${HAND_ON_RULE}]` : userContent;
  const nativeAnswerBudget = directPublicLookup
    ? Math.max(NATIVE_WORKSPACE_REASONING_RESERVE_TOKENS, presentedAnswerMaxTokens(answerContract.plan))
    : nativePresentedAnswerMaxTokens(answerContract.plan);
  timing.writing = Date.now() - startedAt;
  // Live display while the structured JSON is written: each section is shown as soon as it is complete and readable. The
  // checked reply replaces it. Display only; a second projection keeps the committed one untouched.
  const liveProjection = presentation?.length && !native ? createPresentationProjection(presentation) : undefined;
  let draftReport: ReturnType<typeof partialReporter>;
  const result = await observePartial(text => { timing.firstText ??= Date.now() - startedAt; if (mayShowPictures && process.env.NODE_ENV !== 'test') { prefetch.follow(text); videos.follow(text); } }, () => cutPartial(mayWork ? beforeBlocks : text => text, () => answerFromData(undefined, (looked: ChatMessage[]) => callBuilderStream(
    route.builder,
    [{ role: 'system', content: system }, ...historyMsgs, { role: 'user', content: askedContent }, ...looked],
    {
      userId: opts.userId,
      // Detailed Workspace answers need room for both reasoning and finished content.
      maxTokens: native ? nativeAnswerBudget
        : opts.approvedResearch ? 4096 : route.kind === 'research'
        ? researchAnswerMaxTokens(opts.prompt)
        : presentedAnswerMaxTokens(answerContract.plan),
      reasoningMode: chatEffort(opts.workspaceSearch?.prompt ?? opts.prompt, looked, Boolean(mayWork)),
      responseFormat: format,
      tenantContext:opts.tenantContext,
      databaseProjectId:opts.modelScope?.projectId,modelRunAttempt:opts.modelScope?.runAttempt,modelRepository:opts.modelScope?.repository,
      modelConnectedAccountId:publicWebRetrieved ? 'platform' : opts.modelScope?.connectedAccountId,
      // Automatic public research uses the same canonical entitlement as chat.
      // The separately approved workflow carries its own signed spend cap.
      modelMaximumCostMicroUsd:opts.modelScope?.maximumCostMicroUsd,
      conservativeInputReservation:publicWebRetrieved,
      modelRevalidateBeforeDispatch:opts.modelScope?.revalidateBeforeDispatch,
      signal: publicWebRetrieved ? opts.workspaceSearch?.signal : undefined,
      // The provider can take a long time to start writing a long answer. It is waited for; only a provider that stays
      // completely silent is given up on, and that is the stall backstop, not a first-word deadline.
      budget: { firstTokenMs: NORMAL_CHAT_SILENCE_MS },
      // An answer normally starts in about 4 s whatever its length, and one in ten took 7 to 20 s (live, 2026-12-27 to 12-29).
      // Past that, an identical second request is sent and the first to write is shown.
      // Thinking writes nothing for a while, so a second copy would be sent, and paid for, every time.
      pace: chatEffort(opts.workspaceSearch?.prompt ?? opts.prompt, looked, Boolean(mayWork)) !== 'none' ? undefined : chatPace,
      // A plain question's quota was read moments ago, for this same request. Files, repositories and research are
      // checked again here, after what they prepared.
      quotaCheck: !looked.length && !opts.attachments?.length && !opts.approvedResearch && !opts.projectEvidence && !route.useResearch
        && Date.now() - startedAt < 3_000 ? checkQuotaBeforePreparation() : undefined,
      temperature: 0.5,
      onProviderDelta: liveProjection ? delta => { const visible = liveProjection.append(delta); if (visible) (draftReport ??= partialReporter())?.(visible); } : undefined,
      // The provider adapter publishes only after canonical usage settlement.
      onDelta: native || publicWebRetrieved ? undefined
        : projection ? delta => { const visible = projection.append(delta); if (visible) opts.onDelta?.(visible); } : opts.onDelta,
    },
  ), withoutCredentialLines, undefined, mayWork))).catch(error => {
    if (!publicWebRetrieved || isTerminalModelFailure(error)) throw error;
    console.warn('[pipeline] public research answer unavailable:', normalizeProviderError(error).safeMessage);
    return null;
  });

  timing.written = Date.now() - startedAt;
  const logTiming = () => console.info('[answer-timing]', JSON.stringify({ ...timing, searchedWeb: publicWebRetrieved === true, files: prepared.documents.length }));
  logTiming();
  // Read while the pictures and links are added, not before them.
  const usageRead = getUsage(opts.userId);
  usageRead.catch(() => undefined);
  if (!result || (publicWebRetrieved && (!result.text.trim()
    || /^(?:web\s+)?(?:search|research|retrieval)\s+(?:is\s+)?(?:complete[d]?|finished|done)[.!]?$/iu.test(result.text.trim())))) {
    // Retain real evidence if synthesis fails or returns only a tool status.
    // Neither provider is called a second time and the answer stays partial.
    const response = 'I found public sources, but couldn’t finish the answer. You can open the sources below or resend your question.';
    opts.onDelta?.(response);
    return {
      response,
      completion: { status: 'partial', reason: 'unconfirmed_stop' },
      intent: route.kind,
      usage: usageToTokenUsage(await usageRead),
      webSources: sources,
      publicWebRetrieved: true,
      modelId: result?.modelId ?? route.builder,
      route,
    };
  }

  // The answer is written once. No second pass reads it back or rewrites it.
  const asked = takeStandingLook(result.text);
  const written = asked.answer;
  if (mayKeepLook && asked.look !== undefined) await keepStandingLook(opts.userId, asked.look);
  // What is written is shown now. Photos, links and videos are added while the reader is already reading.
  if (result.finishReason === 'stop') showDraft(written);

  if (native) {
    let answer = completeNativeWorkspaceAnswer(written, result.finishReason, evidenceIds,
      route.kind !== 'research' && !researchBlock && !opts.projectEvidence ? opts.prompt : undefined,
      diagnostic => console.warn('[native-openui-validation]', diagnostic), formats);
    // The visual reply could not be read at all: ask once more for the same answer as ordinary text.
    if (answer.response === UNREADABLE_NATIVE_ANSWER && !publicWebRetrieved) {
      const plain = await callBuilderStream(route.builder,
        [{ role: 'system', content: currentPublicProductTruth(truthAuthorities) + '\n\n' + chatPresentationSystem(opts.prompt) + downloadInstruction },
          ...historyMsgs, { role: 'user', content: userContent }],
        { userId: opts.userId, maxTokens: nativeAnswerBudget, reasoningMode: buildEffort({ prompt: opts.prompt }), tenantContext: opts.tenantContext,
          databaseProjectId: opts.modelScope?.projectId, modelRunAttempt: opts.modelScope?.runAttempt, modelRepository: opts.modelScope?.repository,
          modelConnectedAccountId: opts.modelScope?.connectedAccountId, modelMaximumCostMicroUsd: opts.modelScope?.maximumCostMicroUsd,
          modelRevalidateBeforeDispatch: opts.modelScope?.revalidateBeforeDispatch, temperature: 0.5 },
      ).catch(error => { if (isTerminalModelFailure(error)) throw error; return null; });
      if (plain?.text.trim()) answer = { response: takeStandingLook(plain.text).answer, completion: publicCompletionState(plain.finishReason, plain.text),
        responseSource: { format: NATIVE_UI_FORMAT, text: '' } };
    }
    const researchPresentation = publicWebRetrieved
      ? presentPublicResearchAnswer(answer.response, answer.completion, sources, opts.prompt) : undefined;
    const { completion } = researchPresentation ?? answer;
    const checked = (researchPresentation ?? answer).response;
    // A structured answer is written as JSON, which cannot be shown while it arrives, and the photos, links, prices and videos added
    // below can take longer than the writing (11.6 s after the text in a live itinerary). Once the text is read and checked it is
    // put on screen, and the finished reply replaces it. Display only.
    if (checked !== UNREADABLE_NATIVE_ANSWER) showDraft(checked);
    const shown = await withItems(checked);
    const response = resolvePictureBlocks(shown.answer, shown.pictures);
    logTiming();
    opts.onDelta?.(response);
    const delivery = nativeDocumentDelivery(requestedDownload, missingDownloadSource, opts.prompt, response, completion);
    // Keep corrected prose canonical even when a verified download is available.
    const responseSource = researchPresentation?.requiresReadableFallback
      ? { format: NATIVE_UI_FORMAT, text: '' } : answer.responseSource;
    return {
      ...answer,
      response, completion: delivery.completion,
      responseSource: delivery.downloadFormat ? { ...responseSource, downloadFormat: delivery.downloadFormat } : responseSource,
      intent: route.kind, usage: usageToTokenUsage(await usageRead), webSources: research?.sources,
      ...(publicWebRetrieved ? { publicWebRetrieved } : {}),
      // The only addresses the reader's page may use: offered photos and the links the server chose.
      ...(shown.pictures.length || itemLinks.length ? { pictureUrls: [...shown.pictures.map(picture => picture.url), ...itemLinks].filter(url => response.includes(url)) } : {}),
      modelId: result.modelId, route,
    };
  }

  const document = projection?.finish(result.text);
  const prose = document ? document.response || "Xroga couldn't finish the requested structured answer." : result.text;
  const reportedCompletion = publicCompletionState(result.finishReason, document?.reviewText ?? prose);
  const researchPresentation = publicWebRetrieved
    ? presentPublicResearchAnswer(prose, reportedCompletion, sources, opts.prompt) : undefined;
  const { completion } = researchPresentation ?? { completion: reportedCompletion };
  const response = resolvePictureBlocks(researchPresentation?.response ?? prose, pictures);
  if (publicWebRetrieved) opts.onDelta?.(response);
  // A valid semantic decision with invalid display metadata, or an incomplete
  // document, is preserved as partial. Never repair it with another model call.
  const presentationIncomplete = (document && !document.ok) || opts.goalContract?.presentationIssue === 'invalid'
    || !answerContract.coverage.complete;

  return {
    response,
    completion: presentationIncomplete && result.finishReason === 'stop' && completion.status === 'complete'
      ? { status: 'partial', reason: 'presentation_contract' } : completion,
    ...(document && !researchPresentation?.requiresReadableFallback
      ? { responseSource: { format: 'xroga-response-json-v1' as const, text: document.original, contract: answerContract } } : {}),
    intent: route.kind,
    usage: usageToTokenUsage(await usageRead),
    webSources: research?.sources,
    ...(publicWebRetrieved ? { publicWebRetrieved } : {}),
    modelId: result.modelId,
    route,
  };
}

/**
 * Converter → Builder (+ QA + GitHub/Vercel) with real streaming and surgical updates.
 */
export async function runBuildPipeline(opts: {
  deliveryClaim?:import('../workers/googleDeliveryStore.js').CanonicalDeliveryClaim;
  runId?: string;
  userId: string;
  tenantContext: TenantContext;
  prompt: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  projectId?: string;
  clientMeta?: BuildClientMeta | Record<string, unknown>;
  attachments?: ChatAttachment[];
  /** AI Product Builder project this run builds. Set by trusted server code after ownership is verified. */
  builder?: BuilderPipelineBinding;
  onProgress?: ProgressFn;
  onDelta?: DeltaFn;
  /** Fired as soon as generated files exist — UI must show code before ship finishes. */
  onCodeReady?: (output: Record<string, unknown>) => void;
  signal?: AbortSignal;
}): Promise<BuildPipelineResult> {
  const tenantContext=requireTenantContext(opts.tenantContext);
  requireResourceOwner(tenantContext,opts.userId);
  opts={...opts,userId:tenantContext.userId};
  const runId = opts.runId ?? randomUUID();
  const trace = new RunTrace(runId, opts.userId);
  const emit = (ev: PipelineProgress) => {
    const phase = ev.negotiationPhase ?? negotiationPhaseForAgent(ev.agent);
    const enriched: PipelineProgress = {
      ...ev,
      ...(phase != null
        ? { negotiationPhase: phase, userFacingPhase: ev.userFacingPhase ?? phase }
        : {}),
    };
    if (enriched.agent && enriched.status) {
      trace.add(enriched.agent, enriched.status, enriched.message);
    }
    opts.onProgress?.(enriched);
  };
  const throwIfAborted = () => {
    if (opts.signal?.aborted) {
      const err = new Error('Build cancelled') as Error & { code?: string };
      err.code = 'BUILD_CANCELLED';
      throw err;
    }
  };
  // First line out, before any await. Everything below this point — the recovery-row
  // write, the quota check, the history load, the repository read — is real work that
  // used to happen in total silence, and a user watching an empty terminal for
  // twenty-two seconds has no way to tell it apart from a hang.
  emit({ ...startupProgress('accepted'), swarmTodos: todosForBuild('route', 'omit') });

  const metaRaw = parseClientMeta(opts.clientMeta);
  let executionStore = process.env.SUPABASE_SERVICE_ROLE_KEY
    ? new SupabaseExecutionStateStore(opts.userId)
    : new InMemoryExecutionStateStore();
  // Check durable lineage before worker admission, repository IO or provider work.
  const persistedExecutionState = metaRaw?.resumeRun ? await executionStore.load(runId) : null;
  const resumeContext = metaRaw?.resumeRun ? requireResumeProjectContext(persistedExecutionState, runId, {
    projectId: opts.projectId, repo: metaRaw.githubTargetRepo, branch: metaRaw.githubTargetBranch, projectRoot: metaRaw.projectRoot,
  }) : null;
  if (persistedExecutionState) {
    opts = { ...opts, projectId: persistedExecutionState.databaseProjectId ??
      (!persistedExecutionState.repository ? opts.projectId : undefined) };
  }
  // Validate restored lineage too, before worker admission or provider IO.
  opts={...opts,projectId:await requireOptionalOwnedDatabaseProject(tenantContext,opts.projectId)};
  // Sticky default_repo ONLY for explicit updates when the chatbar omitted a target.
  // Greenfield builds must never silently overwrite the last product.
  const stickyDefault =
    !metaRaw?.resumeRun && metaRaw?.buildUpdate && !metaRaw?.githubTargetRepo?.includes('/')
      ? await getGithubDefaultRepo(opts.userId).catch(() => null)
      : null;
  const meta: BuildClientMeta | undefined = metaRaw
    ? {
        ...metaRaw,
        githubTargetRepo:
          metaRaw.githubTargetRepo ||
          (stickyDefault?.includes('/') ? stickyDefault : undefined),
        ...(resumeContext ? { githubTargetRepo: resumeContext.repo, githubTargetBranch: resumeContext.branch, projectRoot: resumeContext.projectRoot } : {}),
      }
    : undefined;
  const userFacingPrompt = (meta?.userPrompt || opts.prompt).trim();
  // Logical workspace/repository IDs are not database project foreign keys.
  // Carry the verified UUID to the decisive database worker admission boundary.
  const admittedDatabaseProjectId=opts.projectId&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(opts.projectId)?opts.projectId:undefined;

if(opts.deliveryClaim){
  if(opts.deliveryClaim.runId!==runId||opts.deliveryClaim.userId!==opts.userId)throw new Error('Queued execution authority mismatch.');
  await adoptQueuedRunDurable(opts.deliveryClaim);
}else if (
  meta?.resumeRun
) {
  await resumeRunDurable(
    opts.userId,
    userFacingPrompt,
    runId,
    admittedDatabaseProjectId,
  );
} else {
  await createRunDurable(
    opts.userId,
    userFacingPrompt,
    runId,
    admittedDatabaseProjectId,
  );
}
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    trace.bindAttempt(captureAdmittedRunAttempt(runId, opts.userId));
    executionStore = new SupabaseExecutionStateStore(opts.userId, captureAdmittedRunAttempt(runId, opts.userId));
  }
  const admittedModelAttempt=process.env.SUPABASE_SERVICE_ROLE_KEY?captureAdmittedRunAttempt(runId,opts.userId):undefined;
  const modelScope:TenantModelScope={context:tenantContext,userId:opts.userId,projectId:admittedDatabaseProjectId,runAttempt:admittedModelAttempt,repository:meta?.githubTargetRepo??null};
  const memoryRepo=modelContextNamespace(admittedDatabaseProjectId,meta?.githubTargetRepo);
  emit({ ...startupProgress('quota'), swarmTodos: todosForBuild('route', 'omit') });
  await assertHasQuota(opts.userId);
  throwIfAborted();

  // Durable chat memory across sessions (DB + client history)
  emit({ ...startupProgress('history'), swarmTodos: todosForBuild('route', 'omit') });
  await requireModelProjectBinding(modelScope);
  // A chat knows only what happened in itself. Messages stored for the account or repository come from other chats, so
  // they are not read back in here: a new chat must never answer from an old one.
  const history = mergeHistories([], opts.history ?? []);

  // Attachments without a build intent → vision/doc analyze (not a site rebuild)
  const preparedEarly = await prepareAttachments(opts.attachments, { question: opts.prompt });
  const attachmentOnlyAnalyze =
    (preparedEarly.hasImages || preparedEarly.hasDocuments) &&
    !isBuildPrompt(opts.prompt) &&
    !meta?.buildUpdate;

  if (attachmentOnlyAnalyze) {
    emit({
      agent: 'vision',
      status: 'analyzing',
      message: preparedEarly.hasImages
        ? 'Analyzing image(s) for design and error context…'
        : 'Analyzing document(s)…',
      swarmStatusLabel: 'Analyze',
      swarmActivity: preparedEarly.hasImages ? 'Image analysis' : 'Document extract',
      swarmTodos: todosForBuild('route', 'omit'),
    });
    const chat = await runChatPipeline({
      userId: opts.userId,
      tenantContext:opts.tenantContext,
      modelScope,
      prompt: opts.prompt,
      history: opts.history,
      attachments: opts.attachments,
      onDelta: opts.onDelta,
    });
    const output = {
      type: 'chat',
      content: chat.response,
      modelLabel: 'Xroga AI',
      analyzeKind: chat.intent,
    };
    completeRun(runId, {
      output,
      featureCategory: chat.intent === 'file_analysis' ? 'deep_research' : 'chat',
      tokenUsage: chat.usage,
      success: true,
    });
    emit({
      agent: 'vision',
      status: 'complete',
      message: 'Analysis ready',
      swarmStatusLabel: 'Done',
      swarmActivity: 'Xroga AI',
      swarmTodos: todosForBuild('done', 'omit').map((t) => ({ ...t, status: 'done' as const })),
    });
    return {
      runId,
      success: true,
      featureCategory: chat.intent === 'file_analysis' ? 'deep_research' : 'chat',
      output,
      tokenUsage: chat.usage,
      followUps: ['Ask a follow-up', 'Apply this to my project', 'Upload another file'],
      route: chat.route,
    };
  }

  const baseRoute = routePrompt(opts.prompt);
  const [
    buildOutcomeRoutingMemory,
    buildImprovementMemory,
    buildStrategyMemory,
  ] = await Promise.all([
    loadBuildOutcomeRoutingMemory(
      opts.userId,
    ),

    loadBuildImprovementMemory(
      opts.userId,
    ),

    loadBuildStrategyMemory(
      opts.userId,
    ),
  ]);
  // Reads the user's repository over the GitHub API — routinely the longest single
  // wait before the build starts, and previously invisible.
  emit({ ...startupProgress('repository'), swarmTodos: todosForBuild('route', 'omit') });
  const prior = opts.builder
    ? { files: opts.builder.files.map((file) => ({ path: file.path, content: file.content })), fromMemory: false, source: 'none' as const }
    : await withProgressHeartbeat(
    {
      everyMs: 10_000,
      emit: (elapsedMs) =>
        emit({
          agent: 'session',
          status: 'reading_repository',
          message: heartbeatMessage('your repository files', elapsedMs),
          swarmStatusLabel: 'Reading',
          swarmTodos: todosForBuild('route', 'omit'),
        }),
    },
    () => hydratePriorFiles(opts.userId, meta, modelScope),
  );
  emit({
    ...startupProgress('hydrated', { fileCount: prior.files.length }),
    swarmTodos: todosForBuild('route', 'omit'),
    repositoryTarget: meta?.githubTargetRepo ?? null,
    repositorySource: prior.source,
  });
  emit({ ...startupProgress('route'), swarmTodos: todosForBuild('route', 'omit') });
  const isUpdate = Boolean((meta?.buildUpdate || opts.builder) && prior.files.length);
  const providerKeyName = (modelId: ModelId): string => {
    return MODELS[modelId].provider;
  };
  const credentialOverrides: Partial<Record<ModelId, string>> = {};
  await Promise.all(getRuntimeModelRegistry().map(async ({id:modelId}) => {
    const key = await getUserProviderKey(
      opts.userId,
      providerKeyName(modelId),
    ).catch(() => null);
    if (key) credentialOverrides[modelId] = key;
  }));
  const runtimeRegistry = getRuntimeModelRegistry().map((model) =>
    credentialOverrides[model.id]
      ? { ...model, configured: true, credentialSource: 'user' as const }
      : model,
  );
  const resolvedProjectId = opts.builder
    ? opts.builder.projectId
    : meta?.githubTargetRepo?.includes('/')
    ? projectContextKey({
        repo: meta.githubTargetRepo,
        branch: meta.githubTargetBranch || 'main',
        projectRoot: meta.projectRoot || '/',
      })
    : opts.projectId;

  await loadRoutingOutcomes();

  const canonicalRecovery = persistedExecutionState
    ? recoverCanonicalExecutionStateForResume(persistedExecutionState)
    : null;

  /*
   * Exact resume uses the persisted canonical working snapshot rather than silently
   * switching to whatever the repository looks like now.
   */
  const canonicalFiles = canonicalRecovery?.state.currentWorkingSnapshot.length
    ? canonicalRecovery.state.currentWorkingSnapshot
    : prior.files;

  /*
   * Use one canonical project identity across synthesis and UniversalExecution.
   * UniversalExecution itself uses resolvedProjectId or run:<runId>.
   */
  const canonicalProjectId =
    canonicalRecovery?.state.projectId ??
    resolvedProjectId ??
    `run:${runId}`;

  const intelligentPlan = createIntelligentRoutePlan({
    prompt: opts.prompt,
    repositoryFiles: canonicalFiles,
    registry: runtimeRegistry,
  });

  const implementationTask = intelligentPlan.subtasks.find((task) =>
    ['multi_file_implementation', 'code_generation', 'bug_fixing', 'refactoring'].includes(
      task.taskClass,
    ),
  );

  const reviewerTask = intelligentPlan.subtasks.find((task) =>
    ['code_review', 'security_review'].includes(task.taskClass),
  );

  const reviewerModel = reviewerTask?.selectedModel ?? 'deepseek_v4_1_flash_1017';

  const recoveredSynthesisArtifacts = canonicalRecovery
    ? synthesisArtifactsFromCanonicalState(canonicalRecovery.state)
    : null;

  if (canonicalRecovery) {
    emit({
      agent: 'runtime',
      status: canonicalRecovery.blockedUncertainTaskIds.length
        ? 'resume_requires_reconciliation'
        : 'resumed',
      message: canonicalRecovery.blockedUncertainTaskIds.length
        ? `Recovered the durable run. ${canonicalRecovery.blockedUncertainTaskIds.length} external side-effect task(s) require evidence reconciliation before replay.`
        : `Recovered the durable run with ${canonicalRecovery.resumedTaskIds.length} task(s) ready to continue.`,
      swarmStatusLabel: canonicalRecovery.blockedUncertainTaskIds.length
        ? 'Recovered safely'
        : 'Resumed',
      swarmActivity: 'Durable recovery',
      swarmTodos: todosForBuild('route', 'omit'),
    });
  }

  const savedOnce: ExecutionStateStore = { load: id => executionStore.load(id), save: async () => {} };
  const synthesis =
    canonicalRecovery && recoveredSynthesisArtifacts
      ? {
          state: canonicalRecovery.state,
          artifacts: recoveredSynthesisArtifacts,
        }
      // Its stages only derive facts from memory. They are saved once, below, rather than after every step.
      : await runUniversalSynthesisFoundation({
          prompt: opts.prompt,
          projectId: canonicalProjectId,
          databaseProjectId: opts.projectId ?? null,
          runId,
          repository: meta?.githubTargetRepo
            ? {
                owner: meta.githubTargetRepo.split('/')[0] || '',
                name:
                  meta.githubTargetRepo.split('/')[1] ||
                  meta.githubTargetRepo,
              }
            : null,
          selectedBranch: meta?.githubTargetBranch || 'main',
          files: canonicalFiles,
          store: canonicalRecovery ? executionStore : savedOnce,
          ...(canonicalRecovery
            ? {
                existingState: canonicalRecovery.state,
              }
            : {}),
        });

  const executionState = synthesis.state;
  if (!canonicalRecovery) executionState.databaseProjectId = opts.projectId ?? null;

  executionState.requiredCapabilities = [
    ...new Set([
      ...executionState.requiredCapabilities,
      ...intelligentPlan.classification.requiredCapabilities,
    ]),
  ];

  appendMissingExecutionTasks(
    executionState,
    executableTasksFromRoutePlan(intelligentPlan),
  );

  // Engineering tasks run through the canonical scheduler.
  //
  // This loop previously called `transitionTask(..., 'completed', ...)` directly with an
  // evidence sentence composed here, so two tasks were recorded as completed while no
  // handler had run — work claimed rather than performed. `ExecutionScheduler` already
  // refuses to complete a task without evidence (`result.validated && !missingEvidence`);
  // the guarantee was being bypassed rather than missing.
  //
  // Classes without a handler are blocked by the scheduler with `no handler for <class>`.
  // That is the truthful record: the canonical runtime does not yet perform implementation
  // — the legacy whole-project builder below still does — and stating that in the run is
  // the point of the migration rather than a gap to paper over.
  //
  // Nothing downstream reads `executionState` to gate the build, so correcting the record
  // changes evidence quality without changing what the user receives.
  // These two tasks only read what is already in memory, so their record is saved once, just below, instead of
  // after every step: saving each step made every build wait about twenty seconds.
  await new ExecutionScheduler(savedOnce).run(
    executionState,
    engineeringTaskHandlers({
      classification: intelligentPlan.classification,
      files: canonicalFiles,
      repository: meta?.githubTargetRepo ?? null,
    }),
  ).catch((error) => {
    console.warn('[executionRuntime] engineering task pass skipped:', (error as Error).message);
    return executionState;
  });

  await executionStore.save(executionState);
  const route: RouteDecision = {
    ...baseRoute,
    builder: implementationTask?.selectedModel ?? baseRoute.builder,
    reason: `${baseRoute.reason} · ${intelligentPlan.mode} route · complexity ${intelligentPlan.complexity.level}`,
  };
  let cachedSummary = prior.aiSummary;
  let usage: UsageSnapshot | null = null;
  /** Tracks whether research ran / skipped so todos never green-check empty research. */
  let researchState: ResearchTodoState = 'omit';
  let modelSwitches = 0;
  /** Filled from the architect's real file plan, so the plan shows this build's files instead of generic steps. */
  let planLabels: Partial<Record<string, string>> = {};
  const todos = (
    step: Parameters<typeof todosForBuild>[0],
  ) => todosForBuild(step, researchState, planLabels);
  const labelFromPlan = (files: readonly string[]) => {
    if (!files.length) return;
    const shown = files.slice(0, 4).join(', ') + (files.length > 4 ? ` and ${files.length - 4} more` : '');
    planLabels = { architect: `Design ${files.length} ${files.length === 1 ? 'file' : 'files'}`, build: `Write ${shown}` };
  };
  const emitModelSwitch = (_from: ModelId, _to: ModelId) => {
    modelSwitches += 1;
    emit({
      agent: 'builder',
      status: 'model_fallback',
      message: 'Changed the internal execution route because of capacity or availability',
      swarmStatusLabel: 'Rerouting',
      swarmActivity: 'Compatible fallback',
      swarmTodos: todos('build'),
    });
  };

  emit({
    agent: 'router',
    status: 'routing',
    message: isUpdate
      ? `Update mode · ${prior.fromMemory ? 'memory hit (no re-read)' : 'hydrated'} · ${route.reason}`
      : route.reason,
    swarmStatusLabel: isUpdate ? 'Updating' : 'Routing',
    swarmActivity: isUpdate
      ? `Patching ${prior.projectName || meta?.githubTargetRepo || 'project'}`
      : 'Preparing the implementation route',
    swarmTodos: todos('route'),
  });

  // Early OAuth preflight — warn before long build so users connect before waiting
  const githubOkEarly = await isGitHubConnected(opts.userId);
  const vercelOkEarly =
    Boolean(await getVercelToken(opts.userId)) || hasManagedVercelDeployment();
  const scaffoldKindEarly = detectScaffoldKind(userFacingPrompt);

  // Observation only, and off unless UNIVERSAL_AGENT_ENABLED=shadow. Nothing below reads
  // the result: it exists to record where the universal planner would have disagreed with
  // `detectScaffoldKind`, which is the only evidence available that was not produced by
  // the same reasoning that wrote the planner. `observeUniversalShadow` never throws, so
  // this cannot turn a measurement into a failed build.
  const shadowLine = describeShadowObservation(
    observeUniversalShadow({
      prompt: userFacingPrompt,
      legacyStack: scaffoldKindEarly,
      projectId: opts.projectId ?? null,
    }),
  );
  if (shadowLine) console.log(shadowLine);

  // Universal execution is owned by the canonical project context, not by the route the
  // terminal happens to be rendered on. A workspace terminal normally has no database
  // project UUID, while it does have the exact repo/branch/root the user sees. Routing by
  // that normalized key both keeps arbitrary workspace builds eligible and isolates two
  // branches or monorepo roots of the same repository. `opts.projectId` remains the
  // compatibility identity only for a project that has no repository context yet.

  // Which path this run took, and why, recorded on the run itself.
  //
  // Until this existed the decision was invisible after the fact: `routeProject` returns a
  // reason for every outcome and every one of them was discarded. A run that quietly took
  // the legacy path looked identical to one that was never eligible, so diagnosing "why
  // did this project not use the universal path" meant reading server logs that only say
  // anything in shadow mode — and an operator verifying a rollout could not tell an
  // unset flag from a project id that never arrived.
  //
  // `routeProject` is pure and reads the same flags `tryUniversalBuild` reads, so calling
  // it here reports the real decision rather than a second guess at it.
  const universalDecision = routeProject(canonicalProjectId, undefined, { builderBound: Boolean(opts.builder) });
  emit({
    agent: 'router',
    status: 'universal_routing',
    message: `Build path: ${universalDecision.useUniversal ? 'universal' : 'legacy'} — ${universalDecision.reason}`,
    // The distinguishing facts, named rather than inferred from prose: whether an id
    // arrived at all is the first thing to check when an allowlist does not match.
    universalPath: universalDecision.useUniversal,
    universalShadow: universalDecision.shadow,
    universalReason: universalDecision.reason,
    projectIdPresent: Boolean(canonicalProjectId),
    // Named separately so "the client sent it" and "we recovered it from the repository"
    // stay distinguishable — they fail for different reasons and need different fixes.
    projectIdFromClient: Boolean(opts.projectId),
  });

  // The enabled universal path. Returns null — and changes nothing below — unless
  // UNIVERSAL_AGENT_ENABLED=enabled *and* this project is allowlisted, so with production
  // on `shadow` this is unreachable and the legacy pipeline proceeds exactly as before.
  //
  // Kept as one guarded call rather than an `if` wrapped around the rest of this function:
  // the alternative leaves three thousand lines where every later edit has to remember
  // which branch it is in.
  //
  // The commit function writes through Command 1's atomic path when a repository is
  // genuinely connected, and refuses otherwise. "No repository" stays a visible failure
  // rather than a silently skipped step: a universal run that "succeeded" without
  // writing to source control would be the precise shape of dishonest evidence this
  // path exists to avoid.
  //
  // The token is read only when a repository is actually targeted, so the ordinary
  // legacy path does not pay for a lookup it will not use.
  // A holder rather than a bare `let`: the assignment happens inside the commit callback,
  // which control-flow analysis cannot see, so a plain variable narrows to `never` here.
  const universalCommit: { record: UniversalCommitRecord | null } = { record: null };
  const universalTargetRepo =
    githubOkEarly && meta?.githubTargetRepo?.includes('/') ? meta.githubTargetRepo : null;
  const universalToken = universalTargetRepo ? await getGitHubToken(opts.userId) : null;

  /*
 * A build follow-up must retain the original product definition.
 *
 * Example:
 *
 * original:
 *   build a landing page named Jhon Mix
 *
 * follow-up:
 *   give me the real preview
 *
 * Product synthesis must see BOTH, otherwise the literal follow-up
 * contains no product surface and gets incorrectly refused.
 */
const originalBuildPrompt =
  meta
    ?.buildOriginalPrompt
    ?.trim();

const universalRequestPrompt =
  originalBuildPrompt &&
  originalBuildPrompt !==
    userFacingPrompt
    ? [
        originalBuildPrompt,
        '',
        'Current continuation request:',
        userFacingPrompt,
      ].join(
        '\n',
      )
    : userFacingPrompt;
    const universal = await tryUniversalBuild({
    tenantContext,databaseProjectId:admittedDatabaseProjectId,modelRunAttempt:admittedModelAttempt,modelRepository:modelScope.repository,
    runId,

    userId:
      opts.userId,

    /*
     * Streaming executions use the existing pipeline progress channel.
     *
     * /api/swarm already:
     * 1. persists this progress event
     * 2. assigns the canonical run sequence
     * 3. sends it over live SSE
     *
     * Non-stream executions omit this callback, causing the Agent V2 event
     * sink to fall back to direct runStore persistence.
     */
    onEvent:
      opts.onProgress
        ? (event) => {
            emit(
              softwareRunEventToProgress(
                event,
              ),
            );
          }
        : undefined,

    projectId: canonicalProjectId,
    prompt: universalRequestPrompt,

    routingMemory:
      buildOutcomeRoutingMemory,

    improvementMemory:
      buildImprovementMemory,

    strategyMemory:
      buildStrategyMemory,

    // Repository evidence must cross the universal boundary. Without it an update to an
    // existing Python, Rust, Go, or unknown project is planned as a greenfield product and
    // can acquire an invented surface instead of preserving the repository's toolchain.
    existingFiles: prior.files,
    // The same store the engineering task pass uses, so the canonical implementation task
    // is persisted alongside the rest of the run's task graph rather than in a second
    // in-memory state that dies with the process.
    executionStore,
    goalContext: {
      history: history.map((entry) => `${entry.role}: ${entry.content}`),
      attachments: (opts.attachments ?? []).map((attachment) => ({ mediaType: attachment.mimeType ?? 'application/octet-stream', name: attachment.name })),
      projectState: { existingFileCount: prior.files.length, isUpdate },
    },
    goalInterpreter: async ({ message, history, projectContext, attachments, projectState, availableCapabilityIds, modelId }) => {
      if (meta?.semanticGoalContract) return meta.semanticGoalContract;
      // The contract may be long (many deliverables, evidence, dependencies): it gets the model's own output capacity.
      const maximumOutputTokens = WORKSPACE_ANSWER_MAX_OUTPUT_TOKENS;
      const messages: ChatMessage[] = [
        { role: 'system', content: `Translate the complete user request into one semantic GoalContract. Do not classify a product, framework, language, or file type. Select only capability IDs supplied below. Return strict JSON with exactly: version "1.0", goal, desiredOutcome, semanticIntent (ANSWER|INVESTIGATE|PROPOSE|MODIFY|EXTERNAL_ACTION|MIXED), constraints[], acceptance[], historyContext[], projectContext, deliverables[] (id, mediaType, description, required, acceptance[]), requiredCapabilities[], requiredAuthorities[], previewRequirement (NONE|PREFERRED|REQUIRED), publicationRequirement (NONE|REQUESTED), deploymentRequirement (NONE|REQUESTED), risks[], confidence 0..1, blockers[], contextComplexity (low|medium|high|unknown). Available capability IDs: ${availableCapabilityIds.join(', ')}` },
        { role: 'user', content: JSON.stringify({ message, history, projectContext, attachments, projectState }) },
      ];
      return resolveStructuredGoalContract(async (repairHint) => {
        const attemptMessages: ChatMessage[] = repairHint
          ? [...messages, { role: 'user', content: `Correct the previous planning output. ${repairHint}` }]
          : messages;
        const completion = await withTenantModelReservation({
          scope:{...modelScope,connectedAccountId:'platform'},
          payload:{messages:attemptMessages},
          purpose:'complexity',
          modelId,
          estimatedInputTokens: estimateMessageTokens(attemptMessages),
          maximumOutputTokens,
          execute: dispatch => chatCompletion(modelId, dispatch.payload.messages as ChatMessage[], {
            beforeDispatch:dispatch.beforeDispatch,
            maxTokens: maximumOutputTokens,
            reasoningMode: 'none',
            temperature: 0,
            json: true,
            signal: opts.signal,
          }),
        });
        /* Canonical dispatch already verified the atomic usage receipt. */
        return completion.text;
      });
    },
    ...(universalTargetRepo ? {
      activeProjectContext: {
        repo: universalTargetRepo,
        branch: meta?.githubTargetBranch || 'main',
        projectRoot: meta?.projectRoot || '/',
      },
      writeTarget: {
        repo: universalTargetRepo,
        branch: meta?.githubTargetBranch || 'main',
        projectRoot: meta?.projectRoot || '/',
      },
    } : {}),
    ...(
  universalTargetRepo &&
  universalToken
    ? {
        commit:
          atomicGitHubCommit({
            token:
              universalToken,

            owner:
              universalTargetRepo
                .split(
                  '/',
                )[0]!,

            repo:
              universalTargetRepo
                .split(
                  '/',
                )[1]!,

            runId,

            baseBranch:
              meta
                ?.githubTargetBranch ||
              'main',

            onRecord:
              (
                record,
              ) => {
                universalCommit
                  .record =
                  record;
              },
          }),
      }
    : {}
),
    // A builder project saves a durable revision instead of writing to a GitHub repository.
    ...(opts.builder ? { commit: opts.builder.commit, builderBound: true } : {}),
  });
  if (!universal && opts.builder) {
    // Never fall through to the legacy generator for a builder project: it has no builder
    // persistence and would report a build that no durable revision backs.
    const disabled = new Error('The canonical engineering engine is not enabled for this project.') as Error & { code?: string };
    disabled.code = 'BUILDER_ENGINE_DISABLED';
    throw disabled;
  }
  if (universal) {
    const {
      result,
      routing,
      goalContract,
      buildContract,
    } = universal;    // Universal execution validates and atomically publishes a complete merged snapshot.
    // The user-facing artifact must describe only the real before/after diff; treating the
    // snapshot as the diff made a one-file edit appear to have changed every repository file.
        const universalFileTrail =
      buildFileTrail(
        prior.files,
        [...result.files],
      );

    const projectRunState =
      deriveProjectRunState({
        outcome:
          result.outcome,

        phaseReached:
          result.phaseReached,

        verified:
          result.verified,

        fileCount:
          result.files.length,

        commitSha:
          result.commitSha,

        reason:
          result.reason,

        blockers:
          result.blockers,

        publicationRequested:
  buildContract
    ?.delivery
    .publicationRequirement ===
  'REQUESTED',

        publicationStatus:
  result.publication
    ?.status,

publicationReason:
  result.publication
    ?.reason ??
  null,

        deploymentRequested:
          buildContract
            ?.delivery
            .deploymentRequirement ===
          'REQUESTED',
      });

    let softwareProject =
      buildContract
        ? createSoftwareProject({
            contract:
              buildContract,

            files:
              result.files,

            fileTrail:
              universalFileTrail,

                        lifecycle:
              projectRunState,

            architecture:
              result.plan
                ?.architecture ??
              null,

            recipe:
              result.plan
                ?.productIntelligence
                .recipe ??
              null,

            filePlan:
              result.plan
                ?.productIntelligence
                .filePlan ??
              null,

            verified:
              result.verified,

            evidence:
              result.evidence,

            reason:
              result.reason,

            blockers:
              result.blockers,

            repository:
              universalCommit.record
                ? {
                    owner:
                      universalCommit
                        .record
                        .owner,

                    repo:
                      universalCommit
                        .record
                        .repo,

                    branch:
                      universalCommit
                        .record
                        .branch,

                    baseBranch:
                      universalCommit
                        .record
                        .baseBranch,

                    commitSha:
                      result.commitSha,
                  }
                : null,
          })
        : null;

        let runtimePreview =
      null;

    if (
      softwareProject
    ) {
      const priorPreview=await new SupabaseProjectRuntimeStore(captureAdmittedRunAttempt(runId,opts.userId))
        .loadLatestRevision(opts.userId,softwareProject.projectId);
      softwareProject={...softwareProject,runtime:priorPreview?.project.runtime??null};
      await persistWorkerSoftwareProjectRevision(opts.userId,softwareProject);
      const livePreview =
        await startOrRefreshLivePreview({
          authority:captureAdmittedRunAttempt(runId,opts.userId),
          userId:
            opts.userId,

          project:
            softwareProject,

          runId,

          emit:
            (
              softwareEvent,
            ) => {
              emit(
                softwareRunEventToProgress(
                  softwareEvent,
                ),
              );
            },
        });

      softwareProject =
        livePreview.project;

      runtimePreview =
        livePreview.preview;
    }
    
        const projectRevision =
      softwareProject
        ? await persistWorkerSoftwareProjectRevision(
            opts.userId,
            softwareProject,
          )
        : null;

    if (
  softwareProject &&
  projectRevision?.saved
) {
  const delivery =
    deliveryStateForProject(
      softwareProject,
    );

  if (
    delivery.status ===
    'ready'
  ) {
    const deliveryEvent = {
      id:
        randomUUID(),

      runId,

      sequence:
        0,

      createdAt:
        new Date()
          .toISOString(),

      type:
        'delivery.ready' as const,

      status:
        'success' as const,

      title:
        'Project ready',

      summary:
        'The verified project is saved in Xroga and ready for download.',

      evidence: {
        projectId:
          softwareProject
            .projectId,
      },
    };

    emit(
      softwareRunEventToProgress(
        deliveryEvent,
      ),
    );

    await new SupabaseProjectRuntimeStore()
      .appendEvent({
        userId:
          opts.userId,

        projectId:
          softwareProject
            .projectId,

        sessionId:
          softwareProject
            .runtime
            ?.sessionId ??
          null,

        eventType:
          'delivery.ready',

        payload: {
          runId,

          revisionId:
            projectRevision
              .revisionId,

          revisionNumber:
            projectRevision
              .revisionNumber,

          archive:
            delivery.archive
              .href,

          status:
            'ready',
        },
      })
      .catch(
        (
          error,
        ) => {
          console.warn(
            '[delivery_ready_persist_failed]',

            error instanceof
              Error
              ? error.message
              : String(
                  error,
                ),
          );
        },
      );
  }
}
    
    emit({
      agent: 'architect',
      status: result.outcome === 'completed' ? 'done' : 'error',
      message: `Universal path: ${result.outcome} at ${result.phaseReached}. ${result.reason}`,
    });
    const universalSuccess =
      projectRunTransportSucceeded(
        result.outcome,
      );    const outputEnvelope: UniversalOutputEnvelope = {
      type: 'xroga.output', version: '1.0',
      status: universalSuccess ? 'completed' : result.outcome === 'failed' ? 'failed' : 'blocked',
      summary: result.reason,
      artifacts: universalFileTrail.map((entry, index) => ({
        id: `${runId}:file:${index}`,
        name: entry.path,
        mediaType: 'text/plain',
        sizeBytes: Buffer.byteLength(entry.after, 'utf8'),
        validation: [{ validator: 'universal-run', status: result.verified ? 'passed' : 'not_checked', detail: result.verified ? 'Validated by the universal run.' : 'The run did not establish complete validation.' }],
      })),
      evidence: result.evidence.map((entry) => ({ kind: entry.phase, detail: `${entry.statement}: ${entry.detail}` })),
      blockers: [...result.blockers], nextActions: result.blockers.length ? ['Resolve the reported blockers and retry.'] : [],
      provenance: { runId, projectContextKey: universalTargetRepo ? projectContextKey({ repo: universalTargetRepo, branch: meta?.githubTargetBranch || 'main', projectRoot: meta?.projectRoot || '/' }) : undefined },
    };
    const universalOutput: Record<string, unknown> = {
        // The typed artifact contract. Every frontend renderer keys off `type`, and this
        // object previously had none — so a run that produced real files and a real commit
        // rendered as nothing, with the text falling through to "Swarm task complete."
        //
        // Spread first so the descriptive fields below remain readable in the record and in
        // logs; `type` and `artifactVersion` come from the artifact and are not overwritten,
        // because none of the legacy keys share those names.
        ...buildEngineeringArtifact({
          outcome: result.outcome,
          phaseReached: result.phaseReached,
          verified: result.verified,
          reason: result.reason,
          blockers: result.blockers,
          commitSha: result.commitSha,
          files: universalFileTrail.map((entry) => ({
            path: entry.path,
            added: entry.added,
            removed: entry.removed,
            action: entry.action,
          })),
          evidence: result.evidence,
          repository: universalCommit.record,
        }, {
          // The last hop of the browser-evidence chain. Without this the execution result
          // carried the verdict and the artifact silently dropped it, so a user was told
          // "blocked" with no way to see that the reason was an unobserved page.
          ...(result.browserVerification ? { browserVerification: result.browserVerification } : {}),
        }),
                outputEnvelope,

        goalContract,

        buildContract,

        projectRunState,

        learningContext:
          result.plan
            ? {
                taxonomyId:
                  result.plan
                    .productIntelligence
                    .classification
                    ?.taxonomyId ??
                  null,

                surface:
                  result.plan
                    .productIntelligence
                    .classification
                    ?.surface ??
                  null,

                subtype:
                  result.plan
                    .productIntelligence
                    .classification
                    ?.subtype ??
                  null,

                domain:
                  result.plan
                    .productIntelligence
                    .classification
                    ?.domain ??
                  null,

                recipeId:
                  result.plan
                    .productIntelligence
                    .recipe
                    ?.id ??
                  null,

                goldenExampleIds:
                  result.plan
                    .productIntelligence
                    .goldenExamples
                    .map(
                      (
                        example,
                      ) =>
                        example.id,
                    ),

                framework:
                  result.plan
                    .architecture
                    .components[0]
                    ?.framework ??
                  null,

                runtime:
                  result.plan
                    .architecture
                    .components[0]
                    ?.runtime ??
                  null,

                adapterId:
                  result.plan
                    .architecture
                    .components[0]
                    ?.adapterId ??
                  null,

                verificationPhases: [
                  ...new Set(
                    result.plan
                      .validations
                      .map(
                        (
                          validation,
                        ) =>
                          validation.phase,
                      ),
                  ),
                ],

                learningDecision: {
                  ...result.plan
                    .productIntelligence
                    .learningDecision,

                  modelPreferenceApplied:
                    universal.routing
                      .learningDecision
                      ?.modelPreferenceApplied ??
                    false,

                  modelSampleSize:
                    universal.routing
                      .learningDecision
                      ?.modelSampleSize ??
                    0,

                  modelConfidence:
                    universal.routing
                      .learningDecision
                      ?.modelConfidence ??
                    null,

                  verificationPriorityApplied:
                    result.plan
                      .learningDecision
                      ?.verificationPriorityApplied ??
                    false,
                },
              }
            : null,

                ...(softwareProject
          ? {
              softwareProject,
            }
          : {}),

              ...(runtimePreview
          ? {
              runtimePreview,
            }
          : {}),

        ...(projectRevision
          ? {
              projectRevision,
            }
          : {}),

        projectFilesMode:
          'snapshot',

        universal: true,
        outcome: result.outcome,
        phaseReached: result.phaseReached,
        verified: result.verified,
        reason: result.reason,
        blockers: result.blockers,
        commitSha: result.commitSha,
        files: universalFileTrail.map((entry) => ({
          path: entry.path,
          added: entry.added,
          removed: entry.removed,
          action: entry.action,
        })),
                /*
         * Canonical workspace snapshot.
         *
         * projectFiles is now the COMPLETE current project.
         * fileTrail below remains only the before/after diff.
         *
         * slimOutputForSse still bounds transport size for large
         * repositories without changing the persisted canonical result.
         */
        projectFiles:
          [...result.files]
            .map(
              (file) => ({
                path:
                  file.path,

                content:
                  file.content,
              }),
            ),

        generatedFiles:
          universalFileTrail
            .filter(
              (entry) =>
                entry.action !==
                'deleted',
            )
            .map(
              (entry) =>
                entry.path,
            ),
        fileTrail: universalFileTrail.map((entry) => ({
          path: entry.path,
          before: entry.before,
          after: entry.after,
          added: entry.added,
          removed: entry.removed,
        })),
        evidence: result.evidence,
        ...(result.browserVerification ? { browserVerification: result.browserVerification } : {}),
        routing,
        // Observed from the write itself, not reconstructed. Present only when the run
        // actually committed, so its absence on a completed run is itself a signal.
        repository: universalCommit.record
          ? {
              owner: universalCommit.record.owner,
              repo: universalCommit.record.repo,
              branch: universalCommit.record.branch,
              baseBranch: universalCommit.record.baseBranch,
              branchCreated: universalCommit.record.branchCreated,
              startingHeadSha: universalCommit.record.startingHeadSha,
              resultingCommitSha: universalCommit.record.resultingCommitSha,
              verified: universalCommit.record.verified,
              manifest: universalCommit.record.manifest,
              pullRequest: universalCommit.record.pullRequest,
            }
          : null,
    };

    // Usage may legitimately be null here, because the universal path can refuse before
    // any model call. Recording zero tokens returns the user's real quota state rather
    // than a hand-built object that would drift from the real shape.
    const universalUsage = usageToTokenUsage(
      usage ?? (await getUsage(opts.userId)),
    );

    // Close the run record before returning.
    //
    // Every other terminal path in this function calls `completeRun`; this one returned
    // straight out, leaving the row at `status: running` with a null `completed_at`
    // forever. The build was over and nothing said so — the client polls that row, so the
    // spinner never cleared, and cancelling did nothing because there was no live run to
    // cancel, only a record that never closed.
    //
    // `success` is passed through rather than inferred, so a universal run that refused is
    // recorded as an error instead of a silent success with no commit.
    completeRun(runId, {
      output: universalOutput,
      featureCategory: 'universal',
      tokenUsage: universalUsage,
      success: universalSuccess,
    });

    return {
      runId,
      success: universalSuccess,
      featureCategory: 'universal',
      output: universalOutput,
      tokenUsage: universalUsage,
      route,
    };
  }

  // Past this line the legacy whole-project builder is the implementation path.
  //
  // `authorizeLegacyBuild` was written for §5 and then never called, which is worse than
  // not having written it: `LEGACY_WHOLE_PROJECT_BUILDER_ENABLED=disabled` silently did
  // nothing, so the flag read as a working safety control while the builder ran anyway.
  // A rollback switch that does not switch anything is the one kind of dead code that
  // actively misleads.
  //
  // The reason is `universal_path_not_selected` because that is what the early return
  // above establishes: reaching here means `tryUniversalBuild` produced no outcome.
  // `universalAlreadyImplemented` is false for the same reason, and passing it explicitly
  // keeps §29B's one-implementer-per-run invariant checkable rather than structural.
  try {
    authorizeLegacyBuild({
      runId,
      reason: 'universal_path_not_selected',
      universalAlreadyImplemented: false,
    });
  } catch (error) {
    // A disabled builder must produce a visible refusal, not an empty build that reads as
    // a model failure. The operator who set the flag needs to see their own decision in
    // the run record; anyone debugging needs to not go looking at the providers.
    const message = (error as Error).message;
    emit({
      agent: 'builder',
      status: 'legacy_builder_disabled',
      message,
      swarmStatusLabel: 'Refused',
      swarmActivity: 'No implementation path available',
      swarmTodos: todos('route'),
    });
    failRun(runId, message, 'error', { code: 'LEGACY_BUILDER_DISABLED' });
    return {
      runId,
      success: false,
      featureCategory: 'build',
      output: { type: 'error', error: message, code: 'LEGACY_BUILDER_DISABLED' },
      // No model was called, so this reports the user's real quota state rather than a
      // hand-built zero object that would drift from the shape every other path returns.
      tokenUsage: usageToTokenUsage(await getUsage(opts.userId)),
      route,
    };
  }

  const needsVercelEarly = !isNonWebFrameworkScaffold(scaffoldKindEarly);
  const earlyShipBlockers: string[] = [];
  if (!githubOkEarly) earlyShipBlockers.push('Connect GitHub to push code to your repo');
  if (needsVercelEarly && !vercelOkEarly) {
    earlyShipBlockers.push('Vercel publishing is temporarily unavailable');
  }
  if (isUpdate && githubOkEarly && !meta?.githubTargetRepo) {
    earlyShipBlockers.push(
      'Update mode needs your ship repo — we remember it after first ship, or pick it once in Terminal.',
    );
  }
  if (earlyShipBlockers.length) {
    emit({
      agent: 'deploy',
      status: 'ship_preflight',
      message: `Connect integrations now so this build can ship live: ${earlyShipBlockers[0]}`,
      swarmStatusLabel: 'Authorize',
      swarmActivity: earlyShipBlockers.join(' · '),
      swarmTodos: todos('route'),
      needsGitHub: !githubOkEarly,
      needsVercel: needsVercelEarly && !vercelOkEarly,
      needsRepoPick: Boolean(isUpdate && githubOkEarly && !meta?.githubTargetRepo),
    });
  } else {
    emit({
      agent: 'deploy',
      status: 'ship_preflight_ok',
      message: meta?.githubTargetRepo
        ? `Ship ready · target ${meta.githubTargetRepo}`
        : needsVercelEarly
          ? 'Ship ready · GitHub + managed Vercel publishing'
          : 'Ship ready · GitHub connected (desktop/extension/mobile)',
      swarmStatusLabel: 'Ship ready',
      swarmActivity: meta?.githubTargetRepo || 'Authorize OK',
      swarmTodos: todos('route'),
    });
  }

  // Optional one-time AI memo (GLM / DeepSeek Pro) — skipped when memory already has it
  if (
    isUpdate &&
    shouldGenerateAiSummary(
      userFacingPrompt,
      getProjectMemory(opts.userId, memoryRepo, meta?.githubTargetBranch),
      prior.files.length,
    )
  ) {
    emit({
      agent: 'analyst',
      status: 'summarizing',
      message: 'One-time project memo for cheaper future updates…',
      swarmStatusLabel: 'Memo',
      swarmActivity: 'Repository comprehension',
      swarmTodos: todos('route'),
    });
    await assertCanUseModel(
      opts.userId,
      prior.files.length >= 20 || route.kind === 'build_long_horizon'
        ? 'deepseek_v4_1_flash_1017'
        : 'deepseek_v4_1_flash_1017',
    );
    const memo = await summarizeRepoForUpdates({
      userId: opts.userId,
      dispatchScope:{...modelScope,connectedAccountId:'platform'},
      prompt: userFacingPrompt,
      projectName: prior.projectName,
      paths: prior.files.map((f) => f.path),
      sampleFiles: prior.files.slice(0, 6),
      preferLongContext: prior.files.length >= 20 || route.kind === 'build_long_horizon',
    });
    if (memo) {
      cachedSummary = memo.summary;
      usage = await getUsage(opts.userId);
      setProjectMemory({
        userId: opts.userId,
        repo: memoryRepo,
        branch: meta?.githubTargetBranch,
        projectName: prior.projectName,
        files: prior.files,
        aiSummary: memo.summary,
        aiSummaryModel: memo.modelId,
      });
    }
  }

  let researchBlock = '';
  let research: ResearchBundle | null = null;

  const needResearch = !explicitlyDisablesResearch(opts.prompt);

  if (needResearch) {
    researchState = 'active';

    emit({
      agent: 'research',
      status: 'checking',
      message: 'Checking whether current external evidence is needed…',
      swarmStatusLabel: 'Evidence',
      swarmActivity: 'Current-source check',
      swarmTodos: todos('research'),
    });

    const projectContext = [
      `Repository files: ${prior.files.length}`,
      cachedSummary
        ? `Project summary:\n${cachedSummary.slice(0, 2_000)}`
        : '',
      prior.files.length
        ? `Representative paths:\n${prior.files
            .slice(0, 30)
            .map((file) => file.path)
            .join('\n')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const web = await withProgressHeartbeat(
        {
          everyMs: 12_000,
          emit: (elapsedMs) =>
            emit({
              agent: 'research',
              status: 'checking',
              message: heartbeatMessage('current evidence', elapsedMs),
              swarmStatusLabel: 'Evidence',
              swarmTodos: todos('research'),
            }),
        },
        () =>
          runWebIntelligence({
            userId: opts.userId,
            dispatchScope:{...modelScope,connectedAccountId:'platform'},
            prompt: opts.prompt,
            projectContext,
            signal: opts.signal,
          }),
      );

      research = web.bundle;
      researchBlock = web.evidence;

      if(web.needsConfirmation){
        research=null;researchBlock='';researchState='pending';
        emit({agent:'research',status:'confirmation_required',message:`Review the exact external research request: [Review action](${web.reviewUrl}). No live evidence has been retrieved.`,swarmStatusLabel:'Research approval required',swarmActivity:'External research has not run',swarmTodos:todos('convert')});
      } else if (web.action === 'none') {
        research = null;
        researchState = 'skipped';

        emit({
          agent: 'research',
          status: 'skipped',
          message: 'No live evidence needed for this task',
          swarmStatusLabel: 'Evidence not needed',
          swarmActivity: 'Using project context',
          swarmTodos: todos('convert'),
        });
      } else if (!researchBlock) {
        research = null;
        researchState = 'skipped';

        emit({
          agent: 'research',
          status: 'skipped',
          message: 'Current evidence unavailable — continuing without inventing facts',
          swarmStatusLabel: 'Evidence unavailable',
          swarmActivity: 'Build continues',
          swarmTodos: todos('convert'),
        });
      } else {
        researchState = 'done';

        emit({
          agent: 'research',
          status: 'ready',
          message: `Current evidence ready · ${web.sourceCount} source(s)`,
          swarmStatusLabel: 'Evidence ready',
          swarmActivity: 'Verified public sources',
          swarmTodos: todos('convert'),
        });
      }
    } catch (error) {
      if(isTerminalModelFailure(error))throw error;
      console.warn(
        '[pipeline] web intelligence unavailable for build:',
        normalizeProviderError(error).safeMessage,
      );

      research = null;
      researchBlock = '';
      researchState = 'skipped';

      emit({
        agent: 'research',
        status: 'skipped',
        message: 'Current evidence unavailable — continuing without inventing facts',
        swarmStatusLabel: 'Evidence unavailable',
        swarmActivity: 'Build continues',
        swarmTodos: todos('convert'),
      });
    }
  }

  // Build/update with screenshot: image analysis → text brief for the builder.
  let designReference = '';
  if (preparedEarly.hasImages) {
    emit({
      agent: 'vision',
      status: 'analyzing',
      message: 'Reading attached image(s) for design and error context…',
      swarmStatusLabel: 'Vision',
      swarmActivity: 'Image analysis',
      swarmTodos: todos('convert'),
    });
    try {
      const vision = await callBuilderStream(
        'deepseek_v4_1_flash_1017',
        [
          { role: 'system', content: VISION_SYSTEM },
          {
            role: 'user',
            content: buildVisionUserContent(
              `User will build/update a product from this image. Extract UI structure, colors, typography, copy, and any errors visible.\n\nUser request:\n${userFacingPrompt}`,
              preparedEarly.images.map((i) => i.url),
              'high',
            ),
          },
        ],
        { userId: opts.userId, tenantContext, databaseProjectId:admittedDatabaseProjectId, modelRunAttempt:admittedModelAttempt,modelRepository:modelScope.repository, maxTokens: NATIVE_WORKSPACE_REASONING_RESERVE_TOKENS, reasoningMode: buildEffort({ prompt: userFacingPrompt }), temperature: 0.3, signal: opts.signal, onModelFallback: emitModelSwitch },
      );
      usage = await getUsage(opts.userId);
      designReference = `\n\nDESIGN / SCREENSHOT REFERENCE:\n${vision.text.slice(0, 6000)}`;
      emit({
        agent: 'vision',
        status: 'model_active',
        message: 'Image analysis complete',
        swarmStatusLabel: 'Vision ready',
        swarmActivity: 'Vision brief',
        swarmTodos: todos('convert'),
      });
    } catch (err) {
      console.warn('[pipeline] vision brief failed:', (err as Error).message);
    }
  }
  if (preparedEarly.documentBlock) {
    designReference += `\n\nATTACHED DOCUMENT TEXT:\n${preparedEarly.documentBlock.slice(0, 12000)}`;
  }

  // Cost-effective: only send targeted file contents to the builder
  const selection = isUpdate
    ? selectFilesForUpdate(prior.files, userFacingPrompt)
    : { selected: prior.files, skippedPaths: [] as string[], reason: '' };
  const focusedContext = prepareFocusedContext({
    files: prior.files,
    objective: userFacingPrompt,
    allowedFiles: selection.selected.map((file) => file.path),
    maximumTokens: intelligentPlan.contextStrategy.maximumContextTokens,
  });
  const implementationExecutionTask = implementationTask
    ? executionState.tasks.find((task) => task.id === implementationTask.id)
    : undefined;
  if (implementationExecutionTask) {
    implementationExecutionTask.requiredContextReferences = focusedContext.suppliedReferences;
    implementationExecutionTask.status = 'running';
    implementationExecutionTask.startedAt = new Date().toISOString();
  }
  const likelyDeletes = isUpdate
    ? guessDeletePaths(
        userFacingPrompt,
        prior.files.map((f) => f.path),
      )
    : [];

  emit({
    agent: 'converter',
    status: 'converting',
    message: isUpdate
      ? `Converting update into a patch brief… (${selection.reason || 'targeted files'})`
      : 'Converting your request into a builder brief…',
    swarmStatusLabel: 'Briefing',
    swarmActivity: 'Executable brief',
    swarmTodos: todos('convert'),
  });

  // Part 2 §18/§27 — the first production responsibility moved behind Black Hole.
  //
  // The converter previously ran unconditionally: a model call on every build that rewrote
  // requests which were frequently already unambiguous. `decideConversion` answers whether the
  // call is justified, and normalizes deterministically when it is not.
  //
  // Gated on the §39 cutover plan, which defaults to `legacy_only`. With the flag unset this
  // block behaves exactly as before — the migration ships dark and is turned on deliberately,
  // which is the whole point of §39's staged rollout.
  const converterRequest = isUpdate
    ? `INCREMENTAL UPDATE to existing project "${prior.projectName || 'current site'}". Apply only this change using SEARCH/REPLACE patches (or Delete File). Do not re-analyze the whole repo: ${opts.prompt}`
    : opts.prompt;

  const blackHolePlan = readCutoverPlan();
  const conversionAnalysis = analyzeTask({
    prompt: opts.prompt,
    projectId: opts.projectId ?? null,
    repositoryMutationRequested: true,
  });
  const conversionDecision = decideConversion({
    prompt: converterRequest,
    analysis: conversionAnalysis,
    complexity: assessBlackHoleComplexity({ prompt: converterRequest, analysis: conversionAnalysis }),
    researchBlock: researchBlock || undefined,
  });
  const skipConverter = blackHolePlan.runsBlackHole && !conversionDecision.convert;

  let converted: { instruction: string; inputTokens: number; outputTokens: number };
  if (skipConverter) {
    converted = {
      instruction: conversionDecision.normalizedInstruction,
      inputTokens: 0,
      outputTokens: 0,
    };
  } else {
    await assertCanUseModel(opts.userId, 'deepseek_v4_1_flash_1017');
    converted = await convertUserRequest(
      opts.userId,
      converterRequest,
      researchBlock || undefined,
      {...modelScope,connectedAccountId:'platform'},
    );
    usage = await getUsage(opts.userId);
  }

  // Architect agent — concrete file plan (real multi-agent stage).
  // Simple static landings use a deterministic plan (no extra OpenRouter wait).
  throwIfAborted();
  const scaffoldForArchitect = detectScaffoldKind(userFacingPrompt);
  const simpleStaticFastPath =
    !isUpdate &&
    scaffoldForArchitect === 'static' &&
    (route.kind === 'build_volume' || isSimpleStaticBuildPrompt(userFacingPrompt));
  const deterministicStaticUpdate = isUpdate
    ? applyDeterministicStaticUpdate(prior.files, userFacingPrompt)
    : null;
  const resilientStaticPath = simpleStaticFastPath || Boolean(deterministicStaticUpdate);

  emit({
    agent: 'architect',
    status: 'planning',
    message: resilientStaticPath
      ? 'Architect using static landing plan (fast path)…'
      : 'Architect planning file tree…',
    swarmStatusLabel: 'Architect',
    swarmActivity: resilientStaticPath ? 'Static fast path' : 'File plan',
    swarmTodos: todos('architect'),
  });
  let architectBlock = '';
  let architectPlanSummary: { stack: string; files: string[]; notes: string[] } | undefined;
  try {
    if (resilientStaticPath) {
      const plan = {
        stack: 'static',
        files: [
          { path: 'index.html', purpose: 'Landing page markup' },
          { path: 'styles.css', purpose: 'Styles and theme' },
          { path: 'script.js', purpose: 'Interactions' },
          { path: 'vercel.json', purpose: 'Static Vercel deploy' },
          { path: 'README.md', purpose: 'Project readme' },
        ],
        notes: ['Fast path — skipped LLM architect for simple static landing'],
        inputTokens: 0,
        outputTokens: 0,
        raw: '',
      };
      architectBlock = formatArchitectForBuilder(plan);
      architectPlanSummary = {
        stack: plan.stack,
        files: plan.files.map((f) => f.path),
        notes: plan.notes,
      };
      labelFromPlan(architectPlanSummary.files);
      emit({
        agent: 'architect',
        status: 'planned',
        message: `Plan: ${plan.stack} · ${plan.files.length} files (fast path)`,
        swarmStatusLabel: 'Architect',
        swarmActivity: plan.stack,
        swarmTodos: todos('architect'),
      });
    } else {
      await assertCanUseModel(opts.userId, 'deepseek_v4_1_flash_1017');
      // No fixed cap: the architect call ends when the model answers, when the person cancels, or when the provider
      // call itself fails. Cancelling still stops it at once.
      const plan = await Promise.race([
        runArchitectPlan({
          userId: opts.userId,
          dispatchScope:{...modelScope,connectedAccountId:'platform'},
          brief: converted.instruction,
          userPrompt: userFacingPrompt,
          isUpdate,
        }),
        new Promise<never>((_, reject) => {
          if (opts.signal?.aborted) reject(Object.assign(new Error('Build cancelled'), { code: 'BUILD_CANCELLED' }));
          opts.signal?.addEventListener(
            'abort',
            () => reject(Object.assign(new Error('Build cancelled'), { code: 'BUILD_CANCELLED' })),
            { once: true },
          );
        }),
      ]);
      usage = await getUsage(opts.userId);
      architectBlock = formatArchitectForBuilder(plan);
      architectPlanSummary = {
        stack: plan.stack,
        files: plan.files.map((f) => f.path),
        notes: plan.notes,
      };
      labelFromPlan(architectPlanSummary.files);
      emit({
        agent: 'architect',
        status: 'planned',
        message: `Plan: ${plan.stack} · ${plan.files.length} files`,
        swarmStatusLabel: 'Architect',
        swarmActivity: plan.stack,
        swarmTodos: todos('architect'),
      });
    }
  } catch (err) {
    const code = (err as Error & { code?: string }).code;
    if (code === 'BUILD_CANCELLED') throw err;
    console.warn('[pipeline] architect failed (continuing):', (err as Error).message);
    emit({
      agent: 'architect',
      status: 'skipped',
      message: 'Architect skipped — continuing to builder',
      swarmStatusLabel: 'Architect',
      swarmActivity: 'Skipped',
      swarmTodos: todos('build'),
    });
  }

  emit({
    agent: 'builder',
    status: 'building',
    message: isUpdate
      ? `Surgical update · ${selection.selected.length} files in context${prior.fromMemory ? ' · memory' : ''}`
      : 'Implementing the accepted outcome…',
    swarmStatusLabel: isUpdate ? 'Patching' : 'Building',
    swarmActivity: 'Focused implementation',
    swarmTodos: todos('build'),
  });

  const historyNote =
    history.length
      ? `\n\nRecent conversation context:\n${history
          .slice(-6)
          .map((h) => `${h.role}: ${h.content.slice(0, 6_000)}`)
          .join('\n')}`
      : '';

  const updateBlock =
    isUpdate
      ? `\n\n${incrementalUpdateContext(focusedContext.files, {
          allPaths: prior.files.map((f) => f.path),
          cachedSummary,
          selectionNote: selection.reason,
          likelyDeletes,
        })}`
      : '';

  // What this kind of product has to contain. Without it the builder infers
  // completeness for itself, which is how a dental-clinic page shipped with a hero and
  // nothing else.
  const blueprint = detectProductBlueprint(userFacingPrompt);
  const blueprintBlock = blueprint ? blueprintBriefForBuilder(blueprint) : '';
  if (blueprint) {
    emit({
      agent: 'architect',
      status: 'blueprint',
      message: `${blueprint.label} — ${blueprint.sections.filter((s) => s.priority === 'required').length} required sections`,
      swarmStatusLabel: 'Architect',
      swarmActivity: `Building a ${blueprint.label.toLowerCase()}`,
      swarmTodos: todos('architect'),
    });
  }

  const builderUser = `${converted.instruction}${architectBlock}${blueprintBlock}${historyNote}${
    researchBlock ? `\n\n${researchBlock}` : ''
  }${designReference}${updateBlock}\n\nOriginal user request:\n${opts.prompt}`;

  // Narrates the builder's stream as it arrives: which file is open, how far it has
  // got, what it finished at. This is the "show me the work" surface — every line is a
  // report of bytes that have already been received, never a prediction.
  const narrator = new BuildStreamNarrator();
  const narrate = (event: NarrationEvent) =>
    emit({
      agent: 'builder',
      status: event.kind === 'file_done' ? 'file_written' : 'writing_file',
      message: narrationLine(event),
      swarmStatusLabel: isUpdate ? 'Patching' : 'Building',
      swarmTodos: todos('build'),
    });

  // Item 6 — production build model selection moves behind the canonical router.
  //
  // `route.builder` came from a keyword table with hard-coded model names. The bridge computes
  // the Black Hole answer alongside it, records the comparison for shadow mode, and returns
  // whichever the current cutover stage says to use. With the flag unset this is `route.builder`
  // unchanged, so the build path behaves exactly as before.
  const buildSelection = selectBuildModel({
    userId: opts.userId,
    conversationId: opts.runId ?? null,
    projectId: opts.projectId ?? null,
    prompt: opts.prompt,
    legacyModel: route.builder,
    repositoryFileCount: prior.files?.length,
    previousFailures:
      buildOutcomeRoutingMemory
        .consecutiveFailures,
  });
  trace.setMeta({ buildRoute: { source: buildSelection.source, reason: buildSelection.reason } });

  let deterministicFiles: ProjectFile[] = [];
  let usedDeterministicScaffold = false;
  let builderProviderFailure: BuilderAttemptFailure | undefined;
  let result: ChatResult;
  try {
    result = await callBuilderStream(
      buildSelection.modelId,
      [
        { role: 'system', content: BUILDER_SYSTEM },
        { role: 'user', content: builderUser },
      ],
      {
        userId: opts.userId,
        // Private reasoning and the code share this limit, so the builder gets the model's whole room.
        maxTokens: WORKSPACE_ANSWER_MAX_OUTPUT_TOKENS,
        reasoningMode: buildEffort({ prompt: userFacingPrompt, complexity: meta?.semanticGoalContract?.contextComplexity, isUpdate }),
        tenantContext,databaseProjectId:admittedDatabaseProjectId,modelRunAttempt:admittedModelAttempt,modelRepository:modelScope.repository,
        temperature: isUpdate ? 0.3 : 0.45,
        onDelta: opts.onDelta,
        onStreamDelta: (delta) => {
          for (const event of narrator.push(delta)) narrate(event);
        },
        signal: opts.signal,
        onModelFallback: (from, to) => {
          emitModelSwitch(from, to);
        },
        credentialOverrides,
        onWaiting: ({ elapsedMs, model }) =>
          emit({
            agent: 'builder',
            status: 'awaiting_model',
            // §31: the model persona was user-visible here. The user does not act differently
            // on which model is slow, and naming it publishes fleet composition.
            message: heartbeatMessage(`${BLACK_HOLE_PUBLIC_NAME} to return code`, elapsedMs),
            swarmStatusLabel: isUpdate ? 'Patching' : 'Building',
            swarmTodos: todos('build'),
          }),
        validateResponse: (completion) => requireBuildArtifacts(completion.text, isUpdate),
      },
    );
  } catch (error) {
    const failure = classifyBuilderFailure(error);
    builderProviderFailure = failure;
    trace.setMeta({ builderFailure: failure, deterministicScaffold: { used: false } });
    throw error;
  }
  // A response cut short leaves a fence open; reporting the partial file is the
  // evidence that it was truncated.
  for (const event of narrator.finish()) narrate(event);

  emit({
    agent: 'builder',
    status: usedDeterministicScaffold ? 'local_source_ready' : 'model_active',
    message: usedDeterministicScaffold
      ? 'Local resilient project source ready'
      : 'Implementation route active',
    swarmStatusLabel: 'Building',
    swarmActivity: usedDeterministicScaffold
      ? 'Local resilient route'
      : result.modelId === buildSelection.modelId
        ? 'Primary route'
        : 'Compatible fallback',
    swarmTodos: todos('build'),
  });

  if (!usedDeterministicScaffold) {
    usage = await getUsage(opts.userId);
  }

  // Resolve output files: patches first, then full files, then classic site
  let nextFiles: ProjectFile[] = deterministicFiles;
  let previousFiles: ProjectFile[] = prior.files;
  let usedPatches = false;
  let deletedPaths: string[] = [];

  let patchFailures: string[] = [];
  let patchAborted = false;
  if (isUpdate && prior.files.length) {
    throwIfAborted();
    const patches = extractSearchReplacePatches(result.text);
    if (patches.length) {
      const applied = applyPatches(prior.files, patches);
      if (applied.failed.length) {
        // Do NOT half-apply — abort update to protect the live site
        patchFailures = applied.failureReasons;
        patchAborted = true;
        nextFiles = prior.files;
        usedPatches = false;
        emit({
          agent: 'reviewer',
          status: 'patch_aborted',
          message: `Aborted unsafe update — ${applied.failed.length} patch(es) missed SEARCH. Site unchanged.`,
          swarmStatusLabel: 'Aborted',
          swarmActivity: applied.failureReasons.slice(0, 2).join('; ') || 'SEARCH miss',
          swarmTodos: todos('build'),
        });
        trace.setMeta({ patchAborted: true, patchFailures });
      } else if (applied.applied.length) {
        nextFiles = applied.files;
        usedPatches = true;
      }
    }
    if (!patchAborted) {
      const modelDeletes = extractDeletePaths(result.text);
      if (modelDeletes.length) {
        const base = nextFiles.length ? nextFiles : prior.files;
        const removed = applyDeletes(base, modelDeletes);
        nextFiles = removed.files;
        deletedPaths = removed.deleted.filter((p) => prior.files.some((f) => f.path === p));
      }
    }
  }

  if (!nextFiles.length) {
    const extracted = extractProjectFiles(result.text);
    if (extracted.length) {
      nextFiles = isUpdate && prior.files.length ? mergeFileMaps(prior.files, extracted) : extracted;
    }
  }

  if (!nextFiles.length) {
    const site = extractSiteFiles(result.text);
    if (site) {
      nextFiles = landingFilesFromOutput(site.html, site.css, site.js);
      if (isUpdate && prior.files.length) nextFiles = mergeFileMaps(prior.files, nextFiles);
    }
  }

  // Recovery: incomplete update → keep prior and retry once with stricter patch prompt
  // Never recover after an explicit patch abort (protect sticky live repo).
  if (isUpdate && prior.files.length && !patchAborted) {
    const site = filesToSite(nextFiles);
    const bad =
      (!nextFiles.length && !deletedPaths.length) ||
      (site.html.trim().length > 0 &&
        site.html.length < (filesToSite(prior.files).html.length * 0.35) &&
        !usedPatches &&
        !deletedPaths.length);

    if (bad || (!nextFiles.length && !deletedPaths.length)) {
      emit({
        agent: 'builder',
        status: 'recovering',
        message: 'Update incomplete — retrying with stricter patch instructions…',
        swarmStatusLabel: 'Recovering',
        swarmActivity: 'Retry patch',
        swarmTodos: todos('build'),
      });
      try {
        const retry = await callBuilderStream(
          route.builder,
          [
            { role: 'system', content: BUILDER_SYSTEM },
            {
              role: 'user',
              content: `${incrementalUpdateContext(selection.selected, {
                allPaths: prior.files.map((f) => f.path),
                cachedSummary,
                selectionNote: selection.reason,
                likelyDeletes,
              })}\n\nUser update (MUST use SEARCH/REPLACE or Delete File only):\n${userFacingPrompt}`,
            },
          ],
          {
            userId: opts.userId,
            maxTokens: WORKSPACE_ANSWER_MAX_OUTPUT_TOKENS,
            reasoningMode: buildEffort({ prompt: userFacingPrompt, isUpdate }),
            tenantContext,databaseProjectId:admittedDatabaseProjectId,modelRunAttempt:admittedModelAttempt,modelRepository:modelScope.repository,
            temperature: 0.2,
            onDelta: opts.onDelta,
            signal: opts.signal,
            onModelFallback: emitModelSwitch,
            credentialOverrides,
            validateResponse: (completion) => requireBuildArtifacts(completion.text, true),
          },
        );
        usage = await getUsage(opts.userId);
        result = retry;
        const patches = extractSearchReplacePatches(retry.text);
        if (patches.length) {
          const applied = applyPatches(prior.files, patches);
          if (applied.failed.length) {
            // Same contract as primary path — never half-apply to sticky repo
            patchFailures = applied.failureReasons;
            patchAborted = true;
            nextFiles = prior.files;
            usedPatches = false;
            emit({
              agent: 'reviewer',
              status: 'patch_aborted',
              message: `Recovery aborted — ${applied.failed.length} patch(es) missed SEARCH. Site unchanged.`,
              swarmStatusLabel: 'Aborted',
              swarmActivity: applied.failureReasons.slice(0, 2).join('; ') || 'SEARCH miss',
              swarmTodos: todos('build'),
            });
            trace.setMeta({ patchAborted: true, patchFailures });
          } else if (applied.applied.length) {
            nextFiles = applied.files;
            usedPatches = true;
          }
        }
        if (!patchAborted && !nextFiles.length) {
          const extracted = extractProjectFiles(retry.text);
          if (extracted.length) nextFiles = mergeFileMaps(prior.files, extracted);
        }
      } catch (err) {
        console.warn('[pipeline] recovery retry failed:', (err as Error).message);
      }
      if (!patchAborted && !nextFiles.length) nextFiles = prior.files;
    }
  }

  const sitePreview = filesToSite(nextFiles);
  // Ensure classic trio exists for preview when only HTML-ish content
  if (!sitePreview.html.trim() && !isUpdate) {
    const site = extractSiteFiles(result.text);
    if (site && siteLooksComplete(site)) {
      nextFiles = landingFilesFromOutput(site.html, site.css, site.js);
    }
  }

  const finalSite = filesToSite(nextFiles);
  const hasPreviewable =
    finalSite.html.trim().length > 40 ||
    nextFiles.some((f) => f.path === 'package.json' || f.path.endsWith('.tsx'));

  if (!hasPreviewable && !nextFiles.length) {
    emit({
      agent: 'builder',
      status: 'complete',
      message: 'Response ready',
      swarmStatusLabel: 'Done',
      swarmActivity: 'Answer ready',
      swarmTodos: todos('done').map((t) => ({ ...t, status: 'done' as const })),
    });
    const chatOut = {
      type: 'chat',
      content: result.text,
      modelLabel: 'Xroga AI',
      webSources: research?.sources,
    };
    const chatUsage = usageToTokenUsage(usage!);
    completeRun(runId, { output: chatOut, featureCategory: 'chat', tokenUsage: chatUsage });
    return {
      runId,
      success: true,
      featureCategory: route.kind === 'research' ? 'deep_research' : 'chat',
      output: chatOut,
      tokenUsage: chatUsage,
      followUps: isBuildPrompt(opts.prompt)
        ? ['Try again with more detail', 'Ask for HTML/CSS/JS output']
        : ['Ask a follow-up', 'Start a full build'],
      route,
    };
  }

  // Ensure landing trio for sandbox when we have html (skip for Expo/Next source trees)
  const isFrameworkOut = nextFiles.some(
    (f) =>
      f.path === 'package.json' ||
      f.path.startsWith('app/') ||
      f.path === 'app.json',
  );
  if (!isFrameworkOut) {
    if (finalSite.html.trim() && !nextFiles.some((f) => f.path === 'index.html')) {
      nextFiles = mergeFileMaps(
        nextFiles,
        landingFilesFromOutput(finalSite.html, finalSite.css, finalSite.js),
      );
    } else if (finalSite.html.trim()) {
      const synced = landingFilesFromOutput(finalSite.html, finalSite.css, finalSite.js);
      nextFiles = mergeFileMaps(synced, nextFiles);
    }
  }

  const projectName = isUpdate
    ? prior.projectName || projectNameFromPrompt(userFacingPrompt)
    : projectNameFromPrompt(userFacingPrompt);

  // New builds: merge deterministic scaffold under AI output
  // so user vault keys can power live /api routes and mobile/extension/desktop ship complete.
  let productScaffoldKind: ScaffoldKind = 'static';

  // A model/provider failure must remain a visible failure. Substituting a generic local
  // project here made an unrelated website look like a successful answer to an arbitrary
  // software request. Scaffolds may still supply required framework support beneath real
  // generated files, but they can never be the result when generation produced nothing.

  if (!isUpdate && nextFiles.length && !usedDeterministicScaffold) {
    const scaffoldKind = detectScaffoldKind(userFacingPrompt);
    productScaffoldKind = scaffoldKind;
    if (
      scaffoldKind === 'nextjs' ||
      scaffoldKind === 'expo' ||
      scaffoldKind === 'chrome' ||
      scaffoldKind === 'electron'
    ) {
      const { files: scaffoldFiles } = buildScaffoldForPrompt({
        prompt: userFacingPrompt,
        projectName,
      });
      nextFiles = mergeScaffoldWithGenerated(scaffoldFiles, nextFiles);
      const integrity = ensureScaffoldIntegrity(scaffoldKind, scaffoldFiles, nextFiles);
      nextFiles = integrity.files;
      const features = detectScaffoldFeatures(userFacingPrompt);
      const featureBits = [
        features.crypto ? 'crypto prices + wallet demo' : null,
        features.agent ? 'automation agent + cron' : null,
      ].filter(Boolean);
      const scaffoldMessage =
        scaffoldKind === 'expo'
          ? 'Merged Android/iOS Expo scaffold under your build'
          : scaffoldKind === 'chrome'
            ? 'Merged Chrome MV3 extension scaffold (+ release zip after push)'
            : scaffoldKind === 'electron'
              ? 'Merged Electron desktop scaffold (+ GitHub Releases trigger)'
              : featureBits.length
                ? `Merged Next.js scaffold with ${featureBits.join(' · ')}`
                : 'Merged Next.js auth/API scaffold (vault keys → Vercel env)';
      emit({
        agent: 'builder',
        status: 'scaffolding',
        message:
          integrity.restored.length > 0
            ? `${scaffoldMessage} · restored ${integrity.restored.length} critical file(s)`
            : scaffoldMessage,
        swarmStatusLabel: 'Scaffold',
        swarmActivity: featureBits.length ? featureBits.join(', ') : scaffoldKind,
        swarmTodos: todos('build'),
      });
    }
  } else if (nextFiles.length) {
    // Updates: infer kind from tree so ship rules stay correct
    if (nextFiles.some((f) => f.path === 'manifest.json')) productScaffoldKind = 'chrome';
    else if (nextFiles.some((f) => f.path === 'app.json')) productScaffoldKind = 'expo';
    else {
      const pkg = nextFiles.find((f) => f.path === 'package.json')?.content ?? '';
      if (/"electron"/i.test(pkg) && !/"next"/i.test(pkg)) productScaffoldKind = 'electron';
      else if (/"next"/i.test(pkg)) productScaffoldKind = 'nextjs';
    }
  }

  const isNonWebProduct = isNonWebFrameworkScaffold(productScaffoldKind);

  // A complete standalone HTML response may be followed by zero-byte classic asset
  // fences. They are not part of the runnable product unless the HTML references them.
  // Remove only unreferenced placeholders before preview, QA, persistence and shipping;
  // referenced empty assets remain present and continue to fail structural validation.
  if (!isUpdate) {
    nextFiles = repairReferencedEmptyClassicAssets(pruneUnusedEmptyAssets(nextFiles));
  }

  previousFiles = prior.files.length ? prior.files : landingFilesFromOutput('', '', '');

  // Deliver code to the client IMMEDIATELY — do not wait for QA/GitHub/Vercel.
  // Users were billed for LLM then saw "Connecting…" until the ship phase dropped SSE.
  {
    const readySite = filesToSite(nextFiles);
    const previewOutput: Record<string, unknown> = {
      type: 'landing_page',
      html: readySite.html,
      css: readySite.css,
      js: readySite.js,
      projectName,
      generatedFiles: nextFiles.map((f) => f.path),
      fileCount: nextFiles.length,
      scaffoldKind: productScaffoldKind,
      userPrompt: userFacingPrompt,
      isUpdate,
      shipPending: true,
      // Nothing has installed, compiled, typechecked or run at this point — the builder
      // has only just responded. This payload used to carry `buildOk: true`, which made
      // "we generated files" and "the build passed" the same claim to every consumer of
      // the preview. The lifecycle state says what is actually true, and it cannot reach
      // `verified` without passing through `testing` first.
      verificationState: 'generated_unverified',
      verificationDetail: describeVerificationState('generated_unverified'),
      message: isUpdate
        ? `Updated **${projectName}** — preview ready (not verified yet); running checks…`
        : `**${projectName}** code generated — preview below (not verified yet); running checks…`,
      changesSummary: [
        `Generated ${nextFiles.length} file(s)`,
        detectScaffoldKind(userFacingPrompt) !== 'static'
          ? `Scaffold: ${productScaffoldKind}`
          : 'Static landing',
        'Not verified yet — checks have not run',
        'Ship in progress (GitHub / Vercel)',
      ],
      modelLabel: 'Xroga AI',
    };
    try {
      opts.onCodeReady?.(previewOutput);
    } catch (err) {
      console.warn('[pipeline] onCodeReady failed:', (err as Error).message);
    }
    emit({
      agent: 'builder',
      status: 'code_ready',
      message: `${projectName} — code generated (not verified yet)`,
      swarmStatusLabel: 'Generated — not verified',
      swarmActivity: `${nextFiles.length} files`,
      swarmTodos: todos('build'),
    });
  }

  // QA review loop
  emit({
    agent: 'qa',
    status: 'reviewing',
    message: 'Reviewing build quality…',
    swarmStatusLabel: 'QA',
    swarmActivity: 'Independent review',
    swarmTodos: todos('qa'),
  });
  throwIfAborted();
  const siteForQa = filesToSite(nextFiles);
  // The reviewer returns a short verdict and shares its limit with its thinking, so it stays at none whatever the build's level.
  const reviewEffort = 'none' as const;
  await assertCanUseModel(opts.userId, reviewerModel);
  emit({
    agent: 'reviewer',
    status: 'reviewing',
    message: 'Multi-agent review — structure + quality…',
    swarmStatusLabel: 'Reviewer',
    swarmActivity: 'Static validate + QA',
    swarmTodos: todos('qa'),
  });
  // Parallel-ish reviewer: static structure + LLM QA together
  const staticPre = staticValidateProject(nextFiles);
  // The commit the reviewed files came from. The review runs before anything is pushed, so
  // the honest value is the base the changes were made against, not the commit they become.
  const baseCommitSha = getProjectMemory(
    opts.userId,
    memoryRepo,
    meta?.githubTargetBranch,
  )?.commitSha;
  // Weak places and unsafe packages this build brings in, looked for while the reviewer reads.
  const inspect = () => inspectBuild(nextFiles, isUpdate ? previousFiles : []);
  const inspecting = inspect();
  let qa = await reviewBuildOutput({
    dispatchScope:{...modelScope,connectedAccountId:'platform'},
    prompt: userFacingPrompt,
    html: siteForQa.html,
    css: siteForQa.css,
    js: siteForQa.js,
    isUpdate,
    files: nextFiles,
    reviewerModel,
    acceptanceCriteria: intelligentPlan.classification.reasoning,
    architectureSummary: cachedSummary || undefined,
    changedFiles: buildFileTrail(previousFiles, nextFiles).map((entry) => entry.path),
    securitySensitiveContext: intelligentPlan.classification.requiredCapabilities.filter((capability) => /security|auth|payment|blockchain/i.test(capability)),
    commitSha: baseCommitSha,
    effort: reviewEffort,
  });
  if (!staticPre.ok) {
    qa = {
      ...qa,
      ok: false,
      issues: [...staticPre.issues, ...qa.issues],
      fixHints: [...staticPre.fixHints, ...qa.fixHints],
    };
  }
  // They go to the same one repair pass as the reviewer's own remarks and never block a ship. A reviewer that could not be
  // reached stays recognisable as that: its result is left as it is, and the findings are told at the end.
  let inspected = await inspecting;
  if (inspected.problems.length && !qaWasUnavailable(qa)) qa = { ...qa, issues: [...qa.issues, ...inspected.problems], fixHints: [...qa.fixHints, ...inspected.problems] };
  if (qa.inputTokens || qa.outputTokens) {
    usage = await getUsage(opts.userId);
  }

  // Does the delivered product actually contain what this kind of product needs?
  // Reported and fed to the repair pass, never used to block a ship: section detection
  // reads generated markup for evidence, and a heuristic that can block would
  // eventually discard a working product — which this pipeline has already done once,
  // over an npm timeout.
  const blueprintGaps = blueprint ? missingBlueprintSections(blueprint, nextFiles) : [];
  // What the reviewer itself asked to change, before any section guess is added to the hints.
  const reviewerHints = [...qa.fixHints];
  if (blueprint && blueprintGaps.length) {
    qa = {
      ...qa,
      fixHints: [
        ...qa.fixHints,
        ...blueprintGaps.map((gap) => `Add the missing ${blueprint.label.toLowerCase()} section: ${gap.requirement}`),
      ],
    };
    emit({
      agent: 'reviewer',
      status: 'blueprint_gaps',
      message: describeBlueprintGaps(blueprint, blueprintGaps),
      swarmStatusLabel: 'Incomplete',
      swarmTodos: todos('qa'),
    });
  } else if (blueprint) {
    emit({
      agent: 'reviewer',
      status: 'blueprint_complete',
      message: `Every expected ${blueprint.label.toLowerCase()} section is present.`,
      swarmStatusLabel: 'Reviewer',
      swarmTodos: todos('qa'),
    });
  }

  const qaHadFailuresBeforeCompile = !qa.ok;

  // Real validation: dependency install, typecheck, and required framework production build.
  throwIfAborted();
  emit({
    agent: 'compiler',
    status: 'compiling',
    message: 'Production validate — install, typecheck, framework build…',
    swarmStatusLabel: 'Compile',
    swarmActivity: 'Sandbox production build',
    swarmTodos: todos('compile'),
  });
  executionState.currentWorkingSnapshot=nextFiles.map(file=>({...file}));
  await executionStore.save(executionState);
  let compile = await compileValidateProject(nextFiles, { signal: opts.signal });
  if (!compile.skipped && !compile.ok) {
    qa = {
      ...qa,
      ok: false,
      issues: [...qa.issues, ...compile.issues.map((i) => `compile: ${i}`)],
      fixHints: [
        ...qa.fixHints,
        'Fix TypeScript/compile errors before ship',
        ...compile.issues.slice(0, 3),
      ],
    };
    emit({
      agent: 'compiler',
      status: 'compile_failed',
      message: compile.issues.slice(0, 3).join('; ') || 'Compile failed',
      swarmStatusLabel: 'Compile failed',
      swarmActivity: 'Production build',
      swarmTodos: todos('compile'),
    });
  } else {
    emit({
      agent: 'compiler',
      status: compile.skipped ? 'skipped' : 'compiled',
      message: compile.skipped
        ? 'Compile skipped (static site)'
        : `Compile OK · install ${compile.installOk ? '✓' : '✗'} · tsc ${compile.tscOk ? '✓' : '✗'}`,
      swarmStatusLabel: compile.skipped ? 'Compile skip' : 'Compiled',
      swarmActivity: compile.skipped ? 'Static site' : 'Production build',
      swarmTodos: todos('compile'),
    });
  }
  trace.setMeta({ compile: { ok: compile.ok, skipped: compile.skipped, issues: compile.issues } });
  if (!usedDeterministicScaffold) {
    recordModelValidation(result.modelId, qa.ok && (compile.ok || compile.skipped));
  }

  const compileNeedsCodeRepair = validationFailureNeedsCodeRepair(compile);

  // One fix pass if QA/source validation failed and we have fix hints. A pure
  // registry/install timeout is an infrastructure blocker, not a reason to
  // spend another model call changing otherwise-unproven source files.
  // A reviewer outage is not a code defect. On run `dca6799a` the reviewer was down
  // and the compile failure was a registry timeout, and the pipeline still spent four
  // and a half minutes asking a model to repair source files that nothing had found
  // fault with.
  const qaOutage = qaWasUnavailable(qa);
  let repairLoops = 0;
  // A passing review that still names problems is fixed too, not only listed for the reader.
  const polishing = qa.ok && qa.issues.length > 0 && !qaOutage;
  const beforeFix = { files: nextFiles, qa, compile, inspected };
  if (
    (polishing || (!qa.ok && qa.fixHints.length > 0 && (qaHadFailuresBeforeCompile || compileNeedsCodeRepair))) &&
    !patchAborted &&
    !opts.signal?.aborted &&
    !(qaOutage && !compileNeedsCodeRepair)
  ) {
    const hints = polishing ? (reviewerHints.length ? reviewerHints : qa.issues) : qa.fixHints;
    // The repair sees every file it may change, so it never rewrites a script it has not read.
    const currentFiles = nextFiles.map((f) => `### ${f.path}\n\`\`\`\n${f.content}\n\`\`\``).join('\n\n').slice(0, 150_000);
    repairLoops += 1;
    emit({
      agent: 'builder',
      status: 'fixing',
      message: 'QA found issues — applying fix pass…',
      swarmStatusLabel: 'Fixing',
      swarmActivity: qa.issues.slice(0, 2).join('; ') || 'QA fixes',
      swarmTodos: todos('qa'),
    });
    try {
      const fixPrompt = isUpdate
        ? `${incrementalUpdateContext(nextFiles)}\n\nQA issues to fix with SEARCH/REPLACE:\n${qa.issues.map((i) => `- ${i}`).join('\n')}\nHints:\n${hints.map((h) => `- ${h}`).join('\n')}`
        : `Fix these QA issues in the project. Change only what they need and keep everything else. Return each changed file in full with path fences.\nIssues:\n${qa.issues.map((i) => `- ${i}`).join('\n')}\nHints:\n${hints.map((h) => `- ${h}`).join('\n')}\n\nCurrent files:\n${currentFiles}`;

      const failureText = [...qa.issues, ...compile.issues].join('\n');
      const repairCategory = classifyFailure(failureText);
      // Item 7 — repairs route through the canonical layer, which classifies the failure and
      // bounds the scope. The legacy selection remains the fallback so a stage rollback
      // restores the previous behaviour exactly.
      const repairSelection = selectRepairModelThroughBlackHole({
        userId: opts.userId,
        conversationId: opts.runId ?? null,
        projectId: opts.projectId ?? null,
        failureMessage: failureText,
        prompt: opts.prompt,
        attempt: 1,
        exclude: [result.modelId],
        legacyModel: legacySelectRepairModel(repairCategory, [result.modelId]) ?? buildSelection.modelId,
      });
      const repairModel = repairSelection.modelId;
      trace.setMeta({
        repairRoute: {
          category: repairCategory,
          scope: repairSelection.scope,
          source: repairSelection.source,
          modelChanged: repairModel !== result.modelId,
          evidenceItems: qa.issues.length + compile.issues.length,
        },
      });
      const fixResult = await callBuilderStream(
        repairModel,
        [
          { role: 'system', content: BUILDER_SYSTEM },
          { role: 'user', content: fixPrompt },
        ],
        {
          userId: opts.userId,
          maxTokens: WORKSPACE_ANSWER_MAX_OUTPUT_TOKENS,
          // Shared two-failure ladder: the first build and each earlier repair that left a failed check count as failed attempts.
          // Polishing a build that passed stays quick.
          reasoningMode: polishing ? 'none' : effortForRequest(userFacingPrompt, repairLoops),
          tenantContext,databaseProjectId:admittedDatabaseProjectId,modelRunAttempt:admittedModelAttempt,modelRepository:modelScope.repository,
          temperature: 0.25,
          onDelta: opts.onDelta,
          signal: opts.signal,
          onModelFallback: emitModelSwitch,
          credentialOverrides,
          validateResponse: (completion) => requireBuildArtifacts(completion.text, isUpdate),
        },
      );
      usage = await getUsage(opts.userId);

      if (isUpdate) {
        const patches = extractSearchReplacePatches(fixResult.text);
        if (patches.length) {
          const qaBase = nextFiles;
          const applied = applyPatches(qaBase, patches);
          if (applied.failed.length) {
            // Do not half-apply QA patches onto a sticky update
            emit({
              agent: 'reviewer',
              status: 'qa_patch_skipped',
              message: `QA fix skipped — ${applied.failed.length} patch(es) missed SEARCH. Keeping prior update files.`,
              swarmStatusLabel: 'QA patch skip',
              swarmActivity: applied.failureReasons.slice(0, 2).join('; ') || 'SEARCH miss',
              swarmTodos: todos('qa'),
            });
          } else if (applied.applied.length) {
            nextFiles = applied.files;
          }
        } else {
          const extracted = extractProjectFiles(fixResult.text);
          if (extracted.length) nextFiles = mergeFileMaps(nextFiles, extracted);
        }
      } else {
        const extracted = extractProjectFiles(fixResult.text);
        if (extracted.length) nextFiles = mergeFileMaps(nextFiles, extracted);
        else {
          const site = extractSiteFiles(fixResult.text);
          if (site?.html) {
            nextFiles = mergeFileMaps(
              nextFiles,
              landingFilesFromOutput(site.html, site.css, site.js),
            );
          }
        }
      }

      if (!isUpdate) {
        nextFiles = repairReferencedEmptyClassicAssets(pruneUnusedEmptyAssets(nextFiles));
      }

      const reQaSite = filesToSite(nextFiles);
      qa = await reviewBuildOutput({
        dispatchScope:{...modelScope,connectedAccountId:'platform'},
        prompt: userFacingPrompt,
        html: reQaSite.html,
        css: reQaSite.css,
        js: reQaSite.js,
        isUpdate,
        files: nextFiles,
        reviewerModel,
        acceptanceCriteria: intelligentPlan.classification.reasoning,
        architectureSummary: cachedSummary || undefined,
        changedFiles: buildFileTrail(previousFiles, nextFiles).map((entry) => entry.path),
        validationResults: [{ kind: 'production_build', ok: compile.ok, command: compile.buildCommand, exitCode: compile.buildExitCode }],
        // The second look stays quick: on high effort its thinking used the whole limit and returned no verdict.
        effort: reviewEffort,
      });
      if (qa.inputTokens || qa.outputTokens) {
        usage = await getUsage(opts.userId);
      }
      inspected = await inspect();
      // Re-compile after fix pass
      executionState.currentWorkingSnapshot=nextFiles.map(file=>({...file}));
      await executionStore.save(executionState);
      compile = await compileValidateProject(nextFiles, { signal: opts.signal });
      if (!compile.skipped && !compile.ok) {
        qa = {
          ...qa,
          ok: false,
          issues: [...qa.issues, ...compile.issues.map((i) => `compile: ${i}`)],
        };
      }
      recordModelValidation(fixResult.modelId, qa.ok && (compile.ok || compile.skipped));
    } catch (err) {
      console.warn('[pipeline] QA fix pass failed:', normalizeProviderError(err).safeMessage);
      if (polishing) ({ files: nextFiles, qa, compile, inspected } = beforeFix);
    }
    // A build that already passed is never made worse: an improvement is kept only if it passes as well.
    if (polishing && !(qa.ok && (compile.ok || compile.skipped))) ({ files: nextFiles, qa, compile, inspected } = beforeFix);
  } else if (!qa.ok && !opts.signal?.aborted && !compileNeedsCodeRepair) {
    emit({
      agent: 'compiler',
      status: 'repair_skipped',
      message: qaOutage
        ? 'The reviewer and the dependency install were both unavailable. Editing the code cannot repair either, so the build continues to ship.'
        : 'Dependency installation timed out. Code repair was skipped because it cannot repair a package-registry or network timeout.',
      swarmStatusLabel: 'Not verified here',
      swarmActivity: 'Infrastructure unavailable',
      swarmTodos: todos('compile'),
    });
  }

  executionState.currentWorkingSnapshot = nextFiles;
  executionState.changedFiles = buildFileTrail(previousFiles, nextFiles).map((entry) => entry.path);
  executionState.validationResults.push({
    class: 'framework_production_build', command: compile.buildCommand,
    exitCode: compile.buildExitCode, ok: compile.ok,
    safeOutputSummary: compile.ok ? 'Production validation passed' : compile.issues.slice(0, 4).join('; '),
    timestamp: new Date().toISOString(), taskId: implementationTask?.id,
  });
  if (implementationTask) transitionTask(executionState, implementationTask.id, qa.ok && productionValidationAllowsDeployment(compile) ? 'completed' : 'failed', {
    evidence: qa.ok && productionValidationAllowsDeployment(compile) ? [{
      id: randomUUID(), kind: 'validated_implementation', summary: `${executionState.changedFiles.length} changed files passed required validation`, timestamp: new Date().toISOString(),
    }] : undefined,
    blocker: qa.ok ? compile.issues.join('; ') : qa.issues.join('; '),
  });
  if (reviewerTask) {
    executionState.reviewer = { provider: MODELS[reviewerModel].provider, model: reviewerModel, taskId: reviewerTask.id };
    executionState.reviewFindings = qa.findings.map((finding) => ({ id: randomUUID(), ...finding, resolved: false }));
    transitionTask(executionState, reviewerTask.id, qa.ok ? 'completed' : 'failed', {
      evidence: qa.ok ? [{ id: randomUUID(), kind: 'independent_review', summary: 'Independent reviewer completed structured review', timestamp: new Date().toISOString() }] : undefined,
      blocker: qa.ok ? undefined : qa.issues.join('; '),
    });
  }
  await executionStore.save(executionState);

  await recordRoutingOutcome(tenantContext, {
    runId,
    userId: opts.userId,
    taskClass: implementationTask?.taskClass ?? route.kind,
    modelId: result.modelId,
    mode: intelligentPlan.mode,
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
    patchApplied: usedPatches,
    typecheckOk: compile.skipped ? undefined : compile.tscOk,
    buildOk: compile.ok,
    reviewOk: qa.ok,
    requiredCapabilities: intelligentPlan.classification.requiredCapabilities,
    provider: usedDeterministicScaffold ? 'xroga-local' : MODELS[result.modelId].provider,
    providerFailureType: usedDeterministicScaffold
      ? builderProviderFailure ?? 'no_executable_artifacts'
      : undefined,
    repairLoops,
    modelSwitches,
    recoverySucceeded:
      repairLoops > 0 ? qa.ok && (compile.ok || compile.skipped) : undefined,
  });

  const fileTrail = buildFileTrail(
    isUpdate ? previousFiles : previousFiles.map((f) => ({ ...f, content: '' })),
    nextFiles,
  ).filter((f) => !f.path.endsWith('README.md'));

  const effectiveTrail =
    isUpdate && fileTrail.length === 0
      ? [
          {
            path: 'index.html',
            before: previousFiles.find((f) => f.path === 'index.html')?.content ?? '',
            after: nextFiles.find((f) => f.path === 'index.html')?.content ?? '',
            added: 0,
            removed: 0,
          },
        ]
      : fileTrail;

  const changedFiles = isUpdate
    ? nextFiles.filter((f) => {
        const prev = previousFiles.find((p) => p.path === f.path)?.content ?? '';
        return prev !== f.content;
      })
    : nextFiles;

  // What is still open after the repair is told, not hidden.
  const stillOpen = [...inspected.problems, ...inspected.notes].slice(0, 4).map((one) => `Security: ${one}`);
  const changesSummary = isUpdate
    ? [
        ...stillOpen,
        ...(prior.fromMemory ? ['Used project memory (no full repo re-read)'] : []),
        ...(usedPatches ? ['Applied surgical SEARCH/REPLACE patches'] : []),
        ...(deletedPaths.length ? [`Deleted ${deletedPaths.join(', ')}`] : []),
        ...(patchFailures.length
          ? [`Skipped unsafe patches: ${patchFailures.slice(0, 3).join('; ')}`]
          : []),
        ...(selection.reason ? [selection.reason] : []),
        ...changesFromTrail(effectiveTrail, userFacingPrompt),
        ...(qa.issues.length ? [`QA notes: ${qa.issues.slice(0, 2).join('; ')}`] : []),
      ]
    : [
        `Built ${projectName}`,
        ...stillOpen,
        `${nextFiles.length} project files`,
        ...(detectScaffoldKind(userFacingPrompt) !== 'static'
          ? [`Scaffold: ${detectScaffoldKind(userFacingPrompt)}`]
          : []),
        ...(qa.issues.length ? [`QA notes: ${qa.issues.slice(0, 2).join('; ')}`] : []),
      ];

  // Server-side GitHub push + Vercel deploy
  let githubRepoUrl: string | undefined;
  let githubRepoName = meta?.githubTargetRepo;
  let githubPushConfirmed = false;
  let githubPushError: string | undefined;
  let commitSha: string | undefined;
  const priorCommitSha = baseCommitSha;
  let githubBranch = meta?.githubTargetBranch || 'main';
  let deployUrl = '';
  let deployVerified = false;
  let vercelPreviewUrl: string | undefined;
  const executionEvidence: OperationEvidence[] = [];

  // Placeholders only (.env.example / SECRETS.md) — never plaintext vault secrets in Git
  // A plain static site reads no keys, so it gets no key files.
  const hasAppRuntime = nextFiles.some((f) => f.path.endsWith('package.json'));
  if (hasAppRuntime) try {
    const secretDocs = await buildProviderEnvFiles(opts.userId);
    if (secretDocs.length) {
      const byPath = new Map(nextFiles.map((f) => [f.path, f]));
      for (const f of secretDocs) byPath.set(f.path, f);
      nextFiles = Array.from(byPath.values());
    }
  } catch (err) {
    console.warn('[pipeline] secret docs skipped:', (err as Error).message);
  }

  // Auto-provision user's Supabase (schema + AI memory + storage) when connected
  try {
    const { readUserSupabaseBundle } = await import('../services/integrations/userProviderKeys.js');
    const { provisionUserSupabase } = await import('../services/integrations/supabaseProvision.js');
    const bundle = await readUserSupabaseBundle(opts.userId);
    const sbUrl = bundle?.projectUrl, sbService = bundle?.serviceRoleKey, sbDb = bundle?.dbPassword;
    const { getUserSupabaseManagementToken } = await import(
      '../services/integrations/supabaseProvision.js'
    );
    const sbPat = await getUserSupabaseManagementToken(opts.userId, tenantContext);
    if (sbUrl && sbService && (sbPat || sbDb)) {
      emit({
        agent: 'deploy',
        status: 'provisioning_supabase',
        message: 'Preparing the exact Supabase schema and private storage action for review.',
        swarmStatusLabel: 'Supabase',
        swarmActivity: 'Auto-provision',
      });
      const provisioned = await provisionUserSupabase({
        userId: opts.userId, tenantContext, signal:opts.signal,
        projectUrl: sbUrl,
        serviceRoleKey: sbService,
        accessToken: sbPat || undefined,
        dbPassword: sbDb || undefined,
        projectName,
      });
      if (provisioned.needsConfirmation && provisioned.reviewUrl) {
        emit({agent:'deploy',status:'confirmation_required',message:`Review the exact Supabase setup: [Review action](${provisioned.reviewUrl}). Schema and storage changes require confirmation.`,swarmStatusLabel:'Approval required',swarmActivity:'Supabase setup awaits approval'});
      } else if (provisioned.ok) {
        emit({
          agent: 'deploy',
          status: 'supabase_ready',
          message: provisioned.message,
          swarmStatusLabel: 'Supabase ready',
          swarmActivity: provisioned.schemaApplied ? 'Memory on your project' : 'Storage ready',
        });
      }
    }
  } catch (err) {
    if(err instanceof AuthorityError || err instanceof EgressDenied || (err instanceof Error && ['AbortError','TimeoutError'].includes(err.name)) || (err && typeof err==='object' && 'code' in err && ['SUPABASE_MANAGEMENT_DENIED','SUPABASE_TRANSPORT_DENIED','CREDENTIAL_WRITE_CONFLICT','TENANT_AUTH_REQUIRED'].includes(String(err.code))))throw err;
    console.warn('[pipeline] supabase provision skipped:', (err as Error).message);
  }

  // Security agent — block critical secret leaks before GitHub push
  throwIfAborted();
  emit({
    agent: 'security',
    status: 'scanning',
    message: 'Scanning for secrets & risky patterns…',
    swarmStatusLabel: 'Security',
    swarmActivity: 'Pre-push scan',
    swarmTodos: todos('push'),
  });
  let security = scanProjectFiles(nextFiles);
  if (security.blocked) {
    nextFiles = redactCriticalSecrets(nextFiles);
    security = scanProjectFiles(nextFiles);
    emit({
      agent: 'security',
      status: security.blocked ? 'blocked' : 'redacted',
      message: security.blocked
        ? 'Critical secrets still present — push blocked'
        : 'Redacted secrets from files — safe to continue',
      swarmStatusLabel: security.blocked ? 'Blocked' : 'Redacted',
      swarmActivity: security.findings
        .filter((f) => f.severity === 'critical')
        .slice(0, 2)
        .map((f) => f.message)
        .join('; '),
      swarmTodos: todos('push'),
    });
  }
  trace.setMeta({
    securityFindings: security.findings.length,
    securityBlocked: security.blocked,
  });

  const githubOk = await isGitHubConnected(opts.userId);
  const vercelOk =
    Boolean(await getVercelToken(opts.userId)) || hasManagedVercelDeployment();
  const remoteRepoState =
    isUpdate && githubOk && meta?.githubTargetRepo
      ? await inspectConnectedRepositoryState(
          opts.userId,
          meta.githubTargetRepo,
          githubBranch,
          tenantContext,
        ).catch((error) => {
          if(isTerminalModelFailure(error))throw error;
          return {status:'unavailable' as const,branch:githubBranch,reason:redactSecrets((error as Error).message || 'GitHub inspection failed').slice(0,160)};
        })
      : undefined;
  const supabaseStatus = await getUserSupabaseStatus(opts.userId).catch(() => ({
    connected: false,
    ready: false,
    provisioned: false,
    message: '',
  }));
  // Re-check structure right before push (after QA fix passes may have changed files)
  const structureFinal = staticValidateProject(nextFiles);
  const qaBlocksShip = !structureFinal.ok;

  // Our sandbox failing is not the user's product failing. A registry timeout or a
  // reviewer outage produces no evidence about their code — and refusing to push means
  // we never obtain any, while guaranteeing they receive nothing. Vercel runs a real
  // install and a real production build on every deployment, so when we cannot run one
  // here, that build is the verification. A genuine code defect still blocks.
  const validation = classifyValidation({ compile, qa, structureOk: structureFinal.ok });
  const compileBlocksShip = validation.verdict === 'code_defect';
  // `compileBlocksShip` means "the overall verdict is code_defect", which can be true
  // for reasons that have nothing to do with compiling — a static site with no
  // package.json always skips compile, harmlessly. Run e1f37426 shipped nothing and
  // told the user "No package.json — static project, skipped compile. Nothing was
  // pushed or deployed." while the real reason — the reviewer had found the HTML
  // truncated, the booking form and admin modal missing, and key JS functions like
  // generateTimeSlots absent — sat unseen in the QA notes panel.
  const compileBlockerMessage = selectShipBlockerMessage({
    verdictIsCodeDefect: compileBlocksShip,
    structureOk: structureFinal.ok,
    compile,
    qa,
    repairAttempts: repairLoops,
  });
  const unverifiedNote =
    validation.verdict === 'not_verified'
      ? describeUnverifiedShip(validation.unverifiedReasons)
      : null;
  if (unverifiedNote) {
    emit({
      agent: 'compiler',
      status: 'not_verified_locally',
      message: unverifiedNote,
      swarmStatusLabel: 'Not verified here',
      swarmTodos: todos('compile'),
    });
  }
  const shipBlockers: string[] = [];
  if (!githubOk) shipBlockers.push('Connect GitHub to push code to your repo');
  if (!isNonWebProduct && !vercelOk) {
    shipBlockers.push('Vercel publishing is temporarily unavailable');
  }
  if (isUpdate && githubOk && !meta?.githubTargetRepo) {
    shipBlockers.push(
      'Update mode needs your ship repo. After the first build we remember it — or pick it once in Terminal.',
    );
  }
  if (patchAborted) shipBlockers.push('Unsafe patches aborted — live site unchanged');
  if (security.blocked) shipBlockers.push('Critical secrets blocked the push');
  if (compileBlockerMessage && !patchAborted) shipBlockers.push(compileBlockerMessage);
  if (qaBlocksShip) {
    shipBlockers.push(
      `Critical structure: ${structureFinal.issues[0] || 'fix project files before ship'}`,
    );
  }
  // Informational — does not block fullyShipped (sites can ship without DB)
  const supabaseNote = supabaseStatus.provisioned
    ? 'Supabase provisioned on your project'
    : supabaseStatus.connected
      ? 'Supabase authorized — finish project pick/create for DB + memory'
      : null;

  const githubShippingPlan = planGitHubShipping({
    isUpdate,
    targetRepo: meta?.githubTargetRepo,
    nextFiles,
    changedFiles,
    deletedPaths,
    priorCommitSha,
    remoteState: remoteRepoState,
  });
  if (githubShippingPlan.blocker) shipBlockers.push(githubShippingPlan.blocker);

  let filesToPush = githubShippingPlan.filesToPush;
  if (isUpdate && nextFiles.length) {
    const docs = nextFiles.filter((f) => f.path === '.env.example' || f.path === 'SECRETS.md');
    if (docs.length) {
      const byPath = new Map(filesToPush.map((f) => [f.path, f]));
      for (const f of docs) byPath.set(f.path, f);
      filesToPush = Array.from(byPath.values());
    }
  }

  // Persist the validated canonical snapshot before any external mutation. A Fly
  // restart or interrupted provider call must not erase completed generation work.
  let projectMemoryPersistenceError: string | undefined;
  if (
    nextFiles.length &&
    !patchAborted &&
    !security.blocked &&
    !compileBlocksShip &&
    !qaBlocksShip
  ) {
    try {
      const saved = await setProjectMemoryDurable({
        userId: opts.userId,
        repo: memoryRepo,
        branch: githubBranch,
        projectName,
        files: nextFiles,
        // These files are validated and recoverable, but they do not represent any
        // GitHub commit until the atomic push below succeeds.
        commitSha: null,
        aiSummary: cachedSummary,
      });
      if (saved.persistence === 'memory_only') {
        projectMemoryPersistenceError = 'Durable project storage is not configured';
      }
    } catch (err) {
      projectMemoryPersistenceError = redactSecrets((err as Error).message).slice(0, 200);
    }
    if (projectMemoryPersistenceError) {
      emit({
        agent: 'build',
        status: 'snapshot_persistence_failed',
        message: `Generated files remain available in this run, but durable recovery is unavailable: ${projectMemoryPersistenceError}`,
        swarmStatusLabel: 'Recovery unavailable',
        swarmActivity: projectMemoryPersistenceError,
        swarmTodos: todos('push'),
      });
    }
  }

  if (githubShippingPlan.reuseCommitSha && meta?.githubTargetRepo) {
    commitSha = githubShippingPlan.reuseCommitSha;
    githubPushConfirmed = true;
    githubRepoName = meta.githubTargetRepo;
    githubRepoUrl = `https://github.com/${meta.githubTargetRepo}`;
    executionEvidence.push(
      createEvidence({
        kind: 'commit',
        operation: 'github_existing_commit',
        ok: true,
        identifier: commitSha,
        details: { repository: githubRepoName, branch: githubBranch, reused: true },
      }),
    );
    emit({
      agent: 'deploy',
      status: 'push_verified_existing',
      message: `Verified existing ${commitSha.slice(0, 12)} on ${githubRepoName}; no duplicate commit needed`,
      swarmStatusLabel: 'Commit verified',
      swarmActivity: githubRepoName,
      swarmTodos: todos('deploy'),
    });
  }

  // Expo: auto-link/create EAS project and stamp app.json before GitHub push
  if (productScaffoldKind === 'expo' && githubOk) {
    const expoToken = await getUserProviderKey(opts.userId, 'expo').catch(() => null);
    if (expoToken) {
      emit({
        agent: 'deploy',
        status: 'eas_link',
        message: 'Linking Expo / EAS project…',
        swarmStatusLabel: 'EAS link',
        swarmActivity: projectName,
        swarmTodos: todos('push'),
      });
      const linked = await ensureExpoProjectLinked({
        userId: opts.userId,
        projectName,
        tenantContext,
        signal:opts.signal,
      });
      if (linked.projectId) {
        nextFiles = patchExpoProjectIdInFiles(nextFiles, linked.projectId);
        filesToPush = patchExpoProjectIdInFiles(filesToPush, linked.projectId);
        emit({
          agent: 'deploy',
          status: 'eas_linked',
          message: linked.message,
          swarmStatusLabel: linked.created ? 'EAS created' : 'EAS linked',
          swarmActivity: linked.projectId.slice(0, 12),
          swarmTodos: todos('push'),
        });
      } else if(linked.needsConfirmation&&linked.reviewUrl){
        emit({agent:'deploy',status:'confirmation_required',message:`Review the exact Expo app creation: [Review action](${linked.reviewUrl}). No app or build has been created.`,swarmStatusLabel:'Approval required',swarmActivity:'Expo app creation awaits approval',swarmTodos:todos('push')});
      } else if (linked.error === 'NEED_PROJECT_PICK') {
        emit({
          agent: 'deploy',
          status: 'eas_pick',
          message: linked.message,
          swarmStatusLabel: 'Pick Expo app',
          swarmActivity: 'Publish → select project',
          swarmTodos: todos('push'),
        });
      }
    }
  }

  // Updates must target the same repo — never create a new repo for edit/delete
  // Abort push when patches failed or secrets still blocked
  // A web build is previewed first. It is sent to GitHub or a host only when the person asked for that.
  const previewOnly = !isNonWebProduct && !wantsPublishing({ prompt: userFacingPrompt, targetRepo: meta?.githubTargetRepo, hostingProject: meta?.preferredVercelProject });
  const shouldPush =
    !previewOnly &&
    githubOk &&
    !patchAborted &&
    !security.blocked &&
    !compileBlocksShip &&
    !qaBlocksShip &&
    !githubShippingPlan.blocker &&
    (isUpdate ? Boolean(meta?.githubTargetRepo) : true) &&
    (filesToPush.length > 0 || deletedPaths.length > 0);

  if (qaBlocksShip) {
    emit({
      agent: 'deploy',
      status: 'push_skipped',
      message: `Push skipped — critical structure: ${structureFinal.issues[0] || 'fix files'}`,
      swarmStatusLabel: 'Structure block',
      swarmActivity: structureFinal.issues.slice(0, 2).join('; '),
      swarmTodos: todos('push'),
    });
  }

  // The real reason is named: a review finding is not a compile failure, and a skipped compile never failed.
  if (compileBlockerMessage && !patchAborted) {
    emit({
      agent: 'deploy',
      status: 'push_skipped',
      message: `Push skipped. ${compileBlockerMessage}`,
      swarmStatusLabel: compile.ok || compile.skipped ? 'Review block' : 'Compile block',
      swarmActivity: (compile.ok || compile.skipped ? qa.issues : compile.issues).slice(0, 2).join('; ') || 'Checks did not pass',
      swarmTodos: todos('push'),
    });
  }

  if (isUpdate && githubOk && !meta?.githubTargetRepo) {
    emit({
      agent: 'deploy',
      status: 'push_skipped',
      message:
        'No target repo yet. Ship once (we create + remember it), or pick your live repo in Terminal — updates never invent a new repo.',
      swarmStatusLabel: 'Need repo',
      swarmActivity: 'Pick or ship once',
      swarmTodos: todos('push'),
    });
  }
  if (patchAborted) {
    emit({
      agent: 'deploy',
      status: 'push_skipped',
      message: 'Push skipped — unsafe patches aborted; your live site was not changed.',
      swarmStatusLabel: 'Protected',
      swarmActivity: 'No push',
      swarmTodos: todos('push'),
    });
  }

  let nativePublicationPending = false;
  if (shouldPush) {
    emit({
      agent: 'deploy',
      status: 'pushing',
      message: meta?.githubTargetRepo
        ? `Pushing ${filesToPush.length} change(s)${deletedPaths.length ? ` · delete ${deletedPaths.length}` : ''} to ${meta.githubTargetRepo}…`
        : `Pushing ${filesToPush.length} file(s) to GitHub…`,
      swarmStatusLabel: 'Pushing',
      swarmActivity: meta?.githubTargetRepo || 'GitHub',
      swarmTodos: todos('push'),
    });
    try {
      const pushed = await pushBuildToGitHub(opts.userId, filesToPush, {
        tenantContext,projectId:opts.projectId,
        targetRepo: meta?.githubTargetRepo,
        targetBranch: githubBranch,
        slug: `xroga-${projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`,
        deletePaths: deletedPaths,
        // Lets the write open `xroga/<run-id>` with a pull request when the target branch
        // is protected, instead of failing the build or committing without approval.
        runId,
        // New Product + an explicitly selected repository may create its first
        // parentless commit only if GitHub still proves it empty at write time.
        allowEmptyBootstrap: !isUpdate && prior.files.length === 0,
        visibility: meta?.githubVisibility ?? 'private',
      });
      if(pushed.needsConfirmation){nativePublicationPending=true;emit({agent:'deploy',status:'confirmation_required',message:`Review GitHub publication: [Review action](${pushed.reviewUrl}). No commit has been written.`,swarmStatusLabel:'Approval required'});}
      else {
      githubRepoUrl = pushed.htmlUrl;
      githubRepoName = pushed.repoName;
      const verifiedCommitSha = pushed.commitSha;
      if (
        typeof verifiedCommitSha !== 'string' ||
        !/^[0-9a-f]{7,40}$/i.test(verifiedCommitSha)
      ) {
        throw new Error('GitHub push returned without a valid commit SHA');
      }
      commitSha = verifiedCommitSha;
      githubPushConfirmed = true;
      githubBranch = pushed.branch || githubBranch;
      executionEvidence.push(
        createEvidence({
          kind: 'commit',
          operation: 'github_push',
          ok: true,
          identifier: verifiedCommitSha,
          details: {
            repository: pushed.repoName || githubRepoName || '',
            // The branch actually written, which is not always the branch requested: a
            // protected target becomes `xroga/<run-id>` plus a pull request. Recording the
            // requested branch here would make the evidence describe a write that did not
            // happen.
            branch: githubBranch,
            ...(pushed.pullRequestUrl ? { pullRequest: pushed.pullRequestUrl } : {}),
          },
        }),
      );
      if (pushed.warning) shipBlockers.push(pushed.warning);
      emit({
        agent: 'deploy',
        status: 'pushed',
        message: pushed.pullRequestUrl
          ? `Opened ${pushed.pullRequestUrl} from ${githubBranch} (${verifiedCommitSha.slice(0, 12)})`
          : `Pushed ${verifiedCommitSha.slice(0, 12)} to ${pushed.repoName || githubRepoName}`,
        swarmStatusLabel: pushed.pullRequestUrl ? 'PR opened' : 'Pushed',
        swarmActivity: pushed.pullRequestUrl || pushed.htmlUrl || pushed.repoName || 'GitHub',
        // Push done — next step is deploy (or non-web artifacts)
        swarmTodos: isNonWebProduct
          ? todos('push').map((t) =>
              t.id === 'push'
                ? { ...t, status: 'done' as const }
                : t.id === 'deploy'
                  ? { ...t, label: 'Ship artifacts', status: 'active' as const }
                  : t,
            )
          : todos('deploy'),
      });
      }
    } catch (err) {
      if(isTerminalModelFailure(err))throw err;
      // Typed refusals from the atomic write path describe themselves, and the one fact
      // that matters most to whoever reads this — that the branch was not changed — only
      // survives if it comes from there rather than from a raw vendor message.
      githubPushError = redactSecrets(
        describeGitHubWriteFailure(err) || 'Unknown GitHub error',
      ).slice(0, 240);
      shipBlockers.push(`GitHub push failed: ${githubPushError}`);
      console.warn('[pipeline] GitHub push failed:', githubPushError);
      emit({
        agent: 'deploy',
        status: 'push_failed',
        message: `GitHub push failed: ${githubPushError}`,
        swarmStatusLabel: 'Push failed',
        swarmActivity: githubPushError.slice(0, 120),
        swarmTodos: todos('push'),
      });
    }
  }

  // Free-path artifacts for Chrome / Electron after sticky push
  let chromeZipDownloadUrl: string | undefined;
  let chromeReleaseUrl: string | undefined;
  let chromeZipError: string | undefined;
  let desktopReleaseTag: string | undefined;
  let desktopActionsUrl: string | undefined;
  let desktopReleasesUrl: string | undefined;
  let desktopZipDownloadUrl: string | undefined;
  let desktopInstallerDownloadUrl: string | undefined;
  let electronReleaseError: string | undefined;
  let chromeZipOk = false;
  let electronZipOk = false;
  let electronInstallerOk = false;

  let easTriggered = false;
  let easUrl: string | undefined;
  let easError: string | undefined;
  let chromeStoreSubmitted = false;
  let chromeStoreUrl: string | undefined;
  let chromeStoreError: string | undefined;
  let easBuildOk = false;
  let easArtifactUrl: string | undefined;
  let easStoreSubmitted = false;

  if (githubPushConfirmed && githubRepoName && productScaffoldKind === 'chrome') {
    emit({
      agent: 'deploy',
      status: 'packaging',
      message: 'Packaging Chrome extension.zip on GitHub Releases…',
      swarmStatusLabel: 'Extension zip',
      swarmActivity: githubRepoName,
      swarmTodos: todos('push'),
    });
    try {
      const zipped = await shipChromeExtensionZip({
        tenantContext,
        signal:opts.signal,
        userId: opts.userId,
        repoFullName: githubRepoName,
        files: nextFiles,
      });
      if (zipped.ok && zipped.downloadUrl) {
        chromeZipOk = true;
        chromeZipDownloadUrl = zipped.downloadUrl;
        chromeReleaseUrl = zipped.releaseUrl;
        emit({
          agent: 'deploy',
          status: 'packaged',
          message: `extension.zip ready — ${zipped.downloadUrl}`,
          swarmStatusLabel: 'Zip ready',
          swarmActivity: zipped.tag || 'extension.zip',
          swarmTodos: todos('push'),
        });

      } else if(zipped.needsConfirmation && zipped.reviewUrl) {
        nativePublicationPending=true;
        chromeZipError=`Publication awaits approval: ${zipped.reviewUrl}`;
        emit({agent:'deploy',status:'confirmation_required',message:`Review the exact extension publication before uploading source: [Review publication](${zipped.reviewUrl})`,swarmStatusLabel:'Approval required',swarmActivity:'No release asset was published',swarmTodos:todos('push')});
      } else {
        chromeZipError = zipped.error || 'extension.zip upload failed';
        chromeReleaseUrl = zipped.releaseUrl;
        emit({
          agent: 'deploy',
          status: 'package_failed',
          message: chromeZipError,
          swarmStatusLabel: 'Zip failed',
          swarmActivity: chromeZipError.slice(0, 100),
          swarmTodos: todos('push'),
        });
      }
      if(zipped.needsConfirmation && zipped.preparedArtifact){
        try{
        const cws=await publishChromeExtensionToStore({userId:opts.userId,tenantContext,repoFullName:githubRepoName,artifact:zipped.preparedArtifact});
        if(cws.needsConfirmation && cws.reviewUrl){
          emit({agent:'deploy',status:'confirmation_required',message:`Review Chrome Web Store upload and submission separately: [Review store submission](${cws.reviewUrl})`,swarmStatusLabel:'Store approval required',swarmActivity:'Nothing was uploaded or submitted to the store',swarmTodos:todos('push')});
        }else if(cws.error){chromeStoreError=cws.message;}
        }catch{
          chromeStoreError='Chrome Web Store preparation could not be verified. The GitHub publication still awaits your separate approval.';
          emit({agent:'deploy',status:'cws_failed',message:chromeStoreError,swarmStatusLabel:'Store preparation unavailable',swarmActivity:'No store publication was approved',swarmTodos:todos('push')});
        }
      }
    } catch (err) {
      chromeZipError = (err as Error).message;
      console.warn('[pipeline] chrome zip:', chromeZipError);
      emit({
        agent: 'deploy',
        status: 'package_failed',
        message: chromeZipError,
        swarmStatusLabel: 'Zip failed',
        swarmActivity: chromeZipError.slice(0, 100),
        swarmTodos: todos('push'),
      });
    }
  }

  if (githubPushConfirmed && githubRepoName && productScaffoldKind === 'electron') {
    // Immediate portable zip so users never wait on Actions for a usable handoff
    emit({
      agent: 'deploy',
      status: 'packaging',
      message: 'Packaging desktop.zip (portable — npm install && npm start)…',
      swarmStatusLabel: 'Desktop zip',
      swarmActivity: githubRepoName,
      swarmTodos: todos('push'),
    });
    try {
      const portable = await shipElectronPortableZip({
        tenantContext,
        signal:opts.signal,
        userId: opts.userId,
        repoFullName: githubRepoName,
        files: nextFiles,
      });
      if (portable.ok && portable.downloadUrl) {
        electronZipOk = true;
        desktopZipDownloadUrl = portable.downloadUrl;
        desktopReleasesUrl = portable.releaseUrl;
        desktopReleaseTag = portable.tag;
        emit({
          agent: 'deploy',
          status: 'zip_ready',
          message: `desktop.zip ready — ${portable.downloadUrl}`,
          swarmStatusLabel: 'Zip ready',
          swarmActivity: portable.tag || 'desktop.zip',
          swarmTodos: todos('push'),
        });
      } else if(portable.needsConfirmation && portable.reviewUrl) {
        nativePublicationPending=true;
        electronReleaseError=`Publication awaits approval: ${portable.reviewUrl}`;
        emit({agent:'deploy',status:'confirmation_required',message:`Review the exact desktop publication before uploading source: [Review publication](${portable.reviewUrl})`,swarmStatusLabel:'Approval required',swarmActivity:'No release asset was published',swarmTodos:todos('push')});
      } else {
        electronReleaseError = portable.error || 'desktop.zip upload failed';
        desktopReleasesUrl = portable.releaseUrl;
      }
    } catch (err) {
      electronReleaseError = (err as Error).message;
      console.warn('[pipeline] electron portable zip:', electronReleaseError);
    }

    // Sync signing secrets then kick multi-OS Actions for real installers
    emit({
      agent: 'deploy',
      status: 'releasing',
      message: 'Checking signing approval before installer builds...',
      swarmStatusLabel: 'Desktop Actions',
      swarmActivity: githubRepoName,
      swarmTodos: todos('push'),
    });
    try {
      // Preparing a separate tag approval borrows no portable-upload authority.
      // Neither action can dispatch until its own exact approval is consumed.
      const signing = await syncElectronSigningSecretsToGitHub({
        userId: opts.userId,
        repoFullName: githubRepoName,
        tenantContext,
        signal:opts.signal,
      });
      if(!signing.ok)throw Object.assign(new Error('Approve signing-material transfer in Publish before starting the signed release.'),{code:'SIGNING_APPROVAL_REQUIRED'});
      const released = await triggerElectronDesktopRelease({
        tenantContext,
        signal:opts.signal,
        userId: opts.userId,
        repoFullName: githubRepoName,
        commitSha,projectId:opts.projectId,
      });
      desktopReleaseTag = released.tag || desktopReleaseTag;
      desktopActionsUrl = released.actionsUrl;
      if (released.releasesUrl) desktopReleasesUrl = released.releasesUrl;
      if(released.needsConfirmation&&released.reviewUrl){nativePublicationPending=true;emit({agent:'deploy',status:'confirmation_required',message:`Review the exact immutable desktop release: [Review action](${released.reviewUrl}). No tag or Actions run has been requested.`,swarmStatusLabel:'Approval required'});}
      if (released.ok) {
        const waited = await waitForDesktopReleaseZip({
          tenantContext,
          signal:opts.signal,
          userId: opts.userId,
          repoFullName: githubRepoName,
          tag: released.tag,commitSha,projectId:opts.projectId,
          timeoutMs: 10 * 60 * 1000,
          intervalMs: 20_000,
          onProgress: (msg) => {
            emit({
              agent: 'deploy',
              status: 'waiting_zip',
              message: msg,
              swarmStatusLabel: 'Installers',
              swarmActivity: desktopActionsUrl || 'Actions',
              swarmTodos: todos('push'),
            });
          },
        });
        if (waited.ok && waited.zipDownloadUrl) {
          electronInstallerOk = Boolean(
            waited.installerUrls?.some((u) => /\.(exe|AppImage|dmg|msi)(\?|$)/i.test(u)) ||
              /\.(exe|AppImage|dmg|msi)(\?|$)/i.test(waited.zipDownloadUrl),
          );
          desktopInstallerDownloadUrl = waited.zipDownloadUrl;
          // Keep portable desktop.zip URL; installer is a separate download
          if (!desktopZipDownloadUrl) desktopZipDownloadUrl = waited.zipDownloadUrl;
          if (waited.releaseUrl) desktopReleasesUrl = waited.releaseUrl;
          emit({
            agent: 'deploy',
            status: 'zip_ready',
            message: electronInstallerOk
              ? `Desktop installer ready — ${waited.zipDownloadUrl}`
              : `Desktop package ready — ${waited.zipDownloadUrl}`,
            swarmStatusLabel: electronInstallerOk ? 'Installer ready' : 'Package ready',
            swarmActivity: waited.zipDownloadUrl.slice(0, 80),
            swarmTodos: todos('push'),
          });
        } else if (!electronZipOk) {
          electronReleaseError =
            waited.error ||
            'Installers still building on Actions — portable desktop.zip is ready above';
        }
      } else if (!released.needsConfirmation&&!electronZipOk) {
        electronReleaseError = released.error || 'Could not start desktop release';
      }
    } catch (err) {
      if (!electronZipOk) {
        electronReleaseError = (err as Error).message;
      }
      console.warn('[pipeline] electron release:', (err as Error).message);
    }

    if (!nativePublicationPending && !electronZipOk && electronReleaseError) {
      emit({
        agent: 'deploy',
        status: 'release_failed',
        message: electronReleaseError,
        swarmStatusLabel: 'Zip failed',
        swarmActivity: electronReleaseError.slice(0, 100),
        swarmTodos: todos('push'),
      });
    }
  }

  // Expo: prepare one exact build approval. A saved key never authorizes submission.
  if (githubPushConfirmed && productScaffoldKind === 'expo') {
    try {
      const prepared = await triggerEasPublish({
        userId: opts.userId, tenantContext, signal: opts.signal,
        databaseProjectId:admittedDatabaseProjectId??undefined,
        platform: 'android', gitRef: commitSha || githubBranch || 'main',
        submit: false, projectName,
      });
      if (prepared.needsConfirmation && prepared.reviewUrl) {
        easError = `Expo action awaits approval: ${prepared.reviewUrl}`;
        emit({agent:'deploy',status:'confirmation_required',message:`Review the exact Expo build: [Review action](${prepared.reviewUrl}). No build or store submission has started.`,swarmStatusLabel:'Approval required',swarmActivity:'Expo build awaits approval',swarmTodos:todos('push')});
      } else {
        easError = prepared.message || 'Select an owned Expo project in Publish.';
        emit({agent:'deploy',status:'eas_skipped',message:easError,swarmStatusLabel:'Expo setup required',swarmActivity:easError.slice(0,100),swarmTodos:todos('push')});
      }
    } catch (error) {
      if (isTerminalModelFailure(error)) throw error;
      easError = (error as Error).message;
      emit({agent:'deploy',status:'eas_error',message:easError,swarmStatusLabel:'Expo request unavailable',swarmActivity:easError.slice(0,100),swarmTodos:todos('push')});
    }
  }

  // Acknowledge the final snapshot (including the verified commit) before deploy/final response.
  if (nextFiles.length || deletedPaths.length) {
    try {
      const saved = await setProjectMemoryDurable({
        userId: opts.userId,
        repo: admittedDatabaseProjectId?memoryRepo:githubRepoName || memoryRepo,
        branch: githubBranch,
        projectName,
        files: nextFiles,
        // A failed/interrupted push must leave the recovered snapshot explicitly
        // uncommitted instead of inheriting the previous remote head.
        commitSha: commitSha ?? null,
        aiSummary: cachedSummary,
      });
      projectMemoryPersistenceError =
        saved.persistence === 'memory_only'
          ? 'Durable project storage is not configured'
          : undefined;
    } catch (err) {
      projectMemoryPersistenceError = redactSecrets((err as Error).message).slice(0, 200);
    }
  }

  // A deploy-capable user OAuth grant is preferred when present. Otherwise the
  // same Vercel file-deploy authority uses Xroga's managed platform credential.
  // No personal token is required or accepted.
  // Non-web products (Chrome / Electron / Expo) ship via Releases/EAS — never upload them to Vercel.
  const vercelToken = await getVercelToken(opts.userId);
  let vaultEnvSync: VercelEnvSyncResult | undefined;
  const canDeployVercel =
    !previewOnly &&
    !isNonWebProduct &&
    !patchAborted &&
    !security.blocked &&
    !compileBlocksShip &&
    !githubShippingPlan.blocker &&
    (Boolean(vercelToken) || hasManagedVercelDeployment()) &&
    nextFiles.some(
      (f) =>
        f.path.endsWith('.html') ||
        f.path === 'index.html' ||
        f.path === 'package.json' ||
        f.path.endsWith('.tsx') ||
        f.path.endsWith('.jsx'),
    );
  if (canDeployVercel) {
    emit({
      agent: 'deploy',
      status: 'deploying',
      message: isUpdate
        ? 'Redeploying this product on Vercel…'
        : vercelToken
          ? 'Deploying through your connected Vercel account…'
          : 'Deploying through Xroga managed Vercel…',
      swarmStatusLabel: 'Deploying',
      swarmActivity: meta?.preferredVercelProject
        ? `Vercel · ${meta.preferredVercelProject}`
        : vercelToken
          ? 'Vercel file upload'
          : 'Xroga managed Vercel',
      swarmTodos: todos('deploy'),
    });
    try {
      const preferred =
        meta?.preferredVercelProject
          ?.toLowerCase()
          .replace(/[^a-z0-9-_]/gi, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 40) || '';
      const slug =
        preferred ||
        (githubRepoName?.split('/').pop() || projectName)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 40) ||
        'xroga-build';
      const deployed = await deployToAllPlatforms(slug, nextFiles, opts.userId, {
        teamId: meta?.preferredVercelTeamId,
        githubRepo: githubRepoName || meta?.githubTargetRepo,
        githubBranch,
      });
      vaultEnvSync = deployed.envSync ?? deployed.vercel?.envSync;
      if (vaultEnvSync && !vaultEnvSync.ok) {
        const detail =
          vaultEnvSync.error ||
          (vaultEnvSync.skipped?.length
            ? `skipped ${vaultEnvSync.skipped.join(', ')}`
            : 'unknown error');
        shipBlockers.push(`Vault → Vercel env sync failed: ${detail}`);
        emit({
          agent: 'deploy',
          status: 'env_sync_failed',
          message: `Vault secrets did not fully sync to Vercel: ${detail}`,
          swarmStatusLabel: 'Env sync issue',
          swarmActivity: detail.slice(0, 120),
          swarmTodos: todos('deploy'),
        });
      }
      if (deployed.deployUrl) {
        deployUrl = deployed.deployUrl;
        deployVerified = deployed.deployVerified;
        vercelPreviewUrl = deployed.vercel?.deployUrl || deployed.deployUrl;
        emit({
          agent: 'deploy',
          status: deployVerified ? 'deployed' : 'deploy_pending_verification',
          message: deployVerified
            ? `Verified live on Vercel: ${deployUrl}`
            : `Vercel returned a deployment URL; reachability verification is pending: ${deployUrl}`,
          swarmStatusLabel: deployVerified ? 'Live · verified' : 'Verify deploy',
          swarmActivity: deployVerified ? deployUrl : 'Checking deployment URL',
          swarmTodos: deployVerified
            ? todos('done').map((t) => ({ ...t, status: 'done' as const }))
            : todos('deploy'),
        });
      } else if (deployed.deployError) {
        const deployFailure = describeVercelDeployFailure(
          redactSecrets(deployed.deployError),
          { githubRepoName },
        );
        const reauth = Boolean(vercelToken) && isVercelAuthFailure(deployed.deployError);
        shipBlockers.push(deployFailure);
        emit({
          agent: 'deploy',
          status: reauth ? 'deploy_reauth_required' : 'deploy_failed',
          message: deployFailure,
          swarmStatusLabel: reauth ? 'Reconnect Vercel' : 'Deploy issue',
          swarmTodos: todos('deploy'),
          ...(reauth && !hasManagedVercelDeployment() ? { needsVercel: true } : {}),
        });
      }
    } catch (err) {
      const raw = redactSecrets((err as Error).message || 'Unknown Vercel error');
      const deployFailure = describeVercelDeployFailure(raw, { githubRepoName });
      // This response describes the token used by this attempt, not necessarily
      // the current connection. A delayed failure must not revoke a reconnect.
      const reauth = Boolean(vercelToken) && isVercelAuthFailure(raw);
      shipBlockers.push(deployFailure);
      console.warn('[pipeline] Vercel deploy failed:', deployFailure);
      emit({
        agent: 'deploy',
        status: reauth ? 'deploy_reauth_required' : 'deploy_failed',
        message: deployFailure,
        swarmStatusLabel: reauth ? 'Reconnect Vercel' : 'Deploy failed',
        swarmTodos: todos('deploy'),
        ...(reauth && !hasManagedVercelDeployment() ? { needsVercel: true } : {}),
      });
    }
  } else if (!previewOnly && !isNonWebProduct && !vercelOk && !patchAborted && !security.blocked) {
    shipBlockers.push('Vercel publishing is temporarily unavailable');
    emit({
      agent: 'deploy',
      status: 'deploy_skipped',
      message: githubPushConfirmed
        ? 'Code is on GitHub — managed Vercel publishing is temporarily unavailable'
        : 'Managed Vercel publishing is temporarily unavailable',
      swarmStatusLabel: 'Vercel unavailable',
      swarmActivity: 'Deployment authority unavailable',
      swarmTodos: todos('deploy').map((t) =>
        t.id === 'deploy'
          ? { ...t, label: 'Restore Vercel publishing', status: 'pending' as const }
          : t.id === 'push'
            ? { ...t, status: (githubPushConfirmed ? 'done' : t.status) as typeof t.status }
            : t,
      ),
      needsVercel: true,
    });
  }

  // Post-deploy verify — honest pass/fail (no force-green)
  let shipVerify: Awaited<ReturnType<typeof verifyShippedProduct>> | null = null;
  if (githubPushConfirmed || deployUrl) {
    throwIfAborted();
    const expectApi =
      !isNonWebProduct && nextFiles.some((f) => f.path.includes('app/api/'));
    emit({
      agent: 'verifier',
      status: 'verifying',
      message: isNonWebProduct
        ? 'Verifying GitHub + free-path artifacts (honest)…'
        : 'Verifying GitHub push + live URL + /api/health…',
      swarmStatusLabel: 'Verify',
      swarmActivity: deployUrl || githubRepoUrl || 'checks',
      swarmTodos: todos('deploy'),
    });
    shipVerify = await verifyShippedProduct({
      deployUrl: deployUrl || vercelPreviewUrl,
      githubPushConfirmed,
      githubRepoUrl,
      expectApiHealth: expectApi,
    });
    deployVerified = shipVerify.liveOk || deployVerified;
    if (deployUrl || vercelPreviewUrl) {
      executionEvidence.push(
        createEvidence({
          kind: 'deployment',
          operation: 'deployment',
          ok: Boolean(shipVerify.liveOk),
          identifier: deployUrl || vercelPreviewUrl,
          details: {
            reachable: Boolean(shipVerify.liveOk),
            healthOk: shipVerify.healthOk === true,
          },
        }),
      );
    }
  }

  if (projectMemoryPersistenceError && !githubPushConfirmed) {
    shipBlockers.push(`Project recovery snapshot failed: ${projectMemoryPersistenceError}`);
  }

  const outcome = computeShipOutcome({
    kind: productScaffoldKind,
    patchAborted,
    securityBlocked: security.blocked,
    compileBlocksShip,
    // The specific stage + diagnostic, so this path cannot fall back to the old
    // generic "fix TypeScript/install before ship" instruction either.
    compileBlockerMessage,
    qaBlocksShip,
    githubConnected: githubOk,
    vercelConnected: vercelOk,
    shouldPush,
    githubPushConfirmed,
    deployUrl: deployUrl || undefined,
    liveOk: deployUrl ? Boolean(shipVerify?.liveOk ?? deployVerified) : undefined,
    chromeZipOk,
    chromeStoreSubmitted,
    chromeStoreUrl,
    chromeStoreError,
    electronZipOk,
    electronInstallerOk,
    easTriggered,
    easUrl,
    easBuildOk,
    easArtifactUrl,
    easStoreSubmitted,
    chromeZipError,
    electronReleaseError,
    easError,
    envSyncOk: vaultEnvSync ? vaultEnvSync.ok : undefined,
    envSyncError: vaultEnvSync && !vaultEnvSync.ok
      ? vaultEnvSync.error ||
        (vaultEnvSync.skipped?.length
          ? `skipped ${vaultEnvSync.skipped.slice(0, 6).join(', ')}`
          : 'env sync incomplete')
      : undefined,
  });

  // Merge pre-push blockers (e.g. missing sticky repo) that outcome may not know
  // Preserve the specific runtime failure before the generic outcome category.
  const foundBlockers = [...new Set([...shipBlockers, ...outcome.shipBlockers])];
  const fullyShipped = outcome.fullyShipped;
  const buildOk = outcome.buildOk;
  const waitsForApproval = awaitingPublication({ pending: nativePublicationPending, buildOk, liveVerified: Boolean(deployVerified), blockers: foundBlockers });
  const previewReady = previewOnly && buildOk && shipBlockers.length === 0;
  const finalBlockers = waitsForApproval || previewReady ? [] : foundBlockers;
  const handoffReady = outcome.handoffReady || waitsForApproval || previewReady;
  const nextSteps = previewReady ? PREVIEW_READY.nextSteps : outcome.nextSteps;
  // Honest API success: usable code is not enough when ship was required and blocked.
  // Soft "looks shipped" is forbidden — blockers mean the run did not succeed end-to-end.
  const shipUsable = fullyShipped || handoffReady;
  const overallSuccess =
    buildOk &&
    (shouldPush ? shipUsable && finalBlockers.length === 0 : finalBlockers.length === 0);
  const statusMessage = previewReady ? PREVIEW_READY.statusMessage : waitsForApproval ? 'Built and live. The GitHub copy waits for your approval.' : outcome.statusMessage;
  const statusLabel = previewReady ? PREVIEW_READY.statusLabel : waitsForApproval ? 'Live · approval needed' : outcome.statusLabel;
  const freePathDone = shipUsable;

  const shipOutcomeMeta = {
    fullyShipped,
    handoffReady,
    buildOk,
    shipOk: outcome.shipOk,
    scaffoldKind: productScaffoldKind,
    blockers: finalBlockers,
    deployUrl: deployUrl || undefined,
    githubRepoName: githubRepoName || undefined,
    githubPushConfirmed,
    envSyncOk: vaultEnvSync ? vaultEnvSync.ok : undefined,
    storeSubmitted: outcome.storeSubmitted,
    statusLabel,
    evidence: executionEvidence,
  };

  if (shipVerify || githubPushConfirmed || deployUrl) {
    const summaryLines = [
      ...outcome.verifyLines,
      ...(chromeZipDownloadUrl ? [`Download: ${chromeZipDownloadUrl}`] : []),
      ...(desktopZipDownloadUrl ? [`Download: ${desktopZipDownloadUrl}`] : []),
      ...(desktopActionsUrl && !desktopZipDownloadUrl ? [`Actions: ${desktopActionsUrl}`] : []),
      ...(easUrl ? [`EAS: ${easUrl}`] : []),
      ...(outcome.nextSteps.length
        ? outcome.nextSteps.map((s) => `➡️ ${s}`)
        : []),
      ...(shipVerify?.summaryLines?.filter(
        (l) => !outcome.verifyLines.some((v) => l.includes(v.slice(2))),
      ) || []),
    ];
    shipVerify = {
      liveOk: Boolean(shipVerify?.liveOk ?? deployVerified),
      liveUrl: shipVerify?.liveUrl || deployUrl || '',
      healthOk: shipVerify?.healthOk ?? null,
      healthBody: shipVerify?.healthBody,
      keysProof: shipVerify?.keysProof ?? {
        checked: false,
        message: isNonWebProduct ? 'Non-web free path — no /api/health expected' : 'No keys proof',
      },
      githubOk: githubPushConfirmed,
      summaryLines,
      pass: outcome.verifyPass,
    };
    emit({
      agent: 'verifier',
      status: outcome.verifyPass || waitsForApproval ? 'verified' : 'verify_failed',
      message: summaryLines.join('\n'),
      swarmStatusLabel: outcome.verifyPass || waitsForApproval ? statusLabel : 'Incomplete',
      swarmActivity: outcome.verifyPass || waitsForApproval
        ? statusLabel
        : finalBlockers[0] || 'See ship blockers',
      swarmTodos: finalizeBuildTodos(researchState, {
        githubPushConfirmed,
        deployUrl: deployUrl || vercelPreviewUrl || '',
        isNonWeb: isNonWebProduct,
        fullyShipped,
        vercelConnected: Boolean(vercelToken),
      }),
    });
    trace.setMeta({
      shipVerify: summaryLines,
      fullyShipped,
      buildOk,
      shipOutcome: shipOutcomeMeta,
    });
  }

  const outSite = filesToSite(nextFiles);

  const finalTodos = finalizeBuildTodos(researchState, {
    githubPushConfirmed,
    deployUrl: deployUrl || vercelPreviewUrl || '',
    isNonWeb: isNonWebProduct,
    fullyShipped,
    vercelConnected: Boolean(vercelToken),
  });

  emit({
    agent: 'builder',
    status: fullyShipped
      ? 'complete'
      : handoffReady
        ? 'complete_handoff'
        : buildOk
          ? 'complete_incomplete_ship'
          : 'complete_with_errors',
    message: statusMessage,
    swarmStatusLabel: freePathDone
      ? statusLabel
      : buildOk
        ? 'Built · incomplete'
        : 'Needs attention',
    swarmActivity: shipVerify?.summaryLines?.[0] ||
      (deployVerified
        ? `Live · ${deployUrl}`
        : githubPushConfirmed
          ? `Pushed to ${githubRepoName}`
          : finalBlockers[0] || 'Preview ready'),
    // Publishing steps that were never asked for are not left on the list as unfinished work.
    swarmTodos: previewReady ? finalTodos.filter(t => t.id !== 'push' && t.id !== 'deploy').map(t => ({ ...t, status: 'done' as const })) : finalTodos,
  });

  const verifyMarkdown = shipVerify?.summaryLines?.length
    ? `\n\n### Ship check\n${shipVerify.summaryLines.join('\n')}`
    : '';
  const blockersMarkdown = finalBlockers.length
    ? `\n\n### Ship blockers\n${finalBlockers.map((b) => `- ${b}`).join('\n')}`
    : '';
  const nextStepsMarkdown = nextSteps.length
    ? `\n\n### Next steps\n${nextSteps.map((s) => `- ${s}`).join('\n')}`
    : '';
  // When validation could not run, say so instead of printing a red cross next to a
  // product that was shipped anyway — a bare ❌ beside working code is what made the
  // previous report read as a failure when it was not one.
  const compileMarkdown = unverifiedNote
    ? `\n\n### Verification\n⚠️ ${unverifiedNote}`
    : !compile.skipped
      ? `\n\n### Compile\n${compile.ok ? '✅' : '❌'} npm install ${compile.installOk ? 'OK' : 'FAIL'} · tsc ${compile.tscOk ? 'OK' : 'FAIL'}${
          compile.issues.length ? `\n${compile.issues.slice(0, 5).map((i) => `- ${i}`).join('\n')}` : ''
        }`
      : `\n\n### Structure\n${structureFinal.ok ? '✅' : '❌'} ${structureFinal.issues.slice(0, 3).join('; ') || compile.reason || 'skipped compile'}`;

  const output: Record<string, unknown> = {
    type: 'landing_page',
    html: outSite.html,
    css: outSite.css,
    js: outSite.js,
    projectFiles: nextFiles.map((f) => ({ path: f.path, content: f.content })),
    generatedFiles: nextFiles.map((f) => f.path),
    fileCount: nextFiles.length,
    projectName,
    // Present only when the code shipped without local verification, so the UI can
    // show a warning rather than either a silent pass or a false failure.
    ...(unverifiedNote ? { validationNotVerified: unverifiedNote } : {}),
    ...(blueprint ? { productType: blueprint.label } : {}),
    ...(blueprint && blueprintGaps.length
      ? { missingSections: blueprintGaps.map((gap) => gap.requirement) }
      : {}),
    message: (
      (patchAborted
        ? `⚠️ **Update aborted** for **${projectName}** — patches did not match safely. Your live site was **not** changed.`
        : previewReady
          ? `Built **${projectName}**. ${PREVIEW_READY.statusMessage}`
        : fullyShipped
          ? isUpdate
            ? `Updated **${projectName}** — pushed to GitHub and live on Vercel.`
            : `Shipped **${projectName}** — pushed to GitHub and live on Vercel.`
          : handoffReady
            ? productScaffoldKind === 'chrome'
              ? chromeStoreSubmitted
                ? `**${projectName}** submitted to Chrome Web Store — awaiting Google review.`
                : `**${projectName}** extension.zip ready. Connect CWS credentials in Publish to submit for review.`
              : productScaffoldKind === 'electron'
                ? electronInstallerOk
                  ? `**${projectName}** desktop installer ready to download.`
                  : `**${projectName}** portable zip ready; installers building on GitHub Actions.`
                : productScaffoldKind === 'expo'
                  ? easBuildOk
                    ? `**${projectName}** EAS binary ready${easStoreSubmitted ? ' + store submit started (awaiting Apple/Google)' : ''}.`
                    : `**${projectName}** on GitHub. ${easError || 'Open Publish to review an Expo build request.'}`
                  : `**${projectName}** handoff ready.`
            : buildOk
              ? `Built **${projectName}** — **not fully shipped.** ${finalBlockers[0] || 'Finish integrations / artifacts below.'}`
              : `⚠️ **${projectName}** finished with blockers — see ship check below.`) +
      verifyMarkdown +
      blockersMarkdown +
      nextStepsMarkdown +
      compileMarkdown
    ),
    modelLabel: 'Xroga AI',
    userPrompt: userFacingPrompt,
    isUpdate,
    usedSurgicalPatches: usedPatches,
    patchAborted,
    patchFailures: patchFailures.length ? patchFailures : undefined,
    updatedFiles: isUpdate ? effectiveTrail.map((f) => f.path) : undefined,
    architectPlan: architectPlanSummary,
    changesSummary: [
      ...changesSummary,
      ...(architectPlanSummary
        ? [`Architect: ${architectPlanSummary.stack} · ${architectPlanSummary.files.length} files`]
        : []),
      ...(compile.skipped
        ? [`Structure: ${structureFinal.ok ? 'ok' : 'blocked'}`]
        : [
            `Compile: ${compile.ok ? 'passed' : 'failed'} (${compile.durationMs}ms)`,
          ]),
      ...(shipVerify?.summaryLines || []),
      ...(security.findings.length
        ? [`Security: ${security.findings.length} finding(s)${security.blocked ? ' (blocked)' : ''}`]
        : []),
    ],
    fileTrail: effectiveTrail,
    previousFiles: isUpdate
      ? previousFiles.map((f) => ({ path: f.path, content: f.content }))
      : undefined,
    githubRepoUrl,
    githubRepoName,
    githubPushConfirmed,
    fullyShipped,
    handoffReady,
    previewOnly: previewReady,
    storeSubmitted: outcome.storeSubmitted,
    buildOk,
    shipped: fullyShipped,
    shipOutcome: shipOutcomeMeta,
    executionEvidence,
    nextSteps,
    scaffoldKind: productScaffoldKind,
    chromeZipDownloadUrl,
    chromeReleaseUrl,
    chromeStoreSubmitted,
    chromeStoreUrl,
    desktopReleaseTag,
    desktopActionsUrl,
    desktopReleasesUrl,
    desktopZipDownloadUrl,
    desktopInstallerDownloadUrl,
    electronInstallerOk,
    easTriggered,
    easUrl,
    easBuildOk,
    easArtifactUrl,
    easStoreSubmitted,
    shipBlockers: finalBlockers.length ? finalBlockers : undefined,
    supabase: {
      connected: Boolean(supabaseStatus.connected),
      provisioned: Boolean(supabaseStatus.provisioned || supabaseStatus.ready),
      note: supabaseNote || undefined,
    },
    commitSha,
    previousCommitSha: priorCommitSha,
    githubBranch,
    deployUrl,
    deployVerified: Boolean(shipVerify?.liveOk ?? deployVerified),
    vercelPreviewUrl,
    completedTodos: finalTodos,
    envSync: vaultEnvSync
      ? {
          ok: vaultEnvSync.ok,
          projectName: vaultEnvSync.projectName,
          upserted: vaultEnvSync.upserted,
          skipped: vaultEnvSync.skipped,
          error: vaultEnvSync.error,
        }
      : undefined,
    shipVerify,
    canRollback: Boolean(commitSha && githubRepoName),
    qa: {
      ok: qa.ok,
      issues: qa.issues,
      fixHints: qa.fixHints,
      staticKind: qa.staticKind,
    },
    compile: {
      ok: compile.ok,
      skipped: compile.skipped,
      installOk: compile.installOk,
      tscOk: compile.tscOk,
      issues: compile.issues,
      durationMs: compile.durationMs,
    },
    security: {
      ok: security.ok,
      blocked: security.blocked,
      findings: security.findings.slice(0, 20),
    },
    memoryHit: isUpdate ? prior.fromMemory : false,
    sessionMemoryLoaded: 0,
    contextFiles: isUpdate ? selection.selected.map((f) => f.path) : undefined,
    deletedFiles: deletedPaths.length ? deletedPaths : undefined,
    runTrace: trace.summary(),
  };

  const finalUsage = usageToTokenUsage(usage!);
  completeRun(runId, {
    output,
    featureCategory: 'landing_page',
    tokenUsage: finalUsage,
    success: overallSuccess,
  });
  void trace.persist();
  void saveSessionHistory(opts.userId, admittedDatabaseProjectId?memoryRepo:githubRepoName || memoryRepo, [
    ...history,
    { role: 'user', content: userFacingPrompt },
    {
      role: 'assistant',
      content: String(output.message || '').slice(0, 6000),
    },
  ]);

  return {
    runId,
    success: overallSuccess,
    featureCategory: 'landing_page',
    output,
    tokenUsage: finalUsage,
    followUps: patchAborted
      ? ['Retry update with clearer instructions', 'Show current files', 'Open preview']
      : productScaffoldKind === 'chrome'
        ? chromeZipDownloadUrl
          ? ['Download extension.zip', 'Sideload in Chrome', 'Refine the extension']
          : ['Open GitHub Releases', 'Sideload from repo', 'Refine the extension']
        : productScaffoldKind === 'electron'
          ? [
              desktopZipDownloadUrl ? 'Download desktop zip' : 'Open GitHub Actions',
              desktopReleasesUrl ? 'Open GitHub Releases' : 'Run npm start locally',
              'Refine the desktop app',
            ]
          : productScaffoldKind === 'expo'
            ? ['Connect Expo in Publish', 'Open in Expo Go', 'Refine the mobile app']
            : isUpdate
              ? commitSha
                ? ['Rollback last commit', 'Make another tweak', 'Open preview']
                : ['Make another tweak', 'Open preview']
              : ['Refine the design', 'Add another feature', 'Open preview'],
    route,
  };
}
