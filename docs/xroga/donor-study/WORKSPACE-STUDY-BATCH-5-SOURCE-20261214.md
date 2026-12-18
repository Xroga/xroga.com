# Batch 5, source pass (2026-12-14)

Selected source files, read from clones without checkout. **Not** every file.

| Repository | Source read | Built |
| --- | --- | --- |
| github/github-mcp-server (MIT) | `pkg/sanitize/sanitize.go`; outline of `pkg/lockdown` | hidden characters removed from third-party text (extension) |
| prefecthq/fastmcp (Apache-2.0) | `middleware/response_limiting.py`, `transforms/search/base.py` | tool search by task; enum and nested field types in tool descriptions |
| NangoHQ/nango (Elastic, read only) | `shared/lib/services/proxy/retry.ts` | idea only (one retry of a busy read, built in batch 4) |
| supabase-community/supabase-mcp (Apache-2.0) | `sql-confirmation.ts` | nothing: the builder already guards destructive SQL |
| mcp-use/mcp-use | search tool module (a deprecated alias file) | nothing from it |
| open-connector, open-agent-connector, inspector, executor, agent-tools-mcp-hub | file lists only this pass (guides read on 12 December) | nothing yet |

Not verified against a real MCP server in this pass: unit tests only.
