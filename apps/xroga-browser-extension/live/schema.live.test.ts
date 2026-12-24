import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { toolsForRun } from '@src/agent/tools';
it('schema', () => {
  const full = toolsForRun({ pointAt: true, vision: true, localScreenshots: true, agentTools: [] });
  const t = full.find(x => x.name === 'read')!;
  const p = (t.parameters as { properties: Record<string, unknown> }).properties;
  writeFileSync('live/results/schema.txt', `${t.description}\n${JSON.stringify(p.format)}\n${JSON.stringify(p.match)}\n${JSON.stringify(p.maxChars)}`);
});
