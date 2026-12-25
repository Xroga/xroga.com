# Workspace Batch 4 — donor audit and integration (entries 61–80)

Date: 2026-12-23. Branch: `claude/workspace-batch4-20261223` (local, not pushed), cut from the Batch 2 branch at
`4888d5b27` and merged with that branch's later work (`7a7305a3a`) in `3aba6e79a`. The 20 repositories
were opened at the commits named in the report. None was read from end to end: these are very large projects, and the parts
that carry their method were read. "What was read" below lists them. The report's text was treated as claims to check.

**2026-12-25:** `BATCH4-ITEMS-20261225.md` lists every capability with its outcome. Since then one piece of donor data is used: the service
definitions of Activepieces (MIT, notice in `backend/src/data/services.LICENSE.txt`).

No donor code was copied and no dependency was added. Where a method was worth having, Xroga's own version was
written. No second orchestrator, scheduler, queue or model was added to Xroga: everything below sits in the existing
Builder loop, its routes, the chat document path, the builder skills, and two small libraries that are written into the
apps people build. DeepSeek stays the only model used.

The first pass left eleven entries as know-how or already met. The second pass, after the owner asked for that, built a
working part of Xroga from each of them. The owner then said, rightly, that the reading was still shallow: for 67 to 80 it
had been one to three files each. The third pass read further and built what was found missing; it is marked **Third pass**
in the table.

## What changed for the person using the Workspace

| Before | Now |
|---|---|
| A rename changed only the files the model had been shown. Its instructions said "every file", so an import in an unseen file was left broken | A rename, and a new `rewrite` rule for call shapes, reach the whole repository. What cannot be told apart is named, not guessed |
| Lookups past a small limit (5 searches, 3 web questions, 20 files) were dropped without a word | Higher limits, run side by side; anything still past them, not found, too large or unread is named to the model |
| Every lookup downloaded about 80 files of the repository again | Files already read at the same content are kept in memory for that account and repository, after GitHub has listed them again for that account |
| Only 80 files were known; the rest did not exist as far as the model knew | 120 are read first, searches read up to 600, and every other file is listed by name |
| A build that lost its connection wrote all its shares again, or stopped | Finished shares are kept; a lost connection is waited out; a wait named by the provider is kept |
| A long document was cut: its end was never read | The passages that bear on the question are chosen from all of it, with page and heading |
| A PDF had no page numbers, and a Word file no headings, lists or tables | Both keep them, and unreadable pages are named |
| An answer could show invented words in quotation marks | A quotation of six words or more that is not in the document loses its marks |
| Reading a long PDF held the server for everyone: 5.7 s for 300 pages | Other requests go in between pages: longest block after the first page 75 ms, same total time |
| Closing the page or losing the connection during a step threw its reply away, and the step was paid for again | The step goes on and the page rejoins it by its id; Stop reaches the server and ends it |
| A project attached as a ZIP: a rename reached only the files the model saw | It reaches the whole project, as in a repository |
| A function could be deleted while files the model never saw still used it | Those files are found through their imports and the change goes back to be repaired |
| A scanned page inside a PDF with text was only named as unreadable; in a small PDF scans were never read | Scanned pages go to the model as pictures, up to 24 in chat and 12 per Builder step; what does not fit is named |
| "[12]" in a paper meant nothing to the answer | Long papers bring the entries their chosen passages cite, their sections with pages, and marks that have no entry |
| An app with a workflow got a newly written runner each time | `xroga-flow` is written into it: saved steps, retries, approvals, restarts, no double payment |
| An app for pictures or video had only advice | `xroga-media` is written into it: only changed parts made again, paid jobs ordered once, large pictures in pieces |
| Saving a change to GitHub was refused above 40 files | Up to 300 files in one change, still one approval |
| A newer copy of a file outside the first look could be overwritten when saving | Every file changed here is read again first, and a clash is shown |

| A rewrite rule changed every place of its shape | It can be narrowed: inside or not inside another shape, holding one, or by what a placeholder is |
| Raised numbers in a PDF broke lines apart, two columns could mix, headers and manuscript line numbers stood between the sentences | Columns are read one after the other, `10^6` stays together, what every page repeats is said once, line numbers are left out, a table that goes on repeats its column names |
| The reference list was found in 2 of 6 real papers tried | Found in the five looked at again (149, 37, 29, 24 and 21 entries) |
| Questions in Chinese, Japanese or Thai matched no passage of a document | They match |
| `xroga-flow` had no schedules, drawings, undo, rounds or shared limits | It has them; `xroga-media` makes only the chosen way, lets heavy steps take turns and hears webhooks |

### Fourth pass

| Before | Now | Idea from |
|---|---|---|
| A repair was told only the words of an error | It is told the file, the line and the code there, and who called it: plain pages, React and TypeScript (followed back to the source as written), Express, Workers, Flask and FastAPI, the app's own checks, and a file that cannot be read at all | 62, 70 |
| A 500 from Flask came without its reason | The reason and its line are told | found while testing the row above |
| A repair that only made things worse was kept | It is taken back, and the next one is told what it caused | 72, 75 |
| Faults a project already had held a change back | They are told apart by running the project as it was, and reported | 72 |
| The Builder could not delete or move a file; a long file was read whole or not at all | It can, and reads long files by function | 62, 70 |
| A second request during a build ran into the first | It waits for it when both are on the same product; other products are not held up | 68, 74 |
| "Always…" and "never…" could be folded away in a long chat | A person's standing rules stay, in the chat and in the Builder | 74 |
| Thorough research ended with its first round | What is still missing is looked up once more; retracted papers are marked | 63, 64, 65 |
| EPUB, OpenDocument, RTF and Word notes were not read | They are, and the picture of the page a question points at is shown to the model | 65, 66 |
| A picture an app made lost its settings | `withRecipe` saves them inside the PNG and `readRecipe` gives them back | 78 |
| "efﬁcient" set with a joined letter, or a word with a hidden hyphen, was not found in a PDF | It is | 66 |
| A table cell that wrapped onto a second line ended the table | It is put back into its row when its words show that it goes on; a list in a column stays a list | 66 |
| A step lying unconnected beside a drawn flow would have run, and really sent or paid | The drawing is refused and the step named | 73 |
| Built apps that send webhooks followed redirects and trusted an address checked earlier | The Builder is told to check the address when sending, follow no redirect, and never repeat a passing failure for a key | 69, 79 |
| An app that had to notice new things at a service without a webhook got its own loop, which could repeat or miss items | `xroga-flow` looks for them: one run per item, nothing twice even when the last item is deleted there, nothing lost when a look fails | 71, 76 |
| A schedule could not be run over a past period, and nothing warned when a run was late or a source went quiet | `plans.past`, and `within` with `late`, which warns once | 68, 75, 76, 77 |
| Changing part of a picture sent and replaced all of it | `editPart` sends the marked part at full detail; outside the marks no pixel changes (tried in real Chromium) | 80 |
| A media job whose service says "succeeded" was followed for ever | The usual words for finished, failed and stopped are known | 78 |
| A rewrite that took an item out of a list left a hole: `[, 1]` | The comma goes too, and a line that is left empty | 61 |
| A file of one long line with 20,000 matches held the server for over 100 seconds; 40,000 blank lines in a message for almost 4 | Half a second, and none; nesting without end is reported | found in the security review |
| The same note could be saved twice in Memory | It is recognised, whatever its quotation marks, dashes and capitals | 74 |

Studied and left out, on purpose: 69 wants a separate check of every result against the request (RFC 0090), and 72 has one too. The
Builder had such a step until `f02fb2490`, where the owner's rule for speed removed it ("drop second passes"). Its server
side is still there. 79's input checks and 80's step caches work on models Xroga does not run.

## Where each ability can be used, 2026-12-24

Checked in the code. "Handover" means `docs/xroga/handover/BATCH4-COMPUTER-AGENT.md`: ready to be connected, not connected. The computer
agent's code belongs to another developer and was not changed.

| Ability (entries) | Chat | Builder | Computer agent | How it was tested | Missing |
|---|---|---|---|---|---|
| Work on the person's own PDFs: join, split, reorder, turn, crop, number, stamp, sign with a picture, fill in, black out, shrink, change paper size, pages as pictures (65–67) | **New.** Attach and ask; the file appears under the answer and can be worked on again | **New.** `xroga-documents`, the same engine | Handover: function to call | 17 tests on real PDFs, 23 checks in Chromium, an app in the real Builder preview | A signed-in chat with the real model; certified digital signatures; opening locked files |
| Tables and words out of PDFs as Excel, CSV, Word, Markdown (66, 67) | **New** | **New** (rows and words) | Handover | Same tests: empty cells, tables over two pages, numbers, no formulas | Tables on scans are read by the model, not by the engine; merged cells are not rebuilt |
| Read long documents with pages, headings, tables, references, scanned pages (65–67) | Yes | Yes | No: its own `read` and `ocr` | Earlier passes | Recognition for thousands of scans needs a program on the computer: playbook in the handover, not tried |
| Research that looks for what is still missing (63, 64) | Yes | Through its lookups | No | Earlier passes | Checking references against Crossref |
| Rename, rewrite and safe removal across a project (61, 62) | Sent to Builder | Yes | No: playbook with ast-grep, not tried | Earlier passes | Languages without a reader here |
| Steps that survive a restart, approvals, schedules, drawn flows (68–77) | An answer is rejoined after a lost connection | `xroga-flow` in built apps | Its own scheduled jobs | Earlier passes | Reminders or repeating work made from a chat sentence: belongs to `businessAutomations` (connected-apps session), no second scheduler was built. Builds that go on with every device closed need a decision |
| Pictures, sound and video made in steps (78–80) | Batch 5 owns making and editing media in chat | `xroga-media` in built apps | Playbook for ComfyUI on the person's graphics card, not tried | Earlier passes | New filmed scenes from a description: a strong graphics card or a paid service |

The document engine is one file, `frontend/src/lib/papers/engine.js`. `scripts/xroga/write-paper-helper.mjs` copies it for built apps and a test
fails when the two differ. It is loaded only when a message with a PDF asks for such work; other answers carry nothing new and stream as
before. The files are changed on the person's device. A blacked-out page becomes a picture, and the result is read again before it is given.
pdf-lib and pdf.js were installed already; no package and no donor code was added.

## What was read

Code, in part, unless it says otherwise. What is not named here was not opened.

- 61 relational, stop-by, referent and nth-child rules, rewriters. 62 tool list, code editor, safe delete, diagnostics
  before and after an edit. 63 prompts, compression, final report. 64 deep research, lexical ranking, address safety; file lists of
  the rest. 65 document structure, prompts, retraction check. 66 cells merged across pages, line grouping, a map of the
  post-processing; its table header detection was not found in the checkout. 67 reference marker matching, callout types.
- 68 overlap policy, schedule specs, cron backoff. 69 the failure-mode note and the lists of its specification files, not the
  specifications themselves. 70 restart of failed items, the check of flows written by AI (both in part), file map. 71 batches and
  loop executors. 72 durable scheduler, crash-loop recovery. 73 loop node, use of variables. 74 repeat guard, run-pass guard, stall
  watch, checks before a run. 75 transactions. 76 active execution. 77 trigger rules, time zones of schedules.
- 78 graph, choice of the next step, map of the caching functions. 79 prediction states, webhook sender. 80 tiled decoding with
  blending, list of hooks.

Fourth pass, more of the core code: 61 rewriter and pattern matching. 62 symbol editing and reading. 63, 64 research loops. 65 readers and retraction
check. 66 office readers, in part. 68 retry policy. 69 RFCs 0032, 0033, 0041, 0053, 0058, 0090, 0097 and 0111, in part; the list of the others. 70 chat loop, file
engine, inspector, lint store. 71 flow executor, batches, error handling. 72 code builder agent, warning tracker, verification and
remediation, start nodes. 73 waiting nodes, ignored branches and loop limits, in part. 74 steering, repeat guard, stall watch, standing instructions, digest.
75 transactions, cache policies. 76 retries and re-execution. 77 trigger rules in full. 78 caching, input validation, loops, job records, saved
recipes. 79 input validation in full; of the orchestrator the outline only. 80 first-block cache, components manager in part, outline of modular pipelines.

Read after that: 66 title levels, joining of cell lines and the question it asks about rows cut by a page (a model call per table, not taken).
69 the binding rules of RFCs 0041, 0053, 0054, 0058, 0061, 0063, 0084, 0093, 0111 and 0115. 73 the three validation files in full. 79 webhook sender and the main part of the
prediction states. 80 block choice and the start of the offload hook; the list of its picture functions. The models themselves in 66 and 80 were not read:
they need a graphics card and Xroga runs none.

Fifth reading: 61 indentation, letter case, strictness and fixer. 62 hooks and checks of notes. 64 choice of context, compression, choice of sources. 65 the search tool, and the start of the evidence tool.
67 checking references against Crossref. 68 list of the update states. 71 polling in full. 72 rules for reading web addresses. 73 waits, choices and lists as they run.
74 duplicate notes, upkeep of notes, checkpoints, each in part. 75 triggers, in part. 76 freshness; of the sensor the parts on cursors and failures. 77 deadlines and backfills, in part.
78 client for paid services, in part. 79 outline of its service. 80 cutting out, fitting and laying back a changed part.

## Outcome per repository

"Built" means Xroga's own code, reachable from the Workspace, with tests. For 68 to 80 part of it is in `xroga-flow` and
`xroga-media` (`frontend/src/lib/browserBuilder/{flowHelper,mediaHelper}.ts`), which a build imports by name.

| # | Repository, licence | Outcome | Where |
|---|---|---|---|
| 61 | ast-grep, MIT | **Built.** Structural search and rewrite with `$NAME` and `$$$NAME`. Donor drops comments inside a match; Xroga refuses and says so. **Third pass:** `inside`, `not inside`, `has`, `not has` and `where` conditions. | `backend/src/ai/structuralRewrite.ts`, block read in `browserBuilderStep.ts` |
| 62 | Serena, app GPL-3.0+, SolidLSP MIT | **Built, no code taken.** Rename through imports across a repository or an attached project; an ambiguous name changes nothing. Safe delete: a removed name that other files still import is found and repaired. Language servers not used: they need an installed toolchain per language and a running process per project | `ai/acrossRepository.ts`, `POST /across`, `browserBuilder/removedNames.ts`, `runner.ts` |
| 63 | open_deep_research, MIT | **Built.** Lookups past one round run in further rounds by themselves; the model may look up more after it has seen the first results. One failed search does not end the others | `loop.ts` (`lookups`), `browserBuilderStep.ts`, `routes/browserBuilder.ts` |
| 64 | gpt-researcher, Apache-2.0 | **Built / already met.** One page found by two searches is given once; a page is fetched once per request (existing) | `routes/browserBuilder.ts:258`, `ai/pageText.ts:33` |
| 65 | paper-qa, Apache-2.0 | **Built.** Ranked evidence, copies counted as one source, quotations checked. Its extra model call to score every passage was not taken: it adds delay and cost. **Third pass:** a paper's own DOI or arXiv number, its figures and tables with pages; passages in scripts without spaces. | `ai/documentText.ts`, `pipeline.ts` |
| 66 | MinerU, custom terms | **Built, no code taken.** Each page stands or fails alone; tables keep their cells; pages that are only a scan go to the model as pictures. Its own vision models need a GPU and were not used. **Third pass:** columns, raised numbers, headings by size, repeated page frames, tables that go on. | `ai/documentText.ts`, `lib/documents.ts`, `lib/chatUploads.ts` |
| 67 | GROBID, Apache-2.0 | **Built.** Sections with pages, the reference list (numbered or by author and year), and which entry each citation means. It reads the extracted text with rules, so it is less exact than GROBID's trained models on unusual layouts; a list it cannot tell apart gives nothing. **Third pass:** entries marked (1), raised citation numbers, lists with first names first, manuscript line numbers. | `ai/paperStructure.ts`, `ai/documentText.ts` |
| 68 | Temporal, MIT | **Built.** A step has an id and one run: a page that comes back joins it. `xroga-flow`: same id, same run; saved results; a restart goes on where it was. **Third pass:** schedules with overlap, missed starts and pause after failures. | `ai/builderTurns.ts`, `routes/browserBuilder.ts`, `modelSteps.ts`, `xroga-flow` |
| 69 | OpenWOP, Apache-2.0 / CC BY 4.0 | **Built.** A rejoined step gives its reply once, to its owner only, and refuses an id used for another request. Chat had this already | `ai/builderTurns.ts`, `ai/eventReplay.ts` |
| 70 | Windmill, AGPL and commercial parts | **Built, no code taken.** Only the shares of a build that failed are written again. `xroga-flow`: only the failed items of a list run again, on the original items, each result in its place. **Third pass:** items known by their own id; shared limits with priority. | `loop.ts`, `xroga-flow` |
| 71 | Activepieces, MIT except EE | **Built.** `xroga-flow`: choices that skip the other side, steps that may fail without ending the run, waits for a person. Loading heavy parts on use was already there. **Third pass:** a flow inside a flow. | `xroga-flow`, `ai/universal/capabilityRegistry.ts` |
| 72 | n8n, Sustainable Use | **Built, no code taken.** Failures sorted before retrying; a wait ends at once on Stop; a step starts when all it needs is ready. Its fixed 5 tries and 5 s were not taken. **Third pass:** two servers start a planned time once; a run cut off again and again stops with a reason. | `modelSteps.ts`, `xroga-flow` |
| 73 | Flowise, Apache-2.0 except EE | **Built.** `xroga-flow`: a flow with a circle or an unknown step is refused before it runs; an answer needs its token and is good once. Its hard stop after 10 loops was not taken. **Third pass:** drawn flows checked, then run; `{{…}}` values keep their type and are never code. | `xroga-flow` |
| 74 | FLUJO, MIT | **Built.** The provider's own wait is kept. `xroga-flow`: a payment or message cut off half way is "unknown", looked up or left to a person, never repeated by itself. The computer agent's own guard was not touched. **Third pass:** rounds stop when nothing changes any more. | `routes/browserBuilder.ts`, `xroga-flow` |
| 75 | Prefect, Apache-2.0 | **Built.** A result is reused only when all its inputs are the same. A lost connection is checked against what the server really did before anything is called failed. **Third pass:** undo in reverse order; a result can be checked before it counts. | `services/integrations/githubDeploy.ts`, `browserCheck.ts`, `ai/builderTurns.ts` |
| 76 | Dagster, Apache-2.0 | **Built.** Reads start as soon as a place is free. `xroga-flow` starts each step when its own needs are met, and says why a step was blocked. The page check and the database check of a build run at the same time | `githubDeploy.ts`, `runner.ts`, `xroga-flow` |
| 77 | Airflow, Apache-2.0 | **Built.** `xroga-flow`: a run is held by one worker at a time, each save names the version it follows, and an abandoned run is taken over. Chat turns and budget holds had this already. **Third pass:** cron in a named time zone, right on the days clocks change. | `xroga-flow`, `ai/turnStore.ts`, `ai/staleProviderHolds.ts` |
| 78 | ComfyUI, GPL-3.0 | **Built, no code taken.** `xroga-media` `makeAll`: a part is known by what goes into it, so only what depends on a change is made again, and a lost export is made from the kept cut. Its engine needs a GPU server and was not added. **Third pass:** a choice makes only its own side. | `xroga-media` |
| 79 | Cog, Apache-2.0 | **Built.** `xroga-media` `createJobs`: ordered once, also after a reload; the first ending stands; stop reaches the provider. Not a runtime here: Xroga hosts no model. **Third pass:** `heard` takes webhooks and streams. | `xroga-media` |
| 80 | Diffusers, Apache-2.0 | **Built.** `xroga-media` `eachTile` and `deviceRoom`: large pictures in overlapping pieces sized to the device, smaller pieces when memory runs out, never a smaller result. The library itself is Python on a GPU and would add a model beside DeepSeek. **Third pass:** steps that share a graphics card take turns. | `xroga-media` |

Xroga itself makes no pictures or video today, so 78 to 80 serve the apps people build: `backend/src/lib/{comfyui,hailuo,luma,runway}.ts` have no
callers in production code. Connecting a paid media provider would add charges and needs the owner's decision.

## Where this departs from the report's wiring advice

The report's licence notes were checked and hold. These are choices, with the reason:

- 61: it advises a local worker for ast-grep. The rewrite runs in the existing process instead, in time that grows
  evenly with the size of the code (about 1 to 2 s for 1.1 MB on a busy computer), so there is no worker to keep.
- 62: it advises a client for language servers. That needs an installed toolchain per language and a running process
  per project. Imports are followed instead; where that is not enough, nothing is changed and the model is told.
- 65: it advises an index per document. Passages are ranked when the question is asked, with nothing stored.
- 68, 72, 77: it advises stored receipts, stored waits and an outbox. Chat turns, budget holds and payments already
  have stored records (Batch 2). A Builder step now finishes on the server and is kept for a few minutes, but the next
  step is started by the person's browser, so a build does not go on while every device is closed. Changing that is a new control plane and needs an RFC (INV-02).
- 78: it advises typed records for media steps. They are in the library written into apps; Xroga has none of its own.
- Fixed limits in the donors (10 loops, 5 tries, 5 s waits) were left out.

## Limits kept on purpose

These protect the server and the account's balance; each says what it left out.

- One round of lookups: 100 files, 20 searches, 9 web questions, 6 app reads, 12 documents, 6 repositories; more run in
  further rounds.
- An attached project is sent whole for a change everywhere up to 590 files and 8.5 MB. Files that hold the old name go
  first, and any that still do not fit are named to the model.
- A step whose page is gone is kept 10 minutes, and 2 minutes once its reply was delivered.
- A search or a change everywhere reads up to 600 files or 8 MB. A single file above the existing size limit is not read.
- Held file contents: 48 million characters per server, oldest dropped first.
- A linked PDF: first 150 pages (was 60). An attached PDF: all pages.
- A provider wait above one minute is told to the person instead of being sat through.

## Not verified

- No live run: no real model call, GitHub account, Supabase project or signed-in session was used. The end-to-end test
  drives the real loop and the real routes with stand-ins for those. Whether DeepSeek picks `xroga-flow` and
  `xroga-media` when it should is therefore not measured.
- No live before and after timing. The PDF figures are from one test file on a busy computer.
- In real Chromium, with small files made for the purpose: scanned, mixed and plain PDFs through the upload path;
  `xroga-media` with its saved parts after a reload and a 700 by 500 picture doubled in pieces with no pixel different;
  `xroga-flow` waiting for an answer. No real scan was read, and no GPU was there.
- `xroga-flow` was run on SQLite and on the Postgres engine the preview uses (PGlite, two workers on one run: one
  payment, one answer taken). It was not run on a separate Postgres server.
- A rename or a removed name follows imports in JavaScript, TypeScript and Python. In other languages a rename applies
  only when the name is defined in one place, and a removed name is not checked.
- Six real papers (test files of paper-qa and MinerU) were read by the document code directly, not through the upload page.
  Citation marks with no entry found: demo1 4 of 25, influence 1 of 30, paper 1 of 149, none in pasa and demo2.
- The addresses named to the Builder for checking references (Crossref, OpenAlex) are for apps people build. Xroga does not
  send a person's document or its references there by itself; that is the owner's decision.
- The quotation check covers curly quotation marks. Straight ones are left alone, since code and measurements use them.

## Tests on the joined code, 2026-12-24

Run on `e9f52955e`, which holds the combined Workspace branch up to `298753d69`.

- Backend: 6,354 tests, 6,340 pass, none fail, 14 not run by their own conditions.
- Frontend: 2,485 tests, 2,483 pass, 2 fail. `tableResources.test.ts` must run through the repository's local runner and passes there.
  `every library is added` expected a library that needs an installed package in a plain page; the combined branch corrected the test.
- Both type checks pass; lint has no errors; mission check passes; no secret found in the change (three patterns are made-up test values).
- Rewrite before and after its speed repair: the same result on 141 files of this repository, 1,374 places.
- Real Chromium: `editPart` and the places of errors, again.
- Read for the rest: Temporal's handling of overlap and missed times, OpenWOP 0053 and 0058, the outline of Windmill's web triggers and
  Prefect's actions. `xroga-flow` has these already.
- Production builds of the website and the API: both pass, from a clean install of the locked packages.
- Not tested: real DeepSeek calls, GitHub, Supabase, a signed-in session, speed in production.

## Tests after the fourth pass

Both type checks pass, lint has no errors.

- Frontend: 2,362 tests, 2,357 pass, 1 skipped, 4 fail: the same four as below.
- Backend: all test files ran. Known failures: `Golden C: Python API fix`, `a Python project` (no Python here) and
  `privateR2DependencyReachability.test.ts`. Two more came from this pass and were corrected: a limit of 300 tokens on the call that
  asks what research still misses, and an expected text without the line numbers file maps now show. Their files, and every
  backend test file that names the pipeline, were run again afterwards; the whole suite was not.
- `browserReadOnlyTransport.security.test.ts`: its test with real Chrome ran into its 30 s limit, twice. Nothing it reads was
  changed on this branch. Cause: with the processor at 100%, Chrome needed over 10 s just to exit. With a limit of 150 s the same test passed in 14 s.
- Real Chromium: the place of an error in a plain page, a React and TypeScript app, an Express app, a Flask app, an app's own
  checks and a file with a syntax error; a picture opened again with its recipe; five PDFs through the upload path.

## Tests before the fourth pass, 2026-12-23

Run after Batch 2's later work was merged in. Both type checks pass.

- Frontend: 2,339 tests, 2,334 pass, 1 skipped, 4 fail. Three of the four need Python, which is not installed here
  (`computer/autostart.test.ts` twice, `computer/controls.test.ts`). `tableResources.test.ts` needs the local maintenance runner.
- Backend: all 805 test files ran, in two parts: the first run met a 25 minute limit, so the files it had not finished
  were run afterwards. Three failures: `Golden C: Python API fix` and `a Python project` (no Python here), and
  `privateR2DependencyReachability.test.ts` (the computer agent's code, left to its developer). Six files that the limit cut
  off passed when run again (39 of 39).
- The commit before this work, `169cce7dc`, had left one of Batch 4's own tests failing (`tables.test.ts`, a changed wording). It is
  corrected here.
- Real Chromium: schedules across the New York clock change with two servers on PGlite (one start), undo through an inner
  flow, a drawn flow, polling, an approval with one payment, media parts after a reload.

## Merged with Batch 2's later work

Batch 2 had merged Batch 4 at `3aba6e79a` and built the change across an attached ZIP too (`e9116e13c`). Here one version is kept:
this branch's, because the check for removed names uses it as well. Batch 2's check of quotations against whole data
files, and its rule that a project shown whole needs no extra request, are kept.
