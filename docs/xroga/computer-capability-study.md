# Study of outside projects for computer control, builder, browser and honesty (started 2026-12-10)

Owner request: read the code of the listed projects and bring their capabilities into Xroga, writing our own where the
code cannot be copied. Nothing has been copied from any of them; check each licence again before copying.

## Read so far (parts of the code only, not whole repositories)

| Project | Licence | Read | Taken into Xroga (own code) |
|---|---|---|---|
| vercel-labs/agent-desktop | Apache-2.0 | action layout, effect witness, value read-back notes | read what changed after a click or key press; read a field back after typing |
| iFurySt/open-computer-use | MIT | stale-element and unnamed-button guard | none yet: synthesised names for unnamed buttons is a candidate |
| CursorTouch/Windows-MCP | MIT | tool list only | none yet: its wait conditions and snapshot builder are candidates |
| cryptorevel/zero-use-computer | Apache-2.0 | not read | |
| microsoft/UFO | MIT | not read | |

Not located: "WindowsAgent" (the description matches no repository found by name; needs its link).

## Not started

OpenHands, LangGraph, Temporal, OpenAI Agents SDK, CrewAI, AutoGen, GitAgent, Agentegrity, AgentProvenance,
AgentDebugger, Beacon, AgentTrace, AeroGraph, MCP Servers, Dyad, bolt.diy, Onlook, Open Lovable, Screenshot to Code,
Browser Use, Stagehand, Browserbase Skills, Playwright, CopilotKit, OpenBot, Windmill, Kestra, n8n, Composio,
Anthropic Skills, awesome-agent-skills, Langfuse, Phoenix (ELv2: ideas only), Agenta, OpenTelemetry GenAI.
Several were partly read for the builder earlier; see the builder batches.

## Known gaps

- The read-back is in the Windows helper only, not `unix.py`.
- Owner-drawn controls (for example WinForms tick boxes) report no change even when they changed; the result then says
  that no change could be read, so the picture is looked at before anything is claimed.
