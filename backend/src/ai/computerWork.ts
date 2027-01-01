/**
 * The computer agent's `calculate` tool: the same exact jobs the chat uses (work/tools.ts), run here on the server.
 * Nothing runs on the person's computer and nothing there changes, so the program they started needs no new tool.
 */
import type { ChatMessage } from './openaiCompat.js';
import { fetchPage } from './answerPictures.js';
import { withoutCredentialLines } from './safeContext.js';
import { isThink, levelOf } from './chatEffort.js';
import { higherEffort, type ReasoningEffort } from './reasoningPolicy.js';
import { readWork, runWork, type WorkAccess, type WorkJob } from './work/run.js';

/** A stop for a model that never acts. Different work goes on until then; the same work asked for again ends sooner. */
const ROUNDS = 20;

/** The jobs a reply asks for, when its first action is `calculate`. */
export function readCalculation(text: string): WorkJob[] | undefined {
  let asked: unknown;
  if (/<[|｜]+DSML[|｜]/.test(text)) {
    const call = /<｜+DSML｜+ ?invoke name="([^"]+)">[\s\S]*?<｜+DSML｜+ ?parameter name="jobs" string="false">([\s\S]*?)<\/｜+DSML｜+ ?parameter>/.exec(text);
    if (call?.[1] !== 'calculate') return undefined;
    try { asked = JSON.parse(call[2]!); } catch { return undefined; }
  } else {
    const start = text.indexOf('{'), end = text.lastIndexOf('}');
    if (start < 0 || !/"tool"\s*:\s*"calculate"/.test(text)) return undefined;
    try {
      const read = JSON.parse(text.slice(start, end + 1)) as { tool?: unknown; args?: { jobs?: unknown } };
      if (read.tool !== 'calculate') return undefined;
      asked = read.args?.jobs;
    } catch { return undefined; }
  }
  if (!Array.isArray(asked) || !asked.length) return undefined;
  const jobs = readWork('```work\n' + JSON.stringify(asked) + '\n```');
  return jobs.length ? jobs : undefined;
}

/** Asks the model, and while it asks for calculations, gives it the results and asks again. Returns its last reply. */
export async function askCalculating<R extends { text: string; finishReason?: string | null }>(
  messages: ChatMessage[], key: string, ask: (turn: ChatMessage[], key: string, level: ReasoningEffort) => Promise<R>,
  access: Pick<WorkAccess, 'person' | 'signal'> & { read?: WorkAccess['read'] },
): Promise<{ result: R; messages: ChatMessage[] }> {
  // A step whose next move is hard to get right may ask to think first; it holds for this step only.
  let level: ReasoningEffort = 'none';
  let turn = messages, result = await ask(turn, key, level);
  const met = new Map<string, number>();
  for (let round = 1; round <= ROUNDS; round += 1) {
    const jobs = result.finishReason === 'stop' ? readCalculation(result.text) : undefined;
    if (!jobs) break;
    const same = JSON.stringify(jobs), times = (met.get(same) ?? 0) + 1;
    met.set(same, times);
    if (times > 2) break;
    level = jobs.filter(isThink).map(levelOf).reduce(higherEffort, level);
    const found = await runWork(jobs, { read: fetchPage, ...access });
    turn = [...turn, { role: 'assistant', content: result.text }, {
      role: 'user',
      content: `${withoutCredentialLines(found)}\n\nUse these figures as they are. ${round === ROUNDS || times === 2 ? 'Do not calculate again: ' : ''}Now reply with the next action or the finished answer.`,
    }];
    result = await ask(turn, `${key}:work${round}`, level);
  }
  return { result, messages: turn };
}
