# Speed repos, read in code (2026-12-16)

Targeted reading of the files that carry each repo's speed or reliability idea, not every file.

| Repo | Licence | What was read | Idea | Xroga | Done now |
|---|---|---|---|---|---|
| AliSharjeell/OpenBUA | none | loop guards, history pruning, scroll engine | pick the panel that can scroll | untargeted scroll read only the window | **built (own code)** |
| alibaba/page-agent | MIT | agent observations, text input | say how long it has waited | no guard saw a wait loop | **built** |
| motailab/open-browser-agent | Apache-2.0 | engine outline | Playwright-style wrapper | covered | nothing |
| web-infra-dev/midscene | MIT | task-cache | replay cached plans and locators | task-memory, app-memory, macro | nothing |
| browser-use/workflow-use | AGPL-3.0 | outline of service and converter | recorded workflow replay | record_demo, macro | nothing |
| browserbase/stagehand | MIT | actService | action cache, settle, tree diff | task-memory, settle, diff | open: automatic replay without a model call |
| browser-use/browser-use | MIT | loop and service outlines | one code tool instead of many; "ultrafast" mode | batch, python-repl, 31 tools | open: tool definitions are 47 KB of each 80 KB request |
| openbrowse-ai/openbrowse | MIT | compacting transport outline | history compaction and completion check | compaction, completion | nothing |
| pinchtab/pinchtab | MIT | snapshot and resolve outlines | snapshot diff, topmost modal | both present | nothing |
| ChromeDevTools/chrome-devtools-mcp | Apache-2.0 | TextSnapshot outline | interesting-only tree | present | nothing |
| jeet-dhandha/agent-webbridge | MIT | skill headings | same-origin API calls, fan-out | session_get, parallel tasks | nothing |

Not read: the source of playwright-mcp (it lives in microsoft/playwright), browser-harness's code, Skyvern's code, and the non-speed repos still marked partial or compared in the ledger.

`typed-over`, eight runs after the earlier sheet-read note: 4, 4, 4, 6, 13, 8, 5, 7 turns. Only slightly better than before; not solved.
