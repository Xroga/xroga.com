# Study of outside projects for computer control, builder, browser and honesty (started 2026-12-10)

Owner request: read the code of the listed projects and bring their capabilities into Xroga, writing our own where the
code cannot be copied. Nothing has been copied from any of them; check each licence again before copying.

## Read so far (parts of the code only, not whole repositories)

| Project | Licence | Read | Taken into Xroga (own code) |
|---|---|---|---|
| vercel-labs/agent-desktop | Apache-2.0 | action layout, effect witness, value read-back, actionability type | read what changed after a click or key press; read a field back after typing; refuse a disabled control, scroll a hidden one into view; search a window |
| iFurySt/open-computer-use | MIT | stale-element and unnamed-button guard | unnamed buttons are named by the words inside them |
| CursorTouch/Windows-MCP | MIT | wait conditions, element tree filtering | wait until a control can be pressed |
| OpenHands/software-agent-sdk | MIT | stuck detector | an action that keeps failing is pointed out even between successful steps |
| anthropics/skills | Apache-2.0 (per skill folder) | skill list and licences | gap found: no office-document skill for the computer; ours written from scratch |
| ibraheem-mustafa-dev/windowsagent | MIT | recovery and dialog detection, verifier, web-view list handling | a window that appears after an action is named; a search that finds nothing says long lists only hold what is on screen. Its automatic Escape on dialogs was not taken: it can discard a person's choice |
| qoli/WindowsAgent | MIT | overview, action checker types, foreground-bound input | nothing: our helper already checks the window has focus before sending keys. Its Windows Graphics Capture needs a compiled program, which the web connect flow does not ship |
| microsoft/UFO | MIT | UI tree class outline | nothing yet |
| cryptorevel/zero-use-computer | Apache-2.0 | tree pruning outline | candidate: drop text rows that repeat their parent's label |
| SGcpu/AeroGraph | Apache-2.0 | loop highlighting (display only) | nothing |

## Browser, builder and agent projects (2026-12-10)

Compared feature by feature against Xroga's own code; only the named parts were opened.

| Project | Licence | Looked at | Result |
|---|---|---|---|
| browser-use/browser-use | MIT | loop code, dialog and network handling | nothing taken: the extension already has repeat, stall, dead-click, dialog, download, upload and frame handling of its own |
| browserbase/stagehand | MIT | file layout only | not studied |
| stackblitz-labs/bolt.diy | MIT | how a cut-off reply is detected | the builder already continued a cut-off write; a cut-off repair now keeps its complete files too |
| dyad-sh/dyad | Apache-2.0 outside src/pro | file layout only | not studied; its type-check "problems" report is a candidate for React builds |
| abi/screenshot-to-code | MIT | not opened | not studied (the builder already takes design pictures) |
| langchain-ai/langgraph | MIT | which errors are retried | nothing taken: the lead already waits and retries |
| openai/openai-agents-python | MIT | bad model replies | prompted a check of our own: a cut-off computer reply was repeated unchanged. It is now asked to be smaller, and files can be written in parts |

Still unread: Temporal, AutoGen, crewAI, GitAgent, Agentegrity, AgentProvenance, agenttrace, Beacon, MCP Servers,
Onlook, Open Lovable, Playwright, Browserbase Skills, CopilotKit, OpenBot, Windmill, Kestra, n8n, Composio,
awesome-agent-skills, Langfuse, Phoenix (ELv2: ideas only), Agenta, OpenTelemetry GenAI.

Not located: "Open AgentDebugger" (no repository found by name; needs its link).

## Needs a decision, not just reading

Scheduled and triggered automations (Windmill, Kestra, n8n, Temporal) would be a new scheduler, which AGENTS.md
INV-02 allows only through a reviewed RFC.

## Known gaps

- The read-back is in the Windows helper only, not `unix.py`.
- Owner-drawn controls (for example WinForms tick boxes) report no change even when they changed; the result then says
  that no change could be read, so the picture is looked at before anything is claimed.
