# Workspace Batch 3, second pass (repositories 41 to 60)

2026-12-23. The owner rejected the first pass, which had read only core files. This pass read further into each repository, compared
each capability with Xroga and built what was missing. **It is still not every line of every file.** What was read and what was not is
stated for each repository. The first record stays valid: `WORKSPACE-BATCH3-20-REPOS-20261223.md` (live at 67020abf3).

State: **live at a9789c1ee since 2026-12-23** (API revision `xroga-api-build-a9789c1e`, web `xrogaai-254tce67t`), together with the computer agent’s a0d6106a5. Rollback: 67020abf3. Not tried with the real model or a signed-in account.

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

## Open

- Running model-written scripts on a server (44, 45, 49) is the one large capability not built. It needs an RFC and a safe place to run.
- Composio's own push of new items needs a signing key only the owner can create; new items are asked for on a schedule until then.
- Reading a Supabase project's advice and logs may need more rights than the present sign-in has. Then the Builder is told it could not be read.
- Signed-in runs wait until all batches are finished, as the owner asked.
