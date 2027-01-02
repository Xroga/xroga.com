/** Scheduled tasks by chat: the message is understood and carried out by the server for the signed-in person, never by the browser. */
import { Router, type Response } from 'express';
import { z } from 'zod';
import type { AuthRequest } from '../middleware/auth.js';
import { requireTenantContext } from '../security/tenantContext.js';
import { editScheduledTask, handleScheduleMessage, removeScheduledTasks, runScheduledTaskNow, ScheduleRefusal, scheduleBoard, setScheduledTaskPaused, skipNextRun } from '../services/integrations/scheduledPrompts.js';

const router = Router();

router.post('/scheduled-tasks/chat', async (req: AuthRequest, res: Response) => {
  // A guest has nobody to notify and nothing to save it under.
  if (!req.userId || !req.tenantContext) return res.status(401).json({ error: 'Sign in required.' });
  const body = req.body as { message?: unknown; history?: unknown; reader?: { timeZone?: unknown } } | undefined;
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  if (!message) return res.status(400).json({ error: 'Say what should happen, and when.' });
  const history = Array.isArray(body?.history) ? body.history.filter((turn): turn is string => typeof turn === 'string') : [];
  const timeZone = typeof body?.reader?.timeZone === 'string' ? body.reader.timeZone : undefined;
  try {
    const { reply, changed } = await handleScheduleMessage(requireTenantContext(req.tenantContext), { message, history, timeZone });
    return res.json({ reply, changed });
  } catch (error) {
    if ((error as { code?: string } | null)?.code === 'OUT_OF_TOKENS') return res.status(402).json({ error: 'Your plan has run out of actions.', code: 'OUT_OF_ACTIONS' });
    console.warn('[scheduledTasks] message failed', error instanceof Error ? error.name : 'unknown');
    return res.status(503).json({ error: 'Your scheduled tasks could not be reached just now.' });
  }
});

// The Schedules page. Every task is read and changed by its owner only; the id alone never gives access.
const taskId = z.string().uuid();
const changeBody = z.object({
  paused: z.boolean().optional(),
  /** Leave out the coming run only. */
  skip: z.literal(true).optional(),
  name: z.string().max(200).optional(),
  repeat: z.record(z.unknown()).optional(),
  timeZone: z.string().max(100).optional(),
}).strict().refine((body) => Object.keys(body).length > 0);

function board(path: string, method: 'get' | 'patch' | 'post' | 'delete', work: (req: AuthRequest, context: ReturnType<typeof requireTenantContext>, id: string) => Promise<unknown>) {
  router[method](path, async (req: AuthRequest, res: Response) => {
    if (!req.userId || !req.tenantContext) return res.status(401).json({ error: 'Sign in required.' });
    const id = req.params.id ?? '';
    if (path.includes(':id') && !taskId.safeParse(id).success) return res.status(404).json({ error: 'That task is no longer there.' });
    try {
      return res.json(await work(req, requireTenantContext(req.tenantContext), String(id)));
    } catch (error) {
      if (error instanceof ScheduleRefusal) return res.status(error.status).json({ error: error.message });
      if ((error as { code?: string } | null)?.code === 'OUT_OF_TOKENS') return res.status(402).json({ error: 'Your plan has run out of actions.', code: 'OUT_OF_ACTIONS' });
      console.warn('[scheduledTasks] board request failed', error instanceof Error ? error.name : 'unknown');
      return res.status(503).json({ error: 'Your scheduled tasks could not be reached just now.' });
    }
  });
}

board('/scheduled-tasks', 'get', async (_req, context) => ({ tasks: await scheduleBoard(context) }));
board('/scheduled-tasks/:id', 'patch', async (req, context, id) => {
  const parsed = changeBody.safeParse(req.body);
  if (!parsed.success) throw new ScheduleRefusal('That change could not be read.', 400);
  const { paused, skip, name, repeat, timeZone } = parsed.data;
  if (name !== undefined || repeat !== undefined || timeZone !== undefined) await editScheduledTask(context, id, { name, repeat, timezone: timeZone });
  if (paused !== undefined) await setScheduledTaskPaused(context, id, paused);
  if (skip) await skipNextRun(context, id);
  return { ok: true };
});
board('/scheduled-tasks/:id/run', 'post', async (_req, context, id) => ({ run: await runScheduledTaskNow(context, id) }));
board('/scheduled-tasks/:id', 'delete', async (_req, context, id) => {
  if (!await removeScheduledTasks(context, [id])) throw new ScheduleRefusal('That task is no longer there.', 404);
  return { ok: true };
});

export default router;
