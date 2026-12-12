# Batch 2 second pass: Appsmith, ToolJet, Budibase (12-13)

All three were downloaded in full: about 15,700 source files and 1.85 million lines. They were NOT read line by line.
Every module was listed with file and line counts; code was read where a capability sits.

## Read in this pass
- Appsmith packages/mcp/src/builder: instructions.ts (start and end), lint.ts (rules, from comments).
- ToolJet: workflows/HITL.md (first half), data-queries/AGENTS.md (first part), sql-param-binding.ts (design notes and options).
- Budibase: escalation/resolutionStrategies.ts, automation step list, one step, paging and token renewal in integrations/rest.ts (by search).

## Taken (our own code and wording)
- Preview runs servers with real SQLite (sql.js, MIT) or Postgres (PGlite, Apache-2.0) and plain node http: serverData.ts.
- Rules: re-read after every change, selection must lead somewhere, approval requests, paging and token renewal, camera/microphone/scan fallbacks.

## Not copyable
- ToolJet AI is an empty stub in the open code (enterprise). Budibase GPL, ToolJet AGPL: ideas only.

## Not read
- Appsmith widgets, editor, layout, git, Java server, plugins; the MCP server implementation itself.
- ToolJet AppBuilder front end, most server modules, connectors.
- Budibase builder and client UI, server SDK and API.

## Still not built
- A visual drag-and-drop editor, connector marketplace, scheduled automations that run while the app is closed (needs hosting), git sync UI.
- Full Node (WebContainer): the preview has no npm scripts, child processes, sockets or Vite/Next server.
