import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

// The streak counter lives inside the loop; this pins its rules in the source so a later edit cannot quietly drop one.
const source = readFileSync(new URL('../loop.ts', import.meta.url), 'utf8');

describe('lone pointer steps on a canvas', () => {
  it('counts a turn once, never the steps inside a batch, and refuses every fourth lone step', () => {
    expect(source).toContain("const innerStep = call.toolCallId.includes('#');");
    expect(source).toContain('this.#turnCanvas >= 2');
    expect(source).toContain('this.#singleCanvas >= 4 && this.#singleCanvas % 4 === 0');
    expect(source).toContain("this.#turnCanvas = calls.filter(c => c.toolName === 'canvas' || c.toolName === 'batch').length;");
  });
});
