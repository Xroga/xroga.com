import { getSupabaseAdmin } from '../config/supabase.js';
import { requireTenantContext, type TenantContext } from '../security/tenantContext.js';
import { sendBrowserPush } from './browserPushService.js';

export interface PushNotificationInput {
  title: string;
  message: string;
  type?: 'info' | 'success' | 'warning' | 'error';
  link?: string;
  metadata?: Record<string, unknown>;
}

export interface BuildCompleteNotificationParams {
  projectName: string;
  prompt: string;
  githubRepoUrl?: string;
  githubPushConfirmed: boolean;
  fullyShipped: boolean;
  handoffReady: boolean;
  deployUrl?: string;
  deployVerified: boolean;
  fileCount?: number;
  assistantMessageId?: string;
}

/** Failure details belong in protected diagnostics, never a user notification. */
export function failureNotificationMessage(kind: 'build' | 'video'): string {
  return kind === 'build'
    ? 'Xroga could not finish this build. Open Workspace to review available progress and retry.'
    : 'Xroga could not finish this video. Open Workspace to review its status and retry.';
}

export function buildCompletionNotification(params: BuildCompleteNotificationParams): {
  title: string;
  message: string;
  type: 'success' | 'warning';
} {
  const verifiedLive = params.fullyShipped && params.githubPushConfirmed && params.deployVerified && Boolean(params.deployUrl);
  const verifiedHandoff = params.handoffReady && params.githubPushConfirmed;
  // A finished build that was not asked to publish is ready, not a problem.
  if (params.handoffReady && !params.githubPushConfirmed && !params.deployUrl) {
    return { title: 'Your XROGA build is ready', message: `${params.projectName} — open Workspace to preview it.`, type: 'success' };
  }
  return {
    title: verifiedLive
      ? 'Your XROGA project is shipped'
      : verifiedHandoff
        ? 'Your XROGA handoff is ready'
        : 'XROGA build verification is incomplete',
    message: verifiedLive
      ? `${params.projectName} — GitHub push confirmed and live deployment verified: ${params.deployUrl}`
      : verifiedHandoff
        ? `${params.projectName} — GitHub handoff confirmed${params.fileCount ? ` with ${params.fileCount} files` : ''}.`
        : `${params.projectName} — completion evidence is available in Workspace.`,
    type: verifiedLive || verifiedHandoff ? 'success' : 'warning',
  };
}

export async function pushNotification(
  context: TenantContext,
  input: PushNotificationInput
): Promise<string | null> {
  const { userId } = requireTenantContext(context);
  input = structuredClone(input);
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('notifications')
    .insert({
      user_id: userId,
      title: input.title,
      message: input.message,
      type: input.type ?? 'info',
      link: input.link ?? '/dashboard',
      metadata: input.metadata ?? {},
      read: false,
    })
    .select('id,user_id')
    .single();

  if (error || !data || data.user_id !== userId || typeof data.id !== 'string' || !data.id) {
    console.warn('[NotificationService] insert receipt unavailable');
    return null;
  }
  try {
    await sendBrowserPush(context, { id: data.id, type: input.type ?? 'info', link: input.link });
  } catch {
    // The persistent inbox receipt is authoritative even when optional push delivery fails.
    console.warn('[NotificationService] browser push unavailable');
  }
  return data?.id ?? null;
}

export async function notifyVideoReady(
  context: TenantContext,
  params: {
    jobId: string;
    title: string;
    prompt: string;
    streamingUrl: string;
    assistantMessageId?: string;
    durationSeconds?: number;
    outputFormat?: string;
  }
): Promise<void> {
  await pushNotification(context, {
    title: 'Your video is ready',
    message: params.title || params.prompt.slice(0, 80) || 'Video generation complete',
    type: 'success',
    link: '/dashboard',
    metadata: {
      kind: 'video_ready',
      jobId: params.jobId,
      assistantMessageId: params.assistantMessageId,
      streamingUrl: params.streamingUrl,
      title: params.title,
      prompt: params.prompt,
      durationSeconds: params.durationSeconds,
      outputFormat: params.outputFormat ?? 'mp4',
    },
  });
}

export async function notifyVideoFailed(
  context: TenantContext,
  params: { jobId: string; prompt: string; error: string; assistantMessageId?: string }
): Promise<void> {
  await pushNotification(context, {
    title: 'Video generation failed',
    message: failureNotificationMessage('video'),
    type: 'error',
    link: '/dashboard',
    metadata: {
      kind: 'video_failed',
      jobId: params.jobId,
      assistantMessageId: params.assistantMessageId,
      prompt: params.prompt,
    },
  });
}

export async function notifyBuildComplete(
  context: TenantContext,
  params: BuildCompleteNotificationParams,
): Promise<void> {
  const copy = buildCompletionNotification(params);
  await pushNotification(context, {
    ...copy,
    link: '/dashboard',
    metadata: {
      kind: 'build_ready',
      projectName: params.projectName,
      prompt: params.prompt,
      githubRepoUrl: params.githubRepoUrl,
      deployUrl: params.deployUrl,
      fileCount: params.fileCount,
      assistantMessageId: params.assistantMessageId,
      githubPushConfirmed: params.githubPushConfirmed,
      fullyShipped: params.fullyShipped,
      handoffReady: params.handoffReady,
      deployVerified: params.deployVerified,
    },
  });
}

export async function notifyBuildFailed(
  context: TenantContext,
  params: {
    projectName: string;
    prompt: string;
    error: string;
    assistantMessageId?: string;
  }
): Promise<void> {
  await pushNotification(context, {
    title: 'XROGA build needs attention',
    message: failureNotificationMessage('build'),
    type: 'error',
    link: '/dashboard',
    metadata: {
      kind: 'build_failed',
      projectName: params.projectName,
      prompt: params.prompt,
      assistantMessageId: params.assistantMessageId,
    },
  });
}
