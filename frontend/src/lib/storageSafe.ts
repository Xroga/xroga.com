import type { ChatMessage } from '@/context/TerminalChatContext';

export function isDataImageUrl(url: unknown): url is string {
  return typeof url === 'string' && url.startsWith('data:image/');
}

function isDataVideoUrl(url: unknown): url is string {
  return typeof url === 'string' && url.startsWith('data:video/');
}

function stripUrl(url: unknown): unknown {
  if (isDataImageUrl(url) || isDataVideoUrl(url)) return '';
  return url;
}

function slimLandingOutput(output: unknown): unknown {
  if (!output || typeof output !== 'object') return output;
  const o = output as Record<string, unknown>;
  if (o.type !== 'landing_page') return output;

  return {
    type: 'landing_page',
    artifactRunId: o.artifactRunId,
    repositorySourceRecovered: o.repositorySourceRecovered,
    deployUrl: o.deployUrl ?? '',
    deployVerified: o.deployVerified,
    vercelPreviewUrl: o.vercelPreviewUrl,
    netlifyPreviewUrl: o.netlifyPreviewUrl,
    githubRepoUrl: o.githubRepoUrl,
    githubRepoName: o.githubRepoName,
    githubPushConfirmed: o.githubPushConfirmed,
    githubBranch: o.githubBranch,
    commitSha: o.commitSha,
    buildOk: o.buildOk,
    shipped: o.shipped,
    fullyShipped: o.fullyShipped,
    handoffReady: o.handoffReady,
    previewOnly: o.previewOnly,
    shipBlockers: o.shipBlockers,
    shipOutcome: o.shipOutcome,
    changesSummary: o.changesSummary,
    completedTodos: o.completedTodos,
    qa: o.qa,
    shipVerify: o.shipVerify,
    nextSteps: o.nextSteps,
    envSync: o.envSync,
    scaffoldKind: o.scaffoldKind,
    isUpdate: o.isUpdate,
    projectName: o.projectName,
    pages: o.pages,
    features: o.features,
    designTheme: o.designTheme,
    needsPayment: o.needsPayment,
    memoryNote: o.memoryNote,
    summary: o.summary,
    heroImageUrl: o.heroImageUrl,
    generatedFiles: o.generatedFiles,
    fileCount: o.fileCount,
    userPrompt: o.userPrompt,
    html: '',
    css: '',
    js: '',
  };
}

function stripFeatureOutput(output: unknown): unknown {
  if (!output || typeof output !== 'object') return output;
  const o = output as Record<string, unknown>;

  if (o.type === 'landing_page') {
    return slimLandingOutput(output);
  }

  if (o.type === 'video_studio') {
    const next = { ...o };
    const url = o.streamingUrl;
    // Keep HTTP playback URLs; only strip huge inline data URLs (session quota)
    if (isDataVideoUrl(url) && typeof url === 'string' && url.length > 500_000) {
      next.streamingUrl = '';
    }
    return next;
  }

  if (o.type !== 'image') return output;

  const next: Record<string, unknown> = { ...o };
  next.imageUrl = stripUrl(o.imageUrl);

  if (Array.isArray(o.allAttempts)) {
    next.allAttempts = (o.allAttempts as Record<string, unknown>[]).map((a) => ({
      ...a,
      imageUrl: stripUrl(a.imageUrl),
    }));
  }
  if (Array.isArray(o.rejectedImages)) {
    next.rejectedImages = (o.rejectedImages as Record<string, unknown>[]).map((a) => ({
      ...a,
      imageUrl: stripUrl(a.imageUrl),
    }));
  }
  return next;
}

/** Remove multi-MB inline images before session/local storage (prevents QuotaExceeded crashes). */
export function messagesForStorage(messages: ChatMessage[]): ChatMessage[] {
  return messages.map((m) => ({
    ...m,
    featureOutput: m.featureOutput ? stripFeatureOutput(m.featureOutput) : m.featureOutput,
  }));
}

export function isEmptyAssistantPlaceholder(message: ChatMessage): boolean {
  return message.role === 'assistant' && !message.content?.trim() && !message.featureOutput
    && !message.executionActivity?.length && !message.agent && !message.stoppedRunId && !message.replyState;
}

export function sidebarMessagesForStorage(messages: ChatMessage[]): ChatMessage[] {
  return messagesForStorage(messages.filter(message => !isEmptyAssistantPlaceholder(message)));
}

/**
 * Follow what another tab saved under these names, once per burst. What `read` does must only read: a save made in answer to
 * another tab's save is answered by that tab in turn, without end.
 */
export function onSavedElsewhere(keys: readonly string[], read: () => void, target: Window = window): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const heard = (event: StorageEvent) => {
    // No name means that everything was cleared.
    if (event.key !== null && !keys.includes(event.key)) return;
    timer ??= setTimeout(() => { timer = undefined; read(); }, 300);
  };
  target.addEventListener('storage', heard);
  return () => { clearTimeout(timer); target.removeEventListener('storage', heard); };
}

export function safeStorageSet(storage: Storage, key: string, value: string): boolean {
  try {
    storage.setItem(key, value);
    return true;
  } catch (err) {
    console.warn(`[storage] Failed to write ${key}:`, (err as Error).message);
    return false;
  }
}
