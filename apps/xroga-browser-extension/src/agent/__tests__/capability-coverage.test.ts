// No orphans: every capability the layer or the agent code defines is either offered to the model, reachable on demand, or named here as internal with its reason. A new tool that
// nobody wired fails this test, so "built but never offered" (the diagnostics miss) cannot happen silently again.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TOOL_SPECS } from '@src/browser-control';
import { allTools } from '../tools';
import { ON_DEMAND_TOOLS, onDemandFor } from '../capability-router';

const modules = import.meta.glob('../*.ts', { eager: true }) as Record<string, Record<string, unknown>>;
const agentToolConsts: Array<{ exportName: string; name: string }> = [];
for (const mod of Object.values(modules)) {
  for (const [exportName, value] of Object.entries(mod)) {
    const v = value as { name?: unknown; source?: unknown; description?: unknown; parameters?: unknown } | null;
    if (/_TOOL$/.test(exportName) && v && typeof v.name === 'string' && v.source === 'agent' && typeof v.description === 'string' && v.parameters) agentToolConsts.push({ exportName, name: v.name });
  }
}

/** Layer tools the model does not get directly, and why. */
const INTERNAL_LAYER: Record<string, string> = {
  demo: 'offered through the agent tool record_demo, which wraps it with the saved-demo store',
  eval: 'arbitrary page script: off by policy (the layer itself never runs model-written script)',
  devtools: 'raw protocol access: off by policy',
};

/** Agent tools defined but deliberately not offered, and why. */
const INTERNAL_AGENT: Record<string, string> = {
  SCRIPT_CONSOLE_TOOL: 'removed on purpose: mouse-first canvas work, no script route on painted editors (commit 4bc9a8971)',
  ENABLE_ACTIONS_TOOL: 'only exists while the read-only gate is on (GATE_ACTION_TOOLS is false)',
};

describe('capability coverage', () => {
  it('every available layer tool reaches the model or is named internal', () => {
    const offered = new Set(allTools().map(t => t.name));
    const orphans = TOOL_SPECS.filter(s => s.available && !offered.has(s.name) && !INTERNAL_LAYER[s.name]).map(s => s.name);
    expect(orphans).toEqual([]);
  });
  it('every agent tool is wired into the run, reachable on demand, or named internal', () => {
    const runManager = readFileSync(join(__dirname, '../../extension/run-manager.ts'), 'utf8');
    const onDemand = new Set(ON_DEMAND_TOOLS.map(t => t.name));
    const builtIn = new Set(allTools().map(t => t.name));
    const orphans = agentToolConsts
      .filter(t => !runManager.includes(t.exportName) && !onDemand.has(t.name) && !builtIn.has(t.name) && !INTERNAL_AGENT[t.exportName])
      .map(t => t.exportName);
    expect(orphans).toEqual([]);
  });
  it('a request about the text in a picture brings the picture tools into the run', () => {
    const names = onDemandFor('read the text in this image and tell me what the chart says', allTools()).map(t => t.name);
    expect(names).toContain('ocr');
  });
  it('a request that does not touch pictures brings none', () => {
    expect(onDemandFor('close the shipping popup and tell me the first price', allTools())).toEqual([]);
  });
});
