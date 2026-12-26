// The worker's side of run_code: the program runs in the offscreen page's sandboxed frame (entrypoints/ptc.sandbox), and every tool call it makes
// arrives here as a ptc-host message and is answered by the agent loop's own call path. Stopping the run removes the frame.
import type { ProgramRequest, ProgramRunner } from '@src/agent/ptc';
import { ensureOffscreen, offscreenBusy } from './downloads';

const live = new Map<string, ProgramRequest>();

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message?.target !== 'ptc-host') return;
  const request = live.get(String(message.id));
  if (!request) {
    reply({ ok: false, error: 'the program is no longer running' });
    return;
  }
  request.call(String(message.name), message.args).then(
    value => reply({ ok: true, value }),
    (error: unknown) => reply({ ok: false, error: error instanceof Error ? error.message : String(error) }),
  );
  return true;
});

export const sandboxRunner: ProgramRunner = async request => {
  const id = crypto.randomUUID();
  await ensureOffscreen();
  offscreenBusy(1);
  live.set(id, request);
  const stop = () => void chrome.runtime.sendMessage({ target: 'offscreen', type: 'ptc-stop', id }).catch(() => undefined);
  request.signal.addEventListener('abort', stop, { once: true });
  try {
    const answer = (await chrome.runtime.sendMessage({ target: 'offscreen', type: 'ptc-run', id, code: request.code, tools: request.tools })) as { output: string; error?: string } | undefined;
    return answer ?? { output: '', error: 'the program runner did not answer' };
  } catch (error) {
    return { output: '', error: error instanceof Error ? error.message : String(error) };
  } finally {
    live.delete(id);
    offscreenBusy(-1);
    request.signal.removeEventListener('abort', stop);
  }
};
