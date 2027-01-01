/**
 * Founder analytics console API. Mounted inside the admin router, so authMiddleware and the database admin/owner
 * middleware run first; requireConsoleAccess below then applies the narrower founder policy to every route here.
 */
import { Router, type NextFunction, type Response } from 'express';
import { getGlobalSupabaseAdmin } from '../security/serviceRoleGuard.js';
import { requireTenantContext } from '../security/tenantContext.js';
import type { AuthRequest } from '../middleware/auth.js';
import { adminAllowlist, decideConsoleAccess, verifiedTokenAssurance } from '../admin/access.js';
import { buildInsights } from '../admin/insights.js';
import { configuredTargets, runExport, type ExportRow, type ExportStore, type ExportTarget } from '../admin/export.js';
import { MODELS } from '../ai/models.js';
import { redactText } from '../runtime/safeLogging.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const FILTERS = ['all', 'new', 'returning', 'active', 'inactive', 'never_used'];
const SORTS = ['signup', 'activity', 'engaged', 'tokens', 'cost'];
const PROVIDERS = ['zurelay', 'google_cloud', 'vercel', 'supabase', 'cloudflare', 'azure', 'other'];
const REQUESTS_PER_MINUTE = 120;
const CATEGORIES = ['App building', 'Images and video', 'Automation', 'Coding', 'Research', 'Web search', 'Writing', 'Data analysis', 'Questions', 'Chat and other'];
const MAX_RECIPIENTS = 1000;
const CACHE_MS = 30_000;
const POLL_AUDIT_MS = 5 * 60_000;

const db = () => getGlobalSupabaseAdmin('founder_admin_console');

class BadRequest extends Error {}

const router = Router();
const hits = new Map<string, { count: number; resetAt: number }>();
const cache = new Map<string, { at: number; value: unknown }>();
const audited = new Map<string, number>();

router.use((req: AuthRequest, res: Response, next: NextFunction) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  void (async () => {
    let userId: string;
    try { userId = requireTenantContext(req.tenantContext).userId; }
    catch { res.status(401).json({ error: 'Unauthorized' }); return; }

    const now = Date.now();
    const window = hits.get(userId);
    if (!window || window.resetAt <= now) hits.set(userId, { count: 1, resetAt: now + 60_000 });
    else if (++window.count > REQUESTS_PER_MINUTE) { res.status(429).json({ error: 'Too many requests. Wait a minute.' }); return; }

    try {
      const [account, profile] = await Promise.all([
        db().auth.admin.getUserById(userId),
        db().from('profiles').select('role').eq('id', userId).maybeSingle(),
      ]);
      if (account.error || profile.error) throw new Error('lookup');
      const user = account.data.user as { email?: string; email_confirmed_at?: string; banned_until?: string } | null;
      const decision = decideConsoleAccess({
        email: user?.email, emailConfirmedAt: user?.email_confirmed_at, bannedUntil: user?.banned_until,
        role: profile.data?.role, aal: verifiedTokenAssurance(req.accessToken, userId),
      }, adminAllowlist());
      if (!decision.allowed) {
        res.status(403).json({ error: decision.reason === 'assurance' ? 'Two-factor verification required' : 'Administrator access required', code: decision.reason.toUpperCase() });
        return;
      }
      next();
    } catch {
      res.status(503).json({ error: 'Administrator check unavailable' });
    }
  })();
});

/** No audit record, no data. */
async function audit(req: AuthRequest, action: string, target: string | null = null, detail: Record<string, unknown> = {}) {
  const { error } = await db().from('admin_audit_logs').insert({ actor_id: req.userId, action, target_user_id: target, detail });
  if (error) throw new Error('Audit log unavailable');
}

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().rpc(name, args);
  if (error) throw new Error(`${name} failed`);
  return data as T;
}

async function cached<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const key = `${name}:${JSON.stringify(args)}`;
  const held = cache.get(key);
  if (held && Date.now() - held.at < CACHE_MS) return held.value as T;
  const value = await rpc<T>(name, args);
  if (cache.size >= 100) cache.clear();
  cache.set(key, { at: Date.now(), value });
  return value;
}

/** `from` and `to` are whole UTC days, both included. The end is rounded up to a minute so answers can be reused. */
export function dateRange(query: Record<string, unknown>, now = new Date()): { p_from: string; p_to: string } {
  const day = (value: unknown, fallback: Date): Date => {
    if (value === undefined) return fallback;
    if (typeof value !== 'string' || !DAY.test(value)) throw new BadRequest('Dates must be YYYY-MM-DD');
    const parsed = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw new BadRequest('Dates must be YYYY-MM-DD');
    return parsed;
  };
  const today = new Date(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`);
  const to = day(query.to, today);
  const from = day(query.from, new Date(to.getTime() - 29 * 86_400_000));
  const end = Math.min(to.getTime() + 86_400_000, Math.ceil(now.getTime() / 60_000) * 60_000);
  if (from.getTime() >= end || end - from.getTime() > 367 * 86_400_000) throw new BadRequest('Choose a range of up to one year');
  return { p_from: from.toISOString(), p_to: new Date(end).toISOString() };
}

function integer(value: unknown, fallback: number, minimum: number, maximum: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^\d{1,9}$/.test(value)) throw new BadRequest('Invalid number');
  return Math.min(Math.max(Number(value), minimum), maximum);
}

const handle = (work: (req: AuthRequest) => Promise<unknown>) => (req: AuthRequest, res: Response) => {
  work(req).then((value) => res.json(value)).catch((error: unknown) => {
    if (error instanceof BadRequest) { res.status(400).json({ error: error.message }); return; }
    console.warn('[admin-console]', { category: 'request_failed' });
    res.status(503).json({ error: 'These records are unavailable right now' });
  });
};

const report = (path: string, name: string, args: (req: AuthRequest) => Record<string, unknown>) =>
  router.get(path, handle(async (req) => {
    const values = args(req);
    await audit(req, path.slice(1));
    return { data: await cached(name, values), generatedAt: new Date().toISOString() };
  }));

const range = (req: AuthRequest) => dateRange(req.query as Record<string, unknown>);
report('/overview', 'admin_overview', range);
report('/ai', 'admin_ai', range);
report('/features', 'admin_features', range);
report('/automations', 'admin_automations', range);
report('/prompts', 'admin_request_categories', range);
report('/health', 'admin_health', range);
report('/plugins', 'admin_plugins', () => ({}));
report('/retention', 'admin_retention', (req) => ({ p_weeks: integer(req.query.weeks, 8, 1, 26) }));

router.get('/me', handle(async () => ({ allowed: true })));

router.get('/users', handle(async (req) => {
  const { search, filter = 'all', sort = 'signup' } = req.query;
  if (typeof filter !== 'string' || !FILTERS.includes(filter) || typeof sort !== 'string' || !SORTS.includes(sort) ||
      (search !== undefined && (typeof search !== 'string' || search.length > 100))) throw new BadRequest('Invalid user query');
  const args = { p_search: search || null, p_filter: filter, p_sort: sort,
    p_limit: integer(req.query.limit, 25, 1, 100), p_offset: integer(req.query.offset, 0, 0, 1_000_000) };
  await audit(req, 'users', null, { filter, sort, searched: Boolean(search), offset: args.p_offset });
  return { data: await rpc('admin_users', args) };
}));

router.get('/users/:id', handle(async (req) => {
  const id = String(req.params.id).toLowerCase();
  if (!UUID.test(id)) throw new BadRequest('Invalid user id');
  await audit(req, 'user_detail', id);
  const [users, timeline] = await Promise.all([
    rpc<{ rows: unknown[] }>('admin_users', { p_search: id, p_filter: 'all', p_sort: 'signup', p_limit: 1, p_offset: 0 }),
    rpc('admin_activity', { p_user: id, p_before: null, p_limit: 200 }),
  ]);
  return { data: { user: users.rows[0] ?? null, timeline } };
}));

router.get('/activity', handle(async (req) => {
  const before = req.query.before;
  if (before !== undefined && (typeof before !== 'string' || before.length > 40 || Number.isNaN(Date.parse(before)))) throw new BadRequest('Invalid cursor');
  const limit = integer(req.query.limit, 50, 1, 200);
  // The live view polls, so one record per five minutes of watching rather than one per poll.
  if (Date.now() - (audited.get(req.userId!) ?? 0) > POLL_AUDIT_MS) { await audit(req, 'activity'); audited.set(req.userId!, Date.now()); }
  return { data: await rpc('admin_activity', { p_user: null, p_before: before ?? null, p_limit: limit }), generatedAt: new Date().toISOString() };
}));

router.get('/insights', handle(async (req) => {
  const values = range(req);
  await audit(req, 'insights');
  const [features, retention, ai] = await Promise.all([
    cached<Parameters<typeof buildInsights>[0]>('admin_features', values),
    cached<{ funnel: Parameters<typeof buildInsights>[1] }>('admin_retention', { p_weeks: 8 }),
    cached<{ errors: Parameters<typeof buildInsights>[2] }>('admin_ai', values),
  ]);
  return { data: buildInsights(features, retention.funnel, ai.errors) };
}));

/** Keys, tokens, passwords and card numbers people pasted into a request are not shown to anyone here. */
export function hideSecrets(text: string): string {
  return redactText(text).replace(/\b(?:\d[ -]?){13,19}\b/g, '[redacted number]');
}

function optionalText(value: unknown, maximum: number): string | null {
  if (value === undefined || value === '') return null;
  if (typeof value !== 'string' || value.length > maximum) throw new BadRequest('Invalid search');
  return value;
}

router.get('/all-prompts', handle(async (req) => {
  const { user, category } = req.query;
  if (user !== undefined && (typeof user !== 'string' || !UUID.test(user))) throw new BadRequest('Invalid user id');
  if (category !== undefined && category !== '' && (typeof category !== 'string' || !CATEGORIES.includes(category))) throw new BadRequest('Unknown category');
  const args = {
    ...range(req), p_user: (user as string | undefined) ?? null, p_category: (category as string | undefined) || null,
    p_search: optionalText(req.query.search, 100), p_limit: integer(req.query.limit, 50, 1, 200), p_offset: integer(req.query.offset, 0, 0, 1_000_000),
  };
  await audit(req, 'prompts_read', args.p_user, { category: args.p_category, searched: Boolean(args.p_search), offset: args.p_offset });
  const data = await rpc<{ total: number; rows: Array<{ text: string }> }>('admin_prompts', args);
  return { data: { total: data.total, rows: data.rows.map((row) => ({ ...row, text: hideSecrets(row.text) })) } };
}));

report('/usage-mix', 'admin_usage_mix', range);
report('/sources', 'admin_sources', range);

router.get('/people', handle(async (req) => {
  const args = { p_search: optionalText(req.query.search, 100), p_limit: integer(req.query.limit, 25, 1, 100), p_offset: integer(req.query.offset, 0, 0, 1_000_000) };
  await audit(req, 'people', args.p_search && UUID.test(args.p_search) ? args.p_search.toLowerCase() : null, { searched: Boolean(args.p_search), offset: args.p_offset });
  return { data: await rpc('admin_people', args) };
}));

router.get('/messages', handle(async (req) => {
  await audit(req, 'messages');
  return { data: await rpc('admin_message_history', { p_limit: 100 }) };
}));

/** `to` is the word "all" or a list of user ids, so that an empty or missing list can never mean everyone. */
export function parseMessage(body: unknown): { p_id: string; p_users: string[] | null; p_title: string; p_body: string; p_link: string | null } {
  const { id, to, title, message, link } = (body ?? {}) as Record<string, unknown>;
  if (typeof id !== 'string' || !UUID.test(id)) throw new BadRequest('Missing message id');
  if (to !== 'all' && !(Array.isArray(to) && to.length > 0 && to.length <= MAX_RECIPIENTS && to.every((user) => typeof user === 'string' && UUID.test(user)))) {
    throw new BadRequest('Choose who receives the message');
  }
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 120) throw new BadRequest('The title needs 1 to 120 characters');
  if (typeof message !== 'string' || !message.trim() || message.trim().length > 2000) throw new BadRequest('The message needs 1 to 2000 characters');
  if (link !== undefined && link !== '' && (typeof link !== 'string' || link.length > 300 || !/^\/(?![/\\])\S*$/.test(link))) {
    throw new BadRequest('A link must be a page on Xroga, starting with /');
  }
  return { p_id: id, p_users: to === 'all' ? null : [...new Set(to as string[])], p_title: title.trim(), p_body: message.trim(), p_link: (link as string) || null };
}

router.post('/messages', handle(async (req) => {
  const args = parseMessage(req.body);
  await audit(req, 'message_sent', args.p_users?.length === 1 ? args.p_users[0] : null, { messageId: args.p_id, audience: args.p_users ? args.p_users.length : 'all', title: args.p_title });
  const { data, error } = await db().rpc('admin_send_message', { ...args, p_actor: req.userId });
  if (error) {
    if (error.code === '23505') throw new BadRequest('That message was already sent');
    throw new Error('send');
  }
  return { sent: data };
}));

router.get('/audit', handle(async (req) => {
  const limit = integer(req.query.limit, 50, 1, 200), offset = integer(req.query.offset, 0, 0, 1_000_000);
  await audit(req, 'audit');
  const { data, error, count } = await db().from('admin_audit_logs')
    .select('id, actor_id, action, target_user_id, detail, created_at', { count: 'exact' })
    .order('id', { ascending: false }).range(offset, offset + limit - 1);
  if (error) throw new Error('audit');
  return { data: { rows: data ?? [], total: count ?? 0 } };
}));

router.get('/settings', handle(async (req) => {
  await audit(req, 'settings');
  const targets = configuredTargets();
  return { data: {
    administrators: adminAllowlist(),
    integrations: { posthog: targets.includes('posthog'), langfuse: targets.includes('langfuse') },
    prices: Object.values(MODELS).filter((model) => model.provider === 'zurelay' && model.apiModel)
      .map((model) => ({ route: model.id, model: model.apiModel, inputUsdPer1M: model.inputUsdPer1M, outputUsdPer1M: model.outputUsdPer1M })),
  } };
}));

router.post('/costs', handle(async (req) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const { provider, periodStart, periodEnd, amountUsd, reference } = body;
  const validDay = (value: unknown): value is string => typeof value === 'string' && DAY.test(value) &&
    new Date(`${value}T00:00:00Z`).toISOString?.().slice(0, 10) === value;
  if (typeof provider !== 'string' || !PROVIDERS.includes(provider) || !validDay(periodStart) || !validDay(periodEnd) || periodEnd < periodStart ||
      typeof amountUsd !== 'number' || !Number.isFinite(amountUsd) || amountUsd < 0 || amountUsd > 10_000_000 ||
      typeof reference !== 'string' || !reference.trim() || reference.length > 120) throw new BadRequest('Check the invoice fields');
  await audit(req, 'cost_recorded', null, { provider, reference: reference.trim(), amountUsd });
  const { error } = await db().from('admin_provider_cost_records').insert({
    provider, period_start: periodStart, period_end: periodEnd, amount_usd: amountUsd, invoice_reference: reference.trim(), recorded_by: req.userId,
  });
  if (error) { if (error.code === '23505') throw new BadRequest('That invoice is already recorded'); throw new Error('cost'); }
  cache.clear();
  return { ok: true };
}));

const exportStore: ExportStore = {
  async cursor(target) {
    const { data, error } = await db().from('admin_export_cursors').select('cursor_at, cursor_id').eq('target', target).maybeSingle();
    if (error) throw new Error('cursor');
    // Starts at the moment of first use: history is not sent anywhere unless the cursor is moved on purpose.
    if (data) return { at: data.cursor_at as string, id: data.cursor_id as string };
    const start = { at: new Date().toISOString(), id: '00000000-0000-0000-0000-000000000000' };
    await this.advance(target, start);
    return start;
  },
  batch: (after) => rpc<ExportRow[]>('admin_export_batch', { p_after: after.at, p_after_id: after.id, p_limit: 500 }),
  async advance(target, to) {
    const { error } = await db().from('admin_export_cursors').upsert({ target, cursor_at: to.at, cursor_id: to.id, updated_at: new Date().toISOString() }, { onConflict: 'target' });
    if (error) throw new Error('cursor');
  },
};

router.post('/export', handle(async (req) => {
  const target = (req.body as { target?: unknown } | undefined)?.target as ExportTarget;
  if (!configuredTargets().includes(target)) throw new BadRequest('That integration has no keys configured');
  await audit(req, 'export', null, { target });
  return { data: await runExport(target, exportStore) };
}));

export default router;
