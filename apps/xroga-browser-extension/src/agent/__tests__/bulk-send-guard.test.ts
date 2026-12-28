import { describe, expect, it } from 'vitest';
import { Guards } from '../guards';

const ok = { ok: true, text: '', page: { url: 'https://mail.test/', tabId: 1 }, receipt: { effect: { verdict: 'changed', signals: [] } } } as never;
const click = (guards: Guards, ref: string) => guards.record('click', { target: { ref } }, ok, false);

describe('sending one mail after another', () => {
  it('never takes the tools away', () => {
    const guards = new Guards();
    for (let i = 0; i < 40; i++) {
      click(guards, 'a1');
      guards.record('fill_form', { fields: [{ target: { ref: 'a2' }, value: `p${i}@x.test` }] }, ok, false);
      expect(click(guards, 'a6').finish).toBeUndefined();
    }
  });
});
