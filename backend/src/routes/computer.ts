import { Router } from 'express';
import { authMiddleware, type AuthRequest } from '../middleware/auth.js';
import { requireTenantContext } from '../security/tenantContext.js';
import { chatCompletionStream, type ChatMessage } from '../ai/openaiCompat.js';
import { withTenantModelReservation } from '../ai/tenantModelDispatch.js';
import { assertCanUseModel } from '../ai/quota.js';
import { publicRuntimeFailure } from '../ai/universal/runtimeFailure.js';
import { computerStepEffort, computerStepMessages, handBack, computerStepSchema, readComputerStep } from '../ai/computerStep.js';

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
  try {
    const context = requireTenantContext(req.tenantContext);
    await assertCanUseModel(context.userId, modelId);
    const messages: ChatMessage[] = computerStepMessages(body.data);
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
        beforeDispatch: dispatch.beforeDispatch, signal: controller.signal,
        credentialOverride: dispatch.credentialOverride,
      }),
    });
    let result = await ask(messages, body.data.attempt);
    let read = result.finishReason === 'stop' ? readComputerStep(result.text) : undefined;
    // One path: a reply that is not an action or an answer is corrected here, at once, with the model's own words shown
    // back to it. Asking the browser to repeat the same request after growing waits only repeats the same mistake.
    if (!read && result.finishReason === 'stop' && result.text.trim()) {
      const again: ChatMessage[] = [...messages, { role: 'assistant', content: result.text.slice(0, 4_000) }, { role: 'user', content: 'That was not an action or an answer, so nothing happened. Reply with exactly one JSON object now: either the next action {"tool": ..., "args": ...} or the finished answer {"done": ..., "status": ...}. Do not write result tags or any other text.' }];
      result = await ask(again, `${body.data.attempt}:retry`);
      read = result.finishReason === 'stop' ? readComputerStep(result.text) : undefined;
    }
    if (!read) return res.status(502).json({ error: 'The step returned nothing usable. Try it again.' });
    return res.json(handBack(body.data, read));
  } catch (error) {
    if (controller.signal.aborted || res.destroyed) return;
    const failure = publicRuntimeFailure(error);
    return res.status(failure.status).json(failure.body);
  } finally {
    res.removeListener('close', cancel);
  }
});

export default router;
