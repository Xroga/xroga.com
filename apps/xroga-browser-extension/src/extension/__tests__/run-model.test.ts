import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// In the Xroga product there is no model of the person's own: resolveModel throws. A helper inside a tool that asks it
// directly fails the whole run ("Start an authorized browser task to use the Xroga model."), so they ask #modelOf.
describe('helpers inside a tool use the run’s model', () => {
  const source = readFileSync(new URL('../run-manager.ts', import.meta.url), 'utf8');

  it('asks for the person’s own model in one place only, behind the run’s model', () => {
    expect(source.match(/resolveModel\(await livePair/g)).toHaveLength(1);
    expect(source).toContain('this.#runModels.get(conversationId) ?? resolveModel(await livePair(conversationId))');
  });
});
