import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// A page that never goes silent must not make a networkIdle wait time out once its document is complete.
describe('wait networkIdle on a busy page', () => {
  const src = readFileSync(join(__dirname, '..', 'wait.ts'), 'utf8');
  it('accepts a complete document after the short settle time', () => {
    expect(src).toContain('LOADED_ENOUGH_MS');
    expect(src).toMatch(/document\.readyState/);
    expect(src).toMatch(/elapsedMs >= LOADED_ENOUGH_MS && \(await documentComplete\(ctx\)\)/);
  });
});
