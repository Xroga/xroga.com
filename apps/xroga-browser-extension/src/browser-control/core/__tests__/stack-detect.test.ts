import { describe, expect, it } from 'vitest';
import { describeStack, parseStack, STACK_PROBE } from '../stack-detect';

describe('stack detection', () => {
  it('the probe is one self-contained expression that returns text', () => {
    expect(STACK_PROBE.trim().startsWith('(() => {')).toBe(true);
    expect(() => new Function(`return ${STACK_PROBE}`)).not.toThrow();
  });

  it('names what the page is built with and what that changes, most basic layer first', () => {
    const text = describeStack([
      { name: 'Tailwind CSS', kind: 'ui', confidence: 'medium' },
      { name: 'React', kind: 'framework', confidence: 'high' },
      { name: 'Shopify', kind: 'platform', confidence: 'high' },
    ], 'admin.example.com');
    expect(text.indexOf('React')).toBeLessThan(text.indexOf('Shopify'));
    expect(text).toContain('Tailwind CSS (ui, likely)');
    expect(text).toContain('controlled');
    expect(text).toContain('every write needs approval');
  });

  it('says plainly when nothing is recognised, and reads only well-formed answers', () => {
    expect(describeStack([], 'a.test')).toContain('painted on a canvas');
    expect(parseStack('not json')).toEqual([]);
    expect(parseStack('[{"name":"Vue","kind":"framework","confidence":"high"},5,null]')).toHaveLength(1);
  });
});
