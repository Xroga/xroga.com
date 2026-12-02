import { describe, expect, it } from 'vitest';
import { SERVER_TOOL_LIMIT, fitTools } from '../fit-tools';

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
