import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ON_DEMAND_TOOLS } from '../../agent/capability-router';
import { kindOf, toolsForRun } from '../../agent/tools';
import { productTools } from '../product-tools';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const offered = (worker: boolean) => [...toolsForRun({ pointAt: true, vision: true, agentTools: productTools({ worker, server: true, apps: true }) }), ...ON_DEMAND_TOOLS].map(t => t.name);

describe('the tools a run is offered', () => {
  it('includes every tool that is defined: nothing is built and then left unconnected', () => {
    const defined: string[] = [];
    for (const dir of ['agent', 'xroga', 'extension'])
      for (const file of readdirSync(new URL(`../../${dir}`, import.meta.url)).filter(f => f.endsWith('.ts')))
        for (const m of read(`${dir}/${file}`).matchAll(/export const [A-Z_]+_TOOL\b[^=]*=\s*\{[\s\S]{0,400}?name:\s*'([a-z_]+)'/g)) defined.push(m[1]!);
    expect(defined.length).toBeGreaterThan(50);
    // Left out on purpose: painted editors are drawn on with the mouse, never by script (commit 4bc9a8971).
    expect(defined.filter(name => !offered(false).includes(name))).toEqual(['run_script_console']);
  });

  it('has something that runs each of them', () => {
    const code = read('agent/loop.ts') + read('extension/run-manager.ts') + read('agent/tools.ts') + read('browser-control/protocol/catalogue.ts') + read('xroga/plugins.ts');
    expect(offered(false).filter(name => !code.includes(`'${name}'`))).toEqual([]);
    for (const name of offered(false)) expect(kindOf(name, {})).toBeTruthy();
  });

  it('gives a parallel worker everything the main agent has, helpers of its own included', () => {
    const worker = offered(true);
    expect(offered(false).filter(name => !worker.includes(name))).toEqual([]);
  });

  it('has every tool the skills and the prompt tell the agent to use', () => {
    const names = new Set([...offered(false), ...offered(true), 'load_tools']);
    // The prompt names the console only when a run has it; the skills must not name it at all.
    expect(read('agent/skill-catalog.ts') + read('agent/skills.ts')).not.toContain('run_script_console');
    const guidance = read('agent/skill-catalog.ts') + read('agent/skills.ts') + read('agent/prompt.ts');
    for (const name of ['start_parallel_tasks', 'site_scan', 'python_repl', 'menu_path', 'record_demo']) if (guidance.includes(name)) expect(names.has(name)).toBe(true);
  });
});
