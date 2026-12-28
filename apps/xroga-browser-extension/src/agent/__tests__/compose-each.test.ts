import { describe, expect, it } from 'vitest';
import { composeEach } from '../compose-each';

const args = {
  fields: [{ role: 'textbox', name: 'To', from: 'to' }, { role: 'textbox', name: 'Message', write: 'Pitch a website.' }],
  submit: { role: 'button', name: 'Send' },
  items: [{ to: 'a@x.test', about: 'bakery' }, { to: 'b@x.test', about: 'garage' }],
};
const signal = new AbortController().signal;

describe('a full message for each recipient', () => {
  it('writes each one from what is known about that person', async () => {
    const out = (await composeEach(args, { request: 'mail them', signal, say: async (_s, prompt) => `Hi,\n\nAbout your ${/about: (\w+)/.exec(prompt)![1]}.` })) as { args: typeof args & { items: unknown } }; const written = out.args.items as unknown as Array<Record<string, string>>;
    expect(written.map(i => i.written_1)).toEqual(['Hi,\n\nAbout your bakery.', 'Hi,\n\nAbout your garage.']);
    expect(out.args.fields[1]).toEqual({ role: 'textbox', name: 'Message', from: 'written_1' });
  });

  it('leaves out, and names, whoever got no usable text', async () => {
    const out = (await composeEach(args, { request: '', signal, say: async (_s, prompt) => (prompt.includes('garage') ? 'Hi [Name]' : 'Hello there') })) as { args: { items: unknown[] }; note: string };
    expect(out.args.items).toHaveLength(1);
    expect(out.note).toContain('b@x.test');
  });

  it('drops a subject line written above the body', async () => {
    const out = (await composeEach(args, { request: '', signal, say: async () => 'Subject: A site\n\nHi there' })) as { args: { items: Array<Record<string, string>> } };
    expect(out.args.items[0]!.written_1).toBe('Hi there');
  });

  it('leaves a call with its own texts as it is', async () => {
    const own = { ...args, fields: [args.fields[0]] };
    expect(await composeEach(own, { request: '', signal, say: async () => 'x' })).toEqual({ args: own });
  });
});
