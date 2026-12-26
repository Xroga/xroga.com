import type { SupabaseClient } from '@supabase/supabase-js';
import { requireTenantContext, type TenantContext } from '../security/tenantContext.js';
import { persistOwnedTerminal } from '../security/ownedTerminalPersistence.js';

/**
 * A Normal Chat answer must outlive the browser that asked for it.
 *
 * The client names the saved conversation and the assistant message it is waiting on. The run is no longer tied to the
 * connection: if the person switches chat, starts a new one or closes the tab, the answer still finishes and this
 * module writes that one message into the owner's saved conversation. Only an explicit cancel (a real request, never
 * a closed socket) stops the run.
 *
 * Identity always comes from the verified tenant context. The ids from the body only choose which of the caller's own
 * rows and messages to patch.
 */

const ID = /^[A-Za-z0-9_.:-]{8,120}$/;
/** A saved conversation keeps its newest messages; the same cap the PUT route applies. */
const MAX_MESSAGES = 300;
/** The most characters of a failure reason kept on a message. */
const MAX_REASON = 300;

/**
 * Which saved-conversation tables hold a signed-in chat. The browser itself writes chats that are not bound to a repository
 * straight into `xroga_sidebar_chats` (frontend/src/lib/sidebarOrganization.ts), and repository chats go through the
 * terminal-sessions API into `terminal_sessions`. The reply must land in whichever table the Workspace reads back.
 */
export const CHAT_STORE_TABLES = { sidebar: 'xroga_sidebar_chats', terminal: 'terminal_sessions' } as const;
export type ChatStore = keyof typeof CHAT_STORE_TABLES;

export type ChatRunIds = { sessionId: string; assistantMessageId: string; store: ChatStore };

export function chatRunIds(body: unknown): ChatRunIds | null {
  const source = body && typeof body === 'object' ? body as Record<string, unknown> : {};
  const { sessionId, assistantMessageId } = source;
  if (typeof sessionId !== 'string' || typeof assistantMessageId !== 'string') return null;
  // The store is only a hint about which of the caller's own tables to look in first; it grants nothing.
  const store: ChatStore = source.chatStore === 'terminal' ? 'terminal' : 'sidebar';
  return ID.test(sessionId) && ID.test(assistantMessageId) ? { sessionId, assistantMessageId, store } : null;
}

// ── Cancel signal ─────────────────────────────────────────────────────────────

const runs = new Map<string, AbortController>();
const runKey = (userId: string, assistantMessageId: string) => `${userId}\u0000${assistantMessageId}`;

/**
 * Registers one run of the answer for this user's message. A second request for the same message (the client asks again
 * after a stall) replaces the first, which is cancelled so it is not left running and paid for twice.
 */
export function beginChatRun(userId: string, assistantMessageId: string): { signal: AbortSignal; finish: () => void } {
  const key = runKey(userId, assistantMessageId);
  runs.get(key)?.abort();
  const controller = new AbortController();
  runs.set(key, controller);
  return { signal: controller.signal, finish: () => {
    if (runs.get(key) !== controller) return;
    runs.delete(key);
    if (controller.signal.aborted) return;
    // The reply is stored just after its run ends; a browser that asks in between is told that it is coming.
    justFinished.add(key);
    setTimeout(() => justFinished.delete(key), 20_000).unref();
  } };
}

const justFinished = new Set<string>();
/** For a browser that lost its connection: whether this user's reply is being written, or was finished a moment ago. */
export function chatRunIsActive(userId: string, assistantMessageId: string): boolean {
  const key = runKey(userId, assistantMessageId);
  return runs.has(key) || justFinished.has(key);
}

/** The person pressed Stop. Only their own run can be cancelled: the key includes the verified user. */
export function cancelChatRun(userId: string, assistantMessageId: string): boolean {
  const controller = runs.get(runKey(userId, assistantMessageId));
  if (!controller) return false;
  controller.abort();
  return true;
}

export function activeChatRunCount(): number { return runs.size; }

// ── Merging ───────────────────────────────────────────────────────────────────

type Message = Record<string, unknown>;
const asMessage = (value: unknown): Message | null => value && typeof value === 'object' && !Array.isArray(value) ? value as Message : null;
const hasWords = (message: Message | null) => typeof message?.content === 'string' && message.content.trim().length > 0;

export type ChatReply =
  | { kind: 'answer'; content: string; webSources?: unknown; pictureUrls?: unknown; publicWebRetrieved?: unknown; readFiles?: unknown }
  | { kind: 'failed'; reason: string };

function replyFields(reply: ChatReply): Message {
  if (reply.kind === 'failed') return { replyState: 'failed', replyError: reply.reason.slice(0, MAX_REASON) };
  return {
    content: reply.content,
    agent: 'Xroga AI Brain',
    ...(Array.isArray(reply.webSources) && reply.webSources.length ? { webSources: reply.webSources } : {}),
    ...(Array.isArray(reply.pictureUrls) && reply.pictureUrls.length ? { pictureUrls: reply.pictureUrls } : {}),
    ...(reply.publicWebRetrieved === true ? { publicWebRetrieved: true } : {}),
  };
}

/**
 * Puts the finished reply on the one assistant message with this id (adding it when the conversation was saved before the
 * placeholder existed). A message that already has words is never replaced, and no other message is touched.
 */
export function applyReplyToMessages(messages: unknown, assistantMessageId: string, reply: ChatReply): { messages: unknown[]; changed: boolean } {
  const list = Array.isArray(messages) ? [...messages] : [];
  const at = list.findIndex(item => asMessage(item)?.id === assistantMessageId);
  const existing = at >= 0 ? asMessage(list[at]) : null;
  if (hasWords(existing)) return { messages: list, changed: false };
  const base: Message = existing ?? { id: assistantMessageId, role: 'assistant', content: '', createdAt: Date.now() };
  const { replyState: _state, replyError: _error, ...rest } = base;
  const next: Message = { ...rest, ...replyFields(reply) };
  if (at >= 0) list[at] = next;
  else list.push(next);
  return { messages: list.slice(-MAX_MESSAGES), changed: true };
}

/**
 * For the client's own autosave: a snapshot written while the reply was still empty (or running) must not wipe a reply the
 * server already finished. Matching is by message id; everything else in the snapshot is kept as the client sent it.
 */
export function keepFinishedReplies(incoming: unknown[], stored: unknown): unknown[] {
  if (!Array.isArray(stored)) return incoming;
  const finished = new Map<string, Message>();
  for (const item of stored) {
    const message = asMessage(item);
    if (message && message.role === 'assistant' && typeof message.id === 'string' && hasWords(message)) finished.set(message.id, message);
  }
  if (!finished.size) return incoming;
  return incoming.map(item => {
    const message = asMessage(item);
    if (!message || message.role !== 'assistant' || typeof message.id !== 'string' || hasWords(message)) return item;
    return finished.get(message.id) ?? item;
  });
}

/** True when a save may need the stored copy: an assistant message with no words yet. */
export function hasUnfinishedReply(messages: unknown[]): boolean {
  return messages.some(item => { const message = asMessage(item); return message?.role === 'assistant' && !hasWords(message); });
}

// ── Persistence ───────────────────────────────────────────────────────────────

export type PersistOutcome = 'saved' | 'kept' | 'no_session' | 'unconfirmed';
const ROW_COLUMNS = 'id, user_id, github_repo_name, github_branch, terminal_number, title, prompt, preview, messages, kind, status, message_count, created_at';
const RETURN_COLUMNS = 'id, message_count, updated_at';

/**
 * Read-modify-write of one assistant message in the owner's saved conversation, through the same owner-bound write the
 * autosave route uses. The write is checked by reading the message back; if a simultaneous autosave replaced it, the reply
 * is applied again (the autosave side keeps finished replies, so the two cannot undo each other for long).
 */
async function patchTerminal(db: SupabaseClient, scope: { userId: string }, ids: ChatRunIds, reply: ChatReply): Promise<PersistOutcome> {
  // Preferred: one atomic patch under a row lock (migration 20261219130000). Until it exists the read-modify-write below is used.
  const atomic = await db.rpc('terminal_session_patch_message', { p_user: scope.userId, p_session: ids.sessionId, p_message: ids.assistantMessageId, p_patch: replyFields(reply) });
  if (!atomic.error && (atomic.data === 'saved' || atomic.data === 'kept' || atomic.data === 'no_session')) return atomic.data;
  if (atomic.error && !/PGRST202|42883|could not find the function/i.test(`${atomic.error.code ?? ''} ${atomic.error.message ?? ''}`)) throw atomic.error;
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await db.from('terminal_sessions').select(ROW_COLUMNS).eq('user_id', scope.userId).eq('id', ids.sessionId).maybeSingle();
    if (error) throw error;
    if (!data) return 'no_session';
    const stored = data as Record<string, unknown>;
    const merged = applyReplyToMessages(stored.messages, ids.assistantMessageId, reply);
    if (!merged.changed) return attempt === 0 ? 'kept' : 'saved';
    const row = {
      id: ids.sessionId,
      user_id: scope.userId,
      github_repo_name: stored.github_repo_name,
      github_branch: stored.github_branch,
      terminal_number: stored.terminal_number,
      title: stored.title,
      prompt: stored.prompt,
      preview: stored.preview,
      kind: stored.kind,
      status: stored.status,
      created_at: stored.created_at,
      messages: merged.messages,
      message_count: merged.messages.length,
      updated_at: new Date().toISOString(),
    };
    const written = await persistOwnedTerminal(db, scope as TenantContext, row, RETURN_COLUMNS);
    if (written.error) throw written.error;
    const check = await db.from('terminal_sessions').select('messages').eq('user_id', scope.userId).eq('id', ids.sessionId).maybeSingle();
    if (check.error) throw check.error;
    const present = Array.isArray(check.data?.messages) && check.data.messages.some((item: unknown) => {
      const message = asMessage(item);
      return message?.id === ids.assistantMessageId && (reply.kind === 'failed' ? message.replyState === 'failed' || hasWords(message) : hasWords(message));
    });
    if (present) return 'saved';
  }
  return 'unconfirmed';
}

const RPC_MISSING = /PGRST202|42883|could not find the function/i;

/** `xroga_sidebar_chats`: one atomic patch under a row lock when the function exists, else read-modify-write. */
async function patchSidebar(db: SupabaseClient, scope: { userId: string }, ids: ChatRunIds, reply: ChatReply, create: { prompt: string } | null): Promise<PersistOutcome> {
  const table = CHAT_STORE_TABLES.sidebar;
  const atomic = await db.rpc('xroga_sidebar_chat_patch_message', {
    p_user: scope.userId, p_session: ids.sessionId, p_message: ids.assistantMessageId, p_patch: replyFields(reply),
    p_prompt: create ? create.prompt.slice(0, 20_000) : null, p_create: Boolean(create),
  });
  if (!atomic.error && (atomic.data === 'saved' || atomic.data === 'kept' || atomic.data === 'no_session')) return atomic.data;
  if (atomic.error && !RPC_MISSING.test(`${atomic.error.code ?? ''} ${atomic.error.message ?? ''}`)) throw atomic.error;
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await db.from(table).select('messages').eq('user_id', scope.userId).eq('id', ids.sessionId).maybeSingle();
    if (error) throw error;
    if (!data) {
      if (!create) return 'no_session';
      const question = create.prompt.trim();
      const first = question ? [{ id: `q-${ids.assistantMessageId}`, role: 'user', content: question.slice(0, 20_000), createdAt: Date.now() - 1 }] : [];
      const started = applyReplyToMessages(first, ids.assistantMessageId, reply);
      const inserted = await db.from(table).upsert({
        user_id: scope.userId, id: ids.sessionId, title: (question || 'Untitled conversation').slice(0, 60), prompt: question.slice(0, 20_000),
        preview: '', messages: started.messages, kind: 'chat', status: 'active', message_count: started.messages.length,
      }, { onConflict: 'user_id,id', ignoreDuplicates: true });
      if (inserted.error) throw inserted.error;
      continue;
    }
    const merged = applyReplyToMessages((data as { messages?: unknown }).messages, ids.assistantMessageId, reply);
    if (!merged.changed) return attempt === 0 ? 'kept' : 'saved';
    const written = await db.from(table).update({ messages: merged.messages, message_count: merged.messages.length, updated_at: new Date().toISOString() })
      .eq('user_id', scope.userId).eq('id', ids.sessionId).select('id').maybeSingle();
    if (written.error) throw written.error;
    const check = await db.from(table).select('messages').eq('user_id', scope.userId).eq('id', ids.sessionId).maybeSingle();
    if (check.error) throw check.error;
    const present = Array.isArray(check.data?.messages) && check.data.messages.some((item: unknown) => {
      const message = asMessage(item);
      return message?.id === ids.assistantMessageId && (reply.kind === 'failed' ? message.replyState === 'failed' || hasWords(message) : hasWords(message));
    });
    if (present) return 'saved';
  }
  return 'unconfirmed';
}

/**
 * Stores the reply on the owner's saved conversation, in the table the Workspace reads it back from. The sidebar table is
 * tried first (repository-free chats, written by the browser itself), then terminal_sessions, and only when neither holds
 * the chat is a sidebar row created from the question, so a reply is never lost for want of a row.
 */
export async function persistChatReply(db: SupabaseClient, context: TenantContext, ids: ChatRunIds, reply: ChatReply, options: { prompt?: string } = {}): Promise<PersistOutcome> {
  const scope = requireTenantContext(context);
  if (ids.store === 'terminal') return patchTerminal(db, scope, ids, reply);
  const sidebar = await patchSidebar(db, scope, ids, reply, null);
  if (sidebar !== 'no_session') return sidebar;
  const terminal = await patchTerminal(db, scope, ids, reply);
  if (terminal !== 'no_session') return terminal;
  return patchSidebar(db, scope, ids, reply, { prompt: options.prompt ?? '' });
}

/** What the person would have been shown, as the message the saved conversation keeps. */
export function replyFromBody(body: Record<string, unknown>, mayHandOn: boolean): ChatReply {
  const content = typeof body.response === 'string' ? body.response.trim() : '';
  // The early answer says it needs more than words by writing a marker; with the browser gone nobody can take it on.
  if (!content || (mayHandOn && /^[\s\u200B\u2060\uFEFF]*\[\[more/.test(content))) {
    return { kind: 'failed', reason: 'The reply needed more steps and could not continue after you left. Send it again.' };
  }
  return { kind: 'answer', content, webSources: body.webSources, pictureUrls: body.pictureUrls, publicWebRetrieved: body.publicWebRetrieved };
}

/**
 * Stores a finished reply (or its real failure) on the owner's saved message, only when the browser is no longer there to
 * save it and the person did not press Stop. A storage failure is logged and never changes the response.
 */
export async function storeReplyIfClientGone(
  db: SupabaseClient, body: unknown, context: TenantContext, res: { destroyed: boolean; writable: boolean }, reply: ChatReply, cancelled: boolean,
): Promise<void> {
  const run = chatRunIds(body);
  if (!run || cancelled) return;
  // Stored whether or not this response still looks connected: a closed browser tab often leaves the response writable
  // from the server's side (the proxy in front keeps the socket), so waiting to see a disconnect lost the reply. The
  // store never replaces a reply that already has words, so a client that saves its own copy is not overwritten.
  const work = (async () => {
    try {
      const asked = body && typeof body === 'object' ? (body as { message?: unknown }).message : undefined;
      const outcome = await persistChatReply(db, context, run, reply, { prompt: typeof asked === 'string' ? asked : '' });
      console.info('[phase1/chat] stored reply', { outcome, kind: reply.kind, clientGone: res.destroyed || !res.writable });
    } catch (storeError) {
      console.error('[phase1/chat] could not store reply', { message: (storeError as Error).message });
    }
  })();
  // A reader who is still there is not made to wait for the write; one who has left has nothing else to wait for.
  if (res.destroyed || !res.writable) await work;
}
