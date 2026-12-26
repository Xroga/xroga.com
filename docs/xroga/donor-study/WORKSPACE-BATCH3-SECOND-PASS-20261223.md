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

## Fourth pass, 2026-12-24: does the Workspace know

The owner’s point: an ability that the model is not told about does not exist for the person. Every ability of this batch was followed from the
text the model reads to the code that does the work. **Live since 2026-12-24 at 4f9571836.** Not tried with the real model or a signed-in account.

Weak links found and repaired:

- **Answers did not know that Xroga works later by itself.** Reminders, regular tasks, alerts and work for each new email or order were known
  only to the first decision, not to the text every answer is written with. The registry texts for web search, connected apps, attachments
  and building were general phrases; they now say what is really done. Own MCP servers are named only where they are switched on.
- The Builder was not told that `search: unused files` also lists functions nobody uses, nor when an upgrade look-up helps.
- `ai/universal/abilitiesTold.test.ts` ties each ability to the text the model gets, so one cannot be added or lost in silence.
- **Instant alerts switch themselves on.** The server reads the signing key from its own project at the provider, and registers Xroga’s address
  when a person turns the first alert on (`composioWebhookSecret.ts`). An address of somebody else is never replaced, a post from outside
  registers nothing, and the key is never logged. A person still confirms each alert once.
- **A loop.** A task that writes into the place it watches would have answered its own entries for ever, once a minute with instant alerts.
  The step that picks the new things is now told what the task writes itself.
- **Hidden characters** in mails, comments and files of connected apps reached the model. The third pass said this was removed already; that
  was wrong. They are removed now, and the marks Hindi, Urdu, Persian, Arabic and emoji need are kept.
- `lib/xrogaCapabilities.ts`, a word-matching file nothing used, is gone.

Cost to speed: the texts told to the model grew by about 1,900 characters over all of them, near 450 tokens, with no extra model call.

Read further in this pass (parts of files unless it says whole): 41 action policy, run summaries, value casting. 43 tool search, proxy
service, task queue, part of the record store and of the connection service. 44 code mode, caches, part of the server proxy. 45 the run loop of
the older agent and the tool loop (whole). 46 event settings. 47 the sanitiser. 48 destructive SQL, debugging and confirmation tools. 49 accounts guide and
service. 55 module list and search tool. 56 delta, edit and symbol graph. 57 attribution of effects. 59 the suggestion walk. 60 code tools, server
instructions, upgrade guide.

Still not read: 41 and 50 most tool definitions; 42 most of its sign-in; 43 sign-in screens and most of its services; 44 sign-in proxy; 45 the client
and inspector; 46 its web, terminal and command-line programs; 47 most tool bodies; 48 app views; 49 most of its host; 55 its website; 56 the language
parsers; 57 most language readers; 59 publishing; 60 the SDK and admin server. 51 and 53 are lists of links to other projects.

## Fifth pass, 2026-12-24: reading on, and what it showed

**Live since 2026-12-24 at 4f9571836.** Everything here was written for Xroga; no code was copied.

Built and wired:

- **47, GitHub MCP server (MIT), its job-log tools:** the Builder can ask for `docs: checks` and gets what failed when GitHub last tested, built or
  deployed the branch, with the part of each log that says why (`githubChecks.ts`). The log is fetched without the person’s token, from GitHub’s two
  log hosts only. Tried on a real failed commit of a public project through the `gh` program: this showed that projects with more than 100
  checks hid the real failure on a later page, now read. Not tried with a person’s own GitHub connection.
- **48, Supabase MCP server (Apache-2.0):** `docs: database logs` also reads sign-in and storage errors and the health check. The log queries were
  accepted by the real service; the health check was tried only against a stand-in.
- **48, its destructive SQL check. A safety gap of ours:** a connected database is asked through one tool whose name says “query”, so it counted
  as a read, and reads run without asking. SQL that deletes would have run without a question, unless the provider marked the tool as destructive.
  Now the SQL decides (`sqlChange.ts`): a change is refused as a read and goes to the approval of a change, where it was not possible before.
  The check reads the text once, so very long or broken SQL cannot hold the server up. A SELECT that calls a function which changes data cannot be seen from its text.
- **46, MCP Inspector (MIT):** ids above 2^53, as adverts and messages have, were rounded, so the next step used a wrong id. They stay exact both
  ways (`exactJson.ts`).
- **49, executor, its call log:** text cut in the middle of an emoji, or holding a null character, made the database refuse the whole save (confirmed
  on Postgres). Repaired where every save leaves (`config/supabase.ts`).
- **55, repomix (MIT):** pictures and fonts kept inside a file filled the model’s request. The model now sees a short name, and its reply gets the
  data back, so no edit loses the picture (`embeddedData.ts`). Repomix only cuts it off.
- **56, codeindex (MIT):** what uses a file is found for 11 more kinds of language, not only JavaScript and Python (`codeMap.ts`).
- **57, repo-to-skill:** the outline of a repository names the web addresses each file answers.
- Both the answers and the Builder are told of these, tied by `abilitiesTold.test.ts`. The build panel names these look-ups for what they are.

Looked at and not built: 44 and 45 code mode, because model-written scripts do not run on our server. 56 change coupling, because it needs one GitHub
request per commit. 44 and 47 server plumbing, 45 client plumbing, 60 its trial of instruction texts, 43 connect screens and 46 terminal forms, because
Xroga has its own or has no use for them.

Read in this pass, in whole or in part: 41 MCP tools. 43 failure screen, texts and fields of its connect screens. 44 response limits, client and server
caches, part of authorization; its proxies by outline only. 45 connector, manager, session, HTTP transport, request queue. 46 forms, form schema,
arguments. 47 job logs, find duplicate, issue status, lockdown, code quality, dependencies; its tool list. 48 advisories, logs, secrets, issues, SQL
check. 49 schedules, webhooks, part of approvals, half of its call log. 55 tech stack, base64, part of file handling. 56 imports, test map, coupling.
57 effects, web, JVM, workflow and infrastructure readers; patterns of Go and Rust. 59 prompts, part of suggest. 60 half of its API, prompts, half of
its instruction trial.

Still not read: 41 and 50 most provider definitions; 42 most of its sign-in; 43 most of its services; 44 sign-in proxy and client in full; 45 its
React parts and inspector; 46 its web and terminal programs and daemon; 47 most tool bodies and its inventory; 48 notebooks, branching and app views;
49 most of its host and its packages; 55 its website; 56 the language parsers; 57 command-line and Python readers; 59 publishing; 60 the SDK and
admin server. **So the batch is covered repository by repository, but it is not true that every line was read.**

Checks: type check clean for the server and the website. All 835 backend test files ran. The 73 that touch connected apps, tasks and routes ran again
after the last edit of the SQL check. Failing names are those that fail without this change too, for example because the production key service is not set up on this
computer. One more file, `existingSource/change/golden.test.ts`, needs 70 seconds alone and was cut off by the time limit under load; it passed three times out of three with enough time.

## Release, 2026-12-24

Live: 4f9571836, which also holds the computer agent's 97fa29e19. API revision xroga-api-build-4f957183 with job and fence, website
dpl_2GEZ6DP7fHxtc4rmgP8MAHpJqcJR. Way back: revision xroga-api-build-97fa29e1, its fence 97fa29e19de254a43e3cd24c87e705d179a979dd, the job of that
version, and website dpl_CVncuEWEKsgPwXjCiBhq6VSCVgrv. Seen after the switch: health, pages, minute ticks, sign-in still required, no server error in the first minutes.

## After the release: what Xroga still refused or cut short, 2026-12-24

The owner asked that nothing end in "Xroga cannot support that". Live since 08:53 UTC on 2026-12-24 as 018d3e0a4:

- Several app jobs in one message work again. The first decision sends such a message to read and act together, and the route refused every
  one of these, because the saved engine for it had lost its caller in ae0d54c32. The model now splits the message into steps, in any language. Up to 20 steps.
- Public facts found on the web, the earlier conversation when the message points back to it, and attached files can be used in those steps.
  An attached file and a look into an app now go together. What is asked beyond apps is offered as the next step, not dropped.
- An action made only from the person's own message follows their normal permission. One made from app data, web findings or the conversation
  is always shown first, also with Full access, because such text can be written by anybody.
- What one step hands to the next: 200,000 characters, was 8,000. The same for the event that starts an automation, such as a long email.
- Arguments of an app call: 120,000 bytes, were 24,000 and 20,000 characters. Waiting for an app: 180 seconds, was 30.
- Builder: 25 attached documents in full, were 8 and 60,000 characters. Stop closes its request; before, five live ones stayed open for an hour.
- SQL look-ups are sent with the database's own read-only switch where the tool has one, so a change hidden in a function is refused by the
  database. SQL asked for as a change always asks first.

Limits that remain: tools without a read-only switch are judged by
the text of their SQL. Not run signed in: connected apps, the split by the real model, and a real approval in the middle of a run.

Release: 018d3e0a4 (1b22cdcec with the computer agent's live 1b5cc91d1 merged). API revision xroga-api-build-018d3e0a, job and fence. The website stays on the
computer agent's deployment of 1b5cc91d1, whose files are the same. Way back: revision xroga-api-build-1b5cc91d, fence 1b5cc91d1e073ba17dc540a1ea6b3291566c356d
and the job of that version. Seen after the switch: ready, sign-in still required, pages, minute ticks 204, no server error in the first two minutes.

## The first signed-in run (2026-12-24), committed and not live

Request, from the owner's own signed-in Chrome: "Look up the subjects of my 3 latest emails in Gmail, then create a Google Doc called Xroga test
that lists those subjects". Nothing was sent, created, deleted or paid; the prepared action was cancelled.

- First try: the person saw "[[more:apps]]" and nothing was done. The provider had put a zero-width space before the reply, so the marker was
  not recognised. Of 13 saved replies that day 2 began with one, and none in the ten days before. It is now taken off where every reply enters.
- Second try: the three subjects were right and the run stopped for approval, after 98 s. But the prepared action was a Gmail draft, not a
  Google Doc. Only "Gmail" was recognised as an app name, and the picker could not say that nothing fits. A step now carries its app, and the
  picker names the app that is needed. With the real model and made-up tools: 18 of 18 right.
- The first decision also wrote web searches for things inside a person's own apps ("stripe unpaid invoices"). The split now names the public
  facts it needs: 20 of 20 right.
- Attached files are still there for steps after an approval, for 20 minutes from the last step. After a restart they are gone, and the run says so.
- The minute tick cleans storage every six hours: unfinished uploads, their reservations and started deletions. Finished files are not touched.
  Its first run live removes two uploads of 2026-10-27 that were never finished.

Not run signed in: these corrections themselves, an attached file across a real approval, and the storage clean-up.

## Open

- Model-written scripts do not run on Xroga’s server, by the owner’s rule and INV-02. Code in an answer runs on the reader’s own device in the
  sealed run frame (12 languages); questions about app data are answered by data queries that run no code.
- Signed-in runs wait until all batches are finished, as the owner asked.

### Released 2026-12-24 as fd83f1eaa, and the second signed-in run

- API `xroga-api-build-fd83f1ea`, job and fence on the same commit; website `dpl_7nVyX6JsW7VSyENy24uRYxMDNunK`. Rollback is both parts together: API `xroga-api-build-e4606c99` with website `dpl_Gh1FG9x52tw1SY9kQc7jf5x96ZnQ`.
- `/ready` is ok on every check. The first storage clean-up ran: 2 unfinished uploads, 2 reservations, 0 deletions.
- The same request (3 Gmail subjects, then a Google Doc) finished in 1 min 43 s: no raw marker, right app, one Google Doc "Xroga test" created.
- What this run does not prove: a computer was connected, so the computer helper did it as two separate app requests. The multi-step app run (`businessWorkflowRuns.ts`), a file across an approval, and the missing-app offer are still not tried signed in.
- Open: on that route the text read from the mail travels inside the second request, so the action is not marked `forceConfirmation`, and with full access it runs without being shown. The multi-step run always shows such an action. **Decided on 2026-12-24, see below.**

## Direct work in connected apps, 2026-12-24 (built, not live)

The owner asked for app work as fast as in other products, with the model wired to the app, no permission questions in Full access, and each
step shown so that it can be stopped. Design, risk and measurements: `docs/xroga/rfcs/RFC-004-direct-app-work.md`.

- The model does the whole job in one conversation (`appWork.ts`): two or three model turns where it was at least seven.
- The tool search is no longer repeated before each app call, in every permission mode.
- Work in several apps goes straight to the server, also with a computer connected.
- Stop works for app work, and the answer is saved when the page was closed.
- Full access asks only about payments, keys, passwords and card details. Runs started by an outside event still ask.

Not tried signed in: all of the above.

### Released 2026-12-24 as 5047ec379

- API `xroga-api-build-5047ec37`, job and fence on the same commit; website `dpl_3tq2YuxiWdouZbLNL3MYBE4QscEf`. Way back, both together: API `xroga-api-build-fd83f1ea` with website `dpl_7nVyX6JsW7VSyENy24uRYxMDNunK`.
- Seen after the switch: ready on every check, sign-in still required, pages answer, no server error. Direct app work is not tried signed in.

## From the chat bar to the model, 2026-12-24 (built, not live)

The owner asked whether each message reaches the model, and for no planner, an instant Stop, and "continue" from the same place. Traced in the code:

- A message goes to the model first, and that call answers it or names the worker. The separate planner ran first only with a project open. Now the
  first call handles that too (`[[more:repo]]`), and is asked once more when it broke off. The planner is the last resort after that.
- **Lost messages:** a message sent before the one before it was answered dropped the earlier one from what the model read. Both stay now.
- **Stop and continue:** the model saw only "You stopped this reply." It now gets the words so far and the finished steps, and is told not to repeat them.
- **Lost connection:** the page said "Request could not start" while the server went on. It now waits for that reply, looking every 2 seconds.
  Half-written words are no longer saved as the answer, and a reload no longer calls a running reply stopped.
- **Send button:** while something runs it is Stop, and it is the arrow as soon as a next message is written. No button was added.

Routing with the real model: 17 of 17 cases right, in English, Hindi and Urdu, among them "build muscle", "kitchen blender" and "Open Blender".
First words came after 4 to 31 seconds with six requests at once; the provider holds requests, so 5 seconds is not certain.
Not tried signed in, and the button was not looked at in a browser.

## Closing check of batch 3, 2026-12-24

Every module built for batch 3 is reached from the running API or website (imports followed from `backend/src/index.ts` and the pages).
One gap was found: a person could add an MCP server of their own, but its tools reached only the browser extension, never the chat.

- With Full access, the chat now offers them (`appWork.ts`): only tools whose exact definition the person approved. Reads run; every change shows
  its card first, as the review page promises. Not live. In the other permission modes the chat does not offer them yet.
- `XROGA_CUSTOM_MCP_EXECUTION` is not set in production, so nothing of a custom server runs anywhere. Its RFC asks for a security review first.
  Turning it on is the owner's decision. The table it needs exists.

Work of the other developers (branch `claude/elastic-ptolemy-912854`: Composio apps and batch 2; it left this line on 2026-12-15 and is not live):

- 202 commits there and 461 here since then; a trial merge gives 25 conflicts in code outside the extension, most in connected apps and the planner.
- Built on both sides: splitting a request over several apps, reading then acting, app choice by the model, and saved permissions that
  production could not read. Only there: connecting an own HTTP API, Reconnect, plain read results. Not rebuilt here.
- Both sides have an RFC-004: here `RFC-004-direct-app-work.md`, there `RFC-004-custom-api-connect.md`. One needs a new number at the merge.

## One Workspace: the Composio and batch 2 work joined, 2026-12-24

The owner decided on 2026-12-24 to merge everything and switch it on. `origin/claude/elastic-ptolemy-912854` (`558f87321`) is merged here; that
branch itself was not touched. 29 files clashed. Where both sides had built the same thing, one way was kept:

- Splitting a request over several apps: ours (`appSteps.ts`). Theirs (`plannedWorkflowSteps`, `appSteps` in the plan) is removed.
- Showing words early while planning, the builder look-up loop and its stop rule: ours.
- Time limit of a model call: theirs. It counts silence, so a long answer that is still being written is not cut off.
- Which app is meant: theirs (`appIntent.ts`), with the planner's plain description of the operation used for the search, also in direct app work.
- New from their side: connecting an own web API, Reconnect, plain read results, reads that run side by side in a workflow, the latency guard tests.

Added at the merge: own web APIs in direct app work; tools of own MCP servers in every permission mode (`ownMcpTools.ts`), with the planner told
their names. Every change on an own server asks. Their RFC is now RFC-005. The security check is in `docs/xroga/security/rfcs/RFC-CUSTOM-MCP-EXECUTION.md`.

### Released 2026-12-24 15:51 UTC as afad56fd8

- API `xroga-api-build-afad56fd`, job and fence on the same commit; website `dpl_5etTZBdmvXL5cjF5NEMD6yf6iowu` (built from ffcc4684b, same website code).
- `XROGA_CUSTOM_MCP_EXECUTION` and `XROGA_CUSTOM_API` are `on` in the service and the job; table `custom_api_connections` is applied.
- Way back, all together: API and job `ffb79716`, fence `ffb79716f0e4f49cb76fd1bb6b97d84b0a5e4bec`, website `dpl_5XGBhzvY8VYmYYShEmLE96fr9QPW`. Or only switch a flag off.
- Release trap: `gcloud ... --format=export` writes `value: on` without quotes and the import refuses it. Quote `on` before `services replace`.
- Found by the full test run and fixed: "a Google Doc" was not recognised as Google Docs in the merged app choice; a damaged or revoked
  permission row fell back to the last remembered choice instead of asking.
- Tests: 853 server and 449 website files. Run them with `NODE_ENV=test`: the key-store failures noted earlier for this PC came from its absence.
  Not passing here: `qaBoundary.security` (no test browser installed) and `tableResources` (needs its own runner).
- After the switch: ready, scheduled ticks 204, sign-in required, pages answer, no server error. Not tried signed in: own APIs, own MCP servers,
  Reconnect, direct app work. The repository on GitHub does not have this work yet.

## Sixth pass, 2026-12-25: the parts still open

**Live since 2026-12-24 20:11 UTC as 7774eef83, not pushed.** On branch `claude/workspace-batch4-20261215`, built on 6fb1c71b2. Written for Xroga; no code was copied.

Built and wired:

- **49 executor, own web APIs (`customApi.ts`, `customApiGraphql.ts`):** a GraphQL API is connected by its address alone and asked for its own
  actions. Tried live, reading only, with AniList (63 actions), Countries (6) and Rick and Morty (9). Changes that an API groups under one name
  are classed one by one; a change whose result can hold further changes asks as an administrative one, and money words in it are refused. Forms, files as
  parts, lists and objects go out as the description says. A busy API is waited for on reads, a refusal is told with its reason, and lists are
  read to the end.
- **46 inspector and 49, answers of tools (`mcpAnswer.ts`, `exactJson.ts`):** a tool's answer is opened: data once, files downloadable, a failed tool is a
  failure; ids above 2^53 stay exact for own MCP servers and own web APIs too.
- **60 context7 (`packageDocs.ts`):** the Builder reads source and upgrade notes for Python packages, Rust crates and any public GitHub project.
- **56 codeindex (`codeMap.ts`):** aliases and workspace packages are followed; unused functions are found in eight more languages.
- **41 (idea only) and 50:** packages of ten languages and Docker, and data sets by DOI.
- **48 Supabase:** the database look tells file buckets and migrations. SQL with a quoted name and no space, or a comment ended by a carriage return,
  is seen as a change (`sqlChange.ts`).

Read, in whole or in part: 42 sign-in service (whole). 43 retry rules; its services by name only. 44 result parsing, start of caching and of the OpenAPI
director; the sign-in proxy by outline. 45 session, React hook, tool search, server manager. 46 arguments, output, dispatch, completion. 47 tool search,
job log reader; tool descriptions. 48 database, storage, notebook tools, SQL check. 49 OpenAPI, GraphQL, MCP catalogue, errors, skills, half of
schedules, start of webhooks, sign-in challenges. 55 its website's repository reader. 56 seven language readers, unused code, imports. 57 effects, entry points, Python
command line, manifests, suitability, phases, web and half of workflow readers, gate words, start of execute. 59 discovery, ranking, resolve. 60 SDK client,
code tasks and tools, part of its server.

Looked at and not taken: 43 services, 44 sign-in proxy and 60 admin server run those products themselves. 45 and 46 screens: Xroga has its own.
47 tool bodies: reached through the connected GitHub app. 48 branches cost money by the hour. 49 webhooks: Xroga has its own alerts. 57 gate words: a word
list, which the owner does not want; its script runner: user code does not run on our server. 59 publishing: no use here.

Never opened or only listed, so not claimed as read: most provider definitions of 41 and most tool bodies of 47 and 50; 43 services; 44 proxy bodies; 45 inspector; 46 web and
terminal programs; 48 app views; 49 most of its host; 57 pipeline, emit, validate and the other readers; 59 publishing; 60 most of the admin server. 51 and 53 are lists of links and descriptions.

Checks: type check of server and website clean, website lint without errors. All 854 server and 449 website test files ran before the merge of the live commit; four failed for reasons of this
computer: `qaBoundary` and `voicePcm` need a browser that is not installed, `tableResources` has its own runner, `leftOpen` passes alone. `customApi` was being edited during that run and passes.
After the merge both type checks and 17 server test files around the changes ran again and passed. Not tried with a signed-in account.

## Seventh pass, 2026-12-25: the parts named as unread

**Live since 2026-12-24 21:00 UTC as b4e92d70b, pushed on its own branch at 2e59f47de.** Commits 7d8c6aa37, c3751923b, 96d8bf267 and 384fa041f, with the live 78a52a5ac merged. Written for Xroga; no code was copied.

Built and wired, all in own web APIs (`customApi.ts`, `customApiDescription.ts`):

- **A web API is known by its address alone.** Its own description is looked for, then the public directory (53).
- **More than one key.** 84 of the services in 43 need a second key, an app id or a version header. They are saved encrypted with the key. A refused key
  is told right after connecting.
- **The right action in a large API.** The 12 actions shown to the model are ranked by the request; the idea is from the search in 41. With the real descriptions of GitHub,
  Stripe and Spotify, read without a key, the right action was among the 12 for 21 of 21 requests.
- **Sign-in with a client id and secret.** Services that read only JSON, want an audience, or give the token another name or put it inside another field.

How far each repository was gone through. Three different things, not to be mixed up:

- **Every entry counted by a script:** the 1,866 service definitions of 43; 1,799 of the 1,838 service folders of 41 (39 could not be read by the script) with their 19,230 actions.
- **Opened, whole or first part:** search, cache, streaming and set-up of 41; parts of the agent tools of 43; status, sanitizing, cache and errors of 47; the 20 remaining tools of 50.
- **Only file names, first comment and exported names:** most of 43 to 46, 48, 49, 55 to 57, 59 and 60, screens and admin servers included. The function bodies of these files were not read,
  so an ability that shows only inside a body can have been missed.

Not built in this pass, built in the eighth: signed requests (27 services in 41), sign-in with a user name and password for a token (part of the 85 two-step services in 43), XML answers as data (47 services in 41), browser sign-in for own APIs.
Wait headers used by one to three services each: a growing wait covers them. Servers, command lines, sign-in proxies and admin screens run those products themselves.

Checks on the released code: type checks and website lint clean; 854 server test files (6,466 tests passed) and 451 website test files (2,453 passed). Four files failed in the full run for reasons of this computer: `qaBoundary` and
`voicePcm` need a browser that is not installed; `tableResources` passes in its own runner; `leftOpen` passes alone. Live: health, pages, minute ticks, 401 without sign-in, no server errors. Not tried with a signed-in account.

## Eighth pass, 2026-12-25: what the seventh had left

**Live since 2026-12-25 10:03 UTC as 5408b296f, pushed on its own branch.** Commits d61d3d8b2, 57f09c042, afa5b4505, 3a6995090 and the ones after it, with the live ae3a9d4bd merged. The migration `20261225090000_custom_api_sign_in.sql` is applied. Written for Xroga; no code was copied.

Built and wired, from the server to the Plugins page (RFC-005):

- **All four pieces named as not built:** signed requests (AWS, OAuth 1, and a recipe for the rest), a user name and password for a token, sign-in in the browser, XML as data. From 41 and 43.
- **A person's own mailbox at any provider** (the idea and the rules for replies from the mail part of 41): search, read, folders, draft, mark, move, delete to the trash, send, reply.
- **A removed API ends its sign-in at the service** (44, 46).
- **The Builder notices an import of a file that is not there**, never written or deleted, in projects that cannot run in the browser (56). Those that can run already showed it.

The 39 "folders" of 41 that the script could not read are 39 single files: shared helpers and tests, not services.

How far the files known only by name were read in this pass: the names of their functions with the comments that explain them, for 43 to 46, 48, 49, 55, 56, 59 and 60. In 41 the request runtime and most of the provider
runtime were read as code. Function bodies elsewhere were not read line by line, so "every line was read" is not claimed.

Looked at and not taken: enterprise sign-in between companies (44), git packing (55), analytics (56), telemetry, and the plumbing of MCP clients, because Xroga has its own or no use for them.

Checks, after the live ae3a9d4bd was merged: 856 server and 451 website test files ran; 8,949 tests passed and 3 failed: `qaBoundary` and `voicePcm` need a browser that is not installed, `tableResources` passes in its own
runner. After the last change to the mailbox the tests of the mailbox, own APIs and own tools ran again and passed. Website types and lint are clean; the server's type check reports 10 errors, all in `computerStep.test.ts`, which is
the same file as in the live version. Both migrations passed 27 checks in a throwaway Postgres engine. The form was filled in a headless browser with the server replaced. Not tried: a real mailbox, a real sign-in at any service, a signed-in account.

## Ninth pass, 2026-12-25: function bodies, files, packages

**Live since 2026-12-25 as dcc5ea5a, not pushed.** Written for Xroga; no code was copied.

Built and wired:

- **Files both ways** for a person's own APIs and mailbox (named as open in the eighth pass, RFC-005).
- **Forms the way the API describes them.** Before, an object in a form went out as JSON, which an API like Stripe does not take. In Stripe's published description 310 of 606 actions describe their form this way. A checkout order
  with a product, a quantity and metadata was built from that description and read back; it was not sent. (59, and the request runtime of 57)
- **A body described in parts (`allOf`) is one set of fields,** so a file among them is uploaded and a near name fits. Kinds of a thing are found also when the description does not list them. (59)
- **Large APIs keep all their actions.** GitHub describes 1,307; Xroga stopped at 1,000 and lost 269 that are still current, releases among them. Now 1,269 are kept, the rest are marked as outdated by GitHub.
- **Compressed answers and answers in another alphabet** are read instead of refused or garbled. (41, 43)

How far function bodies were read. Bodies were read as code in these files, whole or a long part of them:

- repomix: comment removal, splitting of output, technology detection. codeindex: command rewriting, change impact, call binding (first part).
- skillet: suggestions, notes, project file. repo-to-skill: the extraction pipeline (first part). context7: code tasks. supabase-mcp: debugging tools, issues.
- fastmcp: the request builder and its schema code, code mode (part). executor: the request runtime and part of the description compiler. inspector: root unions (first part).
- nango: paging, retries, request set-up (first part). mcp-use: the agent run loop (part) and tool search.

These repositories hold far more code than that (executor alone over 400,000 lines). **Not every body was read, and the batch is not "fully extracted".** The files were chosen because they touch what Xroga does itself.

Looked at and not taken: running model-written scripts on the server (fastmcp, mcp-use), against Xroga's rule that user code runs on the user's computer; a second agent loop (INV-02); a local embedding model for tool search, Xroga ranks actions
already; paging, waiting for a busy API, dead imports and change impact exist in Xroga.

Packages: Next.js 15.5.31, undici 6.29.2 and 7.30.5, zod 4.6.7. No critical advisory is left; the high ones that remain have no fix without a new major version (see `security/DEPENDENCY_REMEDIATION.md`).
The mission check and the lock file check, which failed on older records, pass.

Checks: 9,007 tests, 8,972 passed, 31 skipped, 4 failed in the full run. Two of the four need a Chromium that this computer does not have; the table test passes in its own runner; the speed test of the computer helper passes when run alone.
Server and website types, lint, mission check and advisory test pass. Signed-in runs and a real mailbox were not tried; they wait for the joint test.

## Tenth pass, 2026-12-25 and 26 (local, not live, not pushed)

The ninth pass was pushed as `e0db15b0d`.

Read whole: repomix `gitRemoteParse.ts` and `gitHubArchive.ts`; repo-to-skill `gapfill.py` and `phases.py`; fastmcp `openapi/execute.ts`, `parser.ts` and `director.ts`. Read in part: codeindex `delta.ts`, `rules.ts`, `relations.ts`; repo-to-skill `validate/schema.py`; supabase-mcp `database-operation-tools.ts`. Not read: executor, mcp-use, inspector `SchemaForm` and `conformance`, codeindex resolve and bind, repomix `fileSearch` and `skillTechStack`, context7, skillet, github-mcp-server, open-agent-connector providers. The 20 repositories are therefore not fully read.

Built:
- GitHub addresses open as copied; own APIs keep every field, choice and referenced action; large YAML descriptions are read fast.
- Two open Workspace tabs no longer answer each other's saves without end (this froze the page).
- A question handed to the browser gives way when the first decision says search. Browser work shows its own steps in the answer.
- Search: over 12 live answers the search step took 5.6 s (median) while the provider took 1.0 s. The result pages are now read while the private copy is stored, and once for both text and photos. The rule that unstored results never reach the model is unchanged.

Open: the signed-in joint test of the released version, and a new speed measurement after release.

## Eleventh pass, 2026-12-26: faults seen in the owner's recording

| Seen | Cause | Change |
|---|---|---|
| "This builder step is not valid" | Files of the chat's other builds were sent to a schema that refused unknown fields, so every second build failed | They stay in the browser; unknown fields are dropped, never read, and a refusal names the field |
| A dragon request showed the zoo film | The build mark stood bare in the history and the model copied it as its answer | Builds are told to the model in words; a copied mark counts as work to do, not as an answer |
| "This answer stopped when you left the chat" | The note was written into the chat as the answer, which also kept the real one out | An answer cut off before any work is asked again by itself, twice at most and never in two tabs |
| Messages gone, preview gone | Every tab wrote its own whole copy of the chat and of the saved builds | What a tab changed is put into what is saved; other tabs are told |
| Every build looked alike | The Builder's standing text set one palette rule, layout, file set and motion, and gave web page rules to games | The request decides; games, films and 3D models have guidance of their own, with real pictures (Openverse) and free 3D assets (Poly Haven) |

Not covered: builds are kept in the browser that made them, so another device still shows the note and not the files.
Commons video search could not be checked from this network, so no free footage source is named to the Builder.

### After going live (2026-12-26)

| Seen with a real prompt | Cause | Now |
|---|---|---|
| The zoo film was refused: “no footage of real animals” | The first decision was never told what the Builder can reach | It knows that real photographs, filmed footage, 3D models, sound and saving are there |
| No free footage source was named | Commons itself does not resolve on some networks | The same library through Wikipedia’s address, checked for search, licence, cross-origin use and file delivery |
| Chats were no longer saved and the page stood still | One computer task kept over a million characters three times in a 5 MB storage | The small storage gets a light copy; the local database keeps the chat whole and a light copy never replaces it |
