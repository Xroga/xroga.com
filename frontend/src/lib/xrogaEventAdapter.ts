import { isStepIcon } from './terminal/stepIcons';
import type { SoftwareRunEvent } from './swarm';
import type { XrogaCanonicalEvent, XrogaEventStatus, XrogaEventType } from './xrogaEvent';

export interface XrogaEventAdapterInput {
  rawEvent: string;
  payload: Record<string, unknown>;
  sequence: number;
  timestamp: number;
  title: string;
  summary?: string | null;
  softwareEvent?: SoftwareRunEvent | null;
  offset?: number;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function number(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

const CONFIRM_LINK = /\/dashboard\/actions\/confirm\/([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})(?![0-9a-f-])/gi;

/**
 * The pipeline announces an approval gate as a progress event with status `confirmation_required` and a review
 * link. Exactly one well-formed confirmation id is accepted; anything else is just an ordinary activity update.
 * The id is a pointer for the server-backed review, never an authorization.
 */
export function confirmationIdFromPayload(payload: Record<string, unknown>): string | null {
  if (payload.status !== 'confirmation_required' || typeof payload.message !== 'string') return null;
  const ids = [...new Set([...payload.message.matchAll(CONFIRM_LINK)].map(match => match[1].toLowerCase()))];
  return ids.length === 1 ? ids[0] : null;
}

/** Chat-lane status notes: each reports something the server has already done or written, so it is never "running". */
const NOTE_STATUSES: ReadonlySet<string> = new Set(['understanding_request', 'reasoning_summary']);

/** Public pages a step reports. Only well formed web addresses survive, and the list stays short. */
function stepSources(value: unknown): Array<{ title: string; url: string }> {
  if (!Array.isArray(value)) return [];
  return value.flatMap(item => {
    const url = typeof item?.url === 'string' ? item.url : '';
    if (!/^https?:\/\//i.test(url) || url.length > 600) return [];
    return [{ title: typeof item.title === 'string' && item.title.trim() ? item.title.trim().slice(0, 160) : url, url }];
  }).slice(0, 8);
}

function isNote(rawEvent: string, payload: Record<string, unknown>): boolean {
  return rawEvent === 'progress' && typeof payload.status === 'string' && NOTE_STATUSES.has(payload.status);
}

function genericType(rawEvent: string, payload: Record<string, unknown>): XrogaEventType {
  if (confirmationIdFromPayload(payload)) return 'approval.requested';
  if (payload.needsGitHub === true || payload.needsVercel === true || payload.needsRepoPick === true) {
    return 'connection.required';
  }
  if (rawEvent === 'progress' && typeof payload.activityId === 'string') {
    if (payload.activityStatus === 'running') return 'activity.started';
    if (payload.activityStatus === 'completed') return 'activity.completed';
    if (payload.activityStatus === 'failed') return 'activity.failed';
  }
  if (isNote(rawEvent, payload)) return 'activity.completed';
  switch (rawEvent) {
    case 'start': return 'run.started';
    case 'pipeline': return 'plan.created';
    case 'delta': return 'message.delta';
    case 'preview': return payload.success === false ? 'artifact.failed' : 'artifact.completed';
    case 'complete': return payload.success === false ? 'run.failed' : 'run.completed';
    case 'error': return 'run.failed';
    case 'billing_webhook_failed': return 'activity.failed';
    case 'slow_request': return 'activity.waiting';
    default: return 'activity.updated';
  }
}

function genericStatus(type: XrogaEventType): XrogaEventStatus {
  if (type.endsWith('.failed')) return 'failed';
  if (type.endsWith('.completed') || type === 'artifact.completed') return 'completed';
  if (type.endsWith('.cancelled')) return 'cancelled';
  if (type.endsWith('.interrupted')) return 'interrupted';
  if (type.endsWith('.waiting') || type === 'approval.requested') return 'waiting';
  return 'running';
}

function softwareType(event: SoftwareRunEvent): XrogaEventType {
  const type = event.type;
  if (type === 'run.started') return 'subagent.started';
  if (type === 'run.completed') return 'subagent.completed';
  if (type === 'run.failed') return 'subagent.failed';
  if (type === 'run.cancelled') return 'run.cancelled';
  if (type === 'plan.updated' || type === 'file_plan.created') return 'plan.updated';
  if (type.startsWith('file.')) return type as XrogaEventType;
  if (type === 'command.started') return 'tool.started';
  if (type === 'command.output') return 'tool.updated';
  if (type === 'command.completed') return event.status === 'failed' ? 'tool.failed' : 'tool.completed';
  if (type === 'check.started' || type === 'verification.started' || type === 'browser.verification.started') return 'verification.started';
  if (type === 'check.completed' || type === 'verification.completed' || type === 'browser.verification.completed') {
    return event.status === 'failed' ? 'verification.failed' : 'verification.completed';
  }
  if (type === 'preview.starting') return 'artifact.created';
  if (type === 'preview.ready') return 'artifact.completed';
  if (type === 'preview.updated') return 'artifact.updated';
  if (type === 'preview.failed') return 'artifact.failed';
  if (type === 'deployment.ready' || type === 'publication.completed' || type === 'delivery.ready') return 'receipt.created';
  if (type === 'deployment.failed') return 'activity.failed';
  if (type.endsWith('.completed')) return event.status === 'failed' ? 'activity.failed' : 'activity.completed';
  if (type.endsWith('.started') || type === 'repair.started') return 'activity.started';
  return event.status === 'failed' ? 'activity.failed' : 'activity.updated';
}

function softwareStatus(event: SoftwareRunEvent, type: XrogaEventType): XrogaEventStatus {
  if (event.status === 'failed') return 'failed';
  if (event.status === 'cancelled') return 'cancelled';
  if (event.status === 'success') return 'completed';
  if (type.endsWith('.completed') || type === 'receipt.created') return 'completed';
  return event.status === 'pending' ? 'pending' : 'running';
}

/** What a step on the person's computer ran or wrote. */
function computerEvidence(value: unknown): Record<string, string | number> {
  if (!value || typeof value !== 'object') return {};
  const got = value as Record<string, unknown>;
  const kept: Record<string, string | number> = {};
  for (const key of ['command', 'output', 'diff', 'file', 'step'] as const) if (typeof got[key] === 'string' && got[key]) kept[key] = got[key] as string;
  for (const key of ['exitCode', 'added', 'removed'] as const) if (typeof got[key] === 'number') kept[key] = got[key] as number;
  return kept;
}

/** Normalize current SSE and Agent V2 evidence without changing either producer. */
export function adaptToXrogaEvent(input: XrogaEventAdapterInput): XrogaCanonicalEvent {
  const software = input.softwareEvent ?? null;
  const type = software ? softwareType(software) : genericType(input.rawEvent, input.payload);
  const rawSequence = software?.sequence ?? number(input.payload.sequence) ?? input.sequence;
  const runId = software?.runId ?? text(input.payload.runId);
  const offset = input.offset ?? 0;
  const evidence = software?.evidence;
  const eventId = software?.id ?? text(input.payload.eventId) ??
    `${runId ?? 'client'}:${rawSequence}:${input.rawEvent}:${offset}`;

  return {
    schemaVersion: 1,
    eventId,
    runId,
    conversationId: text(input.payload.conversationId),
    projectId: evidence?.projectId ?? text(input.payload.projectId),
    messageId: text(input.payload.messageId),
    artifactId: evidence?.previewId ?? text(input.payload.artifactId),
    activityId: text(input.payload.activityId),
    toolCallId: evidence?.commandId ?? text(input.payload.toolCallId),
    subagentRunId: software?.runId,
    sequence: rawSequence,
    timestamp: software?.createdAt ?? new Date(input.timestamp).toISOString(),
    type,
    status: software ? softwareStatus(software, type) : genericStatus(type),
    title: input.title,
    summary: input.summary ?? undefined,
    source: software ? 'software-agent-v2' : 'swarm-sse',
    evidenceRefs: [evidence?.checkId, evidence?.diffId, evidence?.commitSha, evidence?.deploymentId]
      .filter((value): value is string => Boolean(value)),
    artifactRefs: evidence?.previewId ? [evidence.previewId] : undefined,
    metadata: {
      rawEvent: input.rawEvent,
      ...(!software && isNote(input.rawEvent, input.payload) ? { note: true } : {}),
      ...(!software && isNote(input.rawEvent, input.payload) && input.payload.planStep === true ? { planStep: true } : {}),
      ...(!software && isStepIcon(input.payload.icon) ? { icon: input.payload.icon } : {}),
      ...(!software ? computerEvidence(input.payload.evidence) : {}),
      ...(!software && isNote(input.rawEvent, input.payload) && input.payload.planStep === true && ['pending', 'active', 'done', 'failed'].includes(String(input.payload.planStatus)) ? { planStatus: String(input.payload.planStatus) } : {}),
      ...(!software && isNote(input.rawEvent, input.payload) && (input.payload.planStage === 'search' || input.payload.planStage === 'answer') ? { planStage: input.payload.planStage } : {}),
      ...(!software && stepSources(input.payload.sources).length ? { sources: JSON.stringify(stepSources(input.payload.sources)) } : {}),
      ...(software ? { softwareEventType: software.type } : {}),
      ...(type === 'approval.requested' && confirmationIdFromPayload(input.payload) ? { confirmationId: confirmationIdFromPayload(input.payload) } : {}),
      ...(evidence?.filePath ? { filePath: evidence.filePath } : {}),
      ...(evidence?.exitCode != null ? { exitCode: evidence.exitCode } : {}),
      ...(evidence?.durationMs != null ? { durationMs: evidence.durationMs } : {}),
    },
  };
}

/** Optional AG-UI and future runtimes adapt through this boundary, never into components. */
export interface XrogaCanonicalEventAdapter<T> {
  readonly source: string;
  adapt(input: T): XrogaCanonicalEvent[];
}
