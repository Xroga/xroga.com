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
