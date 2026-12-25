import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import express from 'express';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { createTenantContext } from '../security/tenantContext.js';
import { TenantAccessError } from '../security/tenantErrors.js';
import router from './phase1.js';
import type { AuthRequest } from '../middleware/auth.js';
import {
  applyReplyToMessages, beginChatRun, chatRunIsActive, CHAT_STORE_TABLES, replyFromBody, storeReplyIfClientGone, cancelChatRun, chatRunIds, hasUnfinishedReply, keepFinishedReplies, persistChatReply,
} from './chatReplyPersistence.js';

const owner = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const ids = { sessionId: 'session-aaaa-1111', assistantMessageId: 'assistant-bbbb-2222', store: 'terminal' as const };
const sidebarIds = { ...ids, store: 'sidebar' as const };
type Row = Record<string, unknown>;

/** A small in-memory PostgREST for terminal_sessions: filters by user_id and id like the real routes do. */
function fakeDatabase(terminalRows: Row[], rpc?: (body: unknown) => Response, sidebarRows: Row[] = []) {
  const paths: string[] = [];
  const writes: Array<{ method: string; body: unknown }> = [];
  const rpcCalls: unknown[] = [];
  const tableRows = (url: URL) => (url.pathname.endsWith('/xroga_sidebar_chats') ? sidebarRows : terminalRows);
  const pick = (url: URL) => tableRows(url).filter(row => ['user_id', 'id'].every(key => {
    const filter = url.searchParams.get(key);
    return !filter || row[key] === filter.replace(/^eq\./, '');
  }));
  const db = createClient('http://127.0.0.1:1', 'fixture-only', { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: async (input, init) => {
    const url = new URL(String(input));
    paths.push(url.pathname);
    const method = init?.method ?? 'GET';
    const asObject = new Headers(init?.headers).get('accept')?.includes('vnd.pgrst.object+json');
    const reply = (found: Row[]) => asObject
      ? (found.length ? Response.json(found[0]) : Response.json({ code: 'PGRST116', message: 'no rows', details: 'The result contains 0 rows' }, { status: 406 }))
      : Response.json(found);
    if (method === 'GET') return reply(pick(url));
    if (url.pathname.includes('/rpc/')) { rpcCalls.push(JSON.parse(String(init?.body))); return rpc ? rpc(rpcCalls.at(-1)) : Response.json({ code: 'PGRST202', message: 'Could not find the function' }, { status: 404 }); }
    const body = JSON.parse(String(init?.body));
    writes.push({ method, body });
    if (method === 'POST') {
      if (!tableRows(url).some(row => row.id === body.id && (!body.user_id || row.user_id === body.user_id))) tableRows(url).push({ ...body });
      return Response.json([]);
    }
    const found = pick(url);
    for (const row of found) Object.assign(row, body);
    return reply(found);
  } } });
  return { db, writes, rpcCalls, paths };
}

const savedConversation = (messages: unknown[]): Row => ({
  id: ids.sessionId, user_id: owner, github_repo_name: 'o/r', github_branch: 'main', terminal_number: 1, title: 'T', prompt: '', preview: '',
  kind: 'chat', status: 'active', created_at: '2026-01-01T00:00:00.000Z', messages, message_count: messages.length,
});
const pending = { id: ids.assistantMessageId, role: 'assistant', content: '', createdAt: 5, replyState: 'running' };
const question = { id: 'user-cccc-3333', role: 'user', content: 'What is new?', createdAt: 4 };

test('the finished reply is stored when the browser is gone, on that message only', async () => {
  const rows = [savedConversation([question, pending])];
  const { db } = fakeDatabase(rows);
  const outcome = await persistChatReply(db, createTenantContext({ userId: owner, via: 'local_jwt' }), ids, { kind: 'answer', content: 'Here is the answer.', webSources: [{ title: 'A', url: 'https://a.example' }] });
  assert.equal(outcome, 'saved');
  const messages = rows[0]!.messages as Row[];
  assert.deepEqual(messages[0], question);
  assert.equal(messages[1]!.content, 'Here is the answer.');
  assert.equal(messages[1]!.agent, 'Xroga AI Brain');
  assert.equal(messages[1]!.replyState, undefined);
  assert.equal(messages[1]!.createdAt, 5);
  assert.equal(rows[0]!.message_count, 2);
});

test('a conversation saved before the placeholder existed gets the reply added', async () => {
  const rows = [savedConversation([question])];
  const { db } = fakeDatabase(rows);
  await persistChatReply(db, createTenantContext({ userId: owner, via: 'local_jwt' }), ids, { kind: 'answer', content: 'Late but whole.' });
  const messages = rows[0]!.messages as Row[];
  assert.equal(messages.length, 2);
  assert.deepEqual([messages[1]!.id, messages[1]!.role, messages[1]!.content], [ids.assistantMessageId, 'assistant', 'Late but whole.']);
});

test('a real failure is stored as a failure with its reason, not as an empty reply', async () => {
  const rows = [savedConversation([question, pending])];
  const { db } = fakeDatabase(rows);
  await persistChatReply(db, createTenantContext({ userId: owner, via: 'local_jwt' }), ids, { kind: 'failed', reason: 'The model provider is temporarily rate limited.' });
  const message = (rows[0]!.messages as Row[])[1]!;
  assert.equal(message.replyState, 'failed');
  assert.equal(message.replyError, 'The model provider is temporarily rate limited.');
  assert.equal(message.content, '');
});

test('ownership comes from the verified user: another user\'s conversation is never read or written', async () => {
  const rows = [savedConversation([question, pending])];
  const { db, writes } = fakeDatabase(rows);
  const outcome = await persistChatReply(db, createTenantContext({ userId: other, via: 'local_jwt' }), ids, { kind: 'answer', content: 'Not yours.' });
  assert.equal(outcome, 'no_session');
  assert.equal(writes.length, 0);
  assert.equal((rows[0]!.messages as Row[])[1]!.content, '');
  await assert.rejects(persistChatReply(db, undefined as never, ids, { kind: 'answer', content: 'x' }), (error: unknown) => error instanceof TenantAccessError || error instanceof Error);
});

test('a reply that is already written is kept: the server never overwrites words with words', async () => {
  const rows = [savedConversation([question, { ...pending, content: 'Already here.', replyState: undefined }])];
  const { db, writes } = fakeDatabase(rows);
  const outcome = await persistChatReply(db, createTenantContext({ userId: owner, via: 'local_jwt' }), ids, { kind: 'answer', content: 'Second try.' });
  assert.equal(outcome, 'kept');
  assert.equal(writes.length, 0);
});

test('a later autosave with an empty copy cannot wipe a finished reply', () => {
  const stored = [question, { id: ids.assistantMessageId, role: 'assistant', content: 'Finished.', agent: 'Xroga AI Brain' }];
  const snapshot = [question, { ...pending }, { id: 'user-dddd-4444', role: 'user', content: 'Next question' }];
  assert.equal(hasUnfinishedReply(snapshot), true);
  const merged = keepFinishedReplies(snapshot, stored) as Row[];
  assert.equal(merged[1]!.content, 'Finished.');
  assert.equal(merged[2]!.content, 'Next question');
  // The client's own finished copy is untouched, and an unrelated empty message is not invented into a reply.
  const own = [question, { ...pending, content: 'Client copy' }];
  assert.equal((keepFinishedReplies(own, stored) as Row[])[1]!.content, 'Client copy');
  assert.equal((keepFinishedReplies([{ id: 'other-assistant-1', role: 'assistant', content: '' }], stored) as Row[])[0]!.content, '');
  assert.equal(hasUnfinishedReply(own), false);
});

test('applyReplyToMessages touches only the named message', () => {
  const list = [question, pending, { id: 'later-assistant-5', role: 'assistant', content: 'Later' }];
  const { messages, changed } = applyReplyToMessages(list, ids.assistantMessageId, { kind: 'answer', content: 'Mine' });
  assert.equal(changed, true);
  assert.deepEqual([messages[0], messages[2]], [list[0], list[2]]);
});

test('ids from the request are validated and nothing else is trusted', () => {
  assert.deepEqual(chatRunIds({ sessionId: ids.sessionId, assistantMessageId: ids.assistantMessageId, chatStore: 'terminal' }), ids);
  assert.equal(chatRunIds({ sessionId: ids.sessionId, assistantMessageId: ids.assistantMessageId })?.store, 'sidebar');
  assert.equal(chatRunIds({ sessionId: 'short', assistantMessageId: ids.assistantMessageId }), null);
  assert.equal(chatRunIds({ sessionId: ids.sessionId, assistantMessageId: "x'; drop table--" }), null);
  assert.equal(chatRunIds(null), null);
});

test('a closed connection does not stop a run; only an explicit cancel does, and only for its owner', () => {
  const run = beginChatRun(owner, ids.assistantMessageId);
  // Nothing about the browser going away reaches the registry: the signal stays live.
  assert.equal(run.signal.aborted, false);
  assert.equal(cancelChatRun(other, ids.assistantMessageId), false);
  assert.equal(run.signal.aborted, false);
  assert.equal(cancelChatRun(owner, ids.assistantMessageId), true);
  assert.equal(run.signal.aborted, true);
  run.finish();
  assert.equal(cancelChatRun(owner, ids.assistantMessageId), false);
});

test('asking again for the same message cancels the earlier run instead of paying for two', () => {
  const first = beginChatRun(owner, ids.assistantMessageId);
  const second = beginChatRun(owner, ids.assistantMessageId);
  assert.equal(first.signal.aborted, true);
  assert.equal(second.signal.aborted, false);
  first.finish();
  assert.equal(cancelChatRun(owner, ids.assistantMessageId), true);
  second.finish();
});

test('POST /chat/cancel stops the signed-in owner\'s run and requires sign-in', async t => {
  const app = express();
  app.use(express.json());
  app.use((req: AuthRequest, _res, next) => { if (req.headers['x-user']) req.userId = String(req.headers['x-user']); next(); });
  app.use(router);
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.close(); await once(server, 'close'); });
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const cancel = (headers: Record<string, string>, body: unknown) => fetch(`http://127.0.0.1:${address.port}/chat/cancel`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const run = beginChatRun(owner, ids.assistantMessageId);
  assert.equal((await cancel({}, { assistantMessageId: ids.assistantMessageId })).status, 401);
  assert.equal((await cancel({ 'x-user': owner }, {})).status, 400);
  assert.deepEqual(await (await cancel({ 'x-user': other }, { assistantMessageId: ids.assistantMessageId })).json(), { cancelled: false });
  assert.equal(run.signal.aborted, false);
  assert.deepEqual(await (await cancel({ 'x-user': owner }, { assistantMessageId: ids.assistantMessageId })).json(), { cancelled: true });
  assert.equal(run.signal.aborted, true);
  run.finish();
});

test('the atomic database patch is used when it exists, and its errors are not hidden', async () => {
  const rows = [savedConversation([question, pending])];
  const ok = fakeDatabase(rows, () => Response.json('saved'));
  const context = createTenantContext({ userId: owner, via: 'local_jwt' });
  assert.equal(await persistChatReply(ok.db, context, ids, { kind: 'answer', content: 'Whole.' }), 'saved');
  assert.equal(ok.writes.length, 0);
  assert.deepEqual((ok.rpcCalls[0] as Record<string, unknown>).p_user, owner);
  const broken = fakeDatabase([savedConversation([question, pending])], () => Response.json({ code: 'XX000', message: 'database down' }, { status: 500 }));
  await assert.rejects(persistChatReply(broken.db, context, ids, { kind: 'answer', content: 'x' }), (error: unknown) => (error as { message?: string }).message === 'database down');
});

test('through a real connection: the browser leaves, the run is not cancelled, the reply is stored', async t => {
  const rows = [savedConversation([question, pending])];
  const { db } = fakeDatabase(rows);
  const context = createTenantContext({ userId: owner, via: 'local_jwt' });
  const verdicts: Record<string, { stored: boolean; cancelledBySocket: boolean }> = {};
  const app = express();
  app.use(express.json());
  // The same shape the /chat route uses: the run is registered, nothing listens to the socket closing, the answer is
  // produced later, and storing happens only when the client is gone.
  app.post('/chat', async (req, res) => {
    const run = chatRunIds(req.body)!;
    const detached = beginChatRun(owner, run.assistantMessageId);
    await new Promise(resolve => setTimeout(resolve, 150));
    const gone = res.destroyed || !res.writable;
    await storeReplyIfClientGone(db, req.body, context, res, replyFromBody({ response: 'The finished answer.' }, false), detached.signal.aborted);
    verdicts[String(req.body.label)] = { stored: gone, cancelledBySocket: detached.signal.aborted };
    detached.finish();
    if (!gone) res.json({ response: 'The finished answer.' });
  });
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.close(); await once(server, 'close'); });
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const url = `http://127.0.0.1:${address.port}/chat`;
  const controller = new AbortController();
  const request = fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...ids, label: 'left' }), signal: controller.signal }).catch(() => undefined);
  setTimeout(() => controller.abort(), 40);
  await request;
  await new Promise(resolve => setTimeout(resolve, 400));
  assert.deepEqual(verdicts.left, { stored: true, cancelledBySocket: false });
  assert.equal((rows[0]!.messages as Row[])[1]!.content, 'The finished answer.');
});

test('a stopped run stores nothing, and a connected client does not hide the reply from the saved copy', async () => {
  const rows = [savedConversation([question, pending])];
  const { db, writes } = fakeDatabase(rows);
  const context = createTenantContext({ userId: owner, via: 'local_jwt' });
  const reply = replyFromBody({ response: 'Answer.' }, false);
  await storeReplyIfClientGone(db, ids, context, { destroyed: true, writable: false }, reply, true);
  await storeReplyIfClientGone(db, { message: 'no ids' }, context, { destroyed: true, writable: false }, reply, false);
  assert.equal(writes.length, 0);
  // The response still looks connected (a proxy keeps the socket open after the tab closed): the reply is stored anyway.
  await storeReplyIfClientGone(db, ids, context, { destroyed: false, writable: true }, reply, false);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.ok(writes.length > 0);
  assert.equal(replyFromBody({ response: '[[more:build]]' }, true).kind, 'failed');
  assert.equal(replyFromBody({ response: '\u200b[[more:apps]]' }, true).kind, 'failed');
  assert.equal(replyFromBody({ response: '' }, false).kind, 'failed');
});

const sidebarConversation = (messages: unknown[], user = owner): Row => ({ user_id: user, id: ids.sessionId, title: 'T', prompt: '', preview: '', messages, kind: 'chat', status: 'active', message_count: messages.length });

test('the server writes the table the browser reads: repository-free chats live in xroga_sidebar_chats', async () => {
  // The browser's own loader and saver, read from source, name the same table the server patches.
  const client = readFileSync(new URL('../../../frontend/src/lib/sidebarOrganization.ts', import.meta.url), 'utf8');
  assert.match(client, /loadSidebarChatById[\s\S]{0,400}\.from\('xroga_sidebar_chats'\)/);
  assert.match(client, /function saveSidebarChat[\s\S]{0,3000}?\.from\('xroga_sidebar_chats'\)\.upsert/);
  assert.equal(CHAT_STORE_TABLES.sidebar, 'xroga_sidebar_chats');
  const sidebar = [sidebarConversation([question, pending])];
  const terminal = [savedConversation([question, pending])];
  const { db, paths } = fakeDatabase(terminal, undefined, sidebar);
  const outcome = await persistChatReply(db, createTenantContext({ userId: owner, via: 'local_jwt' }), sidebarIds, { kind: 'answer', content: 'Sidebar answer.' });
  assert.equal(outcome, 'saved');
  assert.equal((sidebar[0]!.messages as Row[])[1]!.content, 'Sidebar answer.');
  assert.equal((terminal[0]!.messages as Row[])[1]!.content, '');
  assert.ok(paths.some(path => path.endsWith('/xroga_sidebar_chats')));
  assert.ok(!paths.some(path => path.endsWith('/terminal_sessions')));
});

test('a sidebar chat of another user is never touched', async () => {
  const sidebar = [sidebarConversation([question, pending], other)];
  const { db } = fakeDatabase([], undefined, sidebar);
  const outcome = await persistChatReply(db, createTenantContext({ userId: owner, via: 'local_jwt' }), sidebarIds, { kind: 'answer', content: 'Mine now?' }, { prompt: 'Hello there' });
  assert.equal((sidebar.find(row => row.user_id === other)!.messages as Row[])[1]!.content, '');
  // The owner has no row, so a new one is created for the owner only.
  assert.equal(outcome, 'saved');
  const created = sidebar.find(row => row.user_id === owner);
  assert.ok(created);
});

test('when the browser never saved the chat, the row is created from the question with the reply', async () => {
  const sidebar: Row[] = [];
  const { db } = fakeDatabase([], undefined, sidebar);
  const outcome = await persistChatReply(db, createTenantContext({ userId: owner, via: 'local_jwt' }), sidebarIds, { kind: 'answer', content: 'Created answer.' }, { prompt: 'What is new?' });
  assert.equal(outcome, 'saved');
  const messages = sidebar[0]!.messages as Row[];
  assert.deepEqual(messages.map(message => message.role), ['user', 'assistant']);
  assert.equal(messages[0]!.content, 'What is new?');
  assert.equal(messages[1]!.content, 'Created answer.');
  assert.equal(sidebar[0]!.user_id, owner);
});

test('a repository chat missing from the sidebar table is found in terminal_sessions', async () => {
  const terminal = [savedConversation([question, pending])];
  const sidebar: Row[] = [];
  const { db } = fakeDatabase(terminal, undefined, sidebar);
  const outcome = await persistChatReply(db, createTenantContext({ userId: owner, via: 'local_jwt' }), sidebarIds, { kind: 'answer', content: 'Repo answer.' }, { prompt: 'x' });
  assert.equal(outcome, 'saved');
  assert.equal((terminal[0]!.messages as Row[])[1]!.content, 'Repo answer.');
  assert.equal(sidebar.length, 0);
});

test('the atomic sidebar function is called with the verified owner and creation only when asked', async () => {
  const { db, rpcCalls } = fakeDatabase([], () => Response.json('saved'));
  await persistChatReply(db, createTenantContext({ userId: owner, via: 'local_jwt' }), sidebarIds, { kind: 'answer', content: 'A.' }, { prompt: 'Q' });
  const first = rpcCalls[0] as Record<string, unknown>;
  assert.equal(first.p_user, owner);
  assert.equal(first.p_create, false);
});

test('a browser that lost its connection learns whether its own reply is still coming', () => {
  const run = beginChatRun('user-lost', 'assistant-lost-1');
  assert.equal(chatRunIsActive('user-lost', 'assistant-lost-1'), true);
  assert.equal(chatRunIsActive('someone-else', 'assistant-lost-1'), false);
  run.finish();
  assert.equal(chatRunIsActive('user-lost', 'assistant-lost-1'), true, 'finished a moment ago, being stored');
  const stopped = beginChatRun('user-lost', 'assistant-lost-2');
  cancelChatRun('user-lost', 'assistant-lost-2');
  stopped.finish();
  assert.equal(chatRunIsActive('user-lost', 'assistant-lost-2'), false);
});
