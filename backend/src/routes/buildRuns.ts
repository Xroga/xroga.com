import { Router } from 'express';
import { z } from 'zod';
import { authMiddleware, type AuthRequest } from '../middleware/auth.js';
import { requireTenantContext } from '../security/tenantContext.js';
import { getSupabaseAdmin } from '../config/supabase.js';

/**
 * The server's record of a browser build: its status, effort, request and a timeline. Never file contents: the files stay on
 * the person's device. The owner always comes from the verified session, never from the body, and a write that fails
 * never affects the build itself (the browser sends these without waiting).
 */
const id = z.string().regex(/^[A-Za-z0-9-]{8,64}$/);
const STATUS = ['planning', 'writing', 'checking', 'repairing', 'done', 'needs_reader', 'cancelled'] as const;

export const buildRunSchema = z.object({
  buildId: id,
  traceId: id.optional(),
  chatId: z.string().max(128).optional(),
  status: z.enum(STATUS),
  effort: z.string().max(16).optional(),
  request: z.string().max(20_000).default(''),
  events: z.array(z.object({
    at: z.number().int().nonnegative(),
    status: z.enum(STATUS),
    repairs: z.number().int().nonnegative().max(10_000),
    files: z.array(z.object({ path: z.string().max(300), size: z.number().int().nonnegative() }).strict()).max(2_000),
    note: z.string().max(300).optional(),
    // One step the builder took (a model call, a look-up, a check): how long it took, whether it worked, and counts only.
    step: z.object({ name: z.string().max(40), ms: z.number().int().nonnegative(), ok: z.boolean(), detail: z.string().max(200).optional() }).strict().optional(),
  }).strict()).max(2_000).default([]),
}).strict();

export type BuildRunInput = z.infer<typeof buildRunSchema>;

/** The row to store: the request is kept short (it is a label, not the content) and the owner is set by the caller. */
export function buildRunRow(userId: string, input: BuildRunInput) {
  return {
    user_id: userId, build_id: input.buildId, trace_id: input.traceId ?? null, chat_id: input.chatId ?? null,
    status: input.status, effort: input.effort ?? null, request: input.request.slice(0, 2_000), events: input.events,
    updated_at: new Date().toISOString(),
  };
}

const router = Router();

router.post('/', authMiddleware, async (req: AuthRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const body = buildRunSchema.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'This build record is not valid.' });
  const context = requireTenantContext(req.tenantContext);
  const { error } = await getSupabaseAdmin().from('xroga_build_runs').upsert(buildRunRow(context.userId, body.data), { onConflict: 'user_id,build_id' });
  if (error) { console.warn('[build-run] could not store', { message: error.message }); return res.status(503).json({ error: 'The build record could not be saved.' }); }
  return res.json({ ok: true });
});

router.get('/:buildId', authMiddleware, async (req: AuthRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const parsed = id.safeParse(req.params.buildId);
  if (!parsed.success) return res.status(400).json({ error: 'This build id is not valid.' });
  const context = requireTenantContext(req.tenantContext);
  const { data, error } = await getSupabaseAdmin().from('xroga_build_runs')
    .select('build_id,trace_id,chat_id,status,effort,request,events,created_at,updated_at')
    .eq('user_id', context.userId).eq('build_id', parsed.data).maybeSingle();
  if (error) return res.status(503).json({ error: 'The build record could not be read.' });
  return data ? res.json(data) : res.status(404).json({ error: 'No such build.' });
});

export default router;
