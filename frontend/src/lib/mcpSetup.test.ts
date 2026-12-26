import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readMcpSetup } from './mcpSetup';

test('a config copied from another app gives the address and never the key', () => {
  // A one-line field drops the line breaks of what is pasted, so the config arrives on one line.
  const setup = readMcpSetup('{ "mcpServers": { "crm": { "url": "https://mcp.crm.com/mcp?api_key=SECRET1", "headers": { "Authorization": "Bearer SECRET2" }, }, "files": { "command": "npx", "args": ["files-server"] }, "wiki": { "command": "npx", "args": ["-y", "mcp-remote", "https://wiki.com/sse"] } } }')!;
  assert.deepEqual(setup.servers, [{ name: 'crm', url: 'https://mcp.crm.com/mcp', headerName: 'Authorization', headerPrefix: 'Bearer ' }, { name: 'wiki', url: 'https://wiki.com/sse' }]);
  assert.deepEqual(setup.programs, ['files']);
  assert.equal(setup.hadKey, true);
  assert.doesNotMatch(JSON.stringify(setup), /SECRET/);
});

test('a command and a VS Code config are read too, and a plain address is left as it is', () => {
  assert.deepEqual(readMcpSetup('claude mcp add --transport http notes https://notes.dev/mcp --header "X-Api-Key: SECRET"')!.servers, [{ name: 'notes', url: 'https://notes.dev/mcp', headerName: 'X-Api-Key', headerPrefix: '' }]);
  assert.deepEqual(readMcpSetup('{"servers":{"a":{"type":"http","url":"https://a.dev/mcp"}}}')!.servers, [{ name: 'a', url: 'https://a.dev/mcp' }]);
  assert.equal(readMcpSetup('https://a.dev/mcp'), undefined);
  assert.equal(readMcpSetup('{"mcpServers":{"a":{"url":"http://localhost:3000"}}}'), undefined);
  assert.equal(readMcpSetup('nothing here'), undefined);
});
