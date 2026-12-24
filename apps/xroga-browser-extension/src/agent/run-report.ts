// What a run did, from its own record and nothing else: which tools it used and how often, how many turns made several calls together, how many workers it started, which skills it
// read. It names no topic and decides nothing; it only lets the person (and us) see how a prompt was handled and whether the features were used.
import type { Entry } from '@src/store/types';

interface CallPart { type: string; toolName?: string; input?: unknown }

export function runReport(branch: Entry[]): string {
  const lastUser = branch.map(e => e.type === 'message' && e.message.role === 'user').lastIndexOf(true);
  const mine = branch.slice(lastUser + 1);
  const tools = new Map<string, number>();
  let turns = 0;
  let parallelTurns = 0;
  let workers = 0;
  const skills: string[] = [];
  for (const e of mine) {
    if (e.type !== 'message' || e.message.role !== 'assistant') continue;
    const calls = (e.message.parts as CallPart[]).filter(p => p.type === 'tool-call' && p.toolName);
    turns++;
    if (calls.length > 1) parallelTurns++;
    for (const c of calls) {
      tools.set(c.toolName!, (tools.get(c.toolName!) ?? 0) + 1);
      const input = (c.input ?? {}) as Record<string, unknown>;
      if (c.toolName === 'start_parallel_tasks' && Array.isArray(input.tasks)) workers += input.tasks.length;
      if (c.toolName === 'read_skill' && typeof input.id === 'string') skills.push(input.id.replace(/^online:(?:aas|xpool|harness):/, ''));
    }
  }
  if (!turns) return '';
  const used = [...tools].sort((a, b) => b[1] - a[1]).map(([n, c]) => (c > 1 ? `${n} ×${c}` : n)).join(', ');
  return [
    `How this run worked: ${turns} model turn${turns === 1 ? '' : 's'}, ${parallelTurns} of them with several calls together.`,
    `Workers started: ${workers}. Skills read: ${skills.length ? [...new Set(skills)].join(', ') : 'none'}.`,
    `Tools used: ${used || 'none'}.`,
  ].join(' ');
}
