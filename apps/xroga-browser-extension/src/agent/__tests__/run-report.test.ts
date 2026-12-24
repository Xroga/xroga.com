import { describe, expect, it } from 'vitest';
import { runReport } from '../run-report';

const user = (text: string) => ({ type: 'message', message: { role: 'user', parts: [{ type: 'text', text }] } }) as never;
const asst = (...calls: Array<{ toolName: string; input?: unknown }>) => ({ type: 'message', message: { role: 'assistant', parts: calls.map(c => ({ type: 'tool-call', ...c })) } }) as never;
describe('run report', () => {
  it('counts tools, parallel turns, workers and skills of the last request only', () => {
    const text = runReport([
      user('old'), asst({ toolName: 'old_tool' }),
      user('new'),
      asst({ toolName: 'start_parallel_tasks', input: { tasks: [{}, {}, {}] } }, { toolName: 'read_skill', input: { id: 'online:xpool:pmk-meta-ads-audit' } }),
      asst({ toolName: 'web_search' }), asst({ toolName: 'web_search' }),
    ]);
    expect(text).toContain('3 model turns, 1 of them with several calls together');
    expect(text).toContain('Workers started: 3');
    expect(text).toContain('Skills read: pmk-meta-ads-audit');
    expect(text).toContain('web_search ×2');
    expect(text).not.toContain('old_tool');
  });
  it('is empty when nothing ran', () => { expect(runReport([user('hi')])).toBe(''); });
});
