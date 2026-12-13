import { describe, expect, it } from 'vitest';

import { describeTool } from '../mcp-client';

describe('a tool description', () => {
  it('shows accepted words and the fields inside objects and lists', () => {
    const line = describeTool({
      name: 'create',
      inputSchema: {
        properties: { state: { type: 'string', enum: ['open', 'closed'] }, rows: { type: 'array', items: { $ref: '#/$defs/Row' } } },
        required: ['state'],
        $defs: { Row: { type: 'object', properties: { id: { type: 'integer' } }, required: ['id'] } },
      },
    });
    expect(line).toContain('state*:"open"|"closed"');
    expect(line).toContain('rows:{id*:integer}[]');
  });
});
