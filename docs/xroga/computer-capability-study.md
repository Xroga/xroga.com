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
| dyad-sh/dyad, stackblitz-labs/bolt.diy | Apache-2.0 / MIT | file layout and the cut-off handling (version restore known from their documentation, not their code) | one-click undo of a change, without the model. Dyad's type-check report is still a candidate for React builds |
| onlook-dev/onlook | Apache-2.0 | file layout only (it edits text on the canvas) | words of a picked element can be changed directly, written new |
| abi/screenshot-to-code, Open Lovable | MIT | not opened | not studied |
| microsoft/playwright (its MCP tools) | Apache-2.0 | tool names only | nothing taken: the extension covers the same actions apart from network mocking, tracing and video |
| browserbase/skills | MIT | the ui-test skill's opening | a website-testing skill for the extension, written new |
| microsoft/autogen | MIT code | Magentic-One's stall counter, by search | nothing taken: the lead already counts repeated failures |
| crewAI | MIT | its step observer, by search | not taken: it adds a model call after every step |
| n8n | Sustainable Use (not open source) | licence | no code may be reused |

Found by running a real build (model and browser checks, headless), not by reading others:

- a site's own tests that pressed a link to another page never reported. The check waited 90 seconds, then passed the
  build without the tests, the phone-width check or the screenshot. Fixed.
- pages of a multi-page site were shown and checked without their own head and direction. Fixed.

## Second pass (2026-12-10)

| Project | Licence | Looked at | Result |
|---|---|---|---|
| firecrawl/open-lovable | MIT | brand-style and edit routes | a linked page's colours, fonts and corners are now read for a build (own code; theirs uses a paid service) |
| dyad-sh/dyad | Apache-2.0 outside src/pro | response handling, security-review and test prompts | nothing more: leaked keys and tables without row level security are already checked (guards.ts) |
| abi/screenshot-to-code | MIT | system prompt and tool list | nothing: screenshot comparison already happens in the review step |
| open-gitagent/gitagent | MIT | loop guards, context handling, learned lessons | not taken: its refusal of an unverified "done" adds a round trip the owner ruled out; our loop already trims old output and flags repeats |
| ByteYellow/AgentProvenance, gitagent snapshot | Apache-2.0 / MIT | overview and snapshot module | prompted a check of ours: a write or edit lost the old file. Both helpers now keep a copy (both helpers run; unix.py on Linux, not on a Mac) |
| Cogensec/agentegrity | Apache-2.0 | overview | not taken: approvals already cover the exact command and arguments |
| luoyuctl/agenttrace, vexorlabs/beacon, pisigmac/beacon-trace | MIT | overview | not taken: developer tracing tools |
| temporalio/temporal, windmill-labs/windmill, kestra-io/kestra | MIT / mostly AGPL / Apache-2.0 | licence and purpose only | the durability idea led to a check of ours: the unfinished-task note was lost on "continue" or reload. Fixed. Schedulers need an RFC |
| thirtysix/awesome-agent-skills | MIT | the skill-vetting section | not taken: it reports that static scanners are weak; our online skills are already fenced as data |
| modelcontextprotocol/servers (filesystem) | MIT moving to Apache-2.0 | edit-with-diff code, by search | candidate: show the difference when asking approval for an edit |
| CopilotKit/CopilotKit, CopilotKit/OpenBot | MIT | README | not studied in depth |
| ComposioHQ/composio | MIT | licence only | already integrated; not duplicated |
| Langfuse, Phoenix (ELv2), Agenta, OpenTelemetry GenAI | mixed | README only | not adopted: model tracing needs a collector service, a cost and hosting decision |

Not located: "Open AgentDebugger" (no repository found by name; needs its link).

## Limits removed from the agents (2026-12-10)

A request was cut at 8,000 characters without saying so (lead and builder), the browser hand-over at 4,000, and a plan
of more than 20 steps was thrown away. Requests now go whole up to 100,000 characters, plans up to 60 steps, build
files up to 300. Browser runs already renew their turn allowance with no ceiling. Kept on purpose: older tool output is
shortened past 160,000 characters of history, because every kept character is billed again on each step.

## End-to-end runs

- Real model, lead, builder and Windows helper: a page "like python.org" was built in that site's colours, saved with a
  zip to a throwaway Desktop (46 s), then its heading was changed and the old version was kept (15 s).
- The builder component clicked in a headless browser: change the words, undo, put back.

## Speed and combinations (2026-12-10)

Measured with the real model and a Windows computer connected: the lead hands a plain question back in 3 s, writing or a
build-only request in 7 s, and acts at once on computer and combined tasks. A combined job (booking site with a database,
saved to the Desktop, an old folder removed) took 65 s. A single job without a computer never meets the lead.

Fixed: where replies stream, a model call silent for 75 s is dropped instead of hanging (it does nothing where the reply
arrives whole); a file search that ran out of time now
says so; a chat answer may not claim it saved or changed anything on the computer.

Open: with a computer connected, a message that is not for it waits for the lead to hand it back. Starting the ordinary
answer at the same time would remove the wait but bill a second call on every computer task.

## Finished answers shown late (2026-12-11)

With replies arriving in one piece, a chat answer stayed hidden until the review pass (for listed accounts), photos,
links, prices and videos had all finished. The written answer is now shown first and replaced by the finished one.
Computer playbooks were matched on English words only; the lead now names the task in English with its first action.

## Quick by default, no second passes (owner rule, 2026-12-11)

Everything starts without private reasoning: chat, builder, computer and extension. Only repeated failure asks for high
(two failed actions in a row, a repair after a repair, a stalled run, an unreadable reply), and the next working step
returns to none. Wording, rated difficulty and reading back finished work no longer switch it. The calculator and
account answer review, and the builder's review of a build that already runs, are removed. The one-time checks that stop
a false "done" claim stay. A person's own skills and remembered tasks are matched in any language.

## Waits removed (2026-12-11)

- The waiting line ends as soon as the finished text is on screen; photos and links arrive after it.
- With a computer or extension connected, the written answer and the plan start alongside the lead, so a plain question
  is not held until the lead hands it back. A computer task pays for one answer nobody reads.
- Streaming: 18 of 18 streamed provider replies carried a usage receipt that production's checker accepts (first words
  after 1.1 to 3.0 s, long answers done after 6 to 26 s). Turn on with ZURELAY_STREAM_USAGE_VERIFIED=1 on the API
  service at release; remove it to go back.

## Needs a decision, not just reading

Scheduled and triggered automations (Windmill, Kestra, n8n, Temporal) would be a new scheduler, which AGENTS.md
INV-02 allows only through a reviewed RFC.

## Known gaps

- The read-back is in the Windows helper only, not `unix.py`.
- Owner-drawn controls (for example WinForms tick boxes) report no change even when they changed; the result then says
  that no change could be read, so the picture is looked at before anything is claimed.
