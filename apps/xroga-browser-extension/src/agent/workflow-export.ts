// Export a task the person showed once (record_demo) or a routine that worked (macro) as the formats people and other tools use: a step-by-step guide (SOP), a Playwright test, a
// Chrome DevTools Recorder file, and an Agent Skill (SKILL.md, for save_skill or any agent). The shapes follow browser-agent-recorder (MIT): its Markdown SOP, its Playwright
// output with semantic locators and runtime variables from the environment, its DevTools Recorder mapping (aria selectors, change, key events) and its skill pack with a goal and
// success criteria; the code is written here for role and name targets. Values typed in a demonstration are examples: where the value looks like an input of the task it becomes
// a named variable (an environment variable in a Playwright test, {{NAME}} in a DevTools file, ${name} in a skill), and a secret is never written (it was never recorded).
import { findVariables, type VariableHint } from './variable-hints';

export type WfAction =
  | { k: 'goto'; url: string }
  | { k: 'click' | 'dblclick' | 'rightclick'; role: string; name: string; row?: string }
  | { k: 'fill'; role: string; name: string; value: string; variable?: string; row?: string }
  | { k: 'press'; key: string; role?: string; name?: string }
  | { k: 'upload'; role: string; name: string; files: string; variable?: string }
  | { k: 'wait'; ms: number }
  | { k: 'note'; text: string };

interface DemoStep { step: string; role: string; name: string; value?: string; row?: string; url?: string }

const slug = (s: string, n = 24) => s.toLowerCase().replace(/e[-_ ]mail/g, 'email').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, n) || 'value';

/** The actions of a demonstration, with a goto where the page address changes, and example values turned into variables where they look like inputs. */
export function demoActions(steps: readonly DemoStep[], startUrl?: string): WfAction[] {
  const hints = new Map<number, VariableHint>();
  const used = new Set<string>();
  for (const h of findVariables(steps)) {
    let name = slug(h.name);
    while (used.has(name)) name += '_2';
    used.add(name);
    hints.set(h.step, { ...h, name });
  }
  const out: WfAction[] = [];
  let at = '';
  if (startUrl) { out.push({ k: 'goto', url: startUrl }); at = startUrl; }
  steps.forEach((s, i) => {
    if (s.url && s.url !== at) {
      // only a real change of page (a different path or host), not a hash or a query that the page changes itself
      const same = (() => { try { const a = new URL(at), b = new URL(s.url!); return a.origin === b.origin && a.pathname === b.pathname; } catch { return false; } })();
      if (!same) out.push({ k: 'goto', url: s.url });
      at = s.url;
    }
    if (s.step === 'set') out.push({ k: 'fill', role: s.role, name: s.name, value: s.value ?? '', ...(hints.get(i) ? { variable: hints.get(i)!.name } : {}), ...(s.row ? { row: s.row } : {}) });
    else if (s.step === 'press') out.push({ k: 'press', key: s.value ?? 'Enter', role: s.role, name: s.name });
    else if (s.step === 'upload') out.push({ k: 'upload', role: s.role, name: s.name, files: s.value ?? '', variable: `${slug(s.name)}_file` });
    else if (s.step === 'dblclick' || s.step === 'rightclick') out.push({ k: s.step, role: s.role, name: s.name, ...(s.row ? { row: s.row } : {}) });
    else out.push({ k: 'click', role: s.role, name: s.name, ...(s.row ? { row: s.row } : {}) });
  });
  return out;
}

const PLACEHOLDER = /\$\{([A-Za-z][A-Za-z0-9_]{0,40})\}/g;
const textOf = (v: unknown) => (typeof v === 'string' ? v : '');

/** The actions of a saved routine (the batch steps of macro): the tools that have a counterpart in an exported test; the others become notes. */
export function macroActions(steps: readonly unknown[]): WfAction[] {
  const out: WfAction[] = [];
  const varOf = (v: string): { value: string; variable?: string } => {
    const m = /^\$\{([A-Za-z][A-Za-z0-9_]{0,40})\}$/.exec(v);
    return m ? { value: v, variable: m[1] } : { value: v };
  };
  const target = (a: Record<string, unknown>) => {
    const t = (a.target ?? {}) as Record<string, unknown>;
    return { role: textOf(t.role) || 'generic', name: textOf(t.name) || textOf(t.text) || textOf(a.name) };
  };
  for (const raw of steps) {
    const st = raw as Record<string, unknown>;
    const tool = textOf(st.tool);
    const a = (st.args ?? {}) as Record<string, unknown>;
    if (typeof st.http_get === 'string') { out.push({ k: 'note', text: `GET ${st.http_get} (a public read made without a page)` }); continue; }
    if (Array.isArray(st.foreach)) out.push({ k: 'note', text: 'The next step is repeated for each item of a list' });
    if (tool === 'navigate') { if (typeof a.url === 'string') out.push({ k: 'goto', url: a.url }); }
    else if (tool === 'click') out.push({ k: a.double === true ? 'dblclick' : a.button === 'right' ? 'rightclick' : 'click', ...target(a) });
    else if (tool === 'set' || tool === 'type') out.push({ k: 'fill', ...target(a), ...varOf(textOf(a.value ?? a.text)) });
    else if (tool === 'fill_form' && Array.isArray(a.fields)) for (const f of a.fields as Array<Record<string, unknown>>) out.push({ k: 'fill', ...target(f), ...varOf(textOf(f.value)) });
    else if (tool === 'press') out.push({ k: 'press', key: textOf(a.key) || 'Enter', ...(a.target ? target(a) : {}) });
    else if (tool === 'wait') out.push({ k: 'wait', ms: Number(a.ms ?? a.timeoutMs ?? 1000) || 1000 });
    else if (tool) out.push({ k: 'note', text: `${tool} ${JSON.stringify(a).slice(0, 160)}` });
  }
  return out;
}

export function variablesOf(actions: readonly WfAction[]): Array<{ name: string; example: string }> {
  const seen = new Map<string, string>();
  for (const a of actions) {
    if (a.k === 'fill') {
      if (a.variable && !seen.has(a.variable)) seen.set(a.variable, a.value.startsWith('${') ? '' : a.value);
      for (const m of a.value.matchAll(PLACEHOLDER)) if (!seen.has(m[1]!)) seen.set(m[1]!, '');
    }
    if (a.k === 'upload' && a.variable && !seen.has(a.variable)) seen.set(a.variable, a.files);
  }
  return [...seen.entries()].map(([name, example]) => ({ name, example }));
}

export interface WfMeta {
  title: string;
  goal?: string;
  success?: string;
  site?: string;
}

const where = (a: { role?: string; name?: string }) => (a.name ? `${a.role ?? 'element'} "${a.name}"` : a.role ?? 'the page');
const valueText = (a: Extract<WfAction, { k: 'fill' }>) => (a.variable ? `{${a.variable}} (example: ${JSON.stringify(a.value)})` : JSON.stringify(a.value));

export function describeAction(a: WfAction): string {
  switch (a.k) {
    case 'goto': return `Open ${a.url}`;
    case 'click': return `Click ${where(a)}${a.row ? ` in the row "${a.row}"` : ''}`;
    case 'dblclick': return `Double-click ${where(a)}${a.row ? ` in the row "${a.row}"` : ''}`;
    case 'rightclick': return `Right-click ${where(a)}${a.row ? ` in the row "${a.row}"` : ''}`;
    case 'fill': return `Enter ${valueText(a)} in ${where(a)}${a.row ? ` (row "${a.row}")` : ''}`;
    case 'press': return `Press ${a.key}${a.name ? ` in ${where(a)}` : ''}`;
    case 'upload': return `Choose the file {${a.variable}} (example: ${JSON.stringify(a.files)}) in ${where(a)}`;
    case 'wait': return `Wait ${a.ms / 1000} seconds`;
    case 'note': return a.text;
  }
}

export function toSop(meta: WfMeta, actions: readonly WfAction[]): string {
  const vars = variablesOf(actions);
  return [
    `# ${meta.title}`,
    ...(meta.goal ? ['', `**Goal:** ${meta.goal}`] : []),
    ...(meta.success ? [`**Done when:** ${meta.success}`] : []),
    ...(meta.site ? [`**Site:** ${meta.site}`] : []),
    ...(vars.length ? ['', '## Inputs', ...vars.map(v => `- \`${v.name}\`${v.example ? `: for example ${JSON.stringify(v.example)}` : ''}`)] : []),
    '',
    '## Steps',
    ...actions.map((a, i) => `${i + 1}. ${describeAction(a)}`),
    '',
  ].join('\n');
}

const ts = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n');
const envName = (v: string) => v.toUpperCase().replace(/[^A-Z0-9_]/g, '_');

function locator(a: { role?: string; name?: string }): string {
  if (!a.name) return a.role && a.role !== 'generic' ? `page.getByRole('${ts(a.role)}')` : 'page.locator(\'body\')';
  const role = a.role && a.role !== 'generic' && a.role !== 'textbox' ? a.role : undefined;
  if (a.role === 'textbox') return `page.getByRole('textbox', { name: '${ts(a.name)}' })`;
  return role ? `page.getByRole('${ts(role)}', { name: '${ts(a.name)}' })` : `page.getByText('${ts(a.name)}')`;
}

export function toPlaywright(meta: WfMeta, actions: readonly WfAction[]): string {
  const lines = ["import { test, expect } from '@playwright/test';", '', `test('${ts(meta.title)}', async ({ page }) => {`];
  actions.forEach((a, i) => {
    const row = 'row' in a && a.row ? `  // in the row "${ts(a.row)}": narrow the locator to that row before replaying\n` : '';
    lines.push(`  // Step ${i + 1}: ${describeAction(a).replace(/\n/g, ' ')}`);
    if (row) lines.push(row.trimEnd());
    if (a.k === 'goto') lines.push(`  await page.goto('${ts(a.url)}');`);
    else if (a.k === 'click') lines.push(`  await ${locator(a)}.click();`);
    else if (a.k === 'dblclick') lines.push(`  await ${locator(a)}.dblclick();`);
    else if (a.k === 'rightclick') lines.push(`  await ${locator(a)}.click({ button: 'right' });`);
    else if (a.k === 'fill') lines.push(`  await ${locator(a)}.fill(${a.variable ? `process.env.${envName(a.variable)} ?? '${ts(a.value)}'` : a.value.includes('${') ? `process.env.${envName(/\$\{(\w+)\}/.exec(a.value)?.[1] ?? 'value')} ?? ''` : `'${ts(a.value)}'`});`);
    else if (a.k === 'press') lines.push(a.name ? `  await ${locator(a)}.press('${ts(a.key)}');` : `  await page.keyboard.press('${ts(a.key)}');`);
    else if (a.k === 'upload') lines.push(`  await ${locator(a)}.setInputFiles((process.env.${envName(a.variable ?? 'file')} ?? '').split(',').map(p => p.trim()).filter(Boolean));`);
    else if (a.k === 'wait') lines.push(`  await page.waitForTimeout(${Math.round(a.ms)});`);
    else if (a.k === 'note') lines.push(`  // ${a.text.replace(/\n/g, ' ')}`);
  });
  lines.push('});', '');
  return lines.join('\n');
}

export function toDevtoolsRecorder(meta: WfMeta, actions: readonly WfAction[]): string {
  const steps: unknown[] = [{ type: 'setViewport', width: 1280, height: 800, deviceScaleFactor: 1, isMobile: false, hasTouch: false, isLandscape: true }];
  const sel = (a: { role?: string; name?: string }) => [[a.name ? `aria/${a.name}${a.role && a.role !== 'generic' ? `[role="${a.role}"]` : ''}` : 'body']];
  for (const a of actions) {
    if (a.k === 'goto') steps.push({ type: 'navigate', url: a.url, assertedEvents: [{ type: 'navigation', url: a.url }] });
    else if (a.k === 'click') steps.push({ type: 'click', target: 'main', selectors: sel(a), offsetX: 1, offsetY: 1 });
    else if (a.k === 'dblclick') steps.push({ type: 'doubleClick', target: 'main', selectors: sel(a), offsetX: 1, offsetY: 1 });
    else if (a.k === 'rightclick') steps.push({ type: 'click', button: 'secondary', target: 'main', selectors: sel(a), offsetX: 1, offsetY: 1 });
    else if (a.k === 'fill') steps.push({ type: 'change', value: a.variable ? `{{${envName(a.variable)}}}` : a.value, target: 'main', selectors: sel(a) });
    else if (a.k === 'press') steps.push({ type: 'keyDown', key: a.key, target: 'main' }, { type: 'keyUp', key: a.key, target: 'main' });
    else if (a.k === 'upload') steps.push({ type: 'click', target: 'main', selectors: sel(a), offsetX: 1, offsetY: 1 });
    else if (a.k === 'wait') steps.push({ type: 'waitForElement', selectors: [['body']], timeout: Math.round(a.ms) });
    // a note has no counterpart in the Recorder format
  }
  return JSON.stringify({ title: meta.title, steps }, null, 2);
}

/** An Agent Skill (SKILL.md): the steps as role-and-name targets and ${variables}, for save_skill or any agent that reads skills. */
export function toSkill(meta: WfMeta, actions: readonly WfAction[]): string {
  const vars = variablesOf(actions);
  const name = slug(meta.title, 60).replace(/_/g, '-') || 'recorded-task';
  const description = (meta.goal ?? `Repeat the task "${meta.title}"${meta.site ? ` on ${meta.site}` : ''} that the person showed once.`).replace(/\s+/g, ' ').slice(0, 300);
  return [
    '---',
    `name: ${name}`,
    `description: ${description.replace(/:/g, ' -')}`,
    'metadata:',
    `  hosts: "${meta.site ? meta.site.replace(/^https?:\/\//, '') : ''}"`,
    '  risk: write',
    '---',
    `# ${meta.title}`,
    ...(meta.goal ? ['', meta.goal] : []),
    '',
    'Recorded from a demonstration: the values are examples, use the values of the current request. Check each step against the page as you go, since a page can change; if a control is not found, read the page and find the same control by its purpose.',
    ...(vars.length ? ['', 'Inputs:', ...vars.map(v => `- ${v.name}${v.example ? ` (example ${JSON.stringify(v.example)})` : ''}`)] : []),
    '',
    'Steps:',
    ...actions.map((a, i) => `${i + 1}. ${describeAction(a)}`),
    '',
    ...(meta.success ? [`Verify: ${meta.success}`] : ['Verify: the last step shows its result on the page (a confirmation, the new item in a list, or the changed value); say what you saw.']),
    'Approvals: steps that save, send, delete, pay or publish need the person\'s approval each time.',
    '',
  ].join('\n');
}

export type ExportFormat = 'sop' | 'playwright' | 'devtools' | 'skill';
export const EXPORT_FILES: Record<ExportFormat, { file: (title: string) => string; make: (m: WfMeta, a: readonly WfAction[]) => string }> = {
  sop: { file: t => `${slug(t, 40)}-guide.md`, make: toSop },
  playwright: { file: t => `${slug(t, 40)}.spec.ts`, make: toPlaywright },
  devtools: { file: t => `${slug(t, 40)}.recorder.json`, make: toDevtoolsRecorder },
  skill: { file: () => 'SKILL.md', make: toSkill },
};
