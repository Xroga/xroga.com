import { describe, expect, it } from 'vitest';
import { argsJsonSchema, toolSpec } from '../../protocol/catalogue';
import { allowedKeysAt } from '../controller';

describe('allowedKeysAt', () => {
  it('names the keys a click target takes, so a wrong key can be corrected in one call', () => {
    const keys = allowedKeysAt(argsJsonSchema(toolSpec('click')!), ['target']);
    expect(keys).toContain('ref');
    expect(keys).not.toContain('at');
  });
  it('is empty for a path that does not exist', () => {
    expect(allowedKeysAt(argsJsonSchema(toolSpec('click')!), ['nothing', 'here'])).toEqual([]);
  });
});

describe('ask_user takes an intent like every other tool', () => {
  it('accepts it, so a model that gives one is not refused for it', async () => {
    const { AskUserArgsSchema } = await import('../../protocol/schemas');
    expect(AskUserArgsSchema.safeParse({ intent: 'Ask for the code', message: 'Please enter the code', kind: 'input' }).success).toBe(true);
  });
});
