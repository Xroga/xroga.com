import { describe, expect, it } from 'vitest';
import { EXPORT_FILES, demoActions, macroActions, toDevtoolsRecorder, toPlaywright, toSkill, toSop, variablesOf } from '../workflow-export';
import { runExportWorkflow } from '../export-workflow-tool';
import { parseSkillMd } from '../skill-md';

const demo = [
  { step: 'set', role: 'textbox', name: 'Email address', value: 'ana@x.test', url: 'https://app.test/new' },
  { step: 'set', role: 'textbox', name: 'Notes', value: "it's fine", url: 'https://app.test/new' },
  { step: 'upload', role: 'button', name: 'Attachment', value: 'cv.pdf', url: 'https://app.test/new' },
  { step: 'click', role: 'button', name: 'Save', row: 'Ana row', url: 'https://app.test/new' },
  { step: 'dblclick', role: 'link', name: 'Open', url: 'https://app.test/items/7' },
  { step: 'rightclick', role: 'link', name: 'Menu', url: 'https://app.test/items/7#top' },
  { step: 'press', role: 'textbox', name: 'Search', value: 'Control+K', url: 'https://app.test/items/7' },
];
const meta = { title: 'Create a contact', goal: 'Add a contact', success: 'it shows in the list', site: 'https://app.test' };

describe('actions from a demonstration', () => {
  const actions = demoActions(demo, 'https://app.test/new');
  it('starts at the address and goes to a new page only when the path changes', () => {
    expect(actions.filter(a => a.k === 'goto').map(a => (a as { url: string }).url)).toEqual(['https://app.test/new', 'https://app.test/items/7']);
  });
  it('makes an input-like value a variable and keeps a plain word as it is', () => {
    const fills = actions.filter(a => a.k === 'fill') as Array<{ variable?: string; value: string }>;
    expect(fills[0]!.variable).toBe('email_address');
    // free text typed in a box is an input too (less certain), while a fixed word such as yes is part of the routine
    expect(fills[1]!.variable).toBe('notes');
    const fixed = demoActions([{ step: 'set', role: 'combobox', name: 'Confirm', value: 'yes' }]);
    expect((fixed[0] as { variable?: string }).variable).toBeUndefined();
    expect(variablesOf(actions).map(v => v.name)).toEqual(expect.arrayContaining(['email_address', 'attachment_file']));
  });
});

describe('formats', () => {
  const actions = demoActions(demo, 'https://app.test/new');
  it('guide lists inputs and numbered steps', () => {
    const sop = toSop(meta, actions);
    expect(sop).toContain('# Create a contact');
    expect(sop).toContain('**Goal:** Add a contact');
    expect(sop).toContain('## Inputs');
    expect(sop).toMatch(/\n1\. Open https:\/\/app\.test\/new\n/);
    expect(sop).toContain('Double-click link "Open"');
  });
  it('playwright uses semantic locators, the environment for inputs, and escapes quotes', () => {
    const pw = toPlaywright(meta, actions);
    expect(pw).toContain("import { test, expect } from '@playwright/test';");
    expect(pw).toContain("await page.getByRole('textbox', { name: 'Email address' }).fill(process.env.EMAIL_ADDRESS ?? 'ana@x.test');");
    const q = toPlaywright(meta, [{ k: 'fill', role: 'textbox', name: "O'Neil", value: "it's fine" }]);
    expect(q).toContain("getByRole('textbox', { name: 'O\\'Neil' }).fill('it\\'s fine')");
    expect(pw).toContain("setInputFiles((process.env.ATTACHMENT_FILE ?? '')");
    expect(pw).toContain('.dblclick();');
    expect(pw).toContain("click({ button: 'right' })");
    expect(pw).toContain("press('Control+K')");
    expect(pw).toContain('in the row "Ana row"');
  });
  it('devtools recorder is valid JSON with navigate, change and key events', () => {
    const j = JSON.parse(toDevtoolsRecorder(meta, actions)) as { title: string; steps: Array<{ type: string; value?: string; selectors?: string[][] }> };
    expect(j.title).toBe('Create a contact');
    const types = j.steps.map(s => s.type);
    expect(types).toEqual(expect.arrayContaining(['setViewport', 'navigate', 'change', 'click', 'doubleClick', 'keyDown', 'keyUp']));
    expect(j.steps.find(s => s.type === 'change')!.value).toBe('{{EMAIL_ADDRESS}}');
    expect(j.steps.find(s => s.type === 'click')!.selectors![0]![0]).toMatch(/^aria\/.+\[role="/);
  });
  it('skill is a valid SKILL.md', () => {
    const md = toSkill(meta, actions);
    const parsed = parseSkillMd(md, { lenient: true });
    expect(parsed.ok).toBe(true);
    expect(md).toContain('Verify: it shows in the list');
    expect(md).toContain('Approvals:');
  });
  it('every format has a file name', () => {
    for (const f of Object.keys(EXPORT_FILES) as Array<keyof typeof EXPORT_FILES>) expect(EXPORT_FILES[f].file('Create a contact').length).toBeGreaterThan(3);
  });
});

describe('actions from a saved routine', () => {
  it('turns the tools that have a counterpart into actions and the rest into notes', () => {
    const a = macroActions([
      { tool: 'navigate', args: { url: 'https://app.test/x' } },
      { tool: 'fill_form', args: { fields: [{ target: { role: 'textbox', name: 'Email' }, value: '${email}' }] } },
      { foreach: ['a', 'b'], tool: 'click', args: { target: { role: 'button', name: '${item}' } } },
      { tool: 'screenshot', args: {} },
      { http_get: 'https://api.test/s?q=1' },
    ]);
    expect(a.map(x => x.k)).toEqual(['goto', 'fill', 'note', 'click', 'note', 'note']);
    expect(variablesOf(a).map(v => v.name)).toEqual(['email']);
  });
});

describe('export_workflow tool', () => {
  const src = (demos: unknown[] = [], macros: unknown[] = []) => ({ origin: 'https://app.test', demos: async () => demos as never, macros: async () => macros as never });
  it('lists and exports what is kept for the site', async () => {
    const kept = [{ origin: 'https://app.test', name: 'Create a contact', savedAt: 1, steps: demo }];
    expect((await runExportWorkflow({ action: 'list' }, src(kept))).text).toContain('demonstration "Create a contact": 7 steps');
    const r = await runExportWorkflow({ name: 'create a contact', formats: ['playwright', 'skill'] }, src(kept));
    expect(r.isError).toBe(false);
    expect(r.text).toContain('create-a-contact'.replace(/-/g, '_') + '.spec.ts (playwright)');
    expect(r.text).toContain('=== SKILL.md (skill) ===');
  });
  it('says plainly when nothing is kept or no site is open', async () => {
    expect((await runExportWorkflow({}, src())).isError).toBe(true);
    expect((await runExportWorkflow({}, { ...src(), origin: '' })).text).toContain('open the site first');
    expect((await runExportWorkflow({ name: 'nope' }, src([{ origin: 'x', name: 'a', savedAt: 1, steps: demo }]))).text).toContain('nothing named "nope"');
  });
});
