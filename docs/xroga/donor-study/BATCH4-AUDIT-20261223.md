# Workspace Batch 4 — donor audit and integration (entries 61–80)

Date: 2026-12-23. Branch: `claude/workspace-batch4-20261223` (local, not pushed), cut from the Batch 2 branch at
`4888d5b27`. All 20 repositories were checked out at the commits named in the report and their code was read, not
only their README files. The report's text was treated as claims to check.

No donor code was copied and no dependency was added. Where a method was worth having, Xroga's own version was
written. No second orchestrator, scheduler, queue or model was added: everything below sits in the existing Builder
loop, its routes, the chat document path and the builder skills. DeepSeek stays the only model used.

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
| Saving a change to GitHub was refused above 40 files | Up to 300 files in one change, still one approval |
| A newer copy of a file outside the first look could be overwritten when saving | Every file changed here is read again first, and a clash is shown |

## Outcome per repository

"Built" means Xroga's own code, reachable from the Workspace. "Know-how" means a builder skill the planner picks when
the product being built needs it. "Already met" was checked in the code.

| # | Repository, licence | Outcome | Where |
|---|---|---|---|
| 61 | ast-grep, MIT | **Built.** Structural search and rewrite with `$NAME` and `$$$NAME`. Donor drops comments inside a match; Xroga refuses and says so | `backend/src/ai/structuralRewrite.ts`, block read in `browserBuilderStep.ts:206` |
| 62 | Serena, app GPL-3.0+, SolidLSP MIT | **Built, no code taken.** Rename through imports across the repository; an ambiguous name changes nothing. Language servers not used: they need an installed toolchain per language and a running process per project | `backend/src/ai/acrossRepository.ts:44`, `POST /across` in `routes/browserBuilder.ts:291`, `loop.ts:258` |
| 63 | open_deep_research, MIT | **Built.** Overflow is told to the model. Donor ends the whole research on any exception; Xroga goes on with the other searches and names the failed one | `browserBuilderStep.ts:188`, `:328`, `routes/browserBuilder.ts:258` |
| 64 | gpt-researcher, Apache-2.0 | **Built / already met.** One page found by two searches is given once; a page is fetched once per request (existing) | `routes/browserBuilder.ts:258`, `ai/pageText.ts:33` |
| 65 | paper-qa, Apache-2.0 | **Built.** Ranked evidence, copies counted as one source, quotations checked. Its extra model call to score every passage was not taken: it adds delay and cost | `ai/documentText.ts:111`, `:140`, `pipeline.ts:1127` |
| 66 | MinerU, custom terms | **Built, no code taken.** Each page stands or fails alone; tables keep their cells. Its vision models need a GPU, so scans are named, not read | `ai/documentText.ts:35` |
| 67 | GROBID, Apache-2.0 | **Built / know-how.** Page and heading kept as the place of a passage. The reference service is a separate Java server and was not added | `ai/documentText.ts:89`, skill `research-and-document-analysis` |
| 68 | Temporal, MIT | **Already met / know-how.** A repeated step has one attempt id and one budget hold; a dropped answer is rejoined | `routes/browserBuilder.ts:127`, `ai/turnStore.ts`, skill `workflow-builders` |
| 69 | OpenWOP, Apache-2.0 / CC BY 4.0 | **Already met.** Events after a cursor are replayed once, in order | `ai/eventReplay.ts:21`–`40` |
| 70 | Windmill, AGPL and commercial parts | **Built, no code taken.** Only the shares of a build that failed are written again | `loop.ts:162` |
| 71 | Activepieces, MIT except EE | **Already met / know-how.** Heavy capabilities load when used | `ai/universal/capabilityRegistry.ts:184`, skill `workflow-builders` |
| 72 | n8n, Sustainable Use | **Built, no code taken.** Failures sorted before retrying; a wait ends at once on Stop. Its fixed 5 tries and 5 s were not taken | `modelSteps.ts:30`, `:35` |
| 73 | Flowise, Apache-2.0 except EE | **Already met / know-how.** Approvals are used once and are exact. Its hard stop after 10 loops was not taken | skill `workflow-builders` |
| 74 | FLUJO, MIT | **Built / already met.** The provider's own wait is kept. The guard against repeating the same step exists in the computer agent, which was not touched | `routes/browserBuilder.ts:47`, `frontend/src/lib/computer/agent.ts` |
| 75 | Prefect, Apache-2.0 | **Built.** A result is reused only when all its inputs are the same: file contents by Git id, database trial by its exact SQL | `services/integrations/githubDeploy.ts:1420`, `browserCheck.ts:198` |
| 76 | Dagster, Apache-2.0 | **Built / know-how.** Reads start as soon as a place is free instead of in groups | `githubDeploy.ts:1420`, skill `workflow-builders` |
| 77 | Airflow, Apache-2.0 | **Already met.** Work of a dead server is taken over; budget it held is returned | `ai/turnStore.ts:94`, `ai/staleProviderHolds.ts` |
| 78 | ComfyUI, GPL-3.0 | **Built (cache rule) / know-how, no code taken.** Not suitable as an engine: needs a GPU server | skill `ai-image-and-video-generation` |
| 79 | Cog, Apache-2.0 | **Know-how.** First ending stands, cancel reaches the provider. Not suitable as a runtime: Xroga hosts no model | skill `ai-image-and-video-generation` |
| 80 | Diffusers, Apache-2.0 | **Know-how.** Not suitable as a dependency: Python and GPU, and it would add a model beside DeepSeek | skill `ai-image-and-video-generation` |

Entries 78–80 have no live path in Xroga to improve: `backend/src/lib/{comfyui,hailuo,luma,runway}.ts` have no
callers in production code. Connecting a paid media provider would add charges and needs the owner's decision.

## Where this departs from the report's wiring advice

The report's licence notes were checked and hold. These are choices, with the reason:

- 61: it advises a local worker for ast-grep. The rewrite runs in the existing process instead, in time that grows
  evenly with the size of the code (about 1 to 2 s for 1.1 MB on a busy computer), so there is no worker to keep.
- 62: it advises a client for language servers. That needs an installed toolchain per language and a running process
  per project. Imports are followed instead; where that is not enough, nothing is changed and the model is told.
- 65: it advises an index per document. Passages are ranked when the question is asked, with nothing stored.
- 68, 72, 77: it advises stored receipts, stored waits and an outbox. Chat turns, budget holds and payments already
  have stored records (Batch 2). A Builder run is kept in the person's browser and carries on from there, so a build
  does not go on while every device is closed. Changing that is a new control plane and needs an RFC (INV-02).
- 78: it advises typed records for media steps. Xroga has no live media generation to attach them to.
- Fixed limits in the donors (10 loops, 5 tries, 5 s waits) were left out.

## Limits kept on purpose

These protect the server and the account's balance; each says what it left out.

- One lookup: 100 files, 20 searches, 9 web questions, 6 app reads, 12 documents, 6 repositories.
- A search or a change everywhere reads up to 600 files or 8 MB. A single file above the existing size limit is not read.
- Held file contents: 48 million characters per server, oldest dropped first.
- A linked PDF: first 150 pages (was 60). An attached PDF: all pages.
- A provider wait above one minute is told to the person instead of being sat through.

## Not verified

- No live run: no real model call, GitHub account, Supabase project or browser session was used. The end-to-end test
  drives the real loop and the real routes with stand-ins for those.
- No live before and after timing. The PDF figures are from one test file on a busy computer.
- A rename follows imports in JavaScript, TypeScript and Python. In other languages it applies only when the name is
  defined in one place.
- The quotation check covers curly quotation marks. Straight ones are left alone, since code and measurements use them.

## Tests on 2026-12-23

Both type checks pass. The full suites ran on a busy computer while the code was still being finished, so every file
that failed, and every test file of the changed parts, was run again afterwards.

| Suite | Result | What failed |
|---|---|---|
| Frontend, all 2,279 | 2,274 passed, 4 failed | 3 need Python, which is not installed here; `tableResources.test.ts` needs the local maintenance runner (known) |
| Backend, all in three parts | see below | All failures come from causes outside this work |
| Builder tests again on the finished code | 134 of 134 passed | |
| Changed backend parts again | 120 of 120 passed | |

Backend failures and what became of them:

- About 15 files failed because this worktree's install had not applied the project's reviewed `simple-git` patch. After
  the project's own install step they pass.
- Browser, golden and process suites passed the 3 minute limit on the busy computer. With a longer limit they pass.
- `turnStore.test.ts` failed twice on two different tests and then passed. Batch 2 steadied it in `0dce74c02`, which is
  newer than this branch's starting point.
- Two tests that run a real Python project fail: Python is not installed here.
- `privateR2DependencyReachability.test.ts` fails because of the computer agent's code (known, left to its developer).

After those runs the repository-wide change was altered once more (files changed by an earlier rule are sent as they
are now, so a rule is never applied twice after a save). Its unit, route and Builder tests were run again and pass; the
full suites were not.

## Merged with Batch 2, 2026-12-23

Two gaps between the batches were found while checking the merge, and fixed:

- A rename or rewrite rule was dropped without a word for the unseen files of a project attached as a ZIP, because only a GitHub repository was reached. The browser now sends the project's files to `/api/browser-builder/across` (up to 600 files and 8 MB, those holding the name first) and names what did not fit. A ZIP that is no longer open is said to be, and the change is not called done.
- The quotation check compared an answer only with the shown part of a data file, so a true quotation from another row lost its marks. It now reads the table's rows, and does not judge when a table is too long to hold whole.
