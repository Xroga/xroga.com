/**
 * The Schedules page on this computer only: the real routes, scheduler and run logic, with rows in a local file, a
 * stand-in for sign-in and no connected apps. Started by scripts/schedules-preview.mjs; production never imports it.
 * Writing and understanding are SIMULATED (a few English phrasings) unless XROGA_PREVIEW_MODEL_URL, _KEY and _NAME name
 * an OpenAI-compatible model. Web pages a task checks are really opened.
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { mock } from 'node:test';
import { simulatedModel } from './simulatedModel.mts';

if (process.env.NODE_ENV === 'production') throw new Error('The local preview never runs in production.');
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(join(root, 'backend', 'package.json'));
const express = require('express') as typeof import('express');
const src = (path: string) => pathToFileURL(join(root, 'backend', 'src', path)).href;

type Row = Record<string, any>;
const dataFile = process.env.XROGA_PREVIEW_DATA || join(root, '.local', 'schedules-preview.json');
let db: Record<string, Row[]> = { business_automation_rules: [], business_automation_events: [] };
try { db = JSON.parse(readFileSync(dataFile, 'utf8')); } catch { /* first start */ }
const save = () => { mkdirSync(dirname(dataFile), { recursive: true }); writeFileSync(dataFile, JSON.stringify(db, null, 1)); };

/** The query steps the scheduler uses, over plain arrays, with the one unique key and the cascade the real tables have. */
function table(name: string) {
  const tests: Array<(row: Row) => boolean> = [];
  let limit = Infinity, sort: ((a: Row, b: Row) => number) | null = null, work: (() => { data: Row[]; error: any }) | null = null;
  const rows = () => db[name]!;
  const hits = () => rows().filter((row) => tests.every((one) => one(row)));
  const run = () => {
    if (work) { const out = work(); save(); return { data: structuredClone(out.data).slice(0, limit), error: out.error }; }
    const found = hits();
    if (sort) found.sort(sort);
    return { data: structuredClone(found.slice(0, limit)), error: null };
  };
  const only = (test: (row: Row) => boolean) => { tests.push(test); return query; };
  const one = async () => { const out = run(); return { data: out.data[0] ?? null, error: out.error }; };
  const query: any = {
    select: () => query, limit: (n: number) => { limit = n; return query; },
    order: (key: string, options?: { ascending?: boolean }) => { const way = options?.ascending === false ? -1 : 1; sort = (a, b) => way * String(a[key] ?? '').localeCompare(String(b[key] ?? '')); return query; },
    eq: (key: string, value: unknown) => only((row) => row[key] === value), in: (key: string, values: unknown[]) => only((row) => values.includes(row[key])),
    contains: (key: string, wanted: { triggers: string[] }) => only((row) => wanted.triggers.every((id) => (row[key]?.triggers ?? []).includes(id))),
    like: (key: string, pattern: string) => only((row) => String(row[key]).startsWith(pattern.replace(/%$/, ''))),
    gt: (key: string, value: string) => only((row) => String(row[key]) > value), lt: (key: string, value: string) => only((row) => String(row[key]) < value),
    lte: (key: string, value: string) => only((row) => row[key] != null && String(row[key]) <= value), not: (key: string) => only((row) => row[key] != null),
    insert: (row: Row) => {
      work = () => {
        if (name === 'business_automation_events' && rows().some((old) => old.rule_id === row.rule_id && old.event_key === row.event_key)) return { data: [], error: { code: '23505' } };
        const made = { id: randomUUID(), created_at: new Date().toISOString(), last_run_at: null, finished_at: null, outcome: null, answer: null, ...structuredClone(row) };
        rows().push(made); return { data: [made], error: null };
      };
      return query;
    },
    update: (change: Row) => { work = () => { const found = hits(); found.forEach((row) => Object.assign(row, structuredClone(change))); return { data: found, error: null }; }; return query; },
    delete: () => {
      work = () => {
        const found = hits(), gone = new Set(found.map((row) => row.id));
        db[name] = rows().filter((row) => !gone.has(row.id));
        if (name === 'business_automation_rules') db.business_automation_events = db.business_automation_events!.filter((event) => !gone.has(event.rule_id));
        return { data: found, error: null };
      };
      return query;
    },
    single: one, maybeSingle: one,
    then: (done: (value: unknown) => unknown, fail?: (error: unknown) => unknown) => Promise.resolve().then(run).then(done, fail),
  };
  return query;
}

const { XROGA_PREVIEW_MODEL_URL: url, XROGA_PREVIEW_MODEL_KEY: key, XROGA_PREVIEW_MODEL_NAME: model } = process.env;
const ask = async (_scope: unknown, system: string, user: string, json: boolean) => {
  if (!url || !key || !model) return simulatedModel(system, user);
  const response = await fetch(`${url.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], ...(json ? { response_format: { type: 'json_object' } } : {}) }),
  });
  if (!response.ok) throw new Error(`The model answered ${response.status}.`);
  return ((await response.json()) as any).choices[0].message.content as string;
};
const noApps = 'Connected apps are not part of this local preview.';
mock.module(src('config/supabase.ts'), { namedExports: { getSupabaseAdmin: () => ({ from: table }) } });
mock.module(src('ai/subAgentService.ts'), { namedExports: { ask, searchesFor: async (queries: string[]) => (url ? '' : `(simulated) results for ${queries.join('; ')}`) } });
mock.module(src('services/integrations/businessRead.ts'), { namedExports: { readBusinessData: async () => { throw new Error(noApps); } } });
mock.module(src('services/integrations/scheduledActions.ts'), { namedExports: {
  fieldsIn: () => [], parseAction: () => null, prepareScheduledAction: async () => ({ problem: noApps }), runScheduledAction: async () => ({ done: false, note: noApps }) } });
mock.module(src('services/integrations/taskTriggers.ts'), { namedExports: {
  triggersOf: () => [], dropUnusedTriggers: async () => undefined, offerInstantAlert: async () => undefined } });
mock.module(src('services/integrations/composioClient.ts'), { namedExports: { connectWords: () => noApps } });
mock.module(src('services/notificationService.ts'), { namedExports: { pushNotification: async (_context: unknown, note: { title: string }) => console.log(`[preview] notification: ${note.title}`) } });

const router = (await import(src('routes/scheduledTasks.ts'))).default;
const { processDueScheduledTasks } = await import(src('services/integrations/scheduledPrompts.ts'));
const { createTenantContext } = await import(src('security/tenantContext.ts'));

const user = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'preview@example.test', app_metadata: {}, user_metadata: { full_name: 'Preview Owner' }, created_at: '2027-01-01T00:00:00.000Z' };
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const token = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: user.id, role: 'authenticated', email: user.email, exp: Math.floor(Date.now() / 1000) + 86_400 })}.preview`;
const session = () => ({ access_token: token, token_type: 'bearer', expires_in: 86_400, expires_at: Math.floor(Date.now() / 1000) + 86_400, refresh_token: 'preview-refresh', user });

const local = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
const cors = (req: any, res: any, next: () => void) => {
  if (local.test(req.headers.origin ?? '')) {
    res.set({ 'access-control-allow-origin': req.headers.origin, 'access-control-allow-credentials': 'true', vary: 'origin',
      'access-control-allow-headers': req.headers['access-control-request-headers'] ?? 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS' });
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
};

// Stand-in sign-in: any email and password on this computer becomes the one preview account.
const auth = express();
auth.use(cors, express.json());
auth.post('/auth/v1/token', (_req, res) => void res.json(session()));
auth.get('/auth/v1/user', (req, res) => void (req.headers.authorization === `Bearer ${token}` ? res.json(user) : res.status(401).json({ message: 'no session' })));
auth.post('/auth/v1/logout', (_req, res) => void res.status(204).end());
auth.post('/rest/v1/rpc/read_current_profile_setup', (_req, res) => void res.json({ id: user.id, display_name: 'Preview Owner' }));
auth.use((_req, res) => void res.status(404).json({ message: 'Not part of the preview.' }));

const api = express();
api.use(cors, express.json({ limit: '64kb' }));
api.get('/health', (_req, res) => void res.json({ status: 'ok', preview: true, model: url ? model : 'simulated' }));
api.use('/api/phase1', (req: any, _res, next) => {
  if (req.headers.authorization === `Bearer ${token}`) { req.tenantContext = createTenantContext({ userId: user.id, via: 'persisted_owner' }); req.userId = user.id; }
  next();
}, router);

const apiPort = Number(process.env.XROGA_PREVIEW_API_PORT || 8795);
auth.listen(54321, '127.0.0.1');
api.listen(apiPort, '127.0.0.1', () => console.log(`[schedules preview] API http://127.0.0.1:${apiPort} (writing: ${url ? model : 'simulated'})`));
setInterval(() => void processDueScheduledTasks().catch((error: Error) => console.warn('[preview] tick', error.message)), 10_000);
