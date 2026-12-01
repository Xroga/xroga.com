// `export_workflow`: turns a task the person showed once (record_demo) or a routine that worked (macro) into a guide, a Playwright test, a Chrome DevTools Recorder file or an Agent Skill.
// It reads what is kept on this device for the current site and returns the text of each format with a suggested file name; saving a file is save_file (which asks), and a skill
// is kept with save_skill. Nothing leaves the device.
import type { SavedDemo } from './demo-tool';
import type { SavedMacro } from './macro-tool';
import { EXPORT_FILES, demoActions, macroActions, variablesOf, type ExportFormat, type WfAction } from './workflow-export';

export const EXPORT_WORKFLOW_TOOL = {
  name: 'export_workflow',
  source: 'agent' as const,
  group: 'acting' as const,
  description:
    'Turn a task the person showed you (record_demo) or a routine you saved (macro) for this site into something to keep or share: formats sop (a step-by-step guide in Markdown), playwright (a test script with role and name locators and the inputs as environment variables), devtools (a Chrome DevTools Recorder file the person can import) and skill (an Agent Skill, SKILL.md, for save_skill or any agent). Give the name of the demonstration or routine; with no name the newest of this site is used; action list shows what is kept. Returns the text of each format with a suggested file name: put a file in Downloads with save_file. goal and success describe the task for the guide and the skill. Values typed in a demonstration are examples; an input-like value becomes a named variable; secrets were never recorded.',
  parameters: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['export', 'list'] },
      name: { type: 'string', maxLength: 80 },
      source: { type: 'string', enum: ['demo', 'macro'] },
      formats: { type: 'array', items: { type: 'string', enum: ['sop', 'playwright', 'devtools', 'skill'] } },
      title: { type: 'string', maxLength: 120 },
      goal: { type: 'string', maxLength: 500 },
      success: { type: 'string', maxLength: 300 },
    },
    additionalProperties: false,
  },
};

export interface WorkflowSources {
  origin: string;
  demos(origin: string): Promise<SavedDemo[]>;
  macros(origin: string): Promise<SavedMacro[]>;
}

export async function runExportWorkflow(args: Record<string, unknown>, src: WorkflowSources): Promise<{ text: string; isError: boolean }> {
  const fail = (text: string) => ({ text: `error: ${text}`, isError: true });
  if (!src.origin) return fail('open the site first: demonstrations and routines are kept per site');
  const [demos, macros] = await Promise.all([src.demos(src.origin).catch(() => []), src.macros(src.origin).catch(() => [])]);
  if (args.action === 'list') {
    if (!demos.length && !macros.length) return { text: `Nothing is kept for ${src.origin}. Record a demonstration (record_demo) or save a routine (macro) first.`, isError: false };
    return {
      text: [
        `Kept for ${src.origin}:`,
        ...demos.map(d => `- demonstration "${d.name}": ${d.steps.length} steps`),
        ...macros.map(m => `- routine "${m.name}": ${m.steps.length} steps${m.vars.length ? `, values: ${m.vars.join(', ')}` : ''}`),
      ].join('\n'),
      isError: false,
    };
  }
  const name = typeof args.name === 'string' ? args.name.trim().toLowerCase() : '';
  const wantDemo = args.source !== 'macro';
  const wantMacro = args.source !== 'demo';
  const demo = wantDemo ? (name ? demos.find(d => d.name.toLowerCase() === name) : demos[0]) : undefined;
  const macro = wantMacro && !demo ? (name ? macros.find(m => m.name.toLowerCase() === name) : macros[0]) : undefined;
  if (!demo && !macro) return fail(name ? `nothing named "${name}" is kept for ${src.origin}. action list shows what is kept.` : `nothing is kept for ${src.origin}. Record a demonstration or save a routine first.`);
  const title = (typeof args.title === 'string' && args.title.trim()) || demo?.name || macro?.name || 'Recorded task';
  const actions: WfAction[] = demo ? demoActions(demo.steps, demo.steps.find(s => s.url)?.url ?? src.origin) : macroActions(macro!.steps);
  if (!actions.length) return fail('that has no steps to export');
  const meta = { title, ...(typeof args.goal === 'string' && args.goal.trim() ? { goal: args.goal.trim() } : {}), ...(typeof args.success === 'string' && args.success.trim() ? { success: args.success.trim() } : {}), site: src.origin };
  const formats = (Array.isArray(args.formats) && args.formats.length ? args.formats : ['sop']).filter((f): f is ExportFormat => typeof f === 'string' && f in EXPORT_FILES);
  const vars = variablesOf(actions);
  const parts = formats.map(f => {
    const spec = EXPORT_FILES[f];
    return `=== ${spec.file(title)} (${f}) ===\n${spec.make(meta, actions)}`;
  });
  return {
    text: [
      `Exported "${title}" from ${demo ? 'the demonstration' : 'the routine'} kept for ${src.origin}: ${actions.length} steps${vars.length ? `, inputs: ${vars.map(v => v.name).join(', ')}` : ''}.`,
      ...parts,
      'To keep a file, call save_file with the text and the suggested file name (it asks first); to keep the skill for later runs, call save_skill with the SKILL.md text.',
    ].join('\n\n'),
    isError: false,
  };
}
