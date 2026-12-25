import { symbolNotes } from '../ai/symbolIndex.js';
import { Router } from 'express';
import { z } from 'zod';
import { authMiddleware, type AuthRequest } from '../middleware/auth.js';
import { requireTenantContext } from '../security/tenantContext.js';
import { chatCompletionStream, type ChatMessage } from '../ai/openaiCompat.js';
import { stallGuard } from '../ai/stall.js';
import { createTurnTrace, finishedTrace } from '../ai/turnTrace.js';
import { withTenantModelReservation } from '../ai/tenantModelDispatch.js';
import { assertCanUseModel } from '../ai/quota.js';
import { publicRuntimeFailure } from '../ai/universal/runtimeFailure.js';
import { builderStepLimits, builderStepMessages, builderStepSchema, instructionRank, lookInRepository, APP_WORDS, LOOKUP_ROOM, lookupGaps, readFinished, readParts, SECRET_FILE, repositoryForBuilder, type BuilderSeen, type BuilderStep } from '../ai/browserBuilderStep.js';
import { partAsked } from '../ai/symbolParts.js';
import { acrossRepository, usesOfRemoved } from '../ai/acrossRepository.js';
import { dependentNotes } from '../ai/codeMap.js';
import { prepareAttachments } from '../ai/attachments.js';
import { documentEvidence } from '../ai/documentText.js';
import { dataLinks } from '../ai/dataFiles.js';
import { builderTables, withTables, type BuilderTable } from '../ai/builderTables.js';
import { hideKeys } from '../ai/builderKeys.js';
import { readPageNotes, sharedPageRead } from '../ai/pageText.js';
import { readPageLooks } from '../ai/pageLook.js';
import { loadMemoryBlock } from '../ai/userMemoryStore.js';
import { containsCredentialSecretText } from '../security/egress/dataClassification.js';

const modelId = 'deepseek_v4_1_flash_1017';
/** Kept under the browser's own wait for a step. */
const LONGEST_STEP_MS = 900_000;

import { liveFiles, liveFilesFromWhole } from '../ai/liveFiles.js';
import { withPartialSink } from '../ai/progressChannel.js';
import { askedFor, joinStep, startStep, stepStores, stopStep, type StepWatcher } from '../ai/builderTurns.js';
import { turnId } from '../ai/turnRelay.js';
import { readOpenSource } from '../ai/openSource.js';
import { askedSkillNotes, savedSkill } from '../ai/skillLibrary.js';
import { readPackageDocs } from '../ai/packageDocs.js';
import { packageReport } from '../ai/packageAdvisories.js';

const router = Router();

/**
 * A model reply that was cut on the way, or arrived without the receipt that settles it, is a passing fault: the builder
 * asks again. It was answered as an internal error, which is never retried, so one dropped stream ended a whole build.
 * A request refused before it was sent is not one of these.
 */
export function replyWasCutOff(error: unknown): boolean {
  const fault = error as { name?: unknown; code?: unknown; message?: unknown; type?: unknown; cause?: { code?: unknown } } | null;
  if (!fault || typeof fault !== 'object') return false;
  if (fault.type === 'xroga_model_redirect_denied_after_dispatch') return true;
  return fault.name === 'APIConnectionError' || fault.message === 'terminated'
    || [fault.code, fault.cause?.code].some((code) => code === 'ECONNRESET' || code === 'UND_ERR_SOCKET');
}

/** The wait a provider named, in seconds or as a date. A value that makes no sense is no wait. */
export function retryAfterMs(error: unknown, now = Date.now()): number | undefined {
  const headers = (error as { headers?: unknown } | null)?.headers;
  const named = headers instanceof Headers ? headers.get('retry-after') : (headers as Record<string, unknown> | undefined)?.['retry-after'];
  if (typeof named !== 'string' || !named.trim()) return;
  const ms = /^\d+(?:\.\d+)?$/.test(named.trim()) ? Number(named) * 1_000 : Date.parse(named) - now;
  return Number.isFinite(ms) && ms > 0 && ms <= 3_600_000 ? Math.ceil(ms) : undefined;
}

/** The pictures one step looks at. A scanned document sends one for each page. */
const PICTURES = 12;

/** Reads what the request points at: the attached files, and the pages whose addresses the person wrote. */
async function seenBy(step: BuilderStep, signal: AbortSignal): Promise<BuilderSeen & { tables?: BuilderTable[] }> {
  if (step.step === 'repair') return {};
  const screenshot = step.step === 'review' ? step.picture : undefined;
  const links = step.step === 'review' ? [] : dataLinks(step.request).map(({ sheet, ...link }) => ({ ...link, linked: sheet ? 'sheet' as const : 'file' as const }));
  const prepared = step.attachments?.length || links.length ? await prepareAttachments([...(step.attachments ?? []), ...links], { maxImages: PICTURES, maxDocs: 24, keepData: true }) : undefined;
  const pictured = (step.attachments ?? []).filter((file) => file.url.startsWith('data:image/')).length - PICTURES;
  const tables = prepared?.data ? await builderTables(prepared.data, containsCredentialSecretText).finally(() => prepared.data!.close()) : [];
  // A long file gives the parts of it that bear on the request, from its whole length.
  const files = prepared?.documents ?? [];
  const evidence = documentEvidence(files.map((file) => ({ name: file.name, text: containsCredentialSecretText(file.text) ? '(left out: it holds secret keys)' : file.text })), step.request, 118_000);
  const documents = files.map((file, index) => `FILE ${file.name}\n${evidence[index]}`);
  const read = sharedPageRead(signal);
  const linked = step.step !== 'review' && process.env.XROGA_PAGE_READING !== '0';
  const [words, looks] = linked ? await Promise.all([readPageNotes(step.request, [], read, signal).catch(() => ''), readPageLooks(step.request, read, signal)]) : ['', ''];
  const pages = [words, looks].filter(Boolean).join('\n\n');
  return { tables, text: [pictured > 0 ? `${pictured} more attached pictures were not looked at. Say so when it matters, and do not guess what they show.` : '', documents.join('\n\n').slice(0, 120_000), tables.map((table) => table.note).join('\n'), pages].filter(Boolean).join('\n\n'), images: prepared?.images.map((image) => image.url), ...(screenshot ? { screenshot } : {}) };
}
/** Open to every signed-in account, paid from its own plan balance. `XROGA_BROWSER_BUILDER=off` closes it. */
const closed = () => process.env.XROGA_BROWSER_BUILDER?.trim().toLowerCase() === 'off';
const unavailable = { error: 'The browser builder is unavailable.' };

router.post('/step', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  if (closed()) return res.status(404).json(unavailable);
  next();
}, authMiddleware, async (req: AuthRequest, res) => {
  const body = builderStepSchema.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'This builder step is not valid.' });

  // The step's own attempt id joins these times to the browser's request; the log holds only a short hash of it.
  const trace = createTurnTrace(body.data.attempt);
  // A caller that can read lines is told each file's name as the model starts writing it, then given the reply.
  const live = req.headers.accept === 'application/x-ndjson' && (body.data.step === 'write' || body.data.step === 'repair');
  // A reply that arrives in pieces is working within seconds. One that sends nothing for this long is stuck, and asking
  // again is quick (a failed request is not charged); waiting out the full minute and a quarter made a one-line edit take
  // a minute and a half when the first call stalled and the second answered in twelve seconds.
  let shown = false;
  const said = (writing: string) => {
    if (res.destroyed) return;
    if (!shown) { shown = true; trace.mark('first_shown'); }
    if (!res.headersSent) res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    res.write(JSON.stringify({ writing }) + '\n');
  };
  const reply = (status: number, body: object) => {
    if (res.destroyed || res.writableEnded) return;
    if (res.headersSent) res.end(JSON.stringify(status === 200 ? { result: body } : { ...body, status }) + '\n');
    else res.status(status).json(body);
  };

  // A step with an id carries on when its connection drops, and the same step asked again joins it: one model call, one
  // charge. Only Stop ends it. One without an id, from an older page, still ends with its connection.
  const id = turnId(req.headers['x-xroga-turn']), owner = req.tenantContext?.userId;
  const watcher: StepWatcher = { writing: said, result: reply, open: () => !res.destroyed && !res.writableEnded, closed: (run) => { if (res.destroyed) run(); else res.once('close', run); } };
  const asked = id && owner ? askedFor(body.data) : '';
  const store = id && owner ? stepStores.storeFor(req.tenantContext) : undefined;
  if (id && owner) {
    const met = await joinStep(owner, id, asked, watcher, req.query.rejoin === '1' ? store : undefined);
    if (met === 'joined') return;
    if (met === 'changed') return reply(409, { error: 'This step is already under way for other work.', code: 'STEP_CHANGED' });
    // Gone again while looking: nobody is waiting, so nothing is started or charged for them.
    if (!watcher.open()) return;
  }
  const step = id && owner ? startStep(owner, id, asked, watcher, store) : undefined;
  // Two reconnects that looked at the same time: one runs it, the other joins.
  if (id && owner && !step) { await joinStep(owner, id, asked, watcher); return; }
  const controller = new AbortController();
  const cancel = () => { if (!res.writableEnded) controller.abort(); };
  if (!step) res.once('close', cancel);
  const signal = step?.signal ?? controller.signal;
  const quiet = stallGuard(signal, live ? 25_000 : undefined);
  const heard = () => { quiet.alive(); step?.alive(); };
  const started = step?.writing ?? said;
  const tell = liveFiles(started);
  // The early-text channel hands over the whole text so far while it is written, so a file is named as it is started.
  const early = liveFilesFromWhole(started);
  const whileWriting = <T,>(run: () => Promise<T>): Promise<T> => (live ? withPartialSink(early, run) : run());
  const answer = (status: number, given: object) => {
    console.info('[builder-step-timing]', JSON.stringify({ step: body.data.step, status, ...finishedTrace(trace) }));
    if (step) step.finish(status, given); else reply(status, given);
  };
  try {
    const context = requireTenantContext(req.tenantContext);
    // Budget is checked first, so nothing is fetched for an account that may not use the model.
    await assertCanUseModel(context.userId, modelId);
    // The person's saved notes are read beside the pages and files, so they add no wait.
    // A published skill the person names is read at the same time too.
    const request = body.data.request;
    const notes = body.data.step === 'plan' || body.data.step === 'write' ? loadMemoryBlock(context, 'builder', request) : Promise.resolve('');
    const [given, skill, remembered] = await Promise.all([seenBy(body.data, signal), body.data.step === 'plan' || body.data.step === 'write' ? notes.then((said) => askedSkillNotes(savedSkill(request, said, true))) : '', notes]);
    const seen = skill ? { ...given, skill } : given;
    // The files as the model sees them, with a mark where a secret key stands; the reply gets the keys back.
    const { step: shown, restore, restoreReply } = hideKeys(body.data);
    const messages: ChatMessage[] = builderStepMessages(shown, remembered ? { ...seen, text: [remembered, seen.text].filter(Boolean).join('\n\n') } : seen);
    const limits = builderStepLimits(body.data);
    // The plan balance is reserved before the call and settled from the provider's receipt by the existing ledger.
    trace.mark('handler');
    const result = await trace.run(() => whileWriting(async () => await withTenantModelReservation({
      scope: {
        context, userId: context.userId, connectedAccountId: 'platform',
        revalidateBeforeDispatch: async () => {
          if (signal.aborted || closed()) throw new Error('The builder step was cancelled or closed');
        },
      },
      modelId, payload: { messages }, idempotencyKey: body.data.attempt,
      estimatedInputTokens: Buffer.byteLength(JSON.stringify(messages), 'utf8'),
      maximumOutputTokens: limits.maxTokens,
      execute: dispatch => chatCompletionStream(modelId, dispatch.payload.messages as ChatMessage[], {
        maxTokens: limits.maxTokens, temperature: 0.3, reasoningMode: limits.reasoningMode,
        // A reply that arrives whole is silent while it is written, and a large repair takes longer than the ordinary
        // five minutes. This is how long that silence may last; the transport also bounds the whole call.
        totalTimeoutMs: LONGEST_STEP_MS,
        // A plan is one JSON object. Without this the model sometimes writes the whole build instead, or broken JSON.
        ...(body.data.step === 'plan' ? { json: true } : {}),
        // Silence means a hung call only when the reply arrives in pieces. A reply that arrives whole is silent while
        // it is being written, so no quiet limit applies to it. Waiting for a turn in the queue is not counted.
        // The guard itself is what was admitted: wrapping it makes every call refused. The timer starts beside it.
        beforeDispatch: dispatch.beforeDispatch, onDispatch: heard,
        onActivity: heard, signal: quiet.signal,
        credentialOverride: dispatch.credentialOverride,
        ...(live ? { onDelta: tell } : {}),
      }).finally(() => quiet.done()),
    })));
    const read = readFinished(body.data.step, result.text, result.finishReason, 'files' in shown ? shown.files : undefined, 'outline' in body.data ? body.data.outline : undefined, 'repository' in body.data && body.data.repository === true);
    if (!read) {
      // How the reply ended and how long it was say which fault this is; its text is not written.
      console.warn('[builder-step-unusable]', { step: body.data.step, finishReason: String(result.finishReason), characters: result.text.length });
      return answer(502, { error: 'The builder step returned nothing usable. Try it again.' });
    }
    if (!('files' in read)) return answer(200, read);
    const written = restore(read.files);
    return answer(200, { ...restoreReply(read), files: seen.tables?.length ? withTables(written, seen.tables, 'files' in body.data ? body.data.files : undefined) : written });
  } catch (error) {
    // Stopped, or given up with nobody waiting. It is not an answer, so asking again runs it again.
    if (signal.aborted) return step?.finish(504, { error: 'The step was stopped.' });
    if (!step && res.destroyed) return;
    if (quiet.stalled) return answer(504, { error: 'The model stopped answering. Asking again.' });
    const failure = publicRuntimeFailure(error);
    // Without this line a failed step leaves no trace of why. Neither the request nor any credential is written.
    if (failure.status >= 500) {
      const cause = error as { name?: unknown; code?: unknown; message?: unknown };
      console.warn('[builder-step-failed]', { step: body.data.step, name: String(cause?.name), code: String(cause?.code ?? ''), message: String(cause?.message ?? '').slice(0, 200) });
    }
    if (replyWasCutOff(error)) return answer(502, { error: 'The model’s answer was cut off before it finished. Asking again.' });
    // How long the provider asked to be left alone, when it said so.
    const after = failure.status === 429 || failure.status === 503 ? retryAfterMs(error) : undefined;
    return answer(failure.status, after === undefined ? failure.body : { ...failure.body, retryAfterMs: after });
  } finally {
    quiet.done();
    res.removeListener('close', cancel);
  }
});

/** Stop for one step. A closed connection alone does not mean Stop, because a dropped one comes back for its answer. */
router.post('/step/stop', (_req, res, next) => (closed() ? res.status(404).json(unavailable) : next()), authMiddleware, async (req: AuthRequest, res) => {
  const id = turnId(req.headers['x-xroga-turn']), owner = req.tenantContext?.userId;
  if (!id || !owner) return res.status(400).json({ error: 'Which step to stop is missing.' });
  return res.json({ stopped: await stopStep(owner, id, stepStores.storeFor(req.tenantContext)) });
});

/** The signed-in account's own repository, read through its GitHub connection, as the starting point of a change. */
router.get('/repository', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  if (closed()) return res.status(404).json(unavailable);
  next();
}, authMiddleware, async (req: AuthRequest, res) => {
  const name = String(req.query.repo ?? ''), branch = String(req.query.branch ?? 'main');
  if (!/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(name) || !branch || branch.length > 100) return res.status(400).json({ error: 'Choose a repository and a branch.' });
  try {
    const context = requireTenantContext(req.tenantContext);
    const { readRepositorySnapshot } = await import('../services/integrations/githubDeploy.js');
    // The first look reads what the model is shown at once; every other file of the branch is named, and read when asked for.
    const snapshot = await readRepositorySnapshot(context.userId, name, branch, context, { files: 120, bytes: 1_500_000, rank: instructionRank });
    return res.json(repositoryForBuilder(snapshot.files, undefined, snapshot.unread));
  } catch {
    return res.status(502).json({ error: 'The repository could not be read. Check the GitHub connection and the branch.' });
  }
});

router.get('/branches', (_req, res, next) => (closed() ? res.status(404).json(unavailable) : next()), authMiddleware, async (req: AuthRequest, res) => {
  const name = String(req.query.repo ?? '');
  if (!/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(name)) return res.status(400).json({ error: 'Choose a repository.' });
  try {
    const context = requireTenantContext(req.tenantContext);
    const { fetchRepositoryBranches } = await import('../services/integrations/githubDeploy.js');
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ branches: await fetchRepositoryBranches(context.userId, name, context) });
  } catch {
    return res.status(502).json({ error: 'The branches could not be read. Check the GitHub connection.' });
  }
});

router.get('/history', (_req, res, next) => (closed() ? res.status(404).json(unavailable) : next()), authMiddleware, async (req: AuthRequest, res) => {
  const name = String(req.query.repo ?? ''), branch = String(req.query.branch ?? 'main');
  if (!/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(name) || !branch || branch.length > 100) return res.status(400).json({ error: 'Choose a repository and a branch.' });
  try {
    const context = requireTenantContext(req.tenantContext);
    const { fetchRepositoryHistory } = await import('../services/integrations/githubDeploy.js');
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ commits: await fetchRepositoryHistory(context.userId, name, branch, context) });
  } catch {
    return res.status(502).json({ error: 'The history could not be read. Check the GitHub connection.' });
  }
});

const open = (req: AuthRequest, res: Parameters<Parameters<typeof router.get>[1]>[1], next: () => void) => {
  res.setHeader('Cache-Control', 'no-store');
  if (closed()) return void res.status(404).json(unavailable);
  next();
};

const look = z.object({
  repo: z.string().regex(/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/).optional(),
  branch: z.string().min(1).max(100).optional(),
  read: z.array(z.string().max(300)).max(LOOKUP_ROOM.read).default([]),
  search: z.array(z.string().max(300)).max(LOOKUP_ROOM.search).default([]),
  web: z.array(z.string().max(300)).max(LOOKUP_ROOM.web).default([]),
  app: z.array(z.string().trim().min(1).max(APP_WORDS)).max(LOOKUP_ROOM.app).default([]),
  docs: z.array(z.string().max(300)).max(LOOKUP_ROOM.docs).default([]),
  open: z.array(z.string().max(300)).max(LOOKUP_ROOM.open).default([]),
  database: z.array(z.string().max(300)).max(LOOKUP_ROOM.database).default([]),
  over: z.array(z.string().max(APP_WORDS + 20)).max(100).default([]),
}).strict();

/** What the model asked to see: files of the account's own repository, and public web results. */
router.post('/look', open, authMiddleware, async (req: AuthRequest, res) => {
  const body = look.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'This lookup is not valid.' });
  const { repo, branch, read, search, web, app, docs, open: repositories, database, over } = body.data;
  try {
    const context = requireTenantContext(req.tenantContext);
    // The repository, search, documentation, connected apps and open source are independent: all start at once, and
    // the slowest one alone sets how long the lookup takes. Results are kept in this order.
    const readRepository = async (): Promise<{ files: Record<string, string>; symbols: string }> => {
      if (!repo || !(read.length || search.length)) return { files: {}, symbols: '' };
      const { readRepositorySnapshot } = await import('../services/integrations/githubDeploy.js');
      const { files: snapshot, unread, partial } = await readRepositorySnapshot(context.userId, repo, branch ?? 'main', context, { ...(search.length ? SEARCHED : { files: 120, bytes: 1_500_000 }), first: read.map((item) => partAsked(item)?.path ?? item), rank: instructionRank });
      const found = lookInRepository(snapshot, read, search);
      // Secret files were never given to the model, so they are not searched for names either.
      const open = snapshot.filter((file) => !SECRET_FILE.test(file.path));
      return { files: found, symbols: [readParts(snapshot, found, read, search), symbolNotes(open, search), dependentNotes(open, Object.keys(found)), lookupGaps(snapshot, unread, found, read, search, partial)].filter(Boolean).join('\n\n') };
    };
    const searchWeb = async () => {
      if (!web.length) return '';
      const [{ executeWorkspacePublicSearch }, { presentResearchResult }] = await Promise.all([import('../ai/parallelApproval.js'), import('../services/integrations/researchResult.js')]);
      // Each search takes three questions at once, so more questions are more searches side by side.
      const groups = Array.from({ length: Math.ceil(web.length / 3) }, (_, index) => web.slice(index * 3, index * 3 + 3));
      const seen = new Set<string>();
      const answers = await Promise.all(groups.map((group) => executeWorkspacePublicSearch({ context, userId: context.userId, connectedAccountId: 'platform' }, group[0]!, false, undefined, group[0], group.slice(1), false).catch(() => undefined)));
      return answers.map((searched, index) => {
        const asked = groups[index]!.map((item) => `“${item}”`).join(', ');
        if (!searched) return `The web search for ${asked} did not work, so nothing is known from it.`;
        // A page found by two searches is given once.
        const sources = presentResearchResult({ ok: true, operation: 'search', result: searched.result }, undefined).sources.filter((source) => !seen.has(source.url) && seen.add(source.url)).slice(0, 6);
        return sources.map((source) => `${source.title} (${source.url})\n${source.snippet.slice(0, 1_200)}`).join('\n\n').slice(0, 9_000);
      }).filter(Boolean).join('\n\n');
    };
    const [{ files, symbols }, ...others] = await Promise.all([readRepository(), searchWeb(), docs.length ? readPackageDocs(docs) : '', app.length ? readConnectedApps(context, app) : '', readOpenSource(repositories), database.length ? readConnectedDatabase(context) : '']);
    const later = over.length ? `Not looked up yet, because one lookup had no room for it. Ask again for what you still need:\n${over.map((item) => '- ' + item).join('\n')}` : '';
    const notes = [symbols, ...others, later].filter(Boolean).join('\n\n');
    return res.json({ files, notes });
  } catch {
    return res.status(502).json({ error: 'The lookup could not be completed.' });
  }
});

const packagesAsked = z.object({ packages: z.array(z.object({ kind: z.enum(['npm', 'pypi']), name: z.string().min(1).max(214), wants: z.string().max(100), dev: z.boolean().optional() }).strict()).min(1).max(150) }).strict();

/** Known problems of the packages a build adds. Public lists are asked; only names and versions are sent. */
router.post('/packages', open, authMiddleware, async (req: AuthRequest, res) => {
  const body = packagesAsked.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'This package list is not valid.' });
  requireTenantContext(req.tenantContext);
  return res.json(await packageReport(body.data.packages));
});

/** How much of a repository a search or a change everywhere reads. What is past it is always named. */
const SEARCHED = { files: 600, bytes: 8_000_000 };

const heldFiles = z.record(z.string().max(300), z.string().max(400_000)).refine((value) => Object.keys(value).length <= SEARCHED.files);
const everywhere = z.object({
  // Without a repository, `held` is the whole project: one attached as a ZIP, whose files are only in the person's browser.
  repo: z.string().regex(/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/).optional(),
  branch: z.string().min(1).max(100).optional(),
  removed: z.array(z.object({ path: z.string().min(1).max(300), name: z.string().regex(/^(?:\*|[A-Za-z_$][\w$]{0,120})$/) }).strict()).max(50).default([]),
  shown: z.array(z.string().max(300)).max(1_000),
  held: heldFiles.default({}),
  renames: z.array(z.tuple([z.string().regex(/^[A-Za-z_$][\w$-]{0,120}$/), z.string().regex(/^[A-Za-z_$][\w$-]{0,120}$/)])).max(50),
  rewrites: z.array(z.object({ search: z.string().min(1).max(4_000), replace: z.string().max(8_000), only: z.array(z.string().max(2_000)).max(10).optional(), found: z.number().int().min(0) }).strict()).max(30),
  moves: z.array(z.tuple([z.string().min(1).max(300), z.string().min(1).max(300)])).max(300).default([]),
  edits: z.array(z.object({ path: z.string().min(1).max(300), search: z.string().min(1).max(100_000), replace: z.string().max(200_000) }).strict()).max(200).default([]),
}).strict();

/** Takes a rename or a rewrite rule to the files of the repository that the model was not shown. Nothing is written to GitHub. */
router.post('/across', open, authMiddleware, async (req: AuthRequest, res) => {
  const body = everywhere.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'This change is not valid.' });
  const { repo, branch, shown, held, renames, rewrites, removed, moves, edits } = body.data;
  try {
    const context = requireTenantContext(req.tenantContext);
    const { readRepositorySnapshot } = await import('../services/integrations/githubDeploy.js');
    const { files, unread, partial } = repo ? await readRepositorySnapshot(context.userId, repo, branch ?? 'main', context, { ...SEARCHED, first: edits.map((edit) => edit.path) }) : { files: [], unread: [], partial: false };
    const done = acrossRepository(files, { renames, rewrites, moves, edits }, new Set(shown), held);
    if (partial || unread.length) done.notes.push(partial ? 'the repository has more files than GitHub lists at once, so some were not checked for this change' : `${unread.length} files were not checked for this change: ${unread.slice(0, 10).join(', ')}${unread.length > 10 ? ' and others' : ''}`);
    return res.json(removed.length ? { ...done, uses: usesOfRemoved(files, removed, held) } : done);
  } catch {
    return res.status(502).json({ error: 'The rest of the repository could not be read. Check the GitHub connection.' });
  }
});

/** The person's own connected apps, read only, through the same approval boundary chat uses. */
async function readConnectedApps(context: ReturnType<typeof requireTenantContext>, wanted: readonly string[]): Promise<string> {
  const { readBusinessData } = await import('../services/integrations/businessRead.js');
  const found = await Promise.all(wanted.map(async (useCase) => {
    const result = await readBusinessData({ userId: context.userId, tenantContext: context, useCase }).catch(() => undefined);
    if (result?.status === 'success') return `From ${result.toolkit} (“${useCase}”):\n${result.evidenceText.slice(0, 12_000)}`;
    const why = result?.status === 'connection_required' ? `${result.toolkit} is not connected; the person can connect it with Connect Apps in Xroga`
      : result?.status === 'confirmation_required' ? `it needs the person’s approval first: ${result.reviewUrl}` : 'it could not be read';
    return `“${useCase}” was not read: ${why}. Show a clearly marked place for this data and say so; never invent it.`;
  }));
  return found.join('\n\n');
}

/** The person's own connected Supabase project: what its database holds, never the rows in it. */
async function readConnectedDatabase(context: ReturnType<typeof requireTenantContext>): Promise<string> {
  const said = (why: string) => `The connected database was not read: ${why}. Say so, and do not guess what it holds.`;
  try {
    const { readUserSupabaseBundle } = await import('../services/integrations/userProviderKeys.js');
    const ref = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/.exec((await readUserSupabaseBundle(context.userId))?.projectUrl ?? '')?.[1];
    if (!ref) return said('no Supabase project is connected; the person can connect one in Connect Apps');
    const [{ createSupabaseCatalogReader }, { readDatabaseReport }] = await Promise.all([import('../builder/providerTransports.js'), import('../builder/data/databaseReport.js')]);
    const reader = createSupabaseCatalogReader(context);
    const token = await reader.supabaseTokenFor(context.userId);
    if (!token) return said('Supabase is connected with keys only; signing in with Supabase in Connect Apps lets Xroga read the structure');
    const report = await readDatabaseReport(reader.supabase, token, ref);
    return containsCredentialSecretText(report) ? said('its definitions hold a secret key') : report;
  } catch {
    return said('the connection refused it or has expired; reconnecting Supabase usually fixes that');
  }
}

const newRepository = z.object({
  name: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{2,60}$/),
  files: z.array(z.object({ path: z.string().min(1).max(200), content: z.string().max(400_000) })).min(1).max(400),
}).strict();

/** Prepares a new private repository for a build. Nothing is written until the account approves the exact action. */
router.post('/repository', open, authMiddleware, async (req: AuthRequest, res) => {
  const body = newRepository.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'This build cannot be saved as a repository.' });
  try {
    const context = requireTenantContext(req.tenantContext);
    const { pushBuildToGitHub } = await import('../services/integrations/githubDeploy.js');
    const result = await pushBuildToGitHub(context.userId, body.data.files, { tenantContext: context, slug: body.data.name, newRepository: true, visibility: 'private' });
    return res.status(result.needsConfirmation ? 202 : 200).json({ needsConfirmation: result.needsConfirmation === true, reviewUrl: (result as { reviewUrl?: string }).reviewUrl, repoName: result.repoName, repoUrl: result.htmlUrl });
  } catch {
    return res.status(502).json({ error: 'GitHub could not prepare the repository. Check the GitHub connection.' });
  }
});

/** Only the two values a web app is meant to carry: the project address and its public key. */
router.get('/supabase', open, authMiddleware, async (req: AuthRequest, res) => {
  try {
    const context = requireTenantContext(req.tenantContext);
    const { readUserSupabaseBundle } = await import('../services/integrations/userProviderKeys.js');
    const bundle = await readUserSupabaseBundle(context.userId);
    return res.json(bundle?.projectUrl && bundle.anonKey ? { url: bundle.projectUrl, publicKey: bundle.anonKey } : {});
  } catch {
    return res.json({});
  }
});

export default router;
