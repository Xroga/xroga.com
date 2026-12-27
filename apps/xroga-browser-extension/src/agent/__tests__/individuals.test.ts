import { describe, expect, it } from 'vitest';
import { kindsFor } from '../opportunities';

describe('a request for individual people', () => {
  it('leaves out company job advertisements, even from a source that holds them', () => {
    expect(kindsFor(['asks_for_service', 'hiring_staff'], ['arbeitnow'], true)).toEqual(['asks_for_service']);
    expect(kindsFor(['asks_for_service', 'hiring_staff'])).toContain('hiring_staff');
  });
});
