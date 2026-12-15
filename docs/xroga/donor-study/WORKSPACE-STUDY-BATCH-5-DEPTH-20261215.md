# Batch 5, depth pass (2026-12-15)

Read from the repositories' own files through the GitHub API, not from READMEs or agent guides. Source read in this pass is listed; it is still not every file. Licences checked first: open-agent-connector Apache-2.0, agent-tools-mcp-hub MIT, executor MIT, mcp-use MIT, inspector Apache-2.0 / MIT transition. open-connector reports no standard licence: **read only, nothing copied**.

| Repository | Files read | What it taught | Built |
| --- | --- | --- | --- |
| Anil-matcha/open-agent-connector | `server/app/core/{policy,idempotency,ssrf,redirects}.py` | Block-first allow/deny rules, deny-by-default for stored-credential proxies; idempotency scope key of account + key + person + action; connection pinned to the vetted address; return-URL origin allow-list that refuses userinfo, backslashes, spaces, control characters | `server-and-api` skill: idempotency, per-caller + process rate limits, return-URL rules, block-first rules |
| tarunjandra/agent-tools-mcp-hub | tool template, `validate_tools.py`, `postgres_query_runner/tool.py` | Each tool ships metadata, a README and one implementation, checked by a validator; SQL tool uses three layers: statement allow-list, read-only session, statement timeout, row cap with `has_more` | `mcp-servers` skill: read-only database tools |
| UsefulSoftwareCo/executor | `packages/mcp/src/contracts/{execute,elicitation,interactions,tool-mode}.ts`, `implementation/suggestions.ts` | Errors carry a title and sentence for the person plus a separate instruction for the assistant; approvals are single-use, expire after 15 minutes and resume only the exact reviewed call; unknown tool names get nearest-name suggestions (edit distance); slow app discovery times out without blocking other apps | `mcp-servers` skill: all four |
| mcp-use/mcp-use (inspector package) | `inspector/src/server/{rate-limit,proxy/resource-challenges}.ts`, `middleware.ts` | Caller key is the last forwarded-for entry (the proxy's own view), plus a process-wide ceiling, `Retry-After` on 429; auth challenges are never taken from the browser | `server-and-api` skill: rate-limit key rule |
| oomol-lab/open-connector, modelcontextprotocol/inspector | tree and licence only (provider catalogue, React client) | Not copied | none |
| github-mcp-server, fastmcp, nango, supabase-mcp | earlier passes (12 and 14 December) | see earlier files | see earlier files |

Not verified: no real MCP server or connector was run in this pass; the changes are guidance given to the builder and are checked by the existing skill tests only.
