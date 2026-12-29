import { describe, expect, it } from 'vitest';
import { SERVER_TOOL_LIMIT, fitTools, protectedFor } from '../fit-tools';

const named = (names: string[]) => names.map(name => ({ type: 'function', function: { name } }));
const filler = (n: number) => Array.from({ length: n }, (_, i) => `layer_tool_${i}`);

describe('fitTools', () => {
  it('leaves a list that fits untouched, in order', () => {
    const tools = named(['click', 'compose_video', 'batch']);
    expect(fitTools(tools)).toEqual(tools);
  });

  it('over the limit it drops the least-needed tools, never the image maker or file tools that sit late in the list', () => {
    const tools = named([...filler(40), 'batch', 'plan', 'record_demo', 'export_workflow', 'known_sites', 'compose_video', 'make_document', 'save_file', 'python_repl', 'lighthouse', ...filler(30).map(n => 'x' + n)]);
    const fitted = fitTools(tools).map(t => t.function.name);
    expect(fitted.length).toBeLessThanOrEqual(SERVER_TOOL_LIMIT);
    for (const keep of ['batch', 'plan', 'compose_video', 'make_document', 'save_file']) expect(fitted).toContain(keep);
    expect(fitted).not.toContain('record_demo');
  });

  it('never exceeds the limit, even when nothing on the drop list is present', () => {
    expect(fitTools(named(filler(90)), 64)).toHaveLength(64);
    expect(fitTools(named(filler(90)), 32).map(t => t.function.name)[0]).toBe('layer_tool_0');
  });
});

describe('a trim protects what the request is about', () => {
  it('keeps a tool the request fits even when it is first in the drop order', () => {
    const tools = Array.from({ length: 70 }, (_, i) => ({ name: `t${i}`, description: 'x' }));
    tools.push({ name: 'ocr', description: 'read the text inside a picture or screenshot (optical character recognition)' });
    const kept = fitTools(tools, 64, protectedFor('read the text inside this picture', tools));
    expect(kept.map(t => t.name)).toContain('ocr');
    expect(kept.length).toBe(64);
  });
});

describe('connected apps survive the trim', () => {
  it('keeps every plugin tool however long the list is, so a write can always be searched for', () => {
    const plugin = ['plugin_search', 'plugin_read', 'plugin_action_search', 'plugin_act', 'plugin_chain', 'plugin_connect'];
    const tools = [...plugin, ...Array.from({ length: 80 }, (_, i) => `tool_${i}`)].map(name => ({ name }));
    const kept = fitTools(tools).map(t => t.name);
    expect(kept.length).toBe(SERVER_TOOL_LIMIT);
    for (const name of plugin) expect(kept).toContain(name);
  });
});
