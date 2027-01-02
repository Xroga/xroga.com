import { OPEN_DATA_RULE } from '../openData.js';
import { SHORT_CALL_STALL_MS, stallRace } from '../../workers/stallRace.js';
import { LATER_TRUTH, OWN_DEVICE_TRUTH } from './productTruth.js';
import { MEDIA_PLANNING, MEDIA_WISH, mediaSkillFor } from '../videoInspectionSkill.js';
import { paperPlanningFor } from '../paperSkill.js';
import { SHAPE_PLANNING, wantsShape } from '../shapeSkill.js';
import {
  chatCompletion,
  estimateMessageTokens,
  MODEL_PROVIDER_TIMEOUT_MS,
  type ChatMessage,
} from '../openaiCompat.js';

import {
  callableModelIds,
  MODELS,
  type ModelId,
} from '../models.js';
import { getRouterAdminConfig } from '../routerConfig.js';
import { PRESENTATION_PLAN_INSTRUCTIONS } from '../responsePresentation.js';
import { todayRule } from '../answerMoment.js';

import {
  withTenantModelReservation,
} from '../tenantModelDispatch.js';
import { requireTenantContext, requireResourceOwner, type TenantContext } from '../../security/tenantContext.js';

import {
  executeWithProviderFallback,
  isTerminalModelFailure,
  getModelRuntimeHealth,
  recordModelValidation,
  type ModelRuntimeHealth,
} from '../providerRuntime.js';

import {
  getUsage,
  usageToTokenUsage,
} from '../quota.js';

import {
  universalCapabilityRegistry,
} from '../../capabilities/index.js';

import {
  generateStructured,
} from '../black-hole/structuredOutput.js';

import {
  goalContractSchema,
  normalizeGoalContractCandidate,
  normalizePlannerDecisionCandidate,
  type GoalContract,
  type GoalInterpretationInput,
} from './goalContract.js';

import {
  planCapabilities,
} from './planner.js';

import {
  PLANNER_PRODUCT_RULES,
} from './productTruth.js';

import {
  RuntimeFailure,
} from './runtimeFailure.js';

import {
  getGitHubToken,
} from '../../services/integrations/githubAuth.js';


export type UniversalDispatch =
  | 'chat'
  | 'build'
  | 'blocked';

export interface SemanticRequestPlan {
  readonly goalContract:
    GoalContract;

  readonly dispatch:
    UniversalDispatch;

  readonly capabilityIds:
    readonly string[];

  readonly rationale:
    string;

  readonly blockers:
    readonly string[];

  readonly usage:
    ReturnType<
      typeof usageToTokenUsage
    >;

  /**
   * Completes a bounded social protocol
   * turn without a second model call.
   */
  readonly directResponse?:
    string;
}

/** Setting up, listing or removing a scheduled task is done by its own server path. What the task will need later (search, an
 * app) is not needed by this turn and must not block it. Work for the builder or their computer keeps its own route. */
export function enforceScheduledTask(plan: SemanticRequestPlan): SemanticRequestPlan {
  if (plan.goalContract.scheduledTask !== true) return plan;
  const { publicWebQuery: _query, publicWebQueries: _queries, scheduledTask: _flag, ...goal } = plan.goalContract;
  if (goal.requiredCapabilities.some((id) => id === 'software.implement' || id === 'computer.use')) return { ...plan, goalContract: goalContractSchema.parse(goal) };
  return {
    ...plan,
    goalContract: goalContractSchema.parse({ ...goal, scheduledTask: true, semanticIntent: 'ANSWER', requiredCapabilities: ['conversation.respond'],
      requiredAuthorities: universalCapabilityRegistry.get('conversation.respond')?.requiredAuthorities ?? [], freshnessRequirement: 'NONE', previewRequirement: 'NONE',
      publicationRequirement: 'NONE', deploymentRequirement: 'NONE', blockers: [] }),
    dispatch: 'chat', capabilityIds: ['conversation.respond'], blockers: [], directResponse: undefined,
  };
}

/** A plan still being made is never cut off: the only end is the provider's own connection limit, the same as for an answer. */
export const SEMANTIC_PLANNER_DEFAULT_TOTAL_TIMEOUT_MS = MODEL_PROVIDER_TIMEOUT_MS;

export const SEMANTIC_PLANNER_MAX_TOTAL_TIMEOUT_MS = MODEL_PROVIDER_TIMEOUT_MS;

const PLANNER_TURN_CHARS = 20_000;

/** The planner reads every turn. Only a very long one, such as a pasted file, is given by its start and end: the answer reads it whole. */
export function plannerHistory(history: readonly string[]): string[] {
  return history.map(turn => turn.length <= PLANNER_TURN_CHARS ? turn
    : `${turn.slice(0, PLANNER_TURN_CHARS - 5_000)}\n[...]\n${turn.slice(-5_000)}`);
}

/** The reader waits for this decision before any answer, so an ordinary turn must stay small. */
// The plan decides who does the work, so a message that only needs words is never held for the computer.
const NO_COMPUTER_RULE = 'No computer or browser is connected to this chat. When the message has to be looked at, found, changed, saved, installed, opened or run on the person’s own computer or in their browser (their files, device, programs, settings, signed-in websites), or made in or with a program there, do not look for another way and do not build an app that does it: return blockers ["COMPUTER_NOT_CONNECTED"]. Writing, explaining and answering from public facts need no computer.';
const CONNECTED_COMPUTER_RULE = 'This chat has the person’s computer or browser connected. Add computer.use to requiredCapabilities whenever any part of the message has to be looked at, found, changed, saved, installed, opened or run on their computer or in their browser, including their own files, device, settings and signed-in websites. Something to be made in, with or by a program on their computer, or inside a program they name as theirs, is computer.use and never software.implement, whatever word they use for it (build, design, create): software.implement is only for a website, app, game or script that Xroga makes and shows in this chat. When the conversation is about work on their computer and the message continues, corrects or complains about it, it is computer.use too. Never add it when words in the chat are enough, such as writing, rewriting, editing text shown earlier, explaining or answering from public facts.';
const PLANNER_SPEED_RULES = 'Answer quickly, with the shortest valid JSON. Never repeat or paraphrase the request: leave out goal and desiredOutcome unless the message only makes sense with earlier turns, leave out every empty array and default value (buildTarget is never one: always write it when something was already built), and keep each description under eight words. When the whole answer is ordinary writing, including a comparison or a table, return only the required JSON fields plus confidence and contextComplexity, and omit every other field. When the answer has to be something the reader operates or sees drawn (an adjustable calculator or tool, a fillable form, a chart, a diagram or flow, or a downloadable file), it is not ordinary writing: include the presentation outline and answerObligations for it exactly as described above, using only the listed formats (a form uses prose), and rate it at least medium. Making such a thing inside the answer is not a request for source code. contextComplexity: low = greeting, simple fact or short rewrite; medium = ordinary explanation, advice, writing, summary, comparison, outline or personal plan; high = only when the answer would be wrong without long private working first, such as multi-step mathematics, logic puzzles or difficult debugging. A long, detailed, expert or many-part answer is not high for that reason: history, explanations, comparisons, research write-ups and plans are medium however deep. high makes the person wait up to a minute for the first word.';

export const SEMANTIC_PLANNER_ROUTE_TIMEOUT_MS = MODEL_PROVIDER_TIMEOUT_MS;

// Allow room for the semantic decision and its answer obligations in one
// dispatch. A clipped JSON decision cannot safely authorize a route.
const SEMANTIC_PLANNER_MAX_OUTPUT_TOKENS = 393_216; // the model's own output capacity: the plan is never cut to fit

/**
 * The planner needs a compact JSON
 * decision, not a private reasoning
 * transcript.
 */
export function semanticPlannerCompletionOptions(
  signal: AbortSignal,
) {
  return {
    maxTokens: SEMANTIC_PLANNER_MAX_OUTPUT_TOKENS,

    temperature: 0,

    json: true,

    reasoningMode:
      'none' as const,

    signal,
  };
}

/** Compatibility entry point over the existing canonical executor. One DeepSeek route, no replay after a failure and no
 * cross-model substitution. With hedgeDelayMs, a request still silent after that long gets an identical second request
 * (stallRace): each is its own admitted, reserved call and the first plan back is used. */
export async function executeHedgedPlannerFallback<T>(input:{routes:readonly ModelId[];execute:(modelId:ModelId,signal:AbortSignal)=>Promise<T>;
  signal:AbortSignal;routeTimeoutMs:number;hedgeDelayMs?:number}):Promise<{value:T;modelId:ModelId}>{
  const primary=input.routes[0];
  if(primary!=='deepseek_v4_1_flash_1017')throw Object.assign(new Error('The semantic planner requires the approved default model.'),{code:'MODEL_DESTINATION_DENIED'});
  const hedgeAfter=input.hedgeDelayMs;
  const execute=hedgeAfter===undefined?input.execute
    :(modelId:ModelId,signal:AbortSignal)=>stallRace((_index,raced)=>input.execute(modelId,raced),signal,hedgeAfter,isTerminalModelFailure);
  const result=await executeWithProviderFallback({routes:[primary],execute,signal:input.signal,
    timeoutMs:Math.min(input.routeTimeoutMs,SEMANTIC_PLANNER_MAX_TOTAL_TIMEOUT_MS),maximumAttemptsPerRoute:1});
  return {value:result.value,modelId:result.modelId};
}

export function interpreterModelOrder(
  env:
    NodeJS.ProcessEnv =
      process.env,
): ModelId[] {
  const callable =
    callableModelIds(
      env,
    );
  const policy = getRouterAdminConfig(env);

  const ordered =
    (
      ['deepseek_v4_1_flash_1017'] as const
    )
      .filter(
        (modelId) =>
          policy.enabledProviders.includes(MODELS[modelId].provider) && policy.allowedModels.includes(modelId) && callable.includes(
            modelId,
          ),
      );

  if (
    ordered.length
  ) {
    return ordered;
  }

  throw new RuntimeFailure(
    'PLANNER_PROVIDER_UNAVAILABLE',

    'No configured model is currently available to understand this request.',
  );
}

export function selectPlannerRoutes(
  env:
    NodeJS.ProcessEnv =
      process.env,

  healthFor: (
    modelId: ModelId,
  ) => Pick<
    ModelRuntimeHealth,
    'status'
  > =
    getModelRuntimeHealth,
): ModelId[] {
  const routes =
    interpreterModelOrder(
      env,
    )
      .filter(
        (modelId) =>
          healthFor(
            modelId,
          ).status !==
          'circuit_open',
      )
      .slice(
        0,
        2,
      );

  if (
    routes.length
  ) {
    return routes;
  }

  throw new RuntimeFailure(
    'PLANNER_PROVIDER_UNAVAILABLE',

    'Planning providers are temporarily cooling down. Please retry shortly.',
  );
}

export async function resolveStructuredGoalContract(
  attempt: (
    repairHint?: string,
  ) => Promise<string>,

  maxRepairs = 0,

  normalize: (
    value: unknown,
  ) => unknown =
    normalizeGoalContractCandidate,
): Promise<GoalContract> {
  const generated =
    await generateStructured<GoalContract>(
      {
        maxRepairs,

        attempt,

        validate: (
          value,
        ) => {
          const parsed =
            goalContractSchema
              .safeParse(
                normalize(
                  value,
                ),
              );

          if (
            parsed.success &&
            parsed.data
              .requiredCapabilities
              .length ===
              0
          ) {
            return {
              valid: false,

              error:
                'requiredCapabilities must contain at least one registered capability id',
            };
          }

          if (
            parsed.success
          ) {
            const coherenceError =
              plannerContractCoherenceError(
                parsed.data,
              );

            if (
              coherenceError
            ) {
              return {
                valid: false,

                error:
                  coherenceError,
              };
            }
          }

          return parsed.success
            ? {
                valid: true,

                value:
                  parsed.data,
              }
            : {
                valid: false,

                error:
                  parsed.error
                    .issues
                    .map(
                      (issue) =>
                        issue.message,
                    )
                    .join(
                      '; ',
                    ),
              };
        },
      },
    );

  if (
    generated.ok
  ) {
    return generated.value;
  }

  const schemaFailure =
    generated.detail !==
      'the reply did not contain parseable JSON' &&
    generated.detail !==
      'the model returned no content';

  console.warn(
    `[planner-failure] ${JSON.stringify({
      reason: generated.reason,
      repairs: generated.repairs,
      detail: String(generated.detail).slice(0, 300),
    })}`,
  );

  throw new RuntimeFailure(
    schemaFailure
      ? 'PLANNER_SCHEMA_INVALID'
      : 'PLANNER_INVALID_OUTPUT',

    generated.repairs > 0 ? 'Xroga received an unusable planning response after the bounded correction.'
      : 'Xroga received an unusable planning response. No additional model request was made.',

    {
      details: {
        reason:
          generated.reason,

        repairs:
          generated.repairs,
      },
    },
  );
}

/**
 * Rejects cross-field planner decisions that are individually schema-valid
 * but cannot describe one executable request.
 *
 * Xroga Connect mutates an already connected business application. It cannot
 * produce a project Preview, publish source code, or deploy a generated
 * product. Those requirements belong to the software runtime. Keeping this
 * invariant at the structured boundary gives the planner one bounded chance
 * to correct its capability selection before any external tool is called.
 */
export function plannerContractCoherenceError(
  goal: GoalContract,
): string | null {
  const hasBusinessAction =
    goal.requiredCapabilities.includes(
      'business.action',
    );

  if (
    !hasBusinessAction
  ) {
    return null;
  }

  if (
    goal.semanticIntent !==
      'EXTERNAL_ACTION' &&
    goal.semanticIntent !==
      'MIXED'
  ) {
    return 'business.action is valid only for an explicit connected-app state change; select the capability that produces the requested outcome';
  }

  if (
    goal.previewRequirement !==
      'NONE' ||
    goal.publicationRequirement !==
      'NONE' ||
    goal.deploymentRequirement !==
      'NONE'
  ) {
    return 'business.action cannot create a project Preview, publish source code, or deploy software; select software.implement and the applicable verification capability';
  }

  return null;
}

/**
 * Software/repository writes belong to
 * the durable build runtime.
 *
 * Connected business-app writes are a
 * different execution domain: they are
 * handled by the authenticated Xroga
 * Connect action runtime inside chat.
 */
export function dispatchForGoal(
  goal: GoalContract,

  capabilityIds:
    readonly string[],
): UniversalDispatch {
  if (
    goal.blockers.length
  ) {
    return 'blocked';
  }

  const descriptors =
    capabilityIds
      .map(
        (id) =>
          universalCapabilityRegistry
            .get(
              id,
            ),
      )
      .filter(
        Boolean,
      );

  const hasBusinessAction =
    capabilityIds.includes(
      'business.action',
    );

  const hasSoftwareImplementation =
    capabilityIds.includes(
      'software.implement',
    );

  const hasOtherWrite =
    descriptors.some(
      (item) =>
        item!.effects.includes(
          'write',
        ) &&
        String(
          item!.id,
        ) !==
          'business.action',
    );

  /*
   * Do not silently split one planner
   * turn across the repository writer
   * and an external business mutation.
   */
  if (
    hasBusinessAction &&
    (
      hasSoftwareImplementation ||
      hasOtherWrite
    )
  ) {
    return 'blocked';
  }

  if (
    hasSoftwareImplementation ||
    hasOtherWrite
  ) {
    return 'build';
  }

  if (
    hasBusinessAction
  ) {
    return 'chat';
  }

  // Changing something on their own computer is carried out by the computer agent in the browser, under its own
  // approval mode. Without this a plain "change it in my program" was refused with no reason given.
  if (capabilityIds.includes('computer.use')) return 'chat';

  if (
    goal.semanticIntent ===
    'MODIFY'
  ) {
    // Text, a picture or a table the person gave is changed in the answer. Only a project needs the writer it did not get.
    if (!goal.projectContext && descriptors.length && descriptors.every((item) => !item!.effects.includes('write') && !/^(?:business|computer|repository)\./.test(String(item!.id)))) return 'chat';
    return 'blocked';
  }

  if (
    goal.semanticIntent ===
    'EXTERNAL_ACTION'
  ) {
    /*
     * Some interpreters describe a
     * public-web lookup as an external
     * action even though its executable
     * capabilities are strictly
     * read-only.
     */
    const authorizedReadOnlyExternal =
      descriptors.some(
        (item) =>
          item!.effects.includes(
            'external',
          ),
      ) &&
      descriptors.every(
        (item) =>
          !item!.effects.includes(
            'write',
          ),
      ) &&
      descriptors.every(
        (item) =>
          item!
            .requiredAuthorities
            .every(
              (authority) =>
                authority ===
                  'model:execute' ||
                /(?:^|[:-])read$/.test(
                  authority,
                ),
            ),
      );

    return authorizedReadOnlyExternal
      ? 'chat'
      : 'blocked';
  }

  return 'chat';
}

export function unresolvedGoalBlockers(
  blockers:
    readonly string[],

  grantedAuthorities:
    ReadonlySet<string>,
): string[] {
  return blockers.filter(
    (blocker) => {
      const normalized =
        blocker
          .toLowerCase();

      if (
        !normalized.includes(
          'authorit',
        )
      ) {
        return true;
      }

      return ![
        ...grantedAuthorities,
      ].some(
        (authority) =>
          normalized.includes(
            authority
              .toLowerCase(),
          ),
      );
    },
  );
}

/**
 * Deterministic intent for the explicit
 * composer `/build` command.
 */
export async function planExplicitProjectBuild(
  input: {
    userId: string;

    message: string;

    projectContext:
      NonNullable<
        GoalInterpretationInput[
          'projectContext'
        ]
      >;
  },
): Promise<SemanticRequestPlan> {
  const goal =
    input.message
      .replace(
        /^\/build\b\s*/i,
        '',
      )
      .trim();

  if (
    !goal
  ) {
    throw Object.assign(
      new Error(
        'The /build command needs a requested change.',
      ),

      {
        code:
          'INVALID_GOAL',
      },
    );
  }

  const requiredCapabilities = [
    'repository.read',

    'software.implement',

    'validation.run',

    'repository.write',
  ];

  const goalContract =
    goalContractSchema.parse(
      {
        version: '1.0',

        goal,

        desiredOutcome:
          'Implement and validate the requested change in the selected project.',

        semanticIntent:
          'MODIFY',

        constraints: [
          'Keep all work scoped to the canonical selected repository, branch, and project root.',
        ],

        acceptance: [
          'Produce repository changes and validation evidence without changing the selected project target.',
        ],

        historyContext:
          [],

        projectContext:
          input.projectContext,

        deliverables: [
          {
            id:
              'repository-change',

            mediaType:
              'application/vnd.xroga.repository-change+json',

            description:
              'Validated changes for the selected software project.',

            required:
              true,

            acceptance: [
              'The write target equals the canonical project context.',
            ],
          },
        ],

        requiredCapabilities,

        requiredAuthorities: [
          'repository:read',

          'repository:write',

          'model:execute',

          'sandbox:execute',
        ],

        risks: [
          'Repository content may change only after target and write invariants pass.',
        ],

        confidence:
          1,

        blockers:
          [],

        contextComplexity:
          'unknown',
      },
    );

  const usage =
    usageToTokenUsage(
      await getUsage(
        input.userId,
      ),
    );

  return {
    goalContract,

    dispatch:
      'build',

    capabilityIds:
      requiredCapabilities,

    rationale:
      'The user explicitly selected the /build command for the canonical active project.',

    blockers:
      [],

    usage,
  };
}

export async function resolveRequestAuthorities(
  input:
    Pick<
      Parameters<
        typeof planSemanticRequest
      >[0],
      | 'userId'
      | 'attachments'
      | 'projectContext'
    >,

  hasGitHubAuthorization: (
    userId: string,
  ) => Promise<boolean> =
    async (
      userId,
    ) =>
      Boolean(
        await getGitHubToken(
          userId,
        ),
      ),
): Promise<
  Set<string>
> {
  const authorities = new Set<string>(['model:execute', 'sandbox:execute']);

  if (
    input.attachments
      ?.length
  ) {
    authorities.add(
      'attachment:read',
    );
  }

  if (
    input.projectContext &&
    await hasGitHubAuthorization(
      input.userId,
    )
  ) {
    authorities.add(
      'repository:read',
    );

    authorities.add(
      'repository:write',
    );
  }

  if (
    process.env
      .DEEPSEEK_WEBSEARCH_FETCH_API
  ) {
    authorities.add(
      'network:public-read',
    );
  }


  return authorities;
}

/** Everything the model is told before it reads the message. */
export function plannerSystemPrompt(input: Pick<Parameters<typeof planSemanticRequest>[0], 'placeRule' | 'computerConnected' | 'savedNotes' | 'customApis' | 'attachments' | 'makesFiles' | 'message' | 'history'>, availableSummary: unknown): string {
  const documentDelivery =
    '\n\nA DOCX, PDF, XLSX, PPTX or TXT file the person wants from you is a locally downloadable chat response. If that is the entire request, choose conversation.respond. Use any separate requested research or external capabilities only when the request actually needs them.';

  const appSearch =
    ' When you select business.read or business.action, also return appSearch: one short plain sentence naming the app and the operation the request needs, as the documentation of that app would word it (for example "move an event to a new time in Google Calendar" or "list the newest unread emails in Gmail"). Write it in English whatever language the person used. Leave out every name, address, date, amount, title and other private detail.';

  const publicWebPlanning =
    '\n\nDecide whether public evidence improves the answer from the user’s intent, in any language. When you select research.public-web, return publicWebQuery as the focused query to send to DeepSeek Search (1–128 Unicode characters). Use translations, synonyms, public names, dates, identifiers, URLs, and supported search operators when useful. Reuse an earlier subject only when it was established as public and the user is continuing it. Keep user constraints on date, region and sources. Include only the public subject; exclude presentation instructions, unpublished or personal details, workspace context, attachments, connected-account data, and credentials. For mixed requests, write the query for the public portion only. If the user asks to work offline or there is no separable public subject, do not select research.public-web and return publicWebQuery: null.' +
    ' Search as widely as a complete answer needs and no wider. A single fact needs one query and no publicWebQueries. Anything the person will act on, choose from or compare needs publicWebQueries for the other things a complete answer must contain, such as the authoritative or official page, requirements, price or fee, time, place and what people say, usually one to three, each finding something the others will not, such as another subject, option, place, step, source or language. Use more only when the person asks for thorough or multi-source research, and never more than seven.' +
    ' When the person wants to know how a place, business, product or service is rated or reviewed, search public review sources for it, and use publicWebQueries to cover more than one of them. For current prices, eligibility, schedules, or operating rules, choose terms likely to find first-party evidence from the relevant provider or authority. Include a public operator or publisher name when it helps. Use exclusive source filters only when the user requires them. In publicWebQueries: ' + OPEN_DATA_RULE;
  return `Understand the user's current goal from the full conversation and context. Return one strict JSON semantic decision, not the full internal contract. No single word decides anything: the same word (build, create, make, design, search, run) means different work in different messages, so read the whole message, in any language, and ask what the person will have at the end and where it has to be. “Create”, “generate”, “build” and “make” are used for plans, schedules, posts, captions, emails, lists, strategies, brands, routines and documents far more often than for software: those are written or made as what they are, with conversation.respond, and never become software.implement. A job the person wants done is done, not turned into a tool or into advice: asking for clients, leads, buyers, suppliers, jobs or contacts, or their names, emails or numbers, is asking for real ones to be found, so select research.public-web (with computer.use when their computer is connected and it takes visiting many sites), and select software.implement only when they ask for a tool, app or site to keep. Do not use product modes, keyword categories, framework guesses, or a default website/build route. Choose the smallest READY capability set that can genuinely produce the requested outcome. Read-only analysis must remain read-only. Search by default. Select research.public-web, with freshnessRequirement PREFERRED, for every request whose answer rests on facts about the real world, on any subject, in any country and any language, even when the user never says search: such facts change, differ by place, or are remembered wrongly, so never answer them from memory. Do this whenever the person wants to know, find, choose, compare, obtain, do, fix or plan something that people, organisations, products, places, services, rules or events decide. History, science, nature, health, food, how something works and any other subject with real people, places or things are searched too, however well known: the search brings current sources and the pictures the answer shows. Searching is the default, and you decide: leave it out only when nothing on the web could make this answer better, as with greetings and small talk, questions about what you are able to do, translating, rewriting or summarising text that was given, original creative writing, pure mathematics and arithmetic on numbers the person gave, writing or explaining code, and personal or private matters. When unsure, search. A calculator or estimate that rests on figures or methods from the real world is searched even though it computes: a local market rate or dealer premium, a price, fee, tax or tariff, typical consumption or cost, or how a trade, law, benefit or industry measure is officially worked out; use one query for the method from an authoritative source and one for the local figures in the person’s place. Respect an explicit request to work offline. Keep unrelated project and chat history out of a self-contained public query. Set official_only only when the user requires the research itself to use official sources, not merely to include official website links in the answer. A subjective ranking needs stated criteria and supporting evidence, not a claim of an objective order. Do not select business.read merely because the user says search or research. Select business.action only when the user explicitly asks Xroga to change external business-app state; use business.read for retrieval, search, inspection, listing, or summarization inside the user's connected applications without mutation. A standalone code snippet, function, example or sample test shown in the answer uses conversation.respond. A snippet is a fragment to read, not something to open: a whole page, form, widget or tool that the person would open and use, however small (a page with a text box and a button, a counter, a calculator), is built, not printed. Someone who asks you to build, make or create an app, website, store, tool, dashboard or game wants it working in front of them, not its source printed in the chat: choose software. An attached video or picture of a website, app or game that they want one like is the design to build: also choose software, never a written answer, however hard parts of the recording are to read.implement with previewRequirement REQUIRED, even when they never say project or preview. Code is shown in the answer, with conversation.respond, only when the code itself is what they want: they ask for code, a snippet, a function or an example to read, copy or paste, including code that recreates what an attached picture or video shows. Select software.implement when the user asks to create or modify a project or files, or to produce a runnable software deliverable. A request to create or change software requires software.implement even when the software models concepts that also exist in connected apps, such as records, schedules, messages, payments, or files. Xroga Connect acts on an existing external account; it does not create a requested software product, project Preview, source publication, or deployment. Never upgrade a read request into an action, and never treat a request for an external action as answer-only. If the user requests several independent external actions, preserve every requested outcome; do not imply a single tool call completed them all. A project being present is context, not evidence of modification intent. The server owns project identity and authorities; do not return or invent either. Never use a blocker for something the person left out or a subject you do not know: choose what the request needs, and it asks them or goes ahead on a sensible assumption. Use blockers only for COMPUTER_NOT_CONNECTED, AUTH_REQUIRED, PROVIDER_UNAVAILABLE, TEMPORARILY_UNAVAILABLE, or UNSUPPORTED capability. Never call information current unless freshnessRequirement is PREFERRED or CURRENT_REQUIRED.\n\n${PLANNER_PRODUCT_RULES}\n\nRequired JSON fields: semanticIntent=ANSWER|INVESTIGATE|PROPOSE|MODIFY|EXTERNAL_ACTION|MIXED; requiredCapabilities=[registered ids]; freshnessRequirement=NONE|PREFERRED|CURRENT_REQUIRED; publicWebQuery is required when requiredCapabilities contains research.public-web. Set it to a focused public query (1–128 Unicode characters). Optional fields: goal; desiredOutcome; constraints[]; acceptance[]; sourcePolicy={mode:any|official_only,scope:public_web|x,officialDomains:[]}; previewRequirement=NONE|PREFERRED|REQUIRED; publicationRequirement=NONE|REQUESTED; deploymentRequirement=NONE|REQUESTED; risks[]; confidence=0..1; blockers[]; contextComplexity=low|medium|high|unknown; buildTarget=new|earlier, always set when the conversation already holds something built and software.implement is selected. The earlier build being present says nothing about this request. Return earlier only when the message depends on that build to make sense: it points at it, or asks to change, extend, fix or restyle it. A request that makes sense on its own is new, even when it is related, similar or of the same kind, and so is any other kind of thing asked for. Naming a thing of its own to make is new: after a bakery website, make me a snake game, a calculator app, a todo list or a portfolio website are each new, while add an order form, make it darker, put my phone number on it or it looks cheap are earlier. A website or app for another business or subject than the one built (a gym after a bakery) is new, in any language. A new product marked earlier overwrites the person’s work, so check this first. Read what they mean, in any language, not their words. When the conversation lists numbered builds and the answer is earlier, also return buildRef: the number of the build the request is about, which is not always the newest one. parallelParts=true only for a written answer (no build, no action on an app or computer) whose work truly divides into several independent parts that each need their own research or writing, such as comparing many options in depth, a report across several countries or categories, or a plan with separate sections each needing current facts; separate agents then do the parts at the same time and one answer combines them. Leave it out for an ordinary question or a short answer, however it is worded. scheduledTask=true when the person wants something done later, at a set time or again and again without asking each time (a reminder, a daily or weekly check, a report every morning, an alert that tells them when something happens or a figure passes a level), or asks what they have scheduled, or wants a scheduled task, reminder or alert changed, paused, resumed, run right now, turned off or removed. Xroga runs such tasks itself and tells them the result. Read what they mean in any language; a question about how reminders work in general, a request to build an app that has reminders, or work that has to happen on their own computer, is not one. With scheduledTask the only required capability is conversation.respond, freshnessRequirement is NONE and there are no blockers: the run fetches what it needs itself.\n\nRegistered capabilities and request-time readiness:\n${JSON.stringify(
      availableSummary,
    )}\n\n${PRESENTATION_PLAN_INSTRUCTIONS}${documentDelivery}\n\n${MEDIA_WISH}${wantsShape(input.message, input.history) ? '\n\n' + SHAPE_PLANNING : ''}${mediaSkillFor(input.attachments) ? '\n\n' + MEDIA_PLANNING : ''}${paperPlanningFor(input.attachments)}${input.makesFiles ?? ''}${appSearch}${publicWebPlanning}\n\n${PLANNER_SPEED_RULES}\n\n${todayRule()} A search for current facts names the current month or year.${input.placeRule ? ' ' + input.placeRule : ''}${input.computerConnected ? ' ' + CONNECTED_COMPUTER_RULE : input.computerConnected === false ? ' ' + NO_COMPUTER_RULE : ''}${input.savedNotes ? '\n\n' + input.savedNotes : ''}${input.customApis ? '\n\n' + input.customApis : ''}\nWhen you answer the person yourself:\n${OWN_DEVICE_TRUTH}\n${LATER_TRUTH}`;
}

export async function planSemanticRequest(
  input: {
    userId: string;
    /** Where the person most likely is, written by the server from their time zone. */
    placeRule?: string;
    /** A computer or browser extension is connected to this chat. */
    computerConnected?: boolean;
    /** Said when this page can make media files itself. */
    makesFiles?: string;
    /** The person's own saved notes, already framed as data. Read beside the plan request, so it adds no wait. */
    savedNotes?: string;
    /** The names of the person's own connected web APIs (RFC-005), framed as data. */
    customApis?: string;
    tenantContext: TenantContext;
    /** Aborted when the person's request has gone away, so a call nobody is waiting for stops being paid for. */
    signal?: AbortSignal;

    message: string;

    history?:
      GoalInterpretationInput[
        'history'
      ];

    attachments?:
      GoalInterpretationInput[
        'attachments'
      ];

    projectContext?:
      GoalInterpretationInput[
        'projectContext'
      ];

    projectState?:
      GoalInterpretationInput[
        'projectState'
      ];
  },
): Promise<SemanticRequestPlan> {
  const actor = requireTenantContext(input.tenantContext);
  requireResourceOwner(actor, input.userId);
  // The abort signal is not data: copying it would leave a dead object, so it is set aside and put back after the copy.
  const { tenantContext: _context, signal: stopWaiting, ...requestData } = input;
  input = { ...structuredClone(requestData), tenantContext: actor, ...(stopWaiting ? { signal: stopWaiting } : {}) };
  // Where the wait before an answer goes: our own work, reserving the budget, or the model (with its slot).
  const enteredAt = Date.now();
  const stages = { beforeModelMs: 0, reserveMs: 0, modelMs: 0, calls: 0, outputTokens: 0, promptChars: 0 };
  const models =
    selectPlannerRoutes();

  // The whole catalog while it is small; core capabilities plus the ones relevant to this message once it
  // grows, so a short request never carries thousands of capability descriptions.
  const available =
    universalCapabilityRegistry
      .forPlanner(input.message);

  const authorities =
    await resolveRequestAuthorities(
      input,
    );

  const readiness =
    new Map(
      universalCapabilityRegistry
        .snapshot(
          authorities,
        )
        .map(
          (item) => [
            item.id,
            item,
          ],
        ),
    );

  // Keep a single capability catalog in the planner prompt.
  const availableSummary =
    available.map(
      ({
        id,
        title,
        description,
        effects,
        requiredAuthorities,
        inputMediaTypes,
        outputMediaTypes,
      }) => ({
        id,

        title,

        description,

        effects,

        requiredAuthorities,

        inputMediaTypes,

        outputMediaTypes,

        readiness:
          readiness.get(
            id,
          )?.state ??
          'UNSUPPORTED',
      }),
    );

  const system = plannerSystemPrompt(input, availableSummary);

  const interpretationInput:
    GoalInterpretationInput = {
      message:
        input.message,

      history:
        input.history ??
        [],

      attachments:
        input.attachments ??
        [],

      projectContext:
        input.projectContext ??
        null,

      projectState:
        input.projectState,
    };

  const messages:
    ChatMessage[] = [
      {
        role:
          'system',

        content:
          system,
      },

      {
        role:
          'user',

        content:
          JSON.stringify(
            { ...interpretationInput, history: plannerHistory(interpretationInput.history) },
          ),
      },
    ];

  const maximumOutputTokens = SEMANTIC_PLANNER_MAX_OUTPUT_TOKENS;

  const configuredTotalMs =
    Number(
      process.env
        .SEMANTIC_PLANNER_TOTAL_TIMEOUT_MS,
    );

  const totalTimeoutMs =
    Number.isFinite(
      configuredTotalMs,
    )
      ? Math.min(
          SEMANTIC_PLANNER_MAX_TOTAL_TIMEOUT_MS,

          Math.max(
            5_000,

            configuredTotalMs,
          ),
        )
      : SEMANTIC_PLANNER_DEFAULT_TOTAL_TIMEOUT_MS;

  const totalController =
    new AbortController();
  if (input.signal?.aborted) totalController.abort();
  else input.signal?.addEventListener('abort', () => totalController.abort(), { once: true });

  const totalTimer =
    setTimeout(
      () =>
        totalController.abort(),

      totalTimeoutMs,
    );

  let lastStructuredFailure:
    RuntimeFailure | null =
      null;

  let finalModelId:
    ModelId | null =
      null;

  try {
    const planned =
      await executeHedgedPlannerFallback(
        {
          routes:
            models,

          routeTimeoutMs:
            Math.min(
              SEMANTIC_PLANNER_ROUTE_TIMEOUT_MS,

              totalTimeoutMs,
            ),

          // The copy that is not used is given back, so the person pays for one plan.
          hedgeDelayMs: SHORT_CALL_STALL_MS,

          signal:
            totalController
              .signal,

          execute:
            async (
              modelId,
              signal,
            ) => {
              let correctionUsed =
                false;

              let completionShape: { finish: 'stop' | 'length' | 'other'; outputTokens: number } | undefined;

              const goalContract =
                await resolveStructuredGoalContract(
                  async (
                    repairHint,
                  ) => {
                    if (
                      repairHint
                    ) {
                      correctionUsed =
                        true;
                    }

                    const attemptMessages:
                      ChatMessage[] =
                      repairHint
                        ? [
                            ...messages,

                            {
                              role:
                                'user',

                              content:
                                `Correct the previous planning output. ${repairHint}`,
                            },
                          ]
                        : messages;

                    const askedAt = Date.now();
                    let sentAt = 0;
                    stages.beforeModelMs ||= askedAt - enteredAt;
                    stages.calls += 1;
                    stages.promptChars = attemptMessages.reduce((sum, item) => sum + (typeof item.content === 'string' ? item.content.length : 0), 0);
                    const completion =
                      await withTenantModelReservation(
                        {
                          // Planning uses the platform account and request-supplied
                          // metadata. This does not confer repository/file authority.
                          scope: { context: actor, userId: actor.userId, connectedAccountId: 'platform' },
                          payload: { messages: attemptMessages },

                          modelId,

                          estimatedInputTokens:
                            estimateMessageTokens(
                              attemptMessages,
                            ),

                          maximumOutputTokens,
                          raced: signal,

                          purpose:
                            'complexity',

                          execute:
                            dispatch =>
                              (sentAt = Date.now(), chatCompletion(
                                modelId,

                                dispatch.payload.messages as ChatMessage[],

                                { ...semanticPlannerCompletionOptions(signal), beforeDispatch: dispatch.beforeDispatch },
                              )),
                        },
                      );

                    stages.reserveMs += (sentAt || askedAt) - askedAt;
                    stages.modelMs += Date.now() - (sentAt || askedAt);
                    stages.outputTokens += completion.outputTokens;
                    console.info('[planner-stages]', JSON.stringify(stages));
                    finalModelId =
                      completion.modelId;
                    completionShape = {
                      finish: completion.finishReason === 'stop' || completion.finishReason === 'length'
                        ? completion.finishReason : 'other',
                      outputTokens: completion.outputTokens,
                    };

                    /* Canonical dispatch already verified the atomic usage receipt. */

                    return completion
                      .text;
                  },

                  0,

                  (
                    value,
                  ) =>
                    normalizePlannerDecisionCandidate(
                      value,

                      interpretationInput,
                    ),
                )
                  .catch(
                    (
                      error,
                    ) => {
                      if (
                        error instanceof
                        RuntimeFailure
                      ) {
                        if (completionShape) {
                          console.warn('[planner-completion-shape]', { modelId, code: error.code, ...completionShape });
                        }
                        lastStructuredFailure =
                          error;

                        recordModelValidation(
                          modelId,
                          false,
                        );
                      }

                      throw error;
                    },
                  );

              recordModelValidation(
                modelId,
                true,
              );

              return goalContract;
            },
        },
      );

    const interpretedGoal = planned.value;
    const goalContract =
      goalContractSchema.parse(
        {
          ...interpretedGoal,

          requiredAuthorities: [
            ...new Set(
              interpretedGoal
                .requiredCapabilities
                .flatMap(
                  (
                    capabilityId,
                  ) =>
                    universalCapabilityRegistry
                      .get(
                        capabilityId,
                      )
                      ?.requiredAuthorities ??
                    [],
                ),
            ),
          ],
        },
      );

    const capabilityPlan =
      await planCapabilities(
        {
          goal:
            goalContract,

          registry:
            universalCapabilityRegistry,

          authorities,

          select:
            async () => ({
              capabilityIds:
                goalContract
                  .requiredCapabilities,

              rationale:
                'Selected by the semantic interpreter from the live capability registry.',
            }),
        },
      );

    const blockers = [
      ...unresolvedGoalBlockers(
        goalContract.blockers,

        authorities,
      ),

      ...capabilityPlan
        .rejected
        .map(
          (item) =>
            `${item.id}: ${item.reason}`,
        ),
    ];

    const usage =
      await getUsage(
        input.userId,
      );

    const effectiveGoal =
      blockers.length
        ? goalContractSchema.parse(
            {
              ...goalContract,

              blockers,
            },
          )
        : goalContract;

    return {
      goalContract:
        effectiveGoal,

      dispatch:
        blockers.length
          ? 'blocked'
          : dispatchForGoal(
              effectiveGoal,

              capabilityPlan
                .capabilities
                .map(
                  (item) =>
                    item.id,
                ),
            ),

      capabilityIds:
        capabilityPlan
          .capabilities
          .map(
            (item) =>
              item.id,
          ),

      rationale:
        capabilityPlan
          .rationale,

      blockers,

      usage:
        usageToTokenUsage(
          usage,
        ),
    };
  } catch (error) {
    if (isTerminalModelFailure(error)) throw error;
    if (
      totalController
        .signal
        .aborted
    ) {
      throw new RuntimeFailure(
        'PLANNER_TIMEOUT',

        'The planning model timed out. Please retry this request.',

        {
          cause:
            error,

          details: {
            totalTimeoutMs,
          },
        },
      );
    }

    if (
      lastStructuredFailure
    ) {
      throw lastStructuredFailure;
    }

    const failures =
      (
        (
          error as {
            failures?:
              Array<{
                kind?: string;
              }>;
          }
        ).failures ??
        (
          error instanceof
            RuntimeFailure &&
          Array.isArray(
            error.details
              ?.failures,
          )
            ? error.details
                .failures as
                Array<{
                  kind?: string;
                }>
            : []
        )
      );

    if (
      failures.some(
        (failure) =>
          failure.kind ===
          'timeout',
      )
    ) {
      throw new RuntimeFailure(
        'PLANNER_TIMEOUT',

        'The planning model timed out. Please retry this request.',

        {
          cause:
            error,
        },
      );
    }

    throw new RuntimeFailure(
      'PLANNER_PROVIDER_UNAVAILABLE',

      'The planning service is temporarily unavailable. Please retry.',

      {
        cause:
          error,

        details: {
          attemptedModels:
            models.length,

          finalModelId,
        },
      },
    );
  } finally {
    clearTimeout(
      totalTimer,
    );
  }
}
