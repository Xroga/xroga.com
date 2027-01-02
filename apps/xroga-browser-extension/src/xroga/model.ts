import { createModel, resolveProfile } from '@src/llm';
import { diagnoseSecretShape, scrubDeep, sendableDeep } from '@src/browser-control';
import type { ResolvedModel } from '@src/agent/run';
import { XROGA_MODEL_URL } from '@src/agent/side-turn';
import { contentApi, workspaceRequest } from './bridge';
import { fitRequest, MAX_TEXT, type RequestLimits } from './fit-request';
import { offloadLargeText } from './content-offload';
import { fitTools, protectedFor, SERVER_TOOL_LIMIT } from './fit-tools';
import { EffortControl, outputRoom } from './effort';
import { helperRuns, HELPER_RUNS, newLane, type Lane } from './helper-runs';

// The Browser Operator's one model: DeepSeek V4.1 Flash 1214 through Zurelay (set by the server; the id here is only what the extension asks for and checks).
export const XROGA_MODEL = 'deepseek_v4_1_flash_1214';
export const XROGA_REF = { providerId: 'xroga-workspace', model: XROGA_MODEL };
const MODEL_URL = XROGA_MODEL_URL;
/** A side question with no answer this long after it was sent is given up: just past the 300 s the server itself allows, so only a lost reply ends here. */
export const SIDE_SEND_LIMIT_MS = 330_000;

type Completion = {
  id: string;
  model: string;
  choice: {
    finish_reason?: string;
    message: {
      content?: string;
      tool_calls?: Array<{ id: string; type: string; function: { name: string; arguments: string } }>;
    };
  };
  usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
};

function completionStream(value: Completion) {
  const { id, model, choice, usage } = value;
  if (!id || !choice?.message || !usage) throw new Error('Xroga did not return a settled model completion.');
  const header = { id, model, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000) };
  const delta = {
    role: 'assistant',
    ...(choice.message.content ? { content: choice.message.content } : {}),
    ...(choice.message.tool_calls?.length
      ? { tool_calls: choice.message.tool_calls.map((call, index) => ({ ...call, index })) }
      : {}),
  };
  const chunks = [
    { ...header, choices: [{ index: 0, delta, finish_reason: null }] },
    { ...header, choices: [{ index: 0, delta: {}, finish_reason: choice.finish_reason ?? 'stop' }], usage },
  ];
  const body = chunks.map(chunk => `data: ${JSON.stringify(chunk)}\n\n`).join('') + 'data: [DONE]\n\n';
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
}

/**
 * Resuming right after the extension was killed (a service-worker stop, a Chrome restart) meets the server still finishing the request the
 * killed worker had in flight: it holds the run's lease until that request ends or the lease runs out (100 s). The server answers
 * BROWSER_RUN_BUSY and keeps the run intact, so the resume asks again for up to two minutes instead of failing the run. Only that code is
 * retried, and it is a lease check, so nothing is ever repeated.
 */
export const RESUME_BUSY_WINDOW_MS = 120_000;
export async function resumeRun(runId: string, signal: AbortSignal, request: typeof workspaceRequest = workspaceRequest, wait = 2_500): Promise<unknown> {
  const give = Date.now() + RESUME_BUSY_WINDOW_MS;
  for (;;) {
    try {
      return await request('resume', { runId }, signal);
    } catch (error) {
      if ((error as { code?: unknown } | null)?.code !== 'BROWSER_RUN_BUSY' || signal.aborted || Date.now() + wait > give) throw error;
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, wait);
        signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
      });
    }
  }
}

export async function startXrogaModelRun(
  goal: string,
  startUrl: string,
  signal: AbortSignal,
  attachmentCount: number,
  resumeId?: string,
  effort: EffortControl = new EffortControl(),
) {
  const start = (await (resumeId
    ? resumeRun(resumeId, signal)
    : workspaceRequest('start', { goal, startUrl, attachmentCount }, signal))) as {
    runId?: string;
    turns?: number;
    maxTurns?: number;
    remainingMs?: number;
    plugins?: boolean;
    activeRunLimit?: number;
    /** What one request may carry, as this server states it; absent on an older server, which keeps the earlier numbers. */
    limits?: RequestLimits;
    /** The model route accepts page images (verified on the server); otherwise screenshots stay local. */
    vision?: boolean;
  };
  if (typeof start?.runId !== 'string' || !/^[0-9a-f-]{36}$/i.test(start.runId)) {
    throw new Error('Xroga did not admit the browser task.');
  }
  const runId = start.runId;
  let requestInterrupted = false;
  let lastErrorCode: string | undefined;
  // An older Xroga server lists at most 32 tools per request; once it says so the cap is kept for the rest of the run.
  const toolCap: number | undefined = typeof start.limits?.tools === 'number' && start.limits.tools >= 1 ? Math.floor(start.limits.tools) : undefined;
  let allowance: { nextUnlockAt?: string } | undefined;
  // The run's own line. Requests go one after the other, and each takes its number only when its turn comes: the server accepts nothing but the next number.
  const own = newLane(runId, start.turns ?? 0, start.maxTurns ?? 12);
  // Side questions go on helper runs only once this run has had a settled turn of its own, and only on a server that runs several at once.
  let answered = own.turn > 0;
  const helpers = helperRuns({ goal, startUrl, signal, most: Math.min(HELPER_RUNS, (start.activeRunLimit ?? 1) - 1) });
  const remainingTurns = (start.maxTurns ?? 12) - own.turn;
  const remainingMs = start.remainingMs ?? 600_000;
  if (
    !Number.isSafeInteger(remainingTurns) ||
    remainingTurns <= 0 ||
    !Number.isSafeInteger(remainingMs) ||
    remainingMs <= 0 ||
    (resumeId && resumeId !== runId)
  ) {
    throw new Error('This browser task has reached its time or turn limit.');
  }
  /**
   * One request on one line. null: a helper could not take it (nothing was sent, or it was refused before anything was charged), so the run's
   * own line is to ask it. A failure on a helper never marks the run: a side question is asked again only by whoever asked it.
   */
  const send = async (line: Lane, payload: string, stop: AbortSignal, side: boolean): Promise<Response | null> => {
    const beside = line !== own;
    const earlier = line.before;
    let done!: () => void;
    const mine = new Promise<void>(resolve => { done = resolve; });
    line.before = earlier.then(() => mine);
    line.waiting++;
    if (beside) helpers.hold(line);
    const late = new AbortController();
    let limit: ReturnType<typeof setTimeout> | undefined;
    try {
      await new Promise<void>((resolve, reject) => {
        const quit = () => reject(stop.reason ?? new Error('Stopped'));
        if (stop.aborted) return quit();
        stop.addEventListener('abort', quit, { once: true });
        void earlier.then(() => { stop.removeEventListener('abort', quit); resolve(); });
      });
      if (beside && line.closed) return null;
      // Text over the inline limit is stored on the server in verified chunks and sent as a reference, so nothing is cut. Without the store
      // (an older server, no sign-in here) the same text is fitted as before. Either way the request below never exceeds what the server takes inline.
      const inlineLimit = start.limits?.textChars ?? MAX_TEXT;
      const store = await contentApi(line.runId, signal).catch(() => undefined);
      const request = fitRequest(JSON.parse(payload), store ? { ...(start.limits ?? {}), textChars: Number.MAX_SAFE_INTEGER } : start.limits ?? {});
      // Compaction's summary call is a model request too, and the server counts it. The loop's own turn count does not, so a
      // request can reach the end of the segment before the loop asks for the next one: renew it here, before it is refused.
      if (line.turn + 1 > line.maxTurns) await renew(line, false);
      // Many people share the model: when its gate is full the server says so before any provider call, charges nothing and
      // the task simply waits its turn. It waits, with a growing pause, for as long as the person lets the task run: no deadline of our own.
      // Set after the server refused a request for looking like it carried a secret: the retry is cleaned more strictly.
      let strict = false;
      let recounted = false;
      let sending = false;
      let cut: AbortSignal = stop;
      for (let wait = 2_000; ; wait = Math.min(15_000, Math.round(wait * 1.5))) {
        try {
          sending = true;
          if (side) {
            clearTimeout(limit);
            limit = setTimeout(() => late.abort(new Error('Xroga took too long to answer.')), SIDE_SEND_LIMIT_MS);
            cut = AbortSignal.any([stop, late.signal]);
          }
          const value = await workspaceRequest(
            'turn',
            {
              runId: line.runId,
              body: {
                turn: ++line.turn,
                // Whatever a page, a file or an earlier step put into the conversation, nothing credential-shaped leaves the browser: the server refuses the whole turn for it.
                messages: sendableDeep(store ? (fitRequest({ messages: await offloadLargeText(scrubDeep(request.messages, strict), inlineLimit, store, line.content) }, start.limits ?? {}) as { messages: unknown }).messages : scrubDeep(request.messages, strict)),
                // Never more than the server accepts, and never cut by position: the least-needed tools go first, so the image maker and file tools stay.
                tools: Array.isArray(request.tools) ? sendableDeep(fitTools(request.tools, toolCap ?? SERVER_TOOL_LIMIT, protectedFor(firstUserText(request.messages), request.tools))) : request.tools,
                tool_choice: request.tool_choice,
                // Reasoning tokens count against the output limit: a thinking turn gets more room than the 2,048 of a plain one. The server asks
                // for the effort it allows (none, high, max), sets the room and the spend ceiling for it, and answers with the effort it used.
                reasoning_effort: effort.level,
                max_tokens: Math.min(outputRoom(effort.level), request.max_tokens ?? request.max_completion_tokens ?? outputRoom(effort.level)),
              },
            },
            cut,
          );
          line.unsure = false;
          if (!beside) {
            answered = true;
            // The line answers again: an earlier failed side question leaves nothing unverified.
            requestInterrupted = false;
            lastErrorCode = undefined;
          }
          return completionStream(value as Completion);
        } catch (busy) {
          if (cut.aborted && sending) line.unsure = true;
          sending = false;
          if (cut.aborted) throw busy;
          // A model request that stalled or got a temporary server error (the provider did not answer in time) is asked again, up to
          // three times, under the next turn number: it is a model call only, so no browser action or app change is ever repeated.
          const code = (busy as { code?: unknown } | null)?.code;
          // Refused before anything was charged, because the count here and there differ after a dropped request: the server says where it stands.
          if (code === 'BROWSER_TURN_REPLAY' && line.unsure && !recounted) {
            recounted = true;
            const now = (await resumeRun(line.runId, stop)) as { turns?: unknown };
            if (Number.isSafeInteger(now?.turns)) line.turn = now.turns as number;
            continue;
          }
          // Refused before anything was reserved or charged: asked once more, cleaned strictly, under the same turn number.
          if (code === 'BROWSER_DATA_DENIED') {
            const local = diagnoseSecretShape(scrubDeep(request.messages, strict)) ?? 'no local match (a value held on the server, or a rule not copied here)';
            console.warn('[model] the server refused a request as secret-like; local check:', local, strict ? '(after the strict clean)' : '');
            // A rule name and a path, never content: kept so a refusal can be explained afterwards.
            void chrome.storage.local.set({ xroga_last_refusal: { at: Date.now(), strict, local } }).catch(() => undefined);
          }
          if (code === 'BROWSER_DATA_DENIED' && !strict && !signal.aborted) {
            strict = true;
            line.turn--;
            continue;
          }
          const temporary = code === 'BROWSER_GATEWAY_UNAVAILABLE' || code === 'BROWSER_MODEL_EMPTY';
          if (temporary && !signal.aborted) { /* a transient provider fault: ask again after the growing pause; only the person's stop ends the wait */ }
          // BROWSER_RUN_BUSY is the server's lease check (an earlier request of this run still being finished, for at most its 100 s lease), answered before any provider call or charge: wait and ask again like a full model gate, instead of pausing the run for a person to resume it.
          else if ((code !== 'BROWSER_MODEL_BUSY' && code !== 'BROWSER_RUN_BUSY') ) throw busy;
          // A busy model is not helped by more requests at once.
          if (code === 'BROWSER_MODEL_BUSY') helpers.pause(60_000);
          // The lease check is answered before the server records the turn, and it accepts only the next number: ask again under the same one.
          if (code === 'BROWSER_RUN_BUSY') line.turn--;
          await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(resolve, wait);
            stop.addEventListener('abort', () => { clearTimeout(timer); reject(stop.reason); }, { once: true });
          });
          if (line.turn + 1 > line.maxTurns) await renew(line, false);
        }
      }
    } catch (error) {
      if (stop.aborted && !signal.aborted) throw error;
      const code = (error as { code?: unknown } | null)?.code;
      if (beside) {
        helpers.drop(line);
        helpers.pause(30_000);
        // Refused before anything was reserved or charged: the run's own line asks it, and says there what is wrong.
        if (!signal.aborted && typeof code === 'string' && REFUSED_UNCHARGED.has(code)) return null;
        return failed(error);
      }
      // The owner's entitlement ledger refused the turn: nothing was charged and the run's progress is kept, so it can resume.
      if (code === 'BROWSER_ALLOWANCE_EXHAUSTED') {
        allowance = {};
        return Response.json({ error: { message: 'Your Xroga usage allowance is used up for now.' } }, { status: 400 });
      }
      // The server refused the request before reserving anything because it is over its size cap (96,000 bytes). Nothing was
      // charged and the server's turn counter did not move, so give the turn number back and report it as an overflow: the loop
      // then compacts the context and asks again, instead of pausing the run as unverified.
      if (code === 'BROWSER_CONTEXT_TOO_LARGE') {
        line.turn--;
        return Response.json({ error: { message: 'request too large' } }, { status: 413 });
      }
      // A side question that was never answered: whoever asked it goes without, and the run goes on.
      if (late.signal.aborted && !stop.aborted) return failed(error);
      // The server may already have charged or fenced this request. Never retry it.
      requestInterrupted = !signal.aborted;
      // Whether the server counted this turn is not known: a refusal of the next number is then settled by asking where it stands.
      line.unsure = true;
      lastErrorCode =
        typeof code === 'string' && /^[A-Z_]{3,64}$/.test(code)
          ? code
          : error instanceof Error
            ? `${error.name}: ${error.message}`.replace(/\s+/g, ' ').slice(0, 120)
            : (() => {
                try {
                  return JSON.stringify(error)?.replace(/\s+/g, ' ').slice(0, 160);
                } catch {
                  return undefined;
                }
              })();
      return failed(error);
    } finally {
      clearTimeout(limit);
      done();
      line.waiting--;
      if (beside) helpers.release(line);
    }
  };
  const chat = createModel(
    { kind: 'openai-compatible', baseUrl: MODEL_URL, modelName: XROGA_MODEL, maxOutputTokens: 128_000 },
    {
      fetch: async (url, init) => {
        if (String(url) !== `${MODEL_URL}/chat/completions` || typeof init?.body !== 'string') {
          throw new Error('Unexpected browser model request.');
        }
        // Dropped by the loop, this one request ends here and on the server; without this it went on and the next request waited behind it.
        const stop = init.signal ? AbortSignal.any([signal, init.signal]) : signal;
        // A request without tools is a side question (a judgement, a page read, a plan): it may go on a helper run beside the run's own line.
        const offered = (JSON.parse(init.body) as { tools?: unknown }).tools;
        const side = !(Array.isArray(offered) && offered.length);
        const helper = side && answered ? helpers.pick(own) : undefined;
        if (helper) {
          const reply = await send(helper, init.body, stop, side);
          if (reply) return reply;
        }
        return (await send(own, init.body, stop, side))!;
      },
    },
  );
  const profile = resolveProfile({
    kind: 'openai-compatible',
    modelName: XROGA_MODEL,
    // The model reads a million tokens, and the server takes a turn of up to 1,200,000 bytes of text and 24,000 output tokens at high. A 32,000-token window made a long
    // task (client research across many pages) compact on almost every turn and end with "start a new conversation" (owner's recording, 2026-11-23). The window is the model's own,
    // 1,000,000 tokens, and output is 64,000: no wall of ours stands between the agent and its task; a refused request is still recovered through the overflow path above.
    overrides: { contextWindow: 1_000_000, maxOutput: 128_000, vision: start.vision === true },
  });
  // oneAtATime: small questions of one kind are gathered into one call, since even with helper runs only a few go at once.
  const model: ResolvedModel = { ref: XROGA_REF, chat, profile, reasoning: 'none', reasoningDropped: true, oneAtATime: true };
  /**
   * Asks the server for the run's next segment when this one is used up: the same run, ledger and approvals. The server grants it
   * only while settled spend and its ceilings allow; anything else (or a Workspace relay, which has no such route) is 0 and the
   * caller stops with its saved progress as before.
   */
  // The turns the agent loop has been told it may use. The model path below also renews the server's segment early (a compaction summary
  // is a model request the loop does not count), so the server may already be ahead of what the loop was given: the loop is credited with
  // the difference, never with "0 new turns" just because the server had already granted them. (That mistake ended long tasks at
  // "turn limit" with work left.)
  let loopMax = start.maxTurns ?? 12;
  const renew = async (line: Lane, forLoop: boolean): Promise<{ turns: number; remainingMs: number }> => {
    // A request that fails on the way (a dropped connection, the service worker waking up) is asked again; only a clear answer from the server ends the renewal. A task must not stop at the end of a
    // segment because one request was lost.
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) {
        if (signal.aborted) break;
        await new Promise(resolve => setTimeout(resolve, 1_000 * attempt));
      }
      try {
        return await renewOnce(line, forLoop);
      } catch (error) {
        const status = (error as { status?: unknown } | null)?.status;
        if (typeof status === 'number' && status >= 400 && status < 500 && status !== 408 && status !== 429) break;
      }
    }
    return { turns: 0, remainingMs: 0 };
  };
  const renewOnce = async (line: Lane, forLoop: boolean): Promise<{ turns: number; remainingMs: number }> => {
    const next = (await workspaceRequest('extend', { runId: line.runId, body: {} }, signal)) as { maxTurns?: number; remainingMs?: number };
    const granted = Number.isSafeInteger(next?.maxTurns) ? (next.maxTurns as number) : 0;
    if (granted) line.maxTurns = Math.max(line.maxTurns, granted);
    let turns = 0;
    if (forLoop && granted) {
      turns = Math.max(0, granted - loopMax);
      loopMax = Math.max(loopMax, granted);
    }
    return { turns, remainingMs: Number.isSafeInteger(next?.remainingMs) ? Math.max(0, next.remainingMs as number) : 0 };
  };
  const extend = () => renew(own, true);
  return {
    runId,
    model,
    extend,
    plugins: start.plugins === true,
    /** How many runs this account may have active at once (parent plus workers), as the server said when this run started. */
    activeRunLimit: Number.isInteger(start.activeRunLimit) ? (start.activeRunLimit as number) : undefined,
    remainingTurns,
    remainingMs,
    get allowanceExhausted() {
      return !!allowance;
    },
    /** The server's own error code for the request that could not be verified (a fixed code, never user data). */
    get lastErrorCode() {
      return lastErrorCode;
    },
    get requestInterrupted() {
      return requestInterrupted;
    },
  };
}

/** Refusals the server gives before it reserves or charges anything. */
const REFUSED_UNCHARGED = new Set(['BROWSER_ALLOWANCE_EXHAUSTED', 'BROWSER_RUN_INACTIVE', 'BROWSER_TURN_LIMIT', 'BROWSER_CONTEXT_TOO_LARGE', 'BROWSER_DATA_DENIED']);

/** The reply the model client reads as a failed request. */
function failed(error: unknown): Response {
  const code = (error as { code?: unknown } | null)?.code;
  return Response.json(
    { error: { message: `The Xroga model request could not be completed or accounted for${typeof code === 'string' && /^[A-Z_]{3,64}$/.test(code) ? ` (${code})` : ''}.` } },
    { status: 400 },
  );
}

/** The person's first message of the run, as plain text, for matching a request to tools. */
function firstUserText(messages: unknown): string {
  if (!Array.isArray(messages)) return '';
  const m = messages.find(x => (x as { role?: string })?.role === 'user') as { content?: unknown } | undefined;
  if (typeof m?.content === 'string') return m.content;
  if (Array.isArray(m?.content)) return m.content.map(p => ((p as { text?: unknown })?.text as string) ?? '').join(' ');
  return '';
}
