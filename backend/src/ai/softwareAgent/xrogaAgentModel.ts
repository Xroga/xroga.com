import {actualProviderCostMicroUsd} from '../providerBudget.js';
import OpenAI from 'openai';
import {randomUUID} from 'node:crypto';
import {withTenantModelReservation,type TenantModelScope,type BoundModelDispatch} from '../tenantModelDispatch.js';
import {requireTenantContext,requireResourceOwner} from '../../security/tenantContext.js';
import {persistUsageAccounting} from '../usageAccounting.js';
import {retryProviderRefusal} from '../providerRefusalRetry.js';
import {runReasoningStore,flattenUnreasonedToolRounds} from './runReasoningStore.js';
import {PostCompletionAccountingError} from '../postCompletionAccounting.js';

import {
  providerReasoningControls,
  resolveEndpoint,
  snapshotModelEgressPayload,
  createModelProviderClient,
  PUTS_IN_ORDER,
  modelTransportReceipt,
} from '../openaiCompat.js';

import {
  executeWithProviderFallback,
  getModelRuntimeHealth,
  recordModelExecution,
  type NormalizedProviderError,
} from '../providerRuntime.js';

import {
  type ProviderUsageResult,
} from '../providerBudget.js';

import {
  assertCanUseModel,
  poolRoleFor,
} from '../quota.js';

import {
  MODELS,
  type ModelId,
} from '../models.js';

import type {
  SoftwareAgentModelRoute,
  SoftwareAgentPrebuiltModel,
} from './agentModelRoute.js';

type AgentModelRequest =
  Parameters<
    SoftwareAgentPrebuiltModel[
      'stream'
    ]
  >[0];

type AgentModelStream =
  Awaited<
    ReturnType<
      SoftwareAgentPrebuiltModel[
        'stream'
      ]
    >
  >;

type AgentModelEvent =
  AgentModelStream extends
    AsyncIterable<infer TEvent>
      ? TEvent
      : never;

type AgentMessage =
  AgentModelRequest[
    'messages'
  ][number];

type AgentMessagePart =
  AgentMessage[
    'content'
  ][number];

type AgentToolDefinition =
  AgentModelRequest[
    'tools'
  ][number];

type ToolCallPart =
  Extract<
    AgentMessagePart,
    {
      type: 'tool-call';
    }
  >;

type ToolResultPart =
  Extract<
    AgentMessagePart,
    {
      type: 'tool-result';
    }
  >;

type FinishEvent =
  Extract<
    AgentModelEvent,
    {
      type: 'finish';
    }
  >;

/* High-effort thinking shares this limit with the code, so it holds both. */
const DEFAULT_MAXIMUM_OUTPUT_TOKENS =
  32_768;

const MAXIMUM_AGENT_OUTPUT_TOKENS =
  65_536;

interface BufferedAgentTurn
  extends ProviderUsageResult {
  modelId: ModelId;
  events: AgentModelEvent[];
}

export interface SoftwareAgentModelTelemetry {
  /**
   * Canonical Xroga build run when available.
   */
  runId?: string;

  builderVersion: 'agent-v2';

  /**
   * Model requested by the coding router.
   */
  requestedModelId: ModelId;

  requestedProvider: string;

  /**
   * Model that actually completed this Agent V2 turn.
   */
  actualModelId: ModelId;

  actualProvider: string;

  /**
   * True only when execution moved away from the requested model.
   */
  fallbackUsed: boolean;

  /**
   * Compact internal operational reason.
   *
   * Never contains prompts, provider response bodies, credentials,
   * command output or model reasoning.
   */
  fallbackReason: string | null;

  /**
   * Number of failed provider attempts observed before successful execution.
   */
  fallbackFailureCount: number;
}

export interface XrogaAgentModelInput {
  userId: string;
  dispatchScope:TenantModelScope;

  /**
   * Canonical Xroga build run.
   *
   * Used only to correlate server-side operational telemetry.
   */
  runId?: string;

  modelId: ModelId;

  /**
   * Ordered fallback models already selected by Xroga's coding router.
   *
   * The model adapter never invents a fallback. It may only move through
   * this server-owned list when the current provider fails retryably.
   */
  fallbackModelIds?: readonly ModelId[];

  /**
   * Legacy input retained for source compatibility only. Dispatch always
   * resolves the selected account through the canonical issued scope.
   */
  credentialOverride?: string;

  maximumOutputTokens?: number;

  /**
   * Internal execution telemetry callback.
   *
   * It must remain operational metadata only.
   */
  onTelemetry?: (
    record: SoftwareAgentModelTelemetry,
  ) => void;
}

function providerForModel(
  modelId: ModelId,
): string {
  return (
    MODELS[
      modelId
    ]?.provider ??
    'unknown'
  );
}

function safeFallbackReason(
  failure:
    NormalizedProviderError |
    undefined,
): string | null {
  if (!failure) {
    return null;
  }

  const parts = [
    failure.kind,

    failure.code
      ? `code=${failure.code}`
      : null,

    typeof failure.status ===
      'number'
      ? `status=${failure.status}`
      : null,
  ].filter(
    (
      value,
    ): value is string =>
      Boolean(value),
  );

  return (
    parts.join(':') ||
    null
  );
}

/**
 * Pure helper used by production execution and unit tests.
 */
export function buildSoftwareAgentModelTelemetry(
  input: {
    runId?: string;

    requestedModelId:
      ModelId;

    actualModelId:
      ModelId;

    failures:
      readonly NormalizedProviderError[];
  },
): SoftwareAgentModelTelemetry {
  const fallbackUsed =
    input.actualModelId !==
    input.requestedModelId;

  return {
    ...(input.runId
      ? {
          runId:
            input.runId,
        }
      : {}),

    builderVersion:
      'agent-v2',

    requestedModelId:
      input.requestedModelId,

    requestedProvider:
      providerForModel(
        input.requestedModelId,
      ),

    actualModelId:
      input.actualModelId,

    actualProvider:
      providerForModel(
        input.actualModelId,
      ),

    fallbackUsed,

    fallbackReason:
      fallbackUsed
        ? (
            safeFallbackReason(
              input.failures[0],
            ) ??
            'primary_route_unavailable'
          )
        : null,

    fallbackFailureCount:
      input.failures.length,
  };
}

function requireUserId(
  value: string,
): string {
  const userId =
    value.trim();

  if (!userId) {
    throw new Error(
      'Authenticated Xroga user is required for software-agent model execution.',
    );
  }

  return userId;
}

function normalizeMaximumOutputTokens(
  value: number | undefined,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value)
  ) {
    return DEFAULT_MAXIMUM_OUTPUT_TOKENS;
  }

  return Math.min(
    Math.max(
      Math.floor(value),
      1_024,
    ),
    MAXIMUM_AGENT_OUTPUT_TOKENS,
  );
}

function stringifyToolValue(
  value: unknown,
): string {
  if (
    typeof value === 'string'
  ) {
    return value;
  }

  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function textFromPart(
  part: AgentMessagePart,
): string | null {
  switch (part.type) {
    case 'text':
      return part.text;

    case 'file':
      return [
        `<file path="${part.path}">`,
        part.content,
        '</file>',
      ].join('\n');

    /*
     * Reasoning is model working, not conversational content.
     * Never replay hidden reasoning into another provider request.
     */
    case 'reasoning':
      return null;

    /*
     * Software Agent V2 currently operates on repository files and
     * deterministic tool evidence. Image/media and tool protocol parts
     * are handled elsewhere or deliberately omitted from plain text.
     */
    case 'image':
    case 'media':
    case 'tool-call':
    case 'tool-result':
      return null;

    default:
      return null;
  }
}

function textContent(
  message: AgentMessage,
): string {
  return message.content
    .map(
      (
        part:
          AgentMessagePart,
      ) =>
        textFromPart(
          part,
        ),
    )
    .filter(
      (
        value:
          string |
          null,
      ): value is string =>
        typeof value ===
          'string' &&
        value.length > 0,
    )
    .join('\n');
}

/*
 * DeepSeek thinking mode with tools needs the assistant's own `reasoning_content` sent back with its tool calls.
 * It is kept per run (see runReasoningStore.ts), not per process.
 */

function assistantToolCalls(
  message: AgentMessage,
): OpenAI.Chat.ChatCompletionMessageToolCall[] {
  return message.content
    .filter(
      (
        part:
          AgentMessagePart,
      ): part is ToolCallPart =>
        part.type ===
        'tool-call',
    )
    .map(
      (
        part:
          ToolCallPart,
      ) => ({
        id:
          part.toolCallId,

        type:
          'function' as const,

        function: {
          name:
            part.toolName,

          arguments:
            stringifyToolValue(
              part.input,
            ),
        },
      }),
    );
}

function toolResultMessages(
  message: AgentMessage,
): OpenAI.Chat.ChatCompletionToolMessageParam[] {
  return message.content
    .filter(
      (
        part:
          AgentMessagePart,
      ): part is ToolResultPart =>
        part.type ===
        'tool-result',
    )
    .map(
      (
        part:
          ToolResultPart,
      ) => ({
        role:
          'tool' as const,

        tool_call_id:
          part.toolCallId,

        content:
          stringifyToolValue(
            part.output,
          ),
      }),
    );
}

function toOpenAiMessages(
  request: AgentModelRequest,
  reasoningScope: string,
): OpenAI.Chat.ChatCompletionMessageParam[] {
  const messages:
    OpenAI.Chat.ChatCompletionMessageParam[] =
    [];

  if (
    request.systemPrompt?.trim()
  ) {
    messages.push({
      role:
        'system',

      content:
        request.systemPrompt,
    });
  }

  for (
    const message of
    request.messages
  ) {
    if (
      message.role ===
      'tool'
    ) {
      messages.push(
        ...toolResultMessages(
          message,
        ),
      );

      continue;
    }

    if (
      message.role ===
      'assistant'
    ) {
      const content =
        textContent(
          message,
        );

      const toolCalls =
        assistantToolCalls(
          message,
        );

      messages.push({
        role:
          'assistant',

        content:
          content ||
          null,

        ...(toolCalls.length
          ? {
              tool_calls:
                toolCalls,
              ...(runReasoningStore.find(reasoningScope, toolCalls) ? { reasoning_content: runReasoningStore.find(reasoningScope, toolCalls) } : {}),
            }
          : {}),
      } as OpenAI.Chat.ChatCompletionMessageParam);

      continue;
    }

    const content =
      textContent(
        message,
      );

    /*
     * A user message should never become structurally empty because
     * unsupported content was present. An explicit placeholder states
     * the evidence gap without pretending to have inspected it.
     */
    messages.push({
      role:
        'user',

      content:
        content ||
        '[Unsupported non-text content was omitted from this software-agent turn.]',
    });
  }

  return messages;
}

function toOpenAiTools(
  tools:
    readonly AgentToolDefinition[],
): OpenAI.Chat.ChatCompletionTool[] {
  return tools.map(
    (
      tool:
        AgentToolDefinition,
    ) => ({
      type:
        'function' as const,

      function: {
        name:
          tool.name,

        description:
          tool.description,

        parameters:
          tool.inputSchema,
      },
    }),
  );
}

function safeJsonSize(
  value: unknown,
): number {
  try {
    return JSON.stringify(
      value,
    ).length;
  } catch {
    return String(
      value,
    ).length;
  }
}

function estimateRequestTokens(
  request: AgentModelRequest,
): number {
  let characters =
    request.systemPrompt
      ?.length ??
    0;

  characters +=
    safeJsonSize(
      request.messages,
    );

  characters +=
    safeJsonSize(
      request.tools,
    );

  /*
   * Conservative reservation estimate. Actual provider usage remains
   * authoritative for settlement.
   */
  return Math.max(
    1,
    Math.ceil(
      characters /
      4,
    ),
  );
}

/**
 * OpenAI-compatible streams send a tool call's id and name only on its FIRST chunk; every later chunk carries just the index and the next
 * fragment of the arguments. The agent SDK files a fragment under its tool-call id when it has one and under its index otherwise, so a
 * fragment without the id became a second, nameless call and the real call kept empty arguments: every tool then received `{}`.
 * Remembering the id per index keeps all fragments of one call together.
 */
export function createToolCallDeltaMapper(): (toolCall: {
  index?: number;
  id?: string | null;
  function?: { name?: string | null; arguments?: string | null } | null;
}) => { index: number | undefined; toolCallId: string | undefined; toolName: string | undefined; inputText: string | undefined } {
  const idByIndex = new Map<number, string>();
  return (toolCall) => {
    if (toolCall.id && toolCall.index !== undefined) idByIndex.set(toolCall.index, toolCall.id);
    const toolCallId = toolCall.id ?? (toolCall.index !== undefined ? idByIndex.get(toolCall.index) : undefined);
    return {
      index: toolCall.index,
      toolCallId: toolCallId ?? undefined,
      toolName: toolCall.function?.name ?? undefined,
      inputText: toolCall.function?.arguments ?? undefined,
    };
  };
}

function finishReason(
  value:
    | string
    | null
    | undefined,
): FinishEvent[
  'reason'
] {
  switch (value) {
    case 'tool_calls':
    case 'function_call':
      return 'tool-calls';

    case 'length':
      return 'max-tokens';

    case 'content_filter':
      return 'error';

    case 'stop':
    default:
      return 'stop';
  }
}

function assertModelAvailable(
  modelId: ModelId,
): void {
  const health =
    getModelRuntimeHealth(
      modelId,
    );

  if (
    health.status ===
      'unavailable' ||
    health.status ===
      'circuit_open'
  ) {
    const error =
      new Error(
        'The selected software-agent model is temporarily unavailable.',
      ) as Error & {
        code?: string;
      };

    error.code =
      'SOFTWARE_AGENT_MODEL_UNAVAILABLE';

    throw error;
  }
}

async function runSingleModelTurn(
  input: {
    userId: string;
    dispatchScope:TenantModelScope;
    modelId: ModelId;
    maximumOutputTokens: number;
    request: AgentModelRequest;
    signal?: AbortSignal;
    /** Run id (or, with no run id, this model instance) that owns kept reasoning. */
    reasoningScope: string;
    /** Retry of a round the provider refused for missing reasoning: lost rounds are sent as plain text. */
    withoutLostReasoning?: boolean;
  },
): Promise<BufferedAgentTurn> {
  assertModelAvailable(
    input.modelId,
  );

  await assertCanUseModel(
    input.userId,
    input.modelId,
  );

  const estimatedInputTokens =
    estimateRequestTokens(
      input.request,
    );

  const execute = async (dispatch:BoundModelDispatch) => {
        const startedAt =
          Date.now();

        try {
          const endpoint =
            resolveEndpoint(
              input.modelId,
              dispatch.credentialOverride,
            );

          const client =
            createModelProviderClient(endpoint,dispatch.beforeDispatch);

          const {messages,tools}=snapshotModelEgressPayload(dispatch.payload as {messages:ReturnType<typeof toOpenAiMessages>;tools:ReturnType<typeof toOpenAiTools>},endpoint.apiKey);

          const stream =
            await client.chat.completions.create(
              {
                model:
                  endpoint.apiModel,

                messages,

                max_tokens:
                  input.maximumOutputTokens,

                ...providerReasoningControls(
                  endpoint.provider,
                  'high',
                  input.modelId,
                ),

                stream:
                  true,

                stream_options: {
                  include_usage:
                    true,
                },

                ...(tools.length
                  ? {
                      tools,

                      tool_choice:
                        'auto' as const,
                    }
                  : {}),
              },

              {
                headers: { [PUTS_IN_ORDER]: '1' },
                ...(input.signal ? { signal: input.signal } : {}),
              },
            );

          const events:
            AgentModelEvent[] =
            [];

          // Words after "finished" are the beginning of a short reply (orderedReply): they go in front.
          let finished = false, lateWords = 0;

          let providerRequestId:
            string |
            undefined;

          let inputTokens =
            0;

          let outputTokens =
            0;

          let cachedInputTokens =
            0;

          let reasoningTokens =
            0;

          let finalReason:
            string |
            null |
            undefined =
            'stop';

          const toolCallIds =
            new Set<string>();

          let reasoningText = '';

          const mapToolCallDelta =
            createToolCallDeltaMapper();

          for await (
            const chunk of
            stream
          ) {
            if(input.signal?.aborted)throw Object.assign(new Error('Provider request cancelled'),{name:'AbortError'});
            providerRequestId =
              providerRequestId ??
              chunk.id;

            const choice =
              chunk.choices[0];

            const delta =
              choice?.delta;

            if (
              typeof delta
                ?.content ===
                'string' &&
              delta.content
            ) {
              events.splice(finished ? lateWords++ : events.length, 0, {
                type:
                  'text-delta',

                text:
                  delta.content,
              } as AgentModelEvent);
            }

            const thought = (delta as { reasoning_content?: unknown } | undefined)?.reasoning_content;
            if (typeof thought === 'string') reasoningText += thought;

            const toolCalls =
              delta?.tool_calls ??
              [];

            for (
              const toolCall of
              toolCalls
            ) {
              if (
                toolCall.id
              ) {
                toolCallIds.add(
                  toolCall.id,
                );
              }

              events.push({
                type:
                  'tool-call-delta',

                ...mapToolCallDelta(
                  toolCall,
                ),
              } as AgentModelEvent);
            }

            if (
              choice
                ?.finish_reason
            ) {
              finished = true;
              finalReason =
                choice.finish_reason;
            }

            if (
              chunk.usage
            ) {
              inputTokens =
                chunk.usage
                  .prompt_tokens ??
                inputTokens;

              outputTokens =
                chunk.usage
                  .completion_tokens ??
                outputTokens;

              cachedInputTokens =
                chunk.usage
                  .prompt_tokens_details
                  ?.cached_tokens ??
                cachedInputTokens;

              reasoningTokens =
                chunk.usage
                  .completion_tokens_details
                  ?.reasoning_tokens ??
                reasoningTokens;
            }
          }

          events.push({
            type:
              'usage',

            usage: {
              inputTokens,

              outputTokens,

              cacheReadTokens:
                cachedInputTokens,

              cacheWriteTokens:
                0,

              ...(reasoningTokens > 0
                ? {
                    reasoningTokenCount:
                      reasoningTokens,
                  }
                : {}),
            },
          } as AgentModelEvent);

          runReasoningStore.keep(input.reasoningScope, toolCallIds, reasoningText);

          events.push({
            type:
              'finish',

            reason:
              finishReason(
                finalReason,
              ),
          } as AgentModelEvent);

          recordModelExecution(
            input.modelId,
            {
              ok:
                true,

              latencyMs:
                Date.now() -
                startedAt,
            },
          );

          return {
            modelId:
              input.modelId,

            events,

            providerRequestId: modelTransportReceipt(endpoint).requestId,

            inputTokens,

            cachedInputTokens,

            outputTokens,

            reasoningTokens,

            toolCalls:
              toolCallIds.size,
          };
        } catch (
          error
        ) {
          recordModelExecution(
            input.modelId,
            {
              ok:
                false,

              latencyMs:
                Date.now() -
                startedAt,

              error,
            },
          );

          throw error;
        }
      };
  return withTenantModelReservation({scope:input.dispatchScope,modelId:input.modelId,
        payload:{messages:(input.withoutLostReasoning?flattenUnreasonedToolRounds:(m:ReturnType<typeof toOpenAiMessages>)=>m)(toOpenAiMessages(input.request,input.reasoningScope)),tools:toOpenAiTools(input.request.tools)},
        estimatedInputTokens,maximumOutputTokens:input.maximumOutputTokens,purpose:'daily_work',execute});
}

/**
 * A provider that refuses a request because reasoning it expected is missing (a resumed run whose kept reasoning was
 * lost) gets exactly one more try with the lost rounds sent as plain text. A second refusal is the caller's error.
 */
async function runWithReasoningFallback<T>(attempt: (withoutLostReasoning: boolean) => Promise<T>): Promise<T> {
  try {
    return await attempt(false);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    const message = error instanceof Error ? error.message : '';
    if ((status === 400 || status === undefined) && /reasoning_content/i.test(message)) return attempt(true);
    throw error;
  }
}

async function runBufferedTurn(
  input: {
    userId: string;
    dispatchScope:TenantModelScope;

    runId?: string;

    reasoningScope: string;

    modelId: ModelId;

    fallbackModelIds:
      readonly ModelId[];

    maximumOutputTokens:
      number;

    request:
      AgentModelRequest;

    onTelemetry?: (
      record:
        SoftwareAgentModelTelemetry,
    ) => void;
  },
): Promise<BufferedAgentTurn> {
  const routes = [
    input.modelId,
    ...input.fallbackModelIds,
  ];

  const outcome =
    await executeWithProviderFallback({
      routes:
        [...routes],

      /*
       * Cline owns its iterative agent loop; Xroga owns routing between
       * provider transports for each individual model turn.
       *
       * One attempt per route keeps retry accounting bounded. Cline may
       * make another turn later with the same durable conversation.
       */
      maximumAttemptsPerRoute:
        1,

      timeoutMs:
        300_000,

      /*
       * runSingleModelTurn records the underlying provider request itself,
       * so the fallback coordinator must not double-count health.
       */
      recordHealth:
        false,

      signal:
        input.request.signal,

      execute:
        async (
          modelId,
          signal,
        ) =>
          retryProviderRefusal(() => runWithReasoningFallback((withoutLostReasoning) => runSingleModelTurn({
            reasoningScope:input.reasoningScope,
            withoutLostReasoning,
            dispatchScope:input.dispatchScope,
            userId:
              input.userId,

            modelId,

            maximumOutputTokens:
              input.maximumOutputTokens,

            request:
              input.request,

            signal,
          })), { signal }),
    });

  const telemetry =
    buildSoftwareAgentModelTelemetry({
      runId:
        input.runId,

      requestedModelId:
        input.modelId,

      actualModelId:
        outcome.modelId,

      failures:
        outcome.failures,
    });

  /*
   * Internal operational telemetry only.
   *
   * No prompt content, credentials, command output, provider response
   * bodies or hidden reasoning are logged here.
   */
  console.info(
    '[software_agent_model_route]',
    JSON.stringify(
      telemetry,
    ),
  );

  try {
    input.onTelemetry?.(
      telemetry,
    );
  } catch (
    error
  ) {
    /*
     * Telemetry is non-critical and must never terminate an engineering run.
     */
    console.warn(
      '[software_agent_model_telemetry]',
      error instanceof Error
        ? error.message
        : String(error),
    );
  }

  return outcome.value;
}

export function createXrogaAgentModel(
  input: XrogaAgentModelInput,
): SoftwareAgentPrebuiltModel {
  const context=requireTenantContext(input.dispatchScope?.context);
  requireResourceOwner(context,input.userId);
  requireResourceOwner(context,input.dispatchScope.userId);
  // Bind the selected route and credential together. Upstream mutation after
  // factory creation must not retarget a captured account credential.
  input={...input,dispatchScope:{...input.dispatchScope,context},fallbackModelIds:input.fallbackModelIds?[...input.fallbackModelIds]:undefined};
  const userId =
    requireUserId(
      input.userId,
    );

  const maximumOutputTokens =
    normalizeMaximumOutputTokens(
      input.maximumOutputTokens,
    );

  const fallbackModelIds =
    [
      ...new Set(
        input.fallbackModelIds ??
        [],
      ),
    ].filter(
      (modelId) =>
        modelId !==
        input.modelId,
    );

  // Run id when the caller has one; otherwise this instance, so unrelated runs can never share an entry.
  const reasoningScope = input.runId ? `run:${input.runId}` : `model:${randomUUID()}`;

  const model:
    SoftwareAgentPrebuiltModel = {
      async *stream(
        request:
          AgentModelRequest,
      ) {
        // Quota and reservation reads can wait. Keep the admitted caller's data
        // fixed across those waits, preserving the live cancellation signal.
        request={...request,messages:structuredClone(request.messages),tools:structuredClone(request.tools)};
        const turn =
          await runBufferedTurn({
            dispatchScope:input.dispatchScope,
            userId,

            runId:
              input.runId,

            reasoningScope,

            modelId:
              input.modelId,

            fallbackModelIds,

            maximumOutputTokens,

            request,

            onTelemetry:
              input.onTelemetry,
          });

        /*
         * Provider-budget settlement has completed before these events are
         * released into the agent loop. Quota usage is recorded against
         * the route that actually succeeded, including a fallback.
         */
        try {
          await persistUsageAccounting(context,{
            receiptId:randomUUID(),modelId:turn.modelId,poolRole:poolRoleFor(turn.modelId),
            inputTokens:turn.inputTokens,outputTokens:turn.outputTokens,
            costUsd:actualProviderCostMicroUsd(turn)/1_000_000,
          });
        } catch { throw new PostCompletionAccountingError(); }

        for (
          const event of
          turn.events
        ) {
          yield event;
        }
      },
    };

  return model;
}

export function createXrogaAgentModelRoute(
  input: XrogaAgentModelInput,
): SoftwareAgentModelRoute {
  return {
    model:
      createXrogaAgentModel(
        input,
      ),

    routeId:
      [
        'xroga',
        input.modelId,
        ...(input.fallbackModelIds ??
          []),
      ].join(':'),
  };
}
