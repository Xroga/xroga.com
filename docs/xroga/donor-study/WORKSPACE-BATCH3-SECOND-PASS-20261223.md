# Workspace Batch 3, second pass (repositories 41 to 60)

2026-12-23. The owner rejected the first pass, which had read only core files. This pass read further into each repository, compared
each capability with Xroga and built what was missing. **It is still not every line of every file.** What was read and what was not is
stated for each repository. The first record stays valid: `WORKSPACE-BATCH3-20-REPOS-20261223.md` (live at 67020abf3).

State of the second pass: **live at a9789c1ee since 2026-12-23** (API revision `xroga-api-build-a9789c1e`, web `xrogaai-254tce67t`), together with the computer agent’s a0d6106a5. Rollback: 67020abf3. Not tried with the real model or a signed-in account.

No donor code was copied. 41 (commercial terms) and 43 (Elastic 2.0) gave ideas only.

## A fault found on the way

Scheduling a task from chat never worked on the live site: the website called an address the API did not serve. It is served now, and a
test ties the two together (`routes/scheduledTasks.test.ts`).

## Per repository

| # | Read in this pass | Built from it | Already in Xroga, or left out and why | Not read |
| --- | --- | --- | --- | --- |
| 41 open-connector | runtime API document, polling triggers, trigger upkeep, file transit, action runner, idempotency, its 1,792 providers | Tasks that act once for each new email, order, row or post; files to and from connected apps; open public services without a key | Idempotency: approval digests. Hiding named inputs in run logs: inputs are not logged | The provider definitions one by one |
| 42 open-agent-connector | MCP, connection, idempotency, policy, redirect and action services | An app whose sign-in ended says so and can be connected again | Policy, redirects, idempotency are there | OAuth service beyond its signatures |
| 43 nango | circuit breaker, webhook forwarding and dispatch, locks, sync jobs, paging, record keys and merging, MCP client | Lists with more pages are read on; what was seen is kept by key | One shared refresh and leases are there. Its queue and worker fleet need paid infrastructure | Postgres record stores, proxy service, sign-in modules, orchestrator client |
| 44 fastmcp | code mode, choices, forms, approval, generated pages, caching, response limits, errors, OpenAPI routing, start of uploads and transforms | Answers offered as buttons; a long result keeps its end; Builder rules for tools made from an API and tools that show a page | Approval, tool search are there. Code mode runs model-written scripts: needs an RFC (INV-02) | Proxy, skills provider, authorization, most transforms |
| 45 mcp-use | tool errors, server manager, task manager, tool loop, code executor | A refused app read goes back to the model with the app's reason and is corrected | Script execution as for 44 | The agent class, tool result parts |
| 46 inspector | connection diagnostics, client configuration import, import strategies, schema checks, scopes | Pasted setup text or a command fills in a custom MCP server and never keeps a key; schema rules every client accepts | Sign-in discovery is there | Its CLI, remote mode and sign-in code |
| 47 github-mcp-server | tool list, search, sanitising, lockdown, information flow, the repository skills | Working guides for 16 kinds of app job; reads that follow on (run, job, log); hidden text in pages and messages removed | One commit for many files is there | Each tool's implementation |
| 48 supabase-mcp | issues, logs, advisors, SQL confirmation, API client, functions, branches | The Builder sees the tables, advice, functions and last day of errors of the person's own project | Development branches cost money by the hour: not offered. Function source is not read, only names and access | Its app views |
| 49 executor | context, webhooks, background, MCP, data and part of testing, accounts, pages, identity | Builder knowledge: resumable jobs, webhook repeats, additive migrations, provided values | The minute tick does its scheduling | Deployment, source modules |
| 50 agent-tools-mcp-hub | tool list, addresses of the eight tools without a key | Some of the sixteen open services | Keyed tools go through Connect Apps | Tool bodies |
| 51 awesome-mcp-servers | list and checks | Searched by the Builder already | A list, no code to take | The servers it names |
| 52 awesome-mcp-connectors | most of the list | Searched by the Builder already | A list | The connectors it names |
| 53 openapi-directory | index | API search already uses it | Descriptions are read live when needed | The 3,992 descriptions one by one |
| 54 public-apis | list and format check | Some of the sixteen open services | A list | The services it names, except those built |
| 55 repomix | file changes, data truncation, splitting, sorting, tree, skill packing, safety, history | Embedded data is taken out of repository text; more kinds of project recognised | Repository map and key check are there | Its CLI and website |
| 56 codeindex | repository map, test map, dead code, ranking, reasons, part of edits and deltas | Which tests cover a file; which files nothing uses | Map, ranking, edits, dependents are there. Unused functions inside a file are not reported | Language parsers |
| 57 repo-to-skill | effects, invariants, router, gaps, entry points, manifests, secret and spec checks | Project profiles for more languages | Skills are written by the Builder's own rules | Part of the writers |
| 58 repo-radar-mcp | server, scoring and GitHub client, whole | Several repositories put side by side | Scoring was built in the first pass | Nothing of substance |
| 59 skillet | suggestions, project, search, index, annotations, discovery | More project kinds | Skill search is there. Notes on skills: Xroga's rules are its own files, so there is nothing to annotate | Its publishing commands |
| 60 context7 | MCP server, arguments, descriptions, code tools, skills, start of the CLI | What breaks between two versions of a package | Versioned documentation is there. Documentation is read from the package itself, so no rank of outside sites is needed | SDK, rest of the CLI |

## Where it is

- Chat: `ai/openData.ts`, `answer-choices.tsx`, `routes/scheduledTasks.ts`, `newItems.ts`, `scheduledPrompts.ts`.
- Connected apps: `appFiles.ts`, `appPlaybooks.ts`, `businessRead.ts`, `businessAction.ts`, `mcpSetup.ts`.
- Builder: `databaseLook.ts`, `packageDocs.ts`, `openSource.ts`, `codeMap.ts`, `builderSkills.ts`.

## Third pass, 2026-12-24

The owner asked for what was still open to be read, built and wired, with speed first. **Live at b40513990 since 2026-12-24** (API revision `xroga-api-build-b4051399`; website unchanged; rollback a9789c1ee). Not tried with the real model or a signed-in account. Again, not every line of
every file was read; the last column says what is left.

Two faults found on the way:

- **The Builder never saw the person’s database.** Tables, advice and error logs were refused by Xroga’s own transport after Supabase had
  answered, because it accepted lists only and these answers are objects. The second pass guessed at missing rights; that was wrong.
  `ai/databaseReads.test.ts` now goes through the real transport.
- An app list was read one page at a time by the model, and totals were worked out by the model.

| # | Read in this pass | Built from it | Left out and why | Still not read |
| --- | --- | --- | --- | --- |
| 41 | tool surface, streaming argument parser | A second request for short model calls that are held (`stallRace.ts`) | | Provider definitions one by one |
| 42 | start of sign-in | | Sign-in goes through the provider | Rest of its OAuth service |
| 43 | paging, checkpoints, locks, stored-result queries, management tool, outline of the proxy | Whole lists read without a model turn, exact counts and totals, questions asked of long lists (`resultData.ts`) | Record stores and queue need paid infrastructure | Record stores, sign-in screens |
| 44 | code mode, bulk caller, compact schemas, tool search, its ranking by an outside model, outlines of proxy, authorization and skills | Several app reads at once; lists shown as tables | Ranking by an outside paid model; hosting servers for others | Proxy and authorization bodies |
| 45 | code executor, events client, agent outline, tool result parts | Encoded mail bodies are read as words; file bytes are named, not shown to the model | | Its older LangChain agent |
| 46 | event subscriptions, typed arguments, configuration checks (outlines and part of the bodies) | Instant alerts from connected apps (`taskTriggers.ts`) | Values typed by the tool’s schema are there | Load tests, skill conformance |
| 47 | table output in full, job-log tail, sanitiser outline | Tables for lists | Hidden text is removed already | Bodies of most tools |
| 48 | function source, destructive SQL check in full, app view wrapper | The Builder reads the code of an edge function; a file that holds a key is named, not shown | The Builder’s own check covers destructive SQL | Its app views |
| 49 | app cache in full, testing, deploy and page guides | The app catalogue answers from its kept copy while a new one is read; Builder rules for tests, settings and caches | | Accounts and MCP guides in full |
| 50 | SQLite and pull-request tools in full, list of the rest | | Its tools are thin calls of services Connect Apps has | Other tool bodies |
| 51, 52, 53, 54 | nothing new to read | Searched live by the Builder | Lists of others’ work | The projects they name |
| 55 | splitting, archive download, technology detection (part) | | Repository reading is there | Its CLI and website |
| 56 | unused-code report (first half of the file) | Functions nobody names are listed with file and line (`codeMap.ts`) | | Language parsers, deltas, edits |
| 57 | effects, gap filling, documentation signals | | Word lists for risk: Xroga does not route by words | Writers |
| 58 | whole, in the second pass | | | |
| 59 | suggestion walk, manifest outline | | Following links between skill repositories by itself: untrusted text | Publishing |
| 60 | code tools and code tasks | The published code of an npm package is searched at the version in use (`packageDocs.ts`) | Index held by a paid service; the files are read directly | SDK, admin server |

Speed, measured:

- Before the model chooses an app read, calls that waited for one another went from 6 or more to 4 (`appReadSpeed.test.ts`), and the second
  listing of connected apps is gone. An approved action also makes its last two checks together. Every check still runs, and nothing found
  is used before its check has passed.
- Held short model calls: of 275 live plans half answered within 8 s and one in ten only after 24 s; a second request now goes out after 6 s. The person pays once; Xroga pays
  the provider for the extra one now and then.
- Source search on real packages: express 0.6 s, react-dom 1.3 s, zod 4.0 s.

Checks: type check clean; all 828 backend test files run. 23 files have failures, and each failing test also fails on the live version a9789c1ee. The website is unchanged.

## Open

- Model-written scripts do not run on Xroga’s server, by the owner’s rule and INV-02. Code in an answer runs on the reader’s own device in the
  sealed run frame (12 languages); questions about app data are answered by data queries that run no code.
- Instant alerts stay switched off, and are not offered, until the provider’s webhook signing secret is set (`COMPOSIO_WEBHOOK_SECRET`). Until
  then new items are asked for on a schedule.
- Signed-in runs wait until all batches are finished, as the owner asked.
