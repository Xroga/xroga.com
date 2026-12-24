import { describe, expect, it } from 'vitest';
import { ON_DEMAND_TOOLS } from '../capability-router';
import { CORE_TOOLS, LOAD_TOOLS, startingTools } from '../tool-selection';
import { toolsForRun, type AgentTool } from '../tools';

const full = toolsForRun({ vision: true, pointAt: true });

describe('startingTools', () => {
  it('starts every request with the core and lists the rest for loading', () => {
    const { tools, full: all } = startingTools(full, 'Add the first laptop to the cart');
    const names = tools.map(t => t.name);
    expect(all).toBe(full);
    expect(names).toContain('click');
    expect(names).not.toContain('emulate');
    const load = tools.find(t => t.name === LOAD_TOOLS)!;
    for (const tool of full) if (!names.includes(tool.name)) expect(load.description).toContain(`${tool.name}:`);
    expect(JSON.stringify(tools).length).toBeLessThan(JSON.stringify(full).length * 0.8);
  });

  it('offers workers from the first reply whatever the request says, so the model can split work itself', async () => {
    const { PARALLEL_TOOLS } = await import('@src/extension/parallel-workers');
    const parent = [...full, ...PARALLEL_TOOLS];
    // A several-service request that names no workers, tools or parallel work.
    const names = startingTools(parent, 'My agency sells web development, digital marketing and custom software. Find me fresh clients for each.').tools.map(t => t.name);
    expect(names).toContain('start_parallel_tasks');
    expect(names).toContain('parallel_task_status');
    // A worker's own list has no spawn tool, and the core does not add one.
    expect(startingTools(full, 'Find clients').tools.map(t => t.name)).not.toContain('start_parallel_tasks');
  });

  it('preloads a tool the request itself describes', () => {
    const names = startingTools(full, 'Check the cookies and tracking requests this page makes').tools.map(t => t.name);
    expect(names).toContain('diagnostics');
  });

  it('wires in what a skill names and the file tools for an attached file', () => {
    const names = startingTools([...full, ...ON_DEMAND_TOOLS], 'Do this', { guidance: 'Use `emulate` first, then audit_page. Make a table and a plan.', files: true }).tools.map(t => t.name);
    expect(names).toEqual(expect.arrayContaining(['emulate', 'audit_page', 'ocr']));
    expect(names).not.toContain('table');
  });

  it('leaves a list that is all core alone', () => {
    const core = full.filter(t => CORE_TOOLS.has(t.name)) as AgentTool[];
    expect(startingTools(core, 'anything')).toEqual({ tools: core });
  });
});
