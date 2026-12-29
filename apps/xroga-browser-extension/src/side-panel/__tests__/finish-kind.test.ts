import { expect, it } from 'vitest';
import { finishKind } from '../Transcript';

it('names how a run ended, and nothing while it works', () => {
  expect(finishKind('done')).toBe('completed');
  expect(finishKind('done', 'success')).toBe('completed');
  expect(finishKind('done', 'partial')).toBe('partial');
  expect(finishKind('done', 'failed')).toBe('failed');
  expect(finishKind('failed')).toBe('failed');
  expect(finishKind('stopped')).toBe('stopped');
  expect(finishKind('interrupted')).toBe('paused');
  expect(finishKind('running')).toBeUndefined();
});
