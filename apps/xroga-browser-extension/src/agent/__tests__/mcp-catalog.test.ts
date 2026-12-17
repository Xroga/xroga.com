import { describe, expect, it } from 'vitest';
import { searchMcpCatalog } from '../mcp-catalog';

describe('MCP catalog', () => {
  it('finds a public server by the app or topic of the request, and says nothing for a generic one', async () => {
    const all = await searchMcpCatalog('look up cryptocurrency prices and market data', 5);
    expect(all.length).toBeGreaterThan(0);
    for (const h of all) expect(h.endpoint).toMatch(/^https:\/\//);
    expect(await searchMcpCatalog('what is the capital of france')).toEqual([]);
    expect(await searchMcpCatalog('')).toEqual([]);
  });
});
