# Repository study, night of 2026-12-30

Scope: the repositories the owner listed for the Workspace, the Builder and the computer agent. Clones are on the
owner's PC in `Documents\xroga-repos-1230` (shallow, large files left out). "Built" means it is in Xroga's code and
tried; "used live" means Xroga calls the project's own published server or package, nothing copied.

| Repository | Licence | What Xroga takes | State |
| --- | --- | --- | --- |
| Touchpoint-Labs/touchpoint | MIT | desktop controls by accessibility | used live via `mcptool.mjs` (`desktop`), tried on Windows |
| CursorTouch/Windows-MCP | MIT | Windows apps and UI state | used live (`windows`), tool list tried |
| microsoft/playwright-mcp | Apache-2.0 | browser as accessibility tree | used live (`browser`), tried |
| yamadashy/repomix | MIT | whole repository packing | used live (`repository`) and pinned command |
| modelcontextprotocol/typescript-sdk | MIT to Apache-2.0 | client for tool servers | already a backend dependency; `ai/toolServers.ts` |
| opengame.io character and GUI servers | free in games, no redistribution | characters, animations, UI references | used live from chat, Builder, agent |
| ahujasid/mcp-for-blender, ue-mcp, unity-mcp | GPL / MIT / MIT | open editor control | used live (`blender`, `unreal`, `unity`); not tried, editors or add-ons absent |

Not yet studied: rows are added as each repository is read.

## Where this stopped (usage limit)

- Committed, not released, not pushed: 9384a2aa4, 7bb39a3e1, d30b37c96 and this file. Live is still b6c307ca2.
- Tried: tool server tests, computer step tests (84 of 84), real calls to the desktop, browser, Windows and
  character servers. The full backend and frontend suites were not rerun after these commits, and nothing was
  tried signed in inside the Workspace or in Chrome.
- OpenGame: only the debug-skill and template-skill READMEs read so far; nothing from them built.
- Next: read the remaining clones, then desktop verification and download permission gates (Cedar), then game,
  3D, rigging and world capabilities, then tests, release and Workspace/Chrome checks.
