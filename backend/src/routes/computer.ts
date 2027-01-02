import { withoutHiddenText } from '../ai/hiddenText.js';
import { withoutCredentialLines } from '../ai/safeContext.js';
import { searchWebNotes } from '../ai/webNotes.js';
import { WORKSPACE_ANSWER_MAX_OUTPUT_TOKENS } from '../ai/responsePresentation.js';
import { z } from 'zod';
import { Router, type Response } from 'express';
import { authMiddleware, type AuthRequest } from '../middleware/auth.js';
import { requireTenantContext } from '../security/tenantContext.js';
import { chatCompletionStream, type ChatMessage, type ChatResult } from '../ai/openaiCompat.js';
import { withTenantModelReservation } from '../ai/tenantModelDispatch.js';
import { assertCanUseModel } from '../ai/quota.js';
import { publicRuntimeFailure } from '../ai/universal/runtimeFailure.js';
import { stallGuard } from '../ai/stall.js';
import { isTerminalModelFailure } from '../ai/providerRuntime.js';
import { firstWordRace, lost } from '../workers/stallRace.js';
import { loadMemoryBlock } from '../ai/userMemoryStore.js';
import { computerNotesScope, computerStepMessages, handBack, inOrder, sentBack, replyShape, computerStepSchema, pictureBytes, STEP_COPIES, stepCallKey, workingEffort, stepFailureReceipt, takeComputerStep, whyUnusable, draftingWatch, WRITE_NOW } from '../ai/computerStep.js';
import { askCalculating } from '../ai/computerWork.js';
import { higherEffort } from '../ai/reasoningPolicy.js';

import { transfer, transferSchema, TransferRefused } from '../ai/computerTransfer.js';
import { lookUpForComputer } from '../ai/computerLookUp.js';
import { lookUpSkill, readSkill, SKILL_RULE } from '../ai/skillLibrary.js';
import { GithubRefused, githubSchema, handToGithub } from '../ai/computerGithub.js';
import { supabaseDeviceStore } from '../ai/computerDeviceStore.js';
import { computerRoutes, historyRoutes, ownerRoutes } from './computerDevices.js';
import { supabaseHistoryStore } from '../ai/computerHistory.js';
import { getGlobalSupabaseAdmin, getTenantSupabaseAdmin } from '../security/serviceRoleGuard.js';
import { getComputerTransferStore } from '../storage/runtime.js';

const modelId = 'deepseek_v4_1_flash_1017';
// No step cap of its own: a step may write a whole large file, and the account pays only for what is used.
const MAX_TOKENS = WORKSPACE_ANSWER_MAX_OUTPUT_TOKENS;
/** Half of the quick steps begin to answer within 3.8 s, three in four within 5.4, and one in eight takes over 10 (331 steps, to
 * 2026-12-24). Past this an identical request is sent, and another as long after
 * each, and the first one to write is used. A request the provider holds sends its headers after 20.2 s and then nothing: twice on 2026-12-25
 * three in a row were held while others answered in 3 s, and nothing more was sent until the 75 s of silence were over. So there are six. */
const HEDGE_AFTER_MS = 8_000;
/** A step that thinks first is quiet for longer when nothing is wrong. */
const HEDGE_THINKING_MS = 15_000;
/** An uncertain cost or a security refusal is the answer at once. A second request the balance has no room for is not: the first is still being answered. */
const endsRace = (error: unknown) => isTerminalModelFailure(error) && (error as { code?: string } | null)?.code !== 'PAID_PROVIDER_CAPACITY_UNAVAILABLE';
/**
 * Every reply of a step is one JSON object, so the provider is asked for exactly that. Without it the model now and then writes a call in its own
 * markup, which the provider takes out on the way: 19 of 445 steps on 2026-12-24 came without their tool or their beginning, billed whole, and cost
 * 18 s each. After an empty reply the next one is asked for without it. `XROGA_COMPUTER_JSON=off` turns it off.
 */
const asJson = (again: boolean, last: ChatResult | undefined) => process.env.XROGA_COMPUTER_JSON?.trim().toLowerCase() !== 'off' && (!again || Boolean(last?.text.trim()));
const router = Router();
/** `XROGA_COMPUTER_CONNECT=off` closes it. */
const closed = () => process.env.XROGA_COMPUTER_CONNECT?.trim().toLowerCase() === 'off';

/** A step that throws is answered, never left open: an unanswered one froze the person's task until the browser gave up. */
function answered(handle: (req: AuthRequest, res: Response) => Promise<unknown>) {
  return (req: AuthRequest, res: Response): void => {
    void handle(req, res).catch((error: unknown) => {
      console.error('[computer-step] failed', error instanceof Error ? error.name : typeof error);
      if (!res.headersSent) res.status(500).json({ error: 'This step did not work. Please try again.' });
      else res.end();
    });
  };
}

router.post('/step', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  if (closed()) return res.status(404).json({ error: 'Computer connection is unavailable.' });
  next();
}, authMiddleware, answered(async (req: AuthRequest, res) => {
  const body = computerStepSchema.safeParse(req.body);
  if (!body.success) {
    // Which field, never its value: a refused step ends the person's task and has to be traceable.
    console.warn('[computer-step] refused', JSON.stringify(body.error.issues.slice(0, 5).map(issue => ({ path: issue.path.join('.'), code: issue.code }))));
    return res.status(400).json({ error: 'This step is not valid.' });
  }
  const controller = new AbortController();
  // With a computer connected the page starts the first step beside the ordinary answer, so a task loses no time, and drops it
  // unread when the answer is all that was needed. That was charged on every such message. A first step nobody received is given back.
  const cancel = () => { if (!res.writableEnded) controller.abort(body.data.turns.length ? undefined : lost()); };
  res.once('close', cancel);
  const quiet = stallGuard(controller.signal);
  const began = Date.now();
  // When the call left Xroga and when the first piece of the reply came: the difference is the provider's own wait.
  let sent: number | undefined, firstWord: number | undefined;
  try {
    const context = requireTenantContext(req.tenantContext);
    // Two reads of a far database that do not need each other: together, so that a step waits for the slower one, not for both.
    const [, notes] = await Promise.all([assertCanUseModel(context.userId, modelId), loadMemoryBlock(context, computerNotesScope(body.data), body.data.request)]);
    const checked = Date.now() - began;
    const messages: ChatMessage[] = computerStepMessages(body.data, notes);
    const pictures = pictureBytes(body.data);
    let effort = workingEffort(body.data);
    // Thinking is billed as output, so a hard step gets room for it.
    const maxTokens = MAX_TOKENS;
    // The plan balance is reserved before the call and settled from the provider's receipt by the existing ledger.
    const answers: ChatResult[] = [];
    const askOnce = (turn: ChatMessage[], key: string, first: boolean, json: boolean, signal: AbortSignal, claim: () => boolean, level = effort, watch?: ReturnType<typeof draftingWatch>) => withTenantModelReservation({
      scope: {
        context, userId: context.userId, connectedAccountId: 'platform',
        revalidateBeforeDispatch: async () => {
          if (signal.aborted || closed()) throw new Error('The step was cancelled or closed');
        },
      },
      modelId, payload: { messages: turn }, idempotencyKey: key,
      // A picture is billed as a few thousand tokens, not by the length of its encoded text.
      estimatedInputTokens: Buffer.byteLength(JSON.stringify(turn), 'utf8') - pictures.length + pictures.count * 4_000,
      maximumOutputTokens: maxTokens, raced: signal,
      execute: dispatch => chatCompletionStream(modelId, dispatch.payload.messages as ChatMessage[], {
        maxTokens, temperature: 0.2, reasoningMode: level, json,
        // A step that is still thinking or writing is never cut by the clock: 310 s threw away a whole scene on 2026-12-22 and
        // began it again. Silence is what ends it (`quiet`), and the person's Stop.
        totalTimeoutMs: 0,
        // Silence means a hung call only when the reply arrives in pieces. A reply that arrives whole is silent while
        // it is being written, so no quiet limit applies to it. Waiting for a turn in the queue is not counted.
        // The guard itself is what was admitted: wrapping it makes every call refused. The timer starts beside it.
        beforeDispatch: dispatch.beforeDispatch, onDispatch: () => { sent ??= Date.now() - began; if (first) quiet.alive(); },
        // One blank character is not a reply: on 2026-12-24 it cancelled the copy that would have answered, and nothing followed it.
        onProviderDelta: piece => { if (piece.trim()) { watch?.answered(); firstWord ??= Date.now() - began; if (claim()) quiet.alive(piece.length); } },
        onActivity: (_answer, thought) => { if (thought) { firstWord ??= Date.now() - began; if (claim()) quiet.alive(thought); watch?.thought(thought); } }, signal,
        credentialOverride: dispatch.credentialOverride,
      }),
    });
    let redrafted = false;
    const attempt = (turn: ChatMessage[], again: boolean, suffix: string, level: typeof effort, watch?: ReturnType<typeof draftingWatch>) => firstWordRace((index, signal, claim) =>
      askOnce(turn, stepCallKey(`${body.data.attempt}${suffix}`, STEP_COPIES[index]!, again), index === 0, asJson(again, answers.at(-1)), watch ? AbortSignal.any([signal, watch.signal]) : signal, claim, level, watch),
      quiet.signal, level === 'none' ? HEDGE_AFTER_MS : HEDGE_THINKING_MS, endsRace, STEP_COPIES.length);
    // A step that starts writing its file in thought is stopped once and asked to write it instead.
    const ask = async (turn: ChatMessage[], again: boolean, work = '') => {
      const watch = draftingWatch(body.data, effort);
      try { return await attempt(turn, again, work, effort, watch); } catch (error) {
        if (!watch?.signal.aborted || controller.signal.aborted) throw error;
        redrafted = true;
        return await attempt([...turn, { role: 'user', content: WRITE_NOW }], again, `${work}:written`, 'none');
      } finally { quiet.done(); }
    };
    // One path: a reply that is not an action or an answer is corrected here, at once, with the model's own words shown
    // back to it. Asking the browser to repeat the same request after growing waits only repeats the same mistake.
    // A step may first ask for exact figures; only the person's own words name a web page a job may read.
    const read = await takeComputerStep(messages, async (turn, again, restate) => {
      // A restatement of a reply already thought out is asked for at once.
      if (restate) effort = 'none';
      const { result } = await askCalculating(turn, '', (told, work, level) => { effort = higherEffort(effort, level); return ask(told, again, work); }, { person: body.data.request, signal: controller.signal });
      answers.push(result);
      return result;
    }, body.data.turns);
    // One line a step: which model answered, how hard it thought, and where the time of the whole task went. Nothing of the person's.
    const receipt = answers.at(-1);
    console.info('[computer-step]', JSON.stringify({ ms: Date.now() - began, checked, sent, firstWord, calls: answers.length, asked: modelId, model: receipt?.apiModel, requestId: receipt?.providerRequestId, effort, redrafted: redrafted || undefined, pictures: pictures.count,
      inputTokens: receipt?.inputTokens, cachedTokens: receipt?.cachedInputTokens, outputTokens: receipt?.outputTokens, characters: receipt?.text.length, reasoningTokens: receipt?.reasoningTokens,
      turns: body.data.turns.length, plain: read && 'done' in read && !/"done"\s*:/.test(receipt?.text ?? '') || undefined, back: sentBack(body.data.turns), rejected: answers.length > 1 || !read ? answers.slice(0, read ? -1 : answers.length).map(answer => replyShape(answer.text)) : undefined, did: !read ? 'unusable' : 'tool' in read ? read.tool : 'done' in read ? read.status ?? 'done' : 'workspace', ...(read && answers.length < 2 ? {} : { why: (read ? answers.slice(0, -1) : answers).map(answer => `${answer.finishReason}:${answer.text.length}:${whyUnusable(answer.text)}`) }), task: body.data.clock }));
    if (!read) return res.status(502).json({ error: 'The step returned nothing usable. Try it again.' });
    return res.json(handBack(body.data, body.data.parts ? read : inOrder(read)));
  } catch (error) {
    if (controller.signal.aborted || res.destroyed) {
      // The page gave up or the person stopped: kept as times and counts, or a lost wait leaves nothing to trace.
      console.warn('[computer-step-left]', JSON.stringify({ ...quiet.receipt(), effort: workingEffort(body.data), turns: body.data.turns.length }));
      return;
    }
    if (quiet.stalled) console.warn('[computer-step-stall]', JSON.stringify({ ...quiet.receipt(), effort: workingEffort(body.data), turns: body.data.turns.length, picture: Boolean(body.data.picture) }));
    if (quiet.stalled) return res.status(504).json({ error: 'The model stopped answering. Asking again.' });
    const failure = publicRuntimeFailure(error);
    console.warn('[computer-step-failed]', JSON.stringify({ answered: failure.status, ...stepFailureReceipt(error), effort: workingEffort(body.data), turns: body.data.turns.length }));
    return res.status(failure.status).json(failure.body);
  } finally {
    quiet.done();
    res.removeListener('close', cancel);
  }
}));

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

/** A published method for a kind of work. It is read from its public repository and only advises. */
router.post('/skill', authMiddleware, async (req: AuthRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (closed()) return res.status(404).json({ error: 'Computer connection is unavailable.' });
  const { find, open, ask } = (req.body ?? {}) as { find?: unknown; open?: unknown; ask?: unknown };
  if (ask !== undefined) {
    const lines = z.array(z.string().trim().min(1).max(400)).min(1).max(12).safeParse(typeof ask === 'string' ? ask.split('\n').filter(line => line.trim()) : ask);
    if (!lines.success) return res.status(400).json({ error: 'ask is a list of up to 12 lines such as "web: price of copper today", "docs: three GLTFLoader" or "open: service stripe".' });
    // The owner comes from the verified server identity; the search is counted against their own plan like any other.
    const text = withoutCredentialLines(withoutHiddenText(await lookUpForComputer(lines.data, fetch, list => searchWebNotes(requireTenantContext(req.tenantContext), list))));
    return text ? res.json({ text }) : res.status(404).json({ error: 'Nothing was found for this. Do the work without it, or use the browser.' });
  }
  const asked = typeof open === 'string' && open.trim() ? open : typeof find === 'string' ? find : '';
  if (!asked.trim() || asked.length > 400) return res.status(400).json({ error: 'skill needs find: a few words for the kind of work, open: the place of one, or ask: look-up lines.' });
  const text = asked === open ? await readSkill(open.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/(?:tree|blob)\/[^/]+/, '')) : await lookUpSkill(asked);
  return text ? res.json({ rule: SKILL_RULE, text }) : res.status(404).json({ error: 'This method could not be read. Do the work without it.' });
});

/** A project folder for GitHub. It is prepared for the person's review through the same publishing Builder uses, never pushed from here. */
router.post('/github', authMiddleware, async (req: AuthRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (closed()) return res.status(404).json({ error: 'Computer connection is unavailable.' });
  const body = githubSchema.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'This folder cannot be sent as a repository: at most 1000 text files, and a name of letters and digits.' });
  try {
    const context = requireTenantContext(req.tenantContext);
    const [{ pushBuildToGitHub }, { getGitHubToken }] = await Promise.all([import('../services/integrations/githubDeploy.js'), import('../services/integrations/githubAuth.js')]);
    return res.json(await handToGithub(context, body.data, {
      connected: async userId => Boolean(await getGitHubToken(userId)),
      push: pushBuildToGitHub,
      project: async (owner, name) => {
        const table = () => getTenantSupabaseAdmin(owner).from('projects');
        const had = await table().select('id').eq('user_id', owner.userId).eq('name', name).is('github_repo_name', null).order('created_at', { ascending: false }).limit(1).maybeSingle();
        if (had.data) return String(had.data.id);
        const made = await table().insert({ user_id: owner.userId, name, type: 'app' }).select('id').single();
        if (made.error || !made.data) throw new GithubRefused('The project could not be kept for your review. Try it again.');
        return String(made.data.id);
      },
    }));
  } catch (error) {
    if (error instanceof GithubRefused) return res.status(400).json({ error: error.message });
    return res.status(502).json({ error: 'GitHub could not prepare this push. Try it again.' });
  }
});

const offline = (_req: unknown, res: { status(code: number): { json(body: unknown): unknown } }, next: () => void) => {
  if (closed()) res.status(404).json({ error: 'Computer connection is unavailable.' }); else next();
};
// Reaching your own computers over the internet: the signed-in person on one side, each computer's own key on the other.
router.use('/devices', offline, authMiddleware, ownerRoutes(req => supabaseDeviceStore(getTenantSupabaseAdmin(requireTenantContext(req.tenantContext)))));
router.use('/history', offline, authMiddleware, historyRoutes(req => supabaseHistoryStore(getTenantSupabaseAdmin(requireTenantContext(req.tenantContext)))));
router.use('/agent', offline, computerRoutes(() => supabaseDeviceStore(getGlobalSupabaseAdmin('computer_device_agent'))));

export default router;
