import { describe, expect, it } from 'vitest';
import { RepeatedForm } from '../repeat-form';

const fill = '1. set · [a2] textbox «To» · ok 2. set · [a3] textbox «Subject» · ok';

describe('the one-call way to send a form many times', () => {
  it('is said once, at the first form, with its field names', () => {
    const forms = new RepeatedForm();
    const note = forms.seen('fill_form', fill);
    expect(note).toContain('submit_each');
    expect(note).toContain('"name":"Subject"');
    expect(forms.seen('fill_form', fill)).toBe('');
  });

  it('says nothing for one field', () => {
    const forms = new RepeatedForm();
    for (let i = 0; i < 3; i++) expect(forms.seen('set', 'set · [a1] searchbox «Search» · ok')).toBe('');
  });
});
