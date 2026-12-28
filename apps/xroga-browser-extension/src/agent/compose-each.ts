/**
 * A full message for each person, written several at once. A model that types sixty letters into one reply takes minutes and starts repeating itself; here each
 * letter is its own call that sees the person's request, the brief and what is known about that one recipient, so each is written for them.
 */
import { blanksIn } from './batch-plan';

/** Writers at once. */
export const WRITERS = 8;

export type Say = (system: string, prompt: string, tokens: number) => Promise<string>;

interface Field { role?: string; name?: string; from?: string; value?: string; write?: string }
type Item = Record<string, string | number>;

const SYSTEM =
  'You write one field of one message to one recipient, ready to be sent as it is. Write it for this recipient: their situation, what it costs them, how the sender would help, and one clear next step. ' +
  'Follow the request and the brief for offer, tone, language, length and signature. Unless they ask for something short, write a proper pitch: a greeting, several short paragraphs separated by one blank line, a sign-off. ' +
  'For a subject or title, write one line. Never invent facts, numbers, past work or names that were not given, and never leave a blank such as [Your name]: what you do not know, leave out. ' +
  'Sign with a person or company name only if the request itself gives it; a name that appears only in the brief was not given by the person. ' +
  'For a message body, do not repeat the subject line in it. Plain text only, no markdown. Answer with the text itself and nothing else.';

const clean = (text: string): string => text.replace(/^```\w*\n?|\n?```$/g, '').trim();
/** The field's own text: a "Subject: …" line written above a body, or before a subject, is not part of it. */
const ownText = (text: string): string => clean(text).replace(/^subject:[^\n]*\n+/i, '').replace(/^subject:\s*/i, '').trim();

export async function composeEach(
  args: Record<string, unknown>,
  deps: { say: Say; request: string; signal: AbortSignal; skip?: (item: Item) => boolean; progress?: (line: string) => void },
): Promise<{ args: Record<string, unknown>; note?: string } | { error: string }> {
  const fields = (Array.isArray(args.fields) ? args.fields : []) as Field[];
  const all = (Array.isArray(args.items) ? args.items : []) as Item[];
  if (!fields.some(f => f.write) || !all.length) return { args };
  const items = all.filter(item => !deps.skip?.(item)).map(item => ({ ...item }));
  if (!items.length) return { args };
  const jobs = items.flatMap((item, i) => fields.flatMap((f, n) => (f.write ? [{ item, i, f, key: `written_${n}` }] : [])));
  const failed = new Set<number>();
  let next = 0;
  let written = 0;
  const worker = async () => {
    for (let job = jobs[next++]; job && !deps.signal.aborted; job = jobs[next++]) {
      const known = Object.entries(all.length ? job.item : {}).filter(([k]) => !k.startsWith('written_')).map(([k, v]) => `${k}: ${v}`).join('\n');
      const prompt = `The request:\n${deps.request}\n\nThe brief for this field ("${job.f.name ?? job.f.role ?? 'message'}"):\n${job.f.write}\n\nWhat is known about this recipient (number ${job.i + 1} of ${items.length}; open and arrange it differently from the others):\n${known}`;
      let text = '';
      // Asked once more when nothing usable came back.
      for (let attempt = 0; attempt < 2 && !text && !deps.signal.aborted; attempt++) {
        const got = ownText(await deps.say(SYSTEM, prompt, 900).catch(() => ''));
        if (got && !blanksIn(got).length) text = got;
      }
      if (text) job.item[job.key] = text;
      else failed.add(job.i);
      deps.progress?.(`writing ${++written} of ${jobs.length}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(WRITERS, jobs.length) }, worker));
  if (deps.signal.aborted) return { error: 'Stopped while writing. Nothing was sent.' };
  const ready = items.filter((_, i) => !failed.has(i));
  if (!ready.length) return { error: 'Nothing was sent: no text could be written (the model did not answer). Try the same call again.' };
  const missed = items.filter((_, i) => failed.has(i)).map(item => String(Object.values(item)[0]));
  return {
    args: { ...args, fields: fields.map((f, n) => (f.write ? { role: f.role, name: f.name, from: `written_${n}` } : f)), items: ready },
    ...(missed.length ? { note: `Not written, so not sent: ${missed.slice(0, 10).join(', ')}${missed.length > 10 ? ` and ${missed.length - 10} more` : ''}. Call again for these.` } : {}),
  };
}
