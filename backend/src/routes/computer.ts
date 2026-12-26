import { Router } from 'express';
import { authMiddleware, type AuthRequest } from '../middleware/auth.js';
import { requireTenantContext } from '../security/tenantContext.js';
import { chatCompletionStream, type ChatMessage } from '../ai/openaiCompat.js';
import { withTenantModelReservation } from '../ai/tenantModelDispatch.js';
import { assertCanUseModel } from '../ai/quota.js';
import { publicRuntimeFailure } from '../ai/universal/runtimeFailure.js';
import { stallGuard } from '../ai/stall.js';
import { loadMemoryBlock } from '../ai/userMemoryStore.js';
import { askCalculating } from '../ai/computerWork.js';
import { computerNotesScope, computerStepEffort, computerStepMessages, handBack, computerStepSchema, computerStepCorrection, readComputerStep } from '../ai/computerStep.js';

import { transfer, transferSchema, TransferRefused } from '../ai/computerTransfer.js';
import { supabaseDeviceStore } from '../ai/computerDeviceStore.js';
import { computerRoutes, ownerRoutes } from './computerDevices.js';
import { getGlobalSupabaseAdmin, getTenantSupabaseAdmin } from '../security/serviceRoleGuard.js';
import { getComputerTransferStore } from '../storage/runtime.js';

const modelId = 'deepseek_v4_1_flash_1017';
const MAX_TOKENS = 12_000;
const router = Router();
/** `XROGA_COMPUTER_CONNECT=off` closes it. */
const closed = () => process.env.XROGA_COMPUTER_CONNECT?.trim().toLowerCase() === 'off';

router.post('/step', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  if (closed()) return res.status(404).json({ error: 'Computer connection is unavailable.' });
  next();
}, authMiddleware, async (req: AuthRequest, res) => {
  const body = computerStepSchema.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'This step is not valid.' });
  const controller = new AbortController();
  const cancel = () => { if (!res.writableEnded) controller.abort(); };
  res.once('close', cancel);
  const quiet = stallGuard(controller.signal);
  try {
    const context = requireTenantContext(req.tenantContext);
    await assertCanUseModel(context.userId, modelId);
    const notes = await loadMemoryBlock(context, computerNotesScope(body.data), body.data.request);
    const messages: ChatMessage[] = computerStepMessages(body.data, notes);
    const effort = computerStepEffort(body.data);
    // Thinking is billed as output, so a hard step gets room for it.
    const maxTokens = effort === 'high' ? MAX_TOKENS * 2 : MAX_TOKENS;
    // The plan balance is reserved before the call and settled from the provider's receipt by the existing ledger.
    const ask = (turn: ChatMessage[], key: string) => withTenantModelReservation({
      scope: {
        context, userId: context.userId, connectedAccountId: 'platform',
        revalidateBeforeDispatch: async () => {
          if (controller.signal.aborted || closed()) throw new Error('The step was cancelled or closed');
        },
      },
      modelId, payload: { messages: turn }, idempotencyKey: key,
      // A picture is billed as a few thousand tokens, not by the length of its encoded text.
      estimatedInputTokens: Buffer.byteLength(JSON.stringify(turn), 'utf8') - (body.data.picture ? body.data.picture.length - 4_000 : 0),
      maximumOutputTokens: maxTokens,
      execute: dispatch => chatCompletionStream(modelId, dispatch.payload.messages as ChatMessage[], {
        maxTokens, temperature: 0.2, reasoningMode: effort,
        // Silence means a hung call only when the reply arrives in pieces. A reply that arrives whole is silent while
        // it is being written, so no quiet limit applies to it. Waiting for a turn in the queue is not counted.
        // The guard itself is what was admitted: wrapping it makes every call refused. The timer starts beside it.
        beforeDispatch: dispatch.beforeDispatch, onDispatch: () => quiet.alive(),
        onActivity: () => quiet.alive(), signal: quiet.signal,
        credentialOverride: dispatch.credentialOverride,
      }).finally(() => quiet.done()),
    });
    // A step may first ask for exact figures; only the person's own words name a web page a job may read.
    const step = (turn: ChatMessage[], key: string) => askCalculating(turn, key, ask, { person: body.data.request, signal: controller.signal });
    let { result, messages: told } = await step(messages, body.data.attempt);
    let read = result.finishReason === 'stop' ? readComputerStep(result.text) : undefined;
    // One path: a reply that is not an action or an answer is corrected here, at once, with the model's own words shown
    // back to it. Asking the browser to repeat the same request after growing waits only repeats the same mistake.
    const correction = read ? undefined : computerStepCorrection(result.finishReason, result.text);
    if (correction) {
      const again: ChatMessage[] = [...told, { role: 'assistant', content: result.text.slice(0, 4_000) || '(cut off)' }, { role: 'user', content: correction.content }];
      ({ result } = await step(again, `${body.data.attempt}:retry`));
      read = result.finishReason === 'stop' ? readComputerStep(result.text) : undefined;
    }
    if (!read) return res.status(502).json({ error: 'The step returned nothing usable. Try it again.' });
    return res.json(handBack(body.data, read));
  } catch (error) {
    if (controller.signal.aborted || res.destroyed) return;
    if (quiet.stalled) console.warn('[computer-step-stall]', JSON.stringify({ ...quiet.receipt(), effort: computerStepEffort(body.data), turns: body.data.turns.length, picture: Boolean(body.data.picture) }));
    if (quiet.stalled) return res.status(504).json({ error: 'The model stopped answering. Asking again.' });
    const failure = publicRuntimeFailure(error);
    return res.status(failure.status).json(failure.body);
  } finally {
    quiet.done();
    res.removeListener('close', cancel);
  }
});

router.post('/transfer', authMiddleware, async (req: AuthRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const body = transferSchema.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'This request is not valid.' });
  try {
    // The owner comes from the verified server identity, never from the request.
    const context = requireTenantContext(req.tenantContext);
    const files = closed() ? null : getComputerTransferStore();
    if (!files) return res.status(503).json({ error: 'Sending files over the internet is unavailable right now.' });
    return res.json(await transfer(context.userId, body.data, files.store, files.bucket));
  } catch (error) {
    if (error instanceof TransferRefused) return res.status(400).json({ error: error.message });
    return res.status(502).json({ error: 'The file store did not answer. Try it again.' });
  }
});

const offline = (_req: unknown, res: { status(code: number): { json(body: unknown): unknown } }, next: () => void) => {
  if (closed()) res.status(404).json({ error: 'Computer connection is unavailable.' }); else next();
};
// Reaching your own computers over the internet: the signed-in person on one side, each computer's own key on the other.
router.use('/devices', offline, authMiddleware, ownerRoutes(req => supabaseDeviceStore(getTenantSupabaseAdmin(requireTenantContext(req.tenantContext)))));
router.use('/agent', offline, computerRoutes(() => supabaseDeviceStore(getGlobalSupabaseAdmin('computer_device_agent'))));

export default router;
