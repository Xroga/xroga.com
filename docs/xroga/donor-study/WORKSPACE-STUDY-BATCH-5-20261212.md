# Batch 5 (connectors and MCP), read 2026-12-12

Method: sparse, blob-less clones; read each repo's agent guide, README and the documents that carry its working rules (executor's vocabulary file, open-connector's event-verification checklist, inspector's testing rules, supabase-mcp options). I did not read provider catalogue code (hundreds of generated provider folders) or the inspector's React client.

## Built from it
- New skill `mcp-servers`: few purposeful tools, typed inputs, short paged results, tool errors that say what to change, read versus change marks, feature groups, read-only mode, project scoping, no secrets, outside text treated as data, tested with the official inspector.
- `server-and-api`: webhook receiver checks (raw-body signature, constant-time compare, stale timestamp, size cap, challenge, guarded fetch, five test cases).
- `teams-and-api-access`: permission to manage is not permission to use stored credentials.
- `accounts-and-database`: expand, ship, contract migration order.
- `interface-design`: gated features stay visible and say why.
- `debugging`: never bend a test, never re-run to green, wait on conditions not pauses, warnings are defects.

## Already in Xroga
Approval boundary for connected apps (INV-06), account scoping, guarded fetch for outbound requests.

## Not taken
Provider catalogues (Nango Elastic licence, open-connector generated providers), dashboards, SDKs.
