import { Router, type NextFunction, type Response } from 'express';
import { publicAiPayload } from '../lib/publicAiIdentity.js';
import { withPartialSink, withProgressSink } from '../ai/progressChannel.js';
import { splitNativeOpenUiAnswer } from '../ai/nativeOpenUi.js';
import { resolvePictureBlocks } from '../ai/answerPictures.js';
import { publicAiText } from '../lib/publicAiIdentity.js';
import { redactSecrets } from '../lib/truthfulExecution.js';
import type { AuthRequest } from '../middleware/auth.js';
import { chatTurns, turnId } from '../ai/turnRelay.js';
import { withStopSignal } from '../ai/stopSignal.js';
import { followTurn, shareTurn, turnStoreFor, type TurnStore } from '../ai/turnStore.js';
import { createTurnTrace } from '../ai/turnTrace.js';

/**
 * Optional live progress for the Workspace chat answer lane.
 *
 * `POST /api/phase1/chat` answers with one JSON body. A client that sends
 * `Accept: text/event-stream` instead gets the same answer as the final `result` event,
 * preceded by real progress frames, so the Workspace can show what is happening while the
 * answer is prepared. Every other client is untouched: this router calls `next()` without
 * changing anything.
 *
 * The reader sees real events only: what was searched, read or run, and the answer as it is written. No
 * model call writes commentary about the request, and nothing here plans it. Plans belong to builds.
 *
 * What a frame may say:
 * - that the request reached the answer lane and is being prepared.
 * Nothing is reported that the server has not actually done, and there are no percentages.
 *
 * The existing handler is not modified. It still authorises, meters and answers exactly as
 * before; this router only relays its single JSON response as the last frame, together with
 * its HTTP status so a refusal or a quota error is still a refusal on the client.
 */
const router = Router();

const HEARTBEAT_MS = 10_000;

/** Timing of what is shown while an answer is prepared. Tests replace these. */
export const progressTiming = {
  /** How often a long request says it is still running. */
  everyMs: 12_000,
};

/** Where a turn is shared with the other servers. Tests replace it. */
export const sharedTurns = { storeFor: turnStoreFor };

/** Each line only restates what is known while the request is still open. */
function stillWorking(sourceCount: number): readonly string[] {
  const found = sourceCount ? ` with ${sourceCount} ${sourceCount === 1 ? 'source' : 'sources'}` : '';
  return [
    `Still working on your answer${found}`,
    'Still working. A longer answer takes a little more time',
    'This one is taking longer than usual and is still running',
  ];
}

function wantsStream(accept: unknown): boolean {
  return typeof accept === 'string' && accept.toLowerCase().includes('text/event-stream');
}

/**
 * Stop for one chat turn. Closing the stream alone cannot mean Stop, because a dropped connection must keep the
 * turn going so it can be rejoined. The browser says so here, and the model call in flight ends at once, so a
 * stopped answer is not written (or charged) to the end. Only the signed-in owner of the turn can stop it.
 */
router.post('/chat/stop', async (req: AuthRequest, res) => {
  const owner = typeof req.userId === 'string' && req.userId ? req.userId : undefined;
  const id = turnId(req.headers['x-xroga-turn']);
  if (!owner) return res.status(401).json({ error: 'Sign in to stop an answer.', code: 'UNAUTHENTICATED' });
  if (!id) return res.status(400).json({ error: 'Which answer to stop is missing.', code: 'TURN_ID_INVALID' });
  if (chatTurns.stop(owner, id)) return res.json({ stopped: true });
  // Written by another server: it hears the Stop the next time it reports.
  return res.json({ stopped: await sharedTurns.storeFor(req.tenantContext)?.stop(id).catch(() => false) ?? false });
});

router.post('/chat', (req: AuthRequest, res, next) => {
  if (!wantsStream(req.headers.accept)) return next();

  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let open = true;
  const show = (event: string, data: unknown) => {
    if (!open || res.writableEnded || res.destroyed) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const heartbeat = setInterval(() => {
    if (open && !res.writableEnded && !res.destroyed) res.write(': keep-alive\n\n');
  }, HEARTBEAT_MS);
  heartbeat.unref?.();
  res.once('close', () => { open = false; clearInterval(heartbeat); });

  // A reconnect for a turn already under way rejoins it: no second model call and no second charge.
  const owner = typeof req.userId === 'string' && req.userId ? req.userId : undefined;
  const id = owner ? turnId(req.headers['x-xroga-turn']) : undefined;
  const joined = owner && id ? chatTurns.rejoin(owner, id) : undefined;
  if (joined) {
    const end = () => { open = false; clearInterval(heartbeat); if (!res.writableEnded) res.end(); };
    for (const event of joined.snapshot) show(event.event, event.data);
    if (joined.finished) { end(); return; }
    const stop = joined.listen((event) => { show(event.event, event.data); if (event.event === 'result') end(); });
    res.once('close', stop);
    return;
  }
  const store = owner && id ? sharedTurns.storeFor(req.tenantContext) : undefined;
  const close = () => { open = false; clearInterval(heartbeat); };
  const run = () => answerTurn(req, res, next, { show, close, owner, id, store });
  // Only a reconnect looks for the answer on another server, so a first request never waits for the database.
  if (!store || req.query.rejoin !== '1') return run();
  void followTurn(store, id!, (event) => show(event.event, event.data), () => open).catch(() => false).then((followed) => {
    // Gone again while looking: nobody is waiting, so nothing is started (or charged) for them.
    if (!open) return;
    if (!followed) return run();
    close();
    if (!res.writableEnded) res.end();
  }).catch(next);
});

/** Runs the request's own handler, relaying what it reports and its one reply. */
function answerTurn(req: AuthRequest, res: Response, next: NextFunction, stream: {
  show: (event: string, data: unknown) => void; close: () => void; owner?: string; id?: string; store?: TurnStore;
}) {
  const { show, close, owner, id, store } = stream;
  const trace = createTurnTrace(id, undefined, turnId(req.body?.planTurn));
  const turn = owner && id ? chatTurns.start(owner, id, () => !res.destroyed && !res.writableEnded) : undefined;
  const shared = turn && store ? shareTurn(store, id!, turn.state, turn.stop) : undefined;
  const write = (event: string, data: unknown, fromHandler = true) => {
    turn?.send({ event, data }, fromHandler);
    show(event, data);
  };

  // A long answer reports nothing while the model writes, so this says it is still running, in its own step.
  const sourceUrls = new Set<string>();
  let updates = 0;
  const still = (activityStatus: 'running' | 'completed' | 'failed', text: string) => write('progress', publicAiPayload({
    agent: 'session', status: 'step', activityId: 'still-working', activityStatus, message: text, swarmActivity: text,
  }), false);
  const reminder = setInterval(() => {
    const lines = stillWorking(sourceUrls.size);
    still('running', lines[Math.min(updates++, lines.length - 1)]!);
  }, progressTiming.everyMs);
  reminder.unref?.();
  res.once('close', () => clearInterval(reminder));

  // One real step that spans the whole handler: it ends when the handler's answer (or refusal) arrives.
  const preparing = (activityStatus: 'running' | 'completed' | 'failed', text: string) => write('progress', {
    agent: 'session',
    status: 'preparing_answer',
    activityId: 'preparing-answer',
    activityStatus,
    message: text,
    swarmStatusLabel: 'Working',
    swarmActivity: text,
  });
  preparing('running', 'Preparing your answer');

  // When the message names one of the person's connected apps, say so at once, while the answer is prepared. Display only and
  // in parallel: it never delays or changes the answer, and any failure here shows nothing.
  const message = typeof req.body?.message === 'string' ? req.body.message : '';
  if (message.trim() && req.userId && req.tenantContext) {
    void import('../services/integrations/composioClient.js')
      .then(({ namedConnectedApp, connectedAppDisplayName }) => namedConnectedApp(req.userId!, message, req.tenantContext!)
        .then((toolkit) => {
          if (!toolkit) return;
          const text = `Using ${connectedAppDisplayName(toolkit)}`;
          write('progress', publicAiPayload({ agent: 'session', status: 'step', activityId: 'named-app', activityStatus: 'completed', message: text, swarmActivity: text, toolkit }));
        }))
      .catch(() => { /* Display only. */ });
  }

  // Files that arrived with this request, by their own names. Nothing is claimed about reading them.
  const files = Array.isArray(req.body?.attachments) ? req.body.attachments.slice(0, 8) : [];
  if (files.length) {
    const names = files.map((file: unknown) => String((file as { name?: unknown } | null)?.name ?? '').slice(0, 60)).filter(Boolean);
    const text = `Received ${files.length} attached ${files.length === 1 ? 'file' : 'files'}${names.length ? `: ${names.slice(0, 4).join(', ')}` : ''}`;
    write('progress', publicAiPayload({ agent: 'session', status: 'step', activityId: 'attached-files', activityStatus: 'completed', message: text, swarmActivity: text }));
  }

  // Relay the handler's one JSON body (and its status) as the final frame.
  const sendJson = res.json.bind(res);
  const originalStatus = res.status.bind(res);
  let status = 200;
  res.status = ((code: number) => { status = code; return res; }) as typeof res.status;
  res.json = ((body: unknown) => {
    clearInterval(reminder);
    res.status = originalStatus;
    res.json = sendJson;
    if (status < 400) preparing('completed', 'Prepared your answer');
    else preparing('failed', 'Could not prepare the answer');
    if (updates) still(status < 400 ? 'completed' : 'failed', status < 400 ? 'Finished the answer' : 'Could not finish the answer');
    trace.mark('result');
    console.info('[turn-timing]', JSON.stringify({ ...trace.logged(), status }));
    show('timing', trace.receipt());
    turn?.finish({ event: 'result', data: { status, body } });
    shared?.finish();
    show('result', { status, body });
    close();
    res.end();
    return res;
  }) as typeof res.json;

  // The answer as it is written: readable prose only, with the same identity and secret filtering as the
  // finished reply. The checked result that follows replaces it.
  let shown = '';
  let finished = false;
  const partial = (raw: string, written?: boolean) => {
    // Pictures appear only in the checked reply, so a half-written draft can never load an address.
    const text = publicAiText(redactSecrets(resolvePictureBlocks(splitNativeOpenUiAnswer(raw, true).text, []))).trim();
    if (!text || text.startsWith('{') || (text === shown && (finished || !written))) return;
    if (!shown) trace.mark('first_shown');
    shown = text;
    finished = Boolean(written);
    write('partial', { text, ...(written ? { written: true } : {}) });
  };

  const handle = () => withPartialSink(partial, () => withProgressSink((frame) => {
    for (const source of frame.sources ?? []) sourceUrls.add(source.url);
    write('progress', publicAiPayload({ ...frame }));
  }, () => { trace.mark('handler'); trace.run(() => next()); }));
  return turn ? withStopSignal(turn.signal, handle) : handle();
}

export default router;
