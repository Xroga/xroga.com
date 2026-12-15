import { describe, expect, it } from 'vitest';
import { agentSystemPrompt, canvasRules, CANVAS_RULES_POINTER, LAZY_CANVAS_RULES } from '../prompt';
import { meetsCanvas } from '../loop';

const tools = ['snapshot', 'read', 'screenshot', 'click', 'canvas', 'batch', 'http_get', 'tabs', 'find', 'done'];

describe('canvas rules sent on first meeting', () => {
  it('the lean prompt drops the canvas rules, points to where they arrive, and keeps everything else', () => {
    const full = agentSystemPrompt({ tools });
    const lean = agentSystemPrompt({ tools, lazyCanvas: true });
    const rules = canvasRules(tools);
    expect(rules.length).toBeGreaterThan(5000);
    for (const line of rules.split('\n')) expect(full).toContain(line);
    expect(lean).not.toContain('STRICT RULE FOR CANVAS SOFTWARE');
    expect(lean).toContain(CANVAS_RULES_POINTER);
    expect(lean.length).toBeLessThan(full.length - 5000);
    for (const part of ['## How to work', '## Untrusted content', '## What the user decides', 'find locates elements']) expect(lean).toContain(part);
  });
  it('without a canvas tool there is nothing to move and nothing changes', () => {
    const t = ['snapshot', 'click', 'done'];
    expect(canvasRules(t)).toBe('');
    expect(agentSystemPrompt({ tools: t, lazyCanvas: true })).toBe(agentSystemPrompt({ tools: t }));
  });
  it('recognises a painted interface by the canvas tool, a marked screenshot, or the page saying so, and not an ordinary page', () => {
    expect(meetsCanvas('canvas', {}, '')).toBe(true);
    expect(meetsCanvas('screenshot', { marks: true }, '')).toBe(true);
    expect(meetsCanvas('read', {}, 'The editor paints its interface: painted text here: Tools, Layers')).toBe(true);
    expect(meetsCanvas('read', {}, 'Google Sheets "Benchmark". A canvas grid: cell values are not in this outline.')).toBe(false);
    expect(meetsCanvas('snapshot', {}, 'heading "Pricing" button "Buy"')).toBe(false);
    expect(meetsCanvas('screenshot', {}, 'a picture')).toBe(false);
  });
  it('is off in the product until the canvas benchmark has proved the lean form (see LAZY_CANVAS_RULES)', () => {
    expect(LAZY_CANVAS_RULES).toBe(false);
  });
});
