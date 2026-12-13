# The founder's durability and concurrency repos (2026-12-14)

Depth: **code** = the relevant source or command list was read; **surface** = README, docs index or option names only.
No code was copied.

| Repo | Licence | Depth | What it has | For Xroga |
|---|---|---|---|---|
| Temporal (server, TS SDK) | MIT | code (cancel, options), surface (server) | workflow history, activity heartbeats, cancel types, signals, queries, updates, versioning, schedules | taken: record a step before it runs. Not taken: server, signals, schedules |
| DBOS Transact TS | MIT | code (step loop), method list | recorded steps, recovery on start, retries with backoff, queues, schedules, cancel, resume, fork, rewind, streams | taken: record and resume. Missing here: fork or rewind a task, scheduled tasks |
| Restate | Business Source | surface | durable handlers, virtual objects, timers | nothing; licence bars reuse as a service |
| Hatchet | MIT | surface (docs index) | DAGs, concurrency keys, rate limits, priorities, durable sleep and events, cron, replay, webhooks | missing here: cron and webhook triggers, replay of a failed run |
| BullMQ | MIT | code (command list, stalled check) | priorities, delays, flows, deduplication, schedulers, stalled-job recovery, rate limits | taken: deduplication |
| NATS JetStream | Apache-2.0 | surface (option names) | ack and redelivery, backoff, duplicate window, pause | nothing beyond the above |
| pg-boss | MIT | docs | singletonKey, throttle, debounce, heartbeats, dead letter | taken: singleton while running. Missing here: a dead-letter list of failed tasks |
| Graphile Worker | MIT | code (job_key rules) | job_key replace or dedupe, cron, LISTEN/NOTIFY | taken: identical key returns the existing job |
| tmux | ISC | code (commands, daemon) | detached server, sessions, attach, capture-pane, send-keys, wait-for, pipe-pane | taken: list what is running; commands outlive the window. Missing: reattach and read output after the helper restarts |
| Terminus | - | not found | - | - |
| systemd | - | not read (checkout failed on Windows) | - | - |
| Playwright, Playwright CLI | Apache-2.0 | surface (command list, skill files) | named sessions, state save and load, tracing, video, request mocking, test generation | belongs to the browser operator, another session's area |
| Octop Browser | MIT | surface (README) | direct CDP, stable refs, levelled DOM, profiles | same: browser operator |

Not built from this list: scheduled or triggered tasks, parallel multi-task queueing, reattaching to output after a
restart. The first needs something running when the tab is closed.
