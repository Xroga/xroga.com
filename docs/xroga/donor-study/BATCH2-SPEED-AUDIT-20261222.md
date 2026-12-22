# Workspace Batch 2 — zero artificial latency audit (first pass)

Date: 2026-12-22. Branch: `claude/workspace-batch2-speed-20261222` (local, not pushed), cut from
`origin/claude/extension-1214` at `c2b3566e8`. The live release (`1299aca7`) is not on GitHub, so this audit
reads the newest pushed code, not exactly what is live.

## The NexusAI delay is a donor defect, not an Xroga cost

The Batch 2 review found that NexusAI (entry 27) waits for a whole completion, splits it on spaces and sleeps
20 ms per word: about 10 s added to a 500-word answer. That is a bug in the donor, used as a warning. Xroga
does not contain it (checked below), will not import it, and now has a test that fails if the pattern appears.
Per the owner's amendment, NexusAI is dropped as the reference for entry 27.

## What was checked and found

| Area | Finding | State |
|---|---|---|
| Model streaming (`backend/src/ai/openaiCompat.ts`) | Real provider streaming (`stream: true`); each delta goes to the reader with no await in the per-chunk loop | Good. Guarded by test |
| Partial relay (`backend/src/ai/progressChannel.ts` `partialReporter`) | First delta shown at once, later ones batched 150 ms apart. **Defect:** text that arrived less than 150 ms after the last send stayed hidden until the next delta, so a provider pause left the newest words invisible | **Fixed:** trailing flush. Tests added |
| Finished reply paint (`frontend/src/lib/streamText.ts`) | Already instant (one paint, no timer) | Good. Guarded |
| Word-by-word typewriter (`frontend/src/components/terminal/AgentTypewriterText.tsx`) | 22 ms per word component, imported nowhere | **Removed** |
| Greetings and small talk (`semanticRequestPlanner.ts` `planProtocolSocialTurn`) | Answered with no model call | Good |
| Builder skills (`backend/src/ai/builderSkills.ts`) and computer playbooks | Progressive disclosure: catalog line per skill, bodies only when chosen | Good |
| Capability catalog in the planner prompt (`semanticRequestPlanner.ts`) | Every registered capability was sent on every plan. Fine at 12, breaks at 500+ | **Fixed:** registry discovery (below) |
| Deploy check (`backend/src/lib/deployVerify.ts`) | Fixed 3 s pause between checks; a 200 that was not HTML yet re-requested with no pause at all | **Fixed:** 250 ms doubling to 3 s, every failed check waits, last wait stops at the deadline. Tests added |
| Plan gate (`frontend/src/context/TerminalChatContext.tsx` ~3066–3150, `lib/writeWhilePlanning.ts`) | The answer is written in parallel with the planner, but nothing is shown until the planner returns. Time to first visible text = the slower of planner and first token | **Open — needs owner decision** (see next steps) |
| Planner stall hedge (`TerminalChatContext.tsx` ~3093) | A 12 s timer aborts a stalled plan request and asks again | Open: keep until measured; a hedged parallel request would cost a second model call |
| Saved notes before planning (`backend/src/routes/phase1.ts` ~527) | Memory read awaited before the planner call. It is planner input, so it cannot simply overlap | Open: measure first |
| `SOFTWARE_AGENT_MAX_ITERATIONS = 60`, `conversationContext.ts MAX_TURNS = 4` | The second is unused code. The first is a real cap; it needs a checkpoint/resume path before it can be lifted safely | Open |
| Next.js `maxDuration` | None set in the frontend | Good |

## Capability registry (extended, not replaced)

`backend/src/ai/universal/capabilityRegistry.ts` already existed (12 capabilities). It now also has:

- optional discovery metadata per capability: `core`, `keywords`, `operations`, `tools`, `dependencies`,
  `environments`, `compatibility`, and a lazy `load()` for heavy implementations;
- a word index built once at registration, so a request only touches capabilities that share its words;
- `discover(request)`: rarity-weighted match, at least two shared words, greetings select nothing;
- `forPlanner(request)`: the full catalog while there are 40 or fewer capabilities (today's behaviour is
  unchanged), otherwise core capabilities plus the discovered ones;
- `load(id)` once per process, shared by concurrent callers, retried after a failure;
- `recordRun` / `performance(id)`: P50/P90/P95 over the last 256 runs in this process (not durable);
- `run(id)`: readiness, input/output checks, lazy load and timing in one call.

`conversation.respond`, `research.public-web` and `software.implement` are marked core.
Measured in test: 5,004 registered capabilities, a "Hello" planner list holds only `conversation.respond`, and
discovery stays under 5 ms per request (assertion bound; local runs are far below it).

## Regression guard

`backend/src/ai/latencyGuard.test.ts` runs with the normal backend tests and fails on:
split-text loops that wait on a timer (the NexusAI pattern), word-by-word typewriters over received text,
a timer in the finished-reply paint, a first delta held back (barrier test), and any await inside the model
stream's per-chunk loop.

## Not done in this pass, stated plainly

- No live P50/P90/P95 before/after numbers. They need the running API with real model credentials and the
  same prompt set; none are on this machine. Nothing here claims a measured speedup in production.
- The six replacement references for entry 27 (DeepSeek Harness, Vercel AI SDK, assistant-ui, LangGraph,
  Microsoft Agent Framework, Vercel Chatbot) and entries 28–40 have not been source-read yet.
- Nothing pushed or deployed.

## Next steps

1. Plan gate: show the early answer's text as soon as it streams, and retract it only if the plan says the
   turn is a build or action. This removes the planner from time-to-first-text for ordinary questions at the
   cost of a brief retraction on build prompts. Needs the owner's yes because it changes what users see.
2. Trace IDs and timing spans across UI → API → model → first delta, so P50/P90/P95 can be measured.
3. Source-read the six entry-27 replacements and entries 28–40, starting with DeepSeek Harness PTC.
