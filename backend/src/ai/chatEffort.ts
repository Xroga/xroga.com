/**
 * How hard Normal Chat thinks. The model that reads the message decides, in any language: an easy one is answered at once, and
 * for a hard one it asks for thinking before it writes. Chat had no way to think at all before 2026-12-29, whatever was asked.
 */
import { higherEffort, resolveStartEffort, type ReasoningEffort } from './reasoningPolicy.js';
import { readWork, type WorkJob } from './work/run.js';

export const THINK_WORK_RULE = `
Speed and thinking. Answer at once: that is what nearly every message wants, also a long explanation, a comparison, a plan, writing or everyday code, and also when the person says to use more effort on something you can simply answer well. What can be calculated is calculated with the jobs above, which is faster and surer than thinking. Only when neither will do, because you would have to work your way through a hard problem step by step to get it right (a proof, a stubborn fault, a design whose parts depend on each other), ask to think first, with this block and nothing else in the reply:
\`\`\`work
{"tool":"think","title":"Thinking it through","level":"high"}
\`\`\`
level is "high"; "max" only when they ask for the most and the work is that hard. A message that another worker has to do needs no thinking from you: name the worker. The reader never sees rough work: no first try, no "wait", no correction of yourself. State a result only once it is settled.`;

export const levelOf = (job: WorkJob): ReasoningEffort => (/^\s*max/i.test(String(job.args.level ?? '')) ? 'max' : 'high');
export const isThink = (job: WorkJob): boolean => !job.problem && job.tool === 'think';

/** The level for the next call of one answer, from what the model asked for in its earlier turns. `mayAsk`: this answer can ask for thinking itself, so it starts at once; without that, the person's own words decide. */
export function chatEffort(prompt: string, turns: ReadonlyArray<{ role: string; content: unknown }>, mayAsk = false): ReasoningEffort {
  const asked = turns.filter((turn) => turn.role === 'assistant' && typeof turn.content === 'string')
    .flatMap((turn) => readWork(turn.content as string)).filter(isThink).map(levelOf);
  const start: ReasoningEffort = mayAsk ? 'none' : resolveStartEffort(prompt).effort;
  return asked.reduce(higherEffort, start);
}
