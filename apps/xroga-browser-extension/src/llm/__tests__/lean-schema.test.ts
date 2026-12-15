import { describe, expect, it } from 'vitest';
import { TOOL_SPECS, argsJsonSchema } from '@src/browser-control/protocol/catalogue';
import { leanSchema } from '../lean-schema';

describe('lean tool schemas', () => {
  it('drops the validator-only noise and collapses the repeated postcondition, but keeps every field name and the rest of the schema', () => {
    const click = TOOL_SPECS.find(s => s.name === 'click')!;
    const full = JSON.stringify(argsJsonSchema(click));
    const lean = leanSchema(argsJsonSchema(click)) as { properties: Record<string, { type?: string; description?: string; properties?: unknown }> };
    const text = JSON.stringify(lean);
    expect(text).not.toContain('9007199254740991');
    expect(text).not.toContain('$schema');
    expect(text.length).toBeLessThan(full.length * 0.7);
    expect(lean.properties.expect!.properties).toBeUndefined();
    for (const key of ['url', 'text', 'textGone', 'value', 'checked', 'gone', 'attribute', 'enabled', 'exists', 'count', 'equals', 'atLeast', 'atMost', 'delta']) expect(lean.properties.expect!.description).toContain(key);
    expect(lean.properties.target).toBeDefined();
  });
  it('shrinks the whole catalogue by at least a quarter', () => {
    const full = TOOL_SPECS.map(s => JSON.stringify(argsJsonSchema(s)).length).reduce((a, b) => a + b, 0);
    const lean = TOOL_SPECS.map(s => JSON.stringify(leanSchema(argsJsonSchema(s))).length).reduce((a, b) => a + b, 0);
    console.log('catalogue schema bytes', full, '->', lean);
    expect(lean).toBeLessThan(full * 0.75);
  });
  it('does not touch a user field that is called expect outside a properties list', () => {
    expect(leanSchema({ type: 'object', required: ['expect'], properties: { name: { type: 'string' } } })).toEqual({ type: 'object', required: ['expect'], properties: { name: { type: 'string' } } });
  });
});
