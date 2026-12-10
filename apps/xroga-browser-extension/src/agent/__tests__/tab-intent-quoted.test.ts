import { describe, expect, it } from 'vitest';
import { namedTabCandidates, withoutQuoted } from '../tab-intent';

describe('quoted text is content, not a name', () => {
  it('does not take a label in quotes for the name of an open tab', () => {
    const task = 'Open https://excalidraw.com in this tab and draw a rectangle labelled "Q4 plan" with an arrow to a second one labelled "Launch".';
    expect(namedTabCandidates(task)).not.toContain('launch');
  });
  it('removes straight and curly quoted spans, nothing else', () => {
    expect(withoutQuoted('say "Launch" now and “Q4” please, it\'s fine')).toBe('say   now and   please, it\'s fine');
  });
});
