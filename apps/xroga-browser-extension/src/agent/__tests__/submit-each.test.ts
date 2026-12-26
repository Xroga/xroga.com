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

  it('sends nothing while a text still has a blank to fill', () => {
    const plan = submitEachSteps({ ...call, items: [{ to: 'a@x.test', body: 'Regards, [Your name]' }] });
    expect(plan).toEqual({ error: expect.stringContaining('[Your name]') });
  });

  it('sends nothing when an item has no body', () => {
    const plan = submitEachSteps({ ...call, items: [...call.items, { to: 'c@x.test', body: ' ' }] });
    expect(plan).toEqual({ error: expect.stringContaining('item 3 has no text for "Message"') });
  });
});
