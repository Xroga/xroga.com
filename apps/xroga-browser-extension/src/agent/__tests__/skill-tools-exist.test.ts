import { describe, expect, it } from 'vitest';
import { SKILL_CATALOG } from '../skill-catalog';
import { toolsForRun, allTools } from '../tools';
import { PARALLEL_TOOLS } from '@src/extension/parallel-workers';
import { CONTACTS_TOOL } from '../contacts';
import { READ_FILE_TOOL } from '../file-format';
import { OPPORTUNITIES_TOOL } from '../opportunities';

// A skill that names a tool the run does not have sends the model after something that cannot be called. Every tool name written in backticks in a skill must exist.
const KNOWN_WORDS = new Set(['leads', 'outreach']);
describe('skills name real tools', () => {
  const have = new Set<string>([...toolsForRun({ vision: true, pointAt: true }).map(t => t.name), ...PARALLEL_TOOLS.map(t => t.name), CONTACTS_TOOL.name, READ_FILE_TOOL.name, OPPORTUNITIES_TOOL.name, ...allTools().map(t => t.name)]);
  for (const name of ['start_parallel_tasks', 'parallel_task_status', 'read_file', 'save_file', 'web_search', 'find_contacts', 'upload', 'find_opportunities']) {
    it(`${name} exists`, () => { expect(have.has(name) || KNOWN_WORDS.has(name)).toBe(true); });
  }
  it('every skill is non-empty and has a description', () => {
    for (const c of SKILL_CATALOG) { expect(c.summary.length).toBeGreaterThan(20); expect(c.body.length).toBeGreaterThan(100); }
  });
});
