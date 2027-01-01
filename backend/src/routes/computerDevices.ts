import { Router, type Request, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import * as devices from '../ai/computerDevices.js';
import type { DeviceStore } from '../ai/computerDevices.js';
import { COMPUTER_TOOLS } from '../ai/computerStep.js';
import type { AuthRequest } from '../middleware/auth.js';
import { createTenantContext, requireTenantContext } from '../security/tenantContext.js';
import { historySchema, runsOf, type HistoryStore } from '../ai/computerHistory.js';

const id = z.string().uuid();
const named = z.object({ name: z.string().min(1).max(200), system: z.enum(['Windows', 'Mac', 'Linux']) }).strict();
const step = z.object({ tool: z.enum(COMPUTER_TOOLS), args: z.record(z.unknown()), approved: z.boolean().optional() }).strict();
const answer = z.object({ id, result: z.object({ ok: z.boolean(), result: z.unknown(), error: z.string().max(8_000).optional(), needsApproval: z.boolean().optional() }).strict() }).strict();

const failed = (res: Response, error: unknown) => error instanceof devices.DeviceRefused
  ? res.status(error.status).json({ error: error.message })
  : res.status(502).json({ error: 'Your computers could not be reached. Try it again.' });

/** What the person does, signed in. The owner always comes from the verified server identity. */
export function ownerRoutes(store: (req: AuthRequest) => DeviceStore): Router {
  const router = Router();
  const handle = (work: (store: DeviceStore, userId: string, req: AuthRequest) => Promise<unknown>): RequestHandler => async (req: AuthRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const { userId } = requireTenantContext(req.tenantContext);
      res.json(await work(store(req), userId, req) ?? { ok: true });
    } catch (error) {
      if (error instanceof z.ZodError) res.status(400).json({ error: 'This request is not valid.' });
      else failed(res, error);
    }
  };
  router.get('/', handle(async (db, userId) => ({ devices: await devices.listDevices(db, userId) })));
  router.post('/', handle(async (db, userId, req) => { const body = named.parse(req.body); return devices.addDevice(db, userId, body.name, body.system); }));
  router.delete('/:device', handle(async (db, userId, req) => devices.removeDevice(db, userId, id.parse(req.params.device))));
  router.post('/task-key', handle(async (db, userId, req) => { const body = named.parse(req.body); return devices.addTaskKey(db, userId, body.name, body.system); }));
  router.post('/:device/jobs', handle(async (db, userId, req) => ({ id: await devices.sendJob(db, userId, id.parse(req.params.device), step.parse(req.body) as never) })));
  router.post('/jobs/:job/approve', handle(async (db, userId, req) => ({ id: await devices.approveJob(db, userId, id.parse(req.params.job)) })));
  router.get('/jobs/:job', handle(async (db, userId, req) => devices.readJob(db, userId, id.parse(req.params.job))));
  router.delete('/jobs/:job', handle(async (db, userId, req) => devices.cancelJob(db, userId, id.parse(req.params.job))));
  return router;
}

/** How many steps are read for the list of recent tasks. All are kept until the person clears them. */
const HISTORY_ROWS = 1_000;
/** What the computer agent did for this person. The owner always comes from the verified server identity. */
export function historyRoutes(store: (req: AuthRequest) => HistoryStore, owner: (context: AuthRequest['tenantContext']) => { userId: string } = requireTenantContext): Router {
  const router = Router();
  const handle = (work: (store: HistoryStore, userId: string, req: AuthRequest) => Promise<unknown>): RequestHandler => async (req: AuthRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try { const { userId } = owner(req.tenantContext); res.json(await work(store(req), userId, req) ?? { ok: true }); }
    catch (error) { res.status(error instanceof z.ZodError ? 400 : 502).json({ error: error instanceof z.ZodError ? 'This request is not valid.' : 'The history could not be reached. Try it again.' }); }
  };
  router.get('/', handle(async (db, userId) => ({ runs: runsOf(await db.recent(userId, HISTORY_ROWS)) })));
  router.post('/', handle(async (db, userId, req) => { const body = historySchema.parse(req.body); await db.add(userId, body.run, body.operations); }));
  router.delete('/', handle(async (db, userId) => { await db.clear(userId); }));
  return router;
}

/** Lets a paired computer's task key stand in for the sign-in on the one route it is meant for. */
export function taskKeyOr(signedIn: RequestHandler, store: () => DeviceStore, now: () => number = Date.now): RequestHandler {
  return async (req: AuthRequest, res, next) => {
    const token = /^Bearer (xrt_\S*)$/.exec(String(req.headers.authorization ?? ''))?.[1];
    if (!token) return signedIn(req, res, next);
    delete req.userId; delete req.userEmail; delete req.accessToken; delete req.tenantContext;
    try {
      const { userId } = await devices.taskOwner(store(), token, now());
      req.tenantContext = createTenantContext({ userId, via: 'persisted_owner' });
      req.userId = userId;
      next();
    } catch (error) { failed(res, error); }
  };
}

/** What a connected computer does, with its own key and no user session. */
export function computerRoutes(store: () => DeviceStore): Router {
  const router = Router();
  const token = (req: Request) => /^Bearer (xrc_[A-Za-z0-9_-]{43})$/.exec(String(req.headers.authorization ?? ''))?.[1] ?? '';
  router.post('/poll', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!token(req)) return res.status(401).json({ error: 'This computer was removed from Xroga.' });
    try { return res.json(await devices.poll(store(), token(req))); }
    catch (error) { return failed(res, error); }
  });
  router.post('/result', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!token(req)) return res.status(401).json({ error: 'This computer was removed from Xroga.' });
    const body = answer.safeParse(req.body);
    if (!body.success) return res.status(400).json({ error: 'This result is not valid.' });
    try { await devices.finishJob(store(), token(req), body.data.id, body.data.result); return res.json({ ok: true }); }
    catch (error) { return failed(res, error); }
  });
  return router;
}
