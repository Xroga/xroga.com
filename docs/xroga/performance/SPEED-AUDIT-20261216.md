# Speed audit, Workspace (2026-12-16), first pass

## Model actually used
`deepseek-v4.1-flash-1017` through Zurelay (`ai/models.ts`); the reply's `model` field says the same.
The Zurelay key is limited to that id (403 for others). The newer 1214 build was not tested.

## Direct provider timing (no Xroga code)
| Prompt | Thinking | Total | Output tokens | Tokens/s | Cached input |
|---|---|---|---|---|---|
| 3-sentence answer (3 runs) | off | 3.8 / 8.2 / 12.2 s | ~80 | 14-45 | 0 |
| 3-sentence answer (3 runs) | default | 4.2 / 8.6 / 9.4 s | 88-209 | 28-35 | 0 |
| one-file to-do app (5 runs) | off | 78-100 s | 2,600-2,960 | 29-35 | 0 |
| one-file to-do app (1 run) | high | 121 s | 4,655 | 39 | 0 |

## Production, last 3 days (Cloud Run request logs, includes failures)
| Route | n | median | p95 | max |
|---|---|---|---|---|
| builder step | 124 | 51 s | 366 s | 904 s |
| chat | 68 | 30 s | 167 s | 305 s |
| computer step | 329 | 8 s | 34 s | 100 s |

## Causes found
1. Provider output speed and no prompt caching. Not fixable in Xroga code.
2. Plain repairs were cut off at 240 s and restarted while still writing. Fixed (web 40).
3. A second repair thinks (`high`); two logged runs (61k and 67k characters of thinking) were cut off at 240 s
   and thrown away. Not changed yet: the new `[builder-step]` log will show how often such repairs succeed.

## Checked, no problem found
Computer agent runs a batch of commands in parallel. Builder repairs ask for line edits, not whole files.

## Prompt sizes and reasoning_content (measured in code, 2026-12-16)
- Builder step: system 6,989 characters plus 2,500 to 6,500 for the request and skills (small app); not a cause.
- Computer agent: system about 3,700 characters plus the whole turn history, resent each round; it grows with long jobs.
- Computer agent rounds are sent as ordinary messages, not API tool calls, so `reasoning_content` does not have to be passed back.
- Zurelay only (owner decision): DeepSeek's official API is not being tested.

## Not checked yet
chat prompt and tool sizes, repeated-action loops,
time to first token in production, p95 per task type, before/after comparison, extension (other session).

## One real build, 41 minutes (2026-12-15, from request logs)
- Two write steps ran the full 900 s limit. One had written 100,492 characters; all of it was discarded.
  Fixed (API 4a45196e): files finished before the limit are kept and only the rest is asked for.
- Three parts were sent at once and the third was refused after 90 s (429). The two-at-a-time fix came later the same day.
- About 30 tokens a second throughout, so a site of this size stays slow on this provider.

## Owner decision
Zurelay only (2026-12-16). The DeepSeek official API is not being tested.

## Overnight follow-up (2026-12-16)

### Faults found in production and fixed

| Fault | Evidence | Fix |
| --- | --- | --- |
| Finished answers cut off with "Run failed" | `MODEL_DESTINATION_DENIED` 10 times in 2 days; reason log showed `usage-twice`: Zurelay sends the token count twice | An identical or growing repeat is one receipt; a shrinking or different count is still refused (`ai/zurelayWire.ts`). The computer agent 500s of 12-15 were the same fault. |
| Chart figures broken over two lines | Seen on the live chart | Columns size to their number (`styles/answerExperience.css`) |
| Large repository: files past the 20,000 character map vanished and could be written over | Code reading of `outlineOf` | Every name is listed; definitions fill the room left (`ai/browserBuilderStep.ts`) |
| Edits failing when already applied, or using `...` | Edit cases from OpenCode (MIT) and Aider (Apache-2.0), ideas only | `ai/builderEdits.ts` |

### Measured on the live site

- Plain question: planning 5.3 to 7.3 s, first words 4.5 to 5.8 s into the answer call, written at about 10 s after that.
- Builder: a habit tracker (4 files, 985 lines) took 1 minute; adding and ticking a habit worked in the preview.
- Kept-open database connections: about 110 ms down to 40 ms per call from a test PC after a pause, but **no measurable
  change in production planning time** (5.9 to 6.6 s before, 5.3 to 7.3 s after, very few samples).

### What still costs time, not changed

- The planning call reads about 20,000 characters before any answer. It also picks the presentation format, so
  replacing it risks the five formats. The app already starts an answer alongside it and retries it after 12 s.
- 11 planning timeouts (28 s) on 2026-12-15, on a day the model was slow overall.
- The API runs in us-east4 and the database in Tokyo. Moving either is an infrastructure change and needs the owner.

### Checked and left alone

- Computer agent: calls already run together only when they are reads (same rule as Codex `supports_parallel`).
- Installed but never imported: `winston` (backend), `@huggingface/transformers` (frontend). No runtime cost.
- Five tests fail with and without tonight's changes (productionBridge, qaBoundary, privateR2 reachability,
  universalEntrypoint); 5,985 of 6,015 backend tests pass.

### Not done

- The A to L benchmark matrix with median and p95.
- Source study of the named repositories beyond mini-swe-agent, Codex tool scheduling, OpenCode and Aider edits.
  No new library was added from them. The per-repository record stays in `donor-study/WORKSPACE-REPO-TRACKER.md`.
- Live checks of all five formats: the rich native answer (text, table, chart) and builder output were seen on the live
  site; the others are covered by `presentationFormats.test.ts` and their own tests only.

## Direct model against live Xroga (2026-12-16, afternoon)

Direct: `scripts/xroga/bench-direct.mjs`, Zurelay `deepseek-v4.1-flash-1017`, thinking off, 5 trials, 60/60 passed.
"Worst" is the slowest of 5, too few trials to call a true p95.

| Task | Direct median s | Direct worst s | Live Xroga s (one run) |
|---|---|---|---|
| A simple question | 3.5 | 4.4 | not run |
| B reasoning | 2.8 | 3.2 | 10.9 |
| C long answer | 7.5 | 9.0 | 12.0 |
| D document | 8.7 | 9.2 | 15.4 |
| E data transform | 5.2 | 8.2 | 9.0 |
| F coding | 4.7 | 8.5 | 7.4 |
| G modify an app | 4.9 | 8.2 | build change: plan 4.8, write 11.7, about 60 with the browser test |
| H multi-file app | 14.5 | 19.9 | habit tracker about 60 (earlier run) |
| I one tool | 9.3 | 11.4 | not run separately |
| J three tools at once | 9.8 (3 parallel) | 11.0 | weather for three cities: about 30 to the searched answer, 8 to 38 more for pictures and links |
| K dependent tools | 14.6 | 17.4 | not run (mock tools only) |
| L error recovery | 14.6 | 16.4 | not run (mock tools only) |

Live seconds are the server's `written` time from `[answer-timing]`. One run each, so no live median or p95.
Planning took 5.7 to 9.3 s in these runs and first text 4.6 to 8.6 s; this is the largest difference from the direct model.

### Repository reading
Read at source level for one mechanism each: vercel/ai (tool call parse and repair), pydantic-ai (unknown-tool retry,
deferred tools and tool search), langgraphjs (retry policy). Xroga already corrects an unusable reply once and retries.
Fetched but not read in depth: repomix, ast-grep, xstate, dbos-transact-ts, Effect, restatedev/ai-examples, promptfoo.
Nothing from them was wired.

## Where the planning time goes (2026-12-16)

`[planner-stages]` on the live API: the plan is 39 to 168 output tokens; budget reservation 0.23 to 0.69 s; model call
including settlement 3.4 to 8.2 s; about 0.8 to 1.3 s more outside those two (memory and usage reads are part of it;
not broken down further). The API is in us-east4 and the database in Tokyo, so each database round trip is long.

Direct probe, 10 trials each, median time to first token: 256-token prompt 2.9 s; 4,450-token planner-sized prompt,
cached 3.3 s; uncached 4.2 s; JSON mode off 3.3 s; output limit 600 instead of 8,192 2.8 s. The model's start time is
the floor; shortening the prompt would gain little. No change was shipped.

Remaining options, both needing the owner's decision:
1. Show the early answer before the plan lands, and replace it when the plan asks for search or a build. In five live
   runs this would have saved 0 to 3.5 s on plain answers; the cost is visible replacement on other turns.
2. Run the API nearer the database (infrastructure move).

## Slim planner and direct decision, tested 2026-12-16 (nothing shipped)

12 prompts, direct to Zurelay deepseek-v4.1-flash-1017, thinking disabled, one run each. Small sample.

| Decider | System prompt | p50 | p90 | Notes |
|---|---|---|---|---|
| Current planner | 18,828 chars (rebuilt from source) | 3.99 s | 4.98 s | baseline |
| Planner, slim capability list | 16,361 chars | 4.08 s | 5.61 s | no gain; 2 of 12 decisions changed intent |
| Short router (words / search / plan) | about 300 chars | 3.22 s | 4.09 s | routed all 12 sensibly; gives no answer outline |

The router would save about 0.8 s on a search and add its own 3 s to anything that still needs the full planner,
or need both calls at once (an abandoned call risks held credit). Words-only answers already do not wait for the plan.
