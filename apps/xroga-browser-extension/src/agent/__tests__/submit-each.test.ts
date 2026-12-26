import { describe, expect, it } from 'vitest';
import { submitEachSteps } from '../batch-plan';

const call = {
  open: { role: 'button', name: 'Compose' },
  fields: [{ role: 'textbox', name: 'To', from: 'to' }, { role: 'textbox', name: 'Message', from: 'body' }],
  submit: { role: 'button', name: 'Send' },
  items: [{ to: 'a@x.test', body: 'Hello A' }, { to: 'b@x.test', body: 'Hello B' }],
};

describe('submit_each', () => {
  it('sends the first alone, then the rest past a failed one', () => {
    const plan = submitEachSteps(call) as { steps: Array<{ foreach: unknown[]; continueOnError?: boolean }> };
    expect(plan.steps.map(s => [s.foreach.length, !!s.continueOnError])).toEqual([[1, false], [1, true]]);
  });

  it('writes a shared letter out for each item', () => {
    const plan = submitEachSteps({ ...call, fields: [call.fields[0], { role: 'textbox', name: 'Message', value: 'Hi {name}, {line}' }], items: [{ to: 'a@x.test', name: 'Ann', line: 'your menu is missing.' }] }) as { steps: Array<{ foreach: Array<Record<string, string>> }> };
    expect(plan.steps[0]!.foreach[0]!.shared_1).toBe('Hi Ann, your menu is missing.');
  });

  it('sends nothing when the shared letter names something an item lacks', () => {
    const plan = submitEachSteps({ ...call, fields: [call.fields[0], { role: 'textbox', name: 'Message', value: 'Hi {name}' }] });
    expect(plan).toEqual({ error: expect.stringContaining('item 1 has no "name"') });
  });

  it('leaves out who was already sent to and who is listed twice', () => {
    const plan = submitEachSteps({ ...call, items: [...call.items, call.items[1]] }, a => a === 'a@x.test') as { steps: Array<{ foreach: Array<{ to: string }> }>; skipped: string };
    expect(plan.steps.flatMap(s => s.foreach.map(i => i.to))).toEqual(['b@x.test']);
    expect(plan.skipped).toContain('a@x.test');
  });

  it('sends nothing while a text still has a blank to fill', () => {
    const plan = submitEachSteps({ ...call, items: [{ to: 'a@x.test', body: 'Regards, [Your name]' }] });
    expect(plan).toEqual({ error: expect.stringContaining('[Your name]') });
  });

  it('sends nothing when an item has no body', () => {
    const plan = submitEachSteps({ ...call, items: [...call.items, { to: 'c@x.test', body: ' ' }] });
    expect(plan).toEqual({ error: expect.stringContaining('item 3 has no text for "Message"') });
  });
});
