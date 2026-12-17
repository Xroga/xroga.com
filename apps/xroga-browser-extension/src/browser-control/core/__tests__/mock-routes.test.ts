import { describe, expect, it } from 'vitest';
import { mockFor } from '../navigation-guard';

describe('mockFor', () => {
  const rules = [
    { url: 'https://site.test/api/items*', status: 500, body: '{"error":"down"}' },
    { url: 'https://site.test/api/save', method: 'POST', status: 200 },
  ];
  it('matches by wildcard address and optional method, first rule wins', () => {
    expect(mockFor(rules, 'https://site.test/api/items?page=2', 'GET')?.status).toBe(500);
    expect(mockFor(rules, 'https://site.test/api/save', 'POST')?.status).toBe(200);
    expect(mockFor(rules, 'https://site.test/api/save', 'GET')).toBeUndefined();
    expect(mockFor(rules, 'https://other.test/api/items', 'GET')).toBeUndefined();
  });
  it('treats dots in the address literally', () => {
    expect(mockFor([{ url: 'https://a.b/x' }], 'https://aXb/x', 'GET')).toBeUndefined();
  });
});
