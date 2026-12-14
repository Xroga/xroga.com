import { describe, expect, it } from 'vitest';

import { describeTool, findTools } from '../mcp-client';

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

describe('finding a tool by the task', () => {
  const tools = [
    { name: 'listPullRequests', description: 'Pull requests of a repository' },
    { name: 'createIssue', description: 'Open a new issue', inputSchema: { properties: { labels: { type: 'array' } } } },
    { name: 'deleteRepo', description: 'Remove a repository' },
  ];
  it('matches camel-case names, plurals and parameter names, best first', () => {
    expect(findTools(tools, 'create issues').map(t => t.name)).toEqual(['createIssue']);
    expect(findTools(tools, 'pull request')[0]!.name).toBe('listPullRequests');
    expect(findTools(tools, 'add a label').map(t => t.name)).toEqual(['createIssue']);
    expect(findTools(tools, 'weather')).toEqual([]);
  });
});
