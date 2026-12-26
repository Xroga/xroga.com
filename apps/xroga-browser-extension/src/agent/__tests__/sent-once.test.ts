import { describe, expect, it } from 'vitest';
import type { LayerPort } from '../ports';
import { SentOnce } from '../sent-once';

const page = { call: async (tool: string) => ({ ok: true, text: '', ...(tool === 'click' ? { receipt: { sensitive: 'submit' } } : {}) }) as never } as unknown as LayerPort;
const body = 'Hi Ann, I looked for your bakery online and found no website for it.';

describe('one message per address in a run', () => {
  it('refuses the same address once, then lets an intended second message through', async () => {
    const layer = new SentOnce().layer(page);
    const fill = { fields: [{ value: 'ann@x.test' }, { value: body }] };
    await layer.call('fill_form', fill);
    await layer.call('click', {});
    expect((await layer.call('fill_form', fill)).ok).toBe(false);
    expect((await layer.call('fill_form', fill)).ok).toBe(true);
  });

  it('does not count a sign-in as a message', async () => {
    const layer = new SentOnce().layer(page);
    await layer.call('set', { value: 'me@x.test' });
    await layer.call('click', {});
    expect((await layer.call('set', { value: 'me@x.test' })).ok).toBe(true);
  });
});
