/**
 * How hard Normal Chat thinks. The model that reads the message decides, in any language: an easy one is answered at once, and
 * for a hard one it asks for thinking before it writes. Chat had no way to think at all before 2026-12-29, whatever was asked.
 */
import { higherEffort, resolveStartEffort, type ReasoningEffort } from './reasoningPolicy.js';
import { readWork, type WorkJob } from './work/run.js';

export const THINK_WORK_RULE = `
Thinking. You are answering without thinking first, which is right for conversation, simple questions, short rewriting and plain facts. When a good answer needs real reasoning, think before you write a word of it: a hard problem in mathematics, logic, science or code, finding the cause of a fault, an architecture or a plan with many parts that depend on each other, a decision with real trade-offs, evidence that disagrees, a long piece that has to hold together, or whenever the person asks you to think hard or to use more effort. Ask for it with this block and nothing else in the reply; you may put it beside a block that opens a method:
\`\`\`work
{"tool":"think","title":"Thinking it through","level":"high"}
\`\`\`
level is "high", or "max" for exceptionally hard work or when they ask for the most. Judge what the work needs, never its length or its words. A message that another worker has to do needs no thinking from you: name the worker.`;

const levelOf = (job: WorkJob): ReasoningEffort => (/^\s*max/i.test(String(job.args.level ?? '')) ? 'max' : 'high');
export const isThink = (job: WorkJob): boolean => !job.problem && job.tool === 'think';

/** The level for the next call of one answer, from what the model asked for in its earlier turns. `first`: the call that also decides who does the message; it stays quick, and asks for thinking itself. */
export function chatEffort(prompt: string, turns: ReadonlyArray<{ role: string; content: unknown }>, first = false): ReasoningEffort {
  const asked = turns.filter((turn) => turn.role === 'assistant' && typeof turn.content === 'string')
    .flatMap((turn) => readWork(turn.content as string)).filter(isThink).map(levelOf);
  const start: ReasoningEffort = first && !turns.length ? 'none' : resolveStartEffort(prompt).effort;
  return asked.reduce(higherEffort, start);
}
