// A task shown once on a real public form (httpbin's order form) and exported: the recorder keeps the person's typing, a double click, a right click and Escape, with the page address at
// each step; the export gives a guide, a Playwright test, a DevTools Recorder file and an Agent Skill. The person's input is sent straight through the debugger (the layer did not send
// it, so it counts as theirs).
import { demosFor, saveDemo, type SavedDemo } from '../../agent/demo-tool';
import { runExportWorkflow } from '../../agent/export-workflow-tool';
import { macrosFor } from '../../agent/macro-tool';
import { parseSkillMd } from '../../agent/skill-md';
import { defineScenario, outcome } from './registry';

type Dbg = (method: string, params?: Record<string, unknown>) => Promise<unknown>;

defineScenario({
  id: 'S7-export-workflow',
  set: 'C',
  title: 'a task shown once on a real form is exported as a guide, a Playwright test, a DevTools file and a skill',
  covers: 'demo recorder: typing, double click, right click, Escape, page address per step; export_workflow formats sop, playwright, devtools, skill',
  async run(ctx) {
    const url = 'https://httpbin.org/forms/post';
    const tabId = await ctx.open(url);
    await ctx.call('snapshot');
    const dbg: Dbg = (method, params) => chrome.debugger.sendCommand({ tabId }, method, params) as Promise<unknown>;
    const center = async (selector: string): Promise<{ x: number; y: number }> => {
      const r = (await dbg('Runtime.evaluate', { expression: `(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`, returnByValue: true })) as { result: { value: { x: number; y: number } } };
      return r.result.value;
    };
    const mouse = async (type: string, p: { x: number; y: number }, extra: Record<string, unknown> = {}) => dbg('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1, ...extra });
    const click = async (selector: string, opts: { button?: string; clickCount?: number } = {}) => {
      const p = await center(selector);
      await mouse('mouseMoved', p);
      for (let n = 1; n <= (opts.clickCount ?? 1); n++) {
        await mouse('mousePressed', p, { button: opts.button ?? 'left', clickCount: n });
        await mouse('mouseReleased', p, { button: opts.button ?? 'left', clickCount: n });
      }
    };
    const type = async (text: string) => dbg('Input.insertText', { text });
    const key = async (k: string, code: string, vk: number) => { await dbg('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk }); await dbg('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk }); };

    const start = await ctx.call('demo', { action: 'start' });
    await click('input[name="custname"]');
    await type('Ana Perez');
    await click('input[name="custemail"]');
    await type('ana@example.test');
    await click('input[value="large"]');
    await click('input[value="bacon"]', { clickCount: 2 });
    await click('textarea[name="comments"]', { button: 'right' });
    await key('Escape', 'Escape', 27);
    const stop = await ctx.call('demo', { action: 'stop' });
    const steps = (((stop as { data?: { steps?: SavedDemo['steps'] } }).data?.steps) ?? []) as SavedDemo['steps'];
    const origin = new URL(url).origin;
    await saveDemo({ origin, name: 'order a pizza', savedAt: Date.now(), steps });
    const listed = await demosFor(origin);
    const exp = await runExportWorkflow({ action: 'export', name: 'order a pizza', formats: ['sop', 'playwright', 'devtools', 'skill'], goal: 'Fill the pizza order form for a customer', success: 'the order fields hold the customer details' }, { origin, demos: demosFor, macros: macrosFor });
    const text = exp.text;
    const devtools = /=== [^\n]*recorder\.json \(devtools\) ===\n([\s\S]*?)\n\n=== /.exec(text)?.[1] ?? '';
    const skill = /=== SKILL\.md \(skill\) ===\n([\s\S]*?)\n\nTo keep a file/.exec(text)?.[1] ?? '';
    let devtoolsSteps = 0;
    try { devtoolsSteps = (JSON.parse(devtools) as { steps: unknown[] }).steps.length; } catch { /* checked below */ }
    const parsedSkill = skill ? parseSkillMd(skill, { lenient: true }) : { ok: false as const };
    const kinds = new Set(steps.map(s => s.step));
    const checks: Record<string, boolean> = {
      recording: start.ok === true && stop.ok === true,
      typed: steps.some(s => s.step === 'set' && /Ana Perez/.test(s.value ?? '')) && steps.some(s => s.step === 'set' && /ana@example\.test/.test(s.value ?? '')),
      clicked: kinds.has('click'),
      doubleClick: kinds.has('dblclick'),
      rightClick: kinds.has('rightclick'),
      escape: steps.some(s => s.step === 'press' && s.value === 'Escape'),
      addressPerStep: steps.length > 0 && steps.every(s => (s.url ?? '').startsWith('https://httpbin.org/forms/post')),
      kept: listed.length >= 1,
      exported: !exp.isError && /\.spec\.ts \(playwright\)/.test(text),
      playwrightLocators: /getByRole\('textbox', \{ name: 'Customer name:' \}\)\.fill\('Ana Perez'\)/.test(text) || /getByRole\('textbox', \{ name: '[^']*' \}\)\.fill\(/.test(text),
      emailIsVariable: /process\.env\.[A-Z_]*EMAIL[A-Z_]* \?\?/.test(text),
      devtoolsValid: devtoolsSteps >= 6,
      skillValid: parsedSkill.ok === true,
      guide: /## Steps\n1\. Open https:\/\/httpbin\.org\/forms\/post/.test(text),
    };
    return outcome(
      'what the person did is recorded with its address, and exported in all four formats with the email as a variable',
      JSON.stringify({ failed: Object.entries(checks).filter(([, v]) => !v).map(([k]) => k), kinds: [...kinds], n: steps.length, steps: steps.slice(0, 12), devtoolsSteps, head: text.slice(0, 600) }).slice(0, 2500),
      Object.values(checks).every(Boolean),
    );
  },
});
