import { describe, expect, it } from 'vitest';
import { toModelMessages, UNANSWERED_CALL } from '../context';
import type { Entry } from '@src/store/types';

const message = (id: string, role: 'user' | 'assistant' | 'tool', parts: unknown[]) =>
  ({ id, type: 'message', message: { role, parts } }) as unknown as Entry;
const call = (toolCallId: string) => ({ type: 'tool-call', toolCallId, toolName: 'find_opportunities', input: {} });
const result = (toolCallId: string) => ({ type: 'tool-result', toolCallId, toolName: 'find_opportunities', text: 'ok' });
const results = (branch: Entry[]) =>
  toModelMessages(branch, { vision: false })
    .filter(m => m.role === 'tool')
    .flatMap(m => m.content as { toolCallId: string; output: { value: string } }[]);

describe('a call the run never answered', () => {
  it('is answered when the person then writes again', () => {
    const branch = [
      message('1', 'user', [{ type: 'text', text: 'find leads' }]),
      message('2', 'assistant', [call('a')]),
      message('3', 'user', [{ type: 'text', text: 'try again' }]),
    ];
    expect(toModelMessages(branch, { vision: false }).map(m => m.role)).toEqual(['user', 'assistant', 'tool', 'user']);
    expect(results(branch)[0]).toMatchObject({ toolCallId: 'a', output: { value: UNANSWERED_CALL } });
  });

  it('joins the results of the calls that did finish, and leaves answered ones alone', () => {
    const branch = [message('2', 'assistant', [call('a'), call('b')]), message('3', 'tool', [result('a')])];
    expect(results(branch).map(r => r.toolCallId)).toEqual(['a', 'b']);
    expect(results(branch)[0]!.output.value).toBe('ok');
  });
});
