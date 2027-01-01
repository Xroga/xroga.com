/** Learns how work ended that no open chat is showing: builds from the builder, server answers by asking. */
import { api } from '@/lib/api';
import { builds } from '@/lib/browserBuilder/runner';
import { chatActivity } from '@/lib/chatActivity';

const EVERY_MS = 8_000;
/** The server needs a moment to note an answer it has just been asked for. */
const SETTLE_MS = 15_000;
const BUILD_LASTS_MS = 60 * 60_000;

export function watchChatActivity(): () => void {
  const built = () => {
    for (const { chat, id, job } of chatActivity.jobs()) {
      if (job.kind !== 'build') continue;
      const { session, running, problem } = builds.view(id);
      if (running) continue;
      if (problem) chatActivity.ended(chat, id, 'failed');
      else if (session?.status === 'done' || session?.status === 'needs_reader') chatActivity.ended(chat, id, 'done');
      else if (session?.status === 'cancelled') chatActivity.ended(chat, id, 'stopped');
      else if (Date.now() - job.at > BUILD_LASTS_MS) chatActivity.ended(chat, id, 'stopped');
    }
  };
  const answered = () => {
    for (const { chat, id, job } of chatActivity.jobs()) {
      if (job.kind !== 'answer' || !job.away || Date.now() - job.at < SETTLE_MS) continue;
      void api.phase1.chatRunning(id).then(({ running }) => { if (!running) chatActivity.ended(chat, id, 'done'); }).catch(() => undefined);
    }
  };
  const elsewhere = (event: StorageEvent) => { if (event.key === 'xroga_chat_activity') chatActivity.reread(); };
  const off = builds.subscribe(built);
  const timer = setInterval(() => { built(); answered(); }, EVERY_MS);
  window.addEventListener('storage', elsewhere);
  built();
  return () => { off(); clearInterval(timer); window.removeEventListener('storage', elsewhere); };
}
