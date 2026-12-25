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

/** Above this, what steps brought back is shortened in the copy for the small storage, which holds about 5 million characters for the whole site. */
const STEPS_ROOM = 150_000;
const STEP_START = 1_500;
/**
 * The light copy for localStorage. One long task on a computer brought back over a million characters, was kept three times and
 * written again with every change: the storage was full, so no chat was saved any more, and the page stood still meanwhile.
 * The local database and the account keep the chat whole.
 */
export function lightCopy(messages: ChatMessage[]): ChatMessage[] {
  let size = 0;
  for (const message of messages) for (const step of message.executionActivity ?? []) size += (step.body?.length ?? 0) + (step.diff?.length ?? 0);
  if (size <= STEPS_ROOM) return messages;
  const cut = <T extends string | undefined>(text: T): T => (text && text.length > STEP_START ? `${text.slice(0, STEP_START)}\n…` as T : text);
  return messages.map((message) => (message.executionActivity?.some((step) => (step.body?.length ?? 0) > STEP_START || (step.diff?.length ?? 0) > STEP_START)
    ? { ...message, executionActivity: message.executionActivity.map((step) => ({ ...step, ...(step.body ? { body: cut(step.body) } : {}), ...(step.diff ? { diff: cut(step.diff) } : {}) })) }
    : message));
}
/** Puts back what the light copy left out, from a whole copy of the same chat. */
export function madeWhole(messages: ChatMessage[], whole: readonly ChatMessage[] | undefined): ChatMessage[] {
  if (!whole?.length) return messages;
  const known = new Map(whole.map((message) => [message.id, message]));
  const fuller = (light: string | undefined, full: string | undefined) => (light?.endsWith('\n…') && full && full.length > light.length && full.startsWith(light.slice(0, -2)) ? full : light);
  return messages.map((message) => {
    const steps = known.get(message.id)?.executionActivity;
    if (!steps?.length || !message.executionActivity?.some((step) => step.body?.endsWith('\n…') || step.diff?.endsWith('\n…'))) return message;
    const byId = new Map(steps.map((step) => [step.id, step]));
    return { ...message, executionActivity: message.executionActivity.map((step) => {
      const full = byId.get(step.id);
      return full ? { ...step, ...(step.body ? { body: fuller(step.body, full.body) } : {}), ...(step.diff ? { diff: fuller(step.diff, full.diff) } : {}) } : step;
    }) };
  });
}

/**
 * Puts a chat into the local database. One that was read from the light copy never replaces the whole one kept there: what it
 * leaves out is taken from the kept one, inside the same transaction.
 */
export function putWhole<T extends { messages: ChatMessage[] }>(store: IDBObjectStore, value: T, key: string, outOfLine = false): void {
  const put = (kept?: { messages?: ChatMessage[] }) => {
    const whole = { ...value, messages: madeWhole(value.messages ?? [], kept?.messages) };
    if (outOfLine) store.put(whole, key); else store.put(whole);
  };
  const read = store.get(key);
  read.onsuccess = () => put(read.result as { messages?: ChatMessage[] } | undefined);
  read.onerror = (event) => { event.preventDefault(); event.stopPropagation(); put(); };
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
