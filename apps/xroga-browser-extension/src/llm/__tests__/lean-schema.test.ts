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
  it('says an element target once, keeping every field and its type', () => {
    const scroll = TOOL_SPECS.find(s => s.name === 'scroll')!;
    const lean = leanSchema(argsJsonSchema(scroll)) as { properties: { target: { type: string; properties: Record<string, { type: string }>; description: string; anyOf?: unknown } } };
    const target = lean.properties.target;
    expect(target.anyOf).toBeUndefined();
    expect(Object.keys(target.properties)).toEqual(['ref', 'role', 'name', 'nth', 'within', 'selector', 'x', 'y']);
    expect(target.properties.nth!.type).toBe('integer');
    expect(target.description).toContain('{ref} or {role, name, nth, within}');
    expect(JSON.stringify(target).length).toBeLessThan(600);
  });
  it('leaves any other choice as it is', () => {
    const other = { anyOf: [{ type: 'object', properties: { ref: { type: 'string' } } }, { type: 'object', properties: { url: { type: 'string' } } }] };
    expect(leanSchema(other)).toEqual(other);
  });
  it('does not touch a user field that is called expect outside a properties list', () => {
    expect(leanSchema({ type: 'object', required: ['expect'], properties: { name: { type: 'string' } } })).toEqual({ type: 'object', required: ['expect'], properties: { name: { type: 'string' } } });
  });
});
