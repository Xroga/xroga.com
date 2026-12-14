# Continuity: what Xroga takes from each repository

Founder request, 2026-12-15: resume fast, never rediscover files, everywhere in the Workspace.
Licences were checked through the GitHub API. **The source code has not been read yet**; capabilities come from the
founder's research notes and must be confirmed in code before anything is copied.
Constraint: web only, so nothing below that needs an install on the person's computer is added as a dependency.

| Repository | Licence | Capability | In Xroga now | Still to do |
|---|---|---|---|---|
| dbos-inc/dbos-transact-ts | MIT | Workflow step checkpoints in Postgres | Computer steps saved in the browser; builds saved | Server-side checkpoints, so another browser or device can resume |
| Aider-AI/aider | Apache-2.0 | Ranked repository map | Repository outline for builds | Definition/reference ranking in Builder |
| oraios/serena | not a standard licence id: read before copying | Symbol lookup and edits | Own symbol index finds definitions and uses. Licence read: SolidLSP MIT, application GPL-3.0; symbol.py lines 836-880 read | Edit by symbol |
| yjid/kensaku | MIT | Local file and content index | File record; the search tool asks the Windows index first (idea only, no code copied) | Content search guidance |
| mustafaahci/goz | MIT | NTFS filename index (needs an elevated service) | Not added (install, elevated) | Nothing |
| Graphify-Labs/graphify | Apache-2.0 | Code graph, affected files | Builder's lookup says which files import what was asked about (own code; affected.py lines 383-483 read) | Call-level edges, not only imports |
| getzep/graphiti | Apache-2.0 | Temporal knowledge graph | None (needs a graph database) | Nothing for now |
| letta-ai/letta-code | Apache-2.0 | Versioned memory files | Settings → Memory, hand-over checkpoint | Per-project memory notes |
| langchain-ai/langgraph | MIT | Checkpoints by thread | Alternative to DBOS; not both | Nothing |
| braincompany/sessiongrep | Apache-2.0 | Full-text search of past conversations | Recent-chat recall | Full-text search over all chats |
| sharkdp/fd, BurntSushi/ripgrep | MIT or Apache-2.0; MIT or Unlicense | Fast file and content search | Fetched once, checksum-pinned, portable; the Windows helper uses them for search | Mac and Linux |
| osquery, Watchman, psutil | - | System inventory, change watching | Not added: need an install or a background service; the helper already reads processes, services and programs | Nothing for now |
| AgentMem, Tusk | not located | Memory tiers; task briefs and resume | Resume and file record | Need their links |

## State by surface

- Computer agent: saved steps, carries on by itself, file record (account-wide, this browser).
- Builder: saved build sessions, carries on by itself. No code graph or symbol search.
- Chat: conversations are saved; no new full-text recall.
- Browser extension: tasks started from the Workspace carry on; the side panel belongs to another developer.

SQLite: not added. The web app has no SQLite; steps and file records live in the browser. Tusk: task-start header of bin/tusk-task-start.py read; its acceptance-criteria-on-resume idea is not built. No licence file, so copy nothing.
