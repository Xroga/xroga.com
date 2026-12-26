import { describe, expect, it } from 'vitest';
import { RepeatedForm } from '../repeat-form';

const fill = '1. set · [a2] textbox «To» · ok 2. set · [a3] textbox «Subject» · ok';

describe('a form filled again', () => {
  it('names the one-call way once, with every field filled so far', () => {
    const forms = new RepeatedForm();
    expect(forms.seen('fill_form', fill)).toBe('');
    expect(forms.seen('set', 'set · [a5] textbox «Message» · ok')).toBe('');
    const note = forms.seen('fill_form', fill);
    expect(note).toContain('submit_each');
    expect(note).toContain('"name":"Message"');
    expect(forms.seen('fill_form', fill)).toBe('');
  });

  it('says nothing for one field used twice', () => {
    const forms = new RepeatedForm();
    for (let i = 0; i < 3; i++) expect(forms.seen('set', 'set · [a1] searchbox «Search» · ok')).toBe('');
  });
});
