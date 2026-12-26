# Batch 4: every capability of repositories 61–80, with its outcome

**B** built into Xroga as its own code. **H** was there already. **N** cannot be used, with the reason. **O** belongs to another batch or developer.
Files: `flow` = `flowHelper.ts` and `flowPlans.ts`, `media` = `mediaHelper.ts`, `search` = `searchHelper.ts`, `papers` = `lib/papers/engine.js`, `ai` = `helpersAi.ts`.
The items come from each repository's own lists of features, folders and skills. Code was read in part; `BATCH4-AUDIT-20261223.md` says which parts.

| # | Item | Outcome |
|---|---|---|
| 61 ast-grep | Search by shape; rewrite; inside, has, not, where; indentation and commas after a rewrite | B `structuralRewrite.ts` |
| | Lint rules with a severity, a message, a fix, places and exceptions | B `projectRules.ts`: rule files in ast-grep's form are read from the project; what a build writes is held to them, an error is repaired, a warning is told. `kind`, `regex`, `constraints`, `utils` and `transform` are named as not checked |
| | Editor plug-in; command line | N: a developer's own editor. The computer agent runs the command line by the method `code-rewrite` |
| | 20+ languages by tree-sitter | N in part: each needs its parser. Languages Xroga has a reader for are covered, others are refused by name |
| | Ready skills | None in the repository |
| 62 Serena | Rename, find uses, edit by function, read by function, safe delete | B `acrossRepository.ts`, `symbolParts.ts`, `removedNames.ts` |
| | Diagnostics before and after an edit; notes about a project; standing rules | B Builder repair loop; H Memory |
| | Language servers | N: a toolchain and a running process per project on the person's computer. App part is GPL, so nothing was copied |
| 63 open_deep_research | Clarify, brief, side-by-side researchers, compression, final report | H research path; B further rounds for what is missing |
| | Search by other providers; MCP tools | N: one paid search is in use; more would be new charges. MCP is H (Builder and Connect) |
| | Evaluation set | H `runExamples` in `ai`, for built apps |
| 64 gpt-researcher | Sub-questions, deep research, ranked sources, same page once, local documents | H and B |
| | Reports as PDF, Word, Markdown | H document downloads |
| | Pictures inside a report | H pictures from read pages |
| | 3 skills | H: found and read by name through `skillLibrary.ts` when their repository is given |
| 65 paper-qa | Passages with pages, ranked evidence, quotation check, copies count once, own DOI, tables and figures, retraction | B `documentText.ts`, `pipeline.ts` |
| | A model call to score every passage | N: slower and dearer for each question |
| | Index of a folder of papers | B in built apps: `search`. In chat, papers are attached |
| 66 MinerU | Columns, headings, lists, tables over pages, joined letters, headers and footers, scans, Office files, EPUB | B `documentText.ts`, office readers |
| | PDF to Markdown, Excel, Word | B `papers` |
| | Formula and layout models, 109-language recognition | N: need a graphics card and model files. Scanned pages go to DeepSeek as pictures. Custom licence: nothing copied |
| | Skill `mineru` | N: tells how to call its own paid service |
| 67 GROBID | Title, authors, references with their marks, sections, captions, DOI | B `documentText.ts` |
| | Matching references against Crossref | **B** `references.ts`: on request, from the person's device; also retractions and DOIs of other works. Only the entries are sent, not the document |
| | Patents, dates, affiliations as separate models | N: trained models with their own server; DeepSeek reads these from the text |
| 68 Temporal | Saved steps, retries, timers, signals, schedules, overlap, catching up, undo, inner flows, versions | B `flow` |
| | Its server, history shards, workers in 7 languages | N: a second execution system (INV-01) and a cluster to run |
| 69 openwop | Approvals tied to what was shown, signed webhooks, limits, failure kinds, events in order | B `flow` and `server-and-api` |
| | Comparing two runs (its proposal 0054) | **B** `flow`: `compareFlowRuns` names the first step where they part and each value that changed |
| | Conformance suite and the wire format | N: no other system asks Xroga for it |
| 70 Windmill | Flows, approvals, branches, loops, restart from a step, schedules, triggers, resources, app editor | B `flow`; H Builder |
| | Trying one step with sample data | **B** `flow`: `tryStep` |
| | Scripts in 20 languages (its `write-script-*` skills) | H: DeepSeek writes them; Xroga runs JavaScript, Python and SQL in the page. Others are written and not run here |
| | Data pipeline skill (tables that wake each other) | B `xroga-models`, skill `data-pipelines` |
| | AGPL | No code or text was copied |
| 71 Activepieces | 663 services: address, sign-in, 12,264 actions, events, which are not safe to repeat | **B** `serviceCatalog.ts`, data under MIT with its notice. 7,001 actions have their exact path; the others name what they need; 88 services have no address in the source |
| | Approval, delay, schedule, store, webhook, subflow, forms, tables | B `flow`; H Builder |
| | CSV, XML, JSON, dates, text, maths, QR, image and PDF helpers | H `xroga-data`, `papers`; the rest is ordinary code |
| | Polling for new items | B `flow` |
| | 16 skills | N: about developing Activepieces itself; `mcp-builder` is met by skill `mcp-servers` |
| 72 n8n | Editor checks, AI builder, wait, error flows, run history, repair | B Builder and `flow`; Sustainable Use licence, nothing copied |
| | Pinned sample data, running part of a flow | **B** `flow`: `given`, `stopBefore` |
| | Chat on any website | **B** `xroga-widget` |
| | Practice guides: chat, content, data, forms, people in the loop, knowledge base, notices, schedules, web app | H matching skills |
| | Practice guides: triage, monitoring, enrichment | **B** own text: skill `sorting-watching-and-enriching` |
| | Its app nodes | B through the MIT data of 71 |
| | Skills for working on n8n (49) | N: about its own code |
| 73 Flowise | Agent flow: condition, loop, iteration, human input, HTTP, inner flow | B `flow`, `flowFromDrawing` |
| | Chat bubble by one script tag, listed websites only, starters, follow-up questions, name and email first, thumbs, sources | **B** `xroga-widget`; tried in Chromium from a second website |
| | Evaluations over a set of examples; versions of a prompt | H `ai`: `runExamples`, `compareRuns`, `prompts` |
| | Text to speech | H: answers are read aloud by the device; its paid voices would be new charges |
| | 6 text splitters | **B** `search`: `splitText` for prose, Markdown and code in any script |
| | Retrievers: words, meaning, joined ranking, threshold, near copies | **B** `search`: `openIndex` |
| | Retrievers that ask a model first (HyDE, multi-query, LLM filter and order) | **B** `search`: `wider` and `judge`, off unless an app turns them on, since each is one more model call. A paid reranker: N |
| | Record manager (only changed text is embedded; what is gone is removed) | **B** `search` |
| | 25 vector stores | B as one small `store` interface, with Postgres in the notes; the named services are in 71 |
| | Memories: whole, window, summary | **B** `chatMemory` |
| | Output parsers, moderation, caches, tracing | H `ai` |
| | 29 chat models | N: DeepSeek is the only model in Xroga. Built apps may use any |
| | 39 loaders | H readers for files and pages; services through 71 |
| 74 FLUJO | Repeat guard, stall watch, steering while it works, duplicate notes, checks before a run | B |
| | Visual debugger: stop before a step, go on one at a time, look at the state | **B** `flow`: `stopBefore`, `go`, `watch` |
| | Triggers: clock, webhook, website change, other flow finished | B `flow`, skill `sorting-watching-and-enriching`; H Automations. A watched folder needs the computer agent |
| | Meetings of several agents, personas, avatars, fleet | N: many model calls for one answer. DeepSeek takes several points of view in one answer when asked |
| | 13 model providers and subscriptions of other assistants | N: DeepSeek is the only model |
| | Local model manager | N: needs the person's graphics card and a program |
| 75 Prefect | Retries, caching by input, transactions and undo, limits, late runs, events | B `flow`, `media` |
| | Worker pools, infrastructure blocks | N: a server to run |
| 76 Dagster | Tables that know what they come from, freshness, checks, partitions, sensors with a place kept | B `xroga-models`, `flow`, `freshness` |
| | Its web console | N: built apps show their own runs |
| 77 Airflow | Trigger rules, branches, sensors, deadlines, backfill, time zones, waiting for a person | B `flow` |
| | 90+ providers | B through 71 where the service is there |
| | 13 skills | N: 11 about its own code; SQL reporting is met by `charts-and-reports` |
| 78 ComfyUI | Only what changed is made again, choice between branches, saved recipe in the picture, loops, tiles | B `media` |
| | About 170 node files for picture, video, sound and 3D models | N here: need a graphics card with 6–24 GB. O: Batch 5 and 6 make and edit without them; the computer agent drives it by the method `local-image-video` |
| | GPL | No code was copied |
| 79 Cog | One ending per job, webhooks, cancel, input checks, result files | B `media`: `createJobs` |
| | Packing a model in a container | N: Xroga runs no model containers |
| | Skills (6) | N: review rules for its own code |
| 80 Diffusers | Tiles with soft joins, editing a marked part, watching the room in memory, taking turns | B `media` |
| | About 90 model pipelines | N: as for ComfyUI |
| | 4 skills | N: about adding models to its own code |

## Skills other people published

Chat and Builder can now work by a published skill. `backend/src/data/skills.json` lists 915 from 16 public repositories by name, purpose, place
and licence (no text copied). The Builder searches it ("open: skill …"); in chat a person names one, or gives a GitHub address with the word
"skill". It is read live, guides the method, and cannot change what needs a yes, spending, or whose data is used.
A favourite skill is a saved note in Memory ("use the skill … for landing pages") and comes along when the request is about what the note names.
Not done: installing scripts that come with a skill.

## Fifty requests nobody listed

`scripts/xroga/unplanned-requests.json`: 50 requests in 17 languages and one mixture. Two tests run each through every fixed rule on the
server and in the page. **The model's own choice was given to the test, not made by a live model**, and no answer was written.

| What went wrong before | General cause | Now |
|---|---|---|
| A card, loop, picture or clip asked for in Spanish, Greek or in unusual words was refused or answered with words | A list of English and Hindi words decided who gets the media tools | The model asks for them itself, in any language (`[[make-files]]`). One extra call, only then |
| "Go ahead", "do it in blue", "stop using emojis" got a fixed text about a review link | The first word decided | Only while such a review waits in this conversation |
| "yes", "no" after a question lost the conversation; "ok" got "You're welcome!" | Treated as small talk | Kept as the answer they are |
| "Search the web for … and create a seating plan" was refused as an unfinished app action | Verbs were matched | Only when the plan involves a connected app |
| Changing a text or recipe the person pasted could be refused | "Change" without a project counted as a missing project | It is done in the answer |
| A refusal with a file attached was one fixed sentence | No draft existed | The part words can do is written, with what was not done |

`node scripts/xroga/check-chat-browser.mjs` runs the real chat code in Chromium with sign-in and the server's replies written by the check (no model). A
Spanish request without a known word gets a real animated picture (1.7 s; 5.7 s as a cheap phone with `SMALL=1`), "yes" is sent with the question it
answers, and a refused action still gets its written part. It found that a reply asking for the file tools was thrown away and asked again when the
plan added a detail; that second call is gone.

A file together with a connected app is no longer refused: its words and figures reach the app request. Not possible from chat: "every morning tell me…" makes an app that does it while it is open;
a standing job belongs to `businessAutomations`.

## Weak devices

`SMALL=1 node scripts/xroga/check-papers-browser.mjs` runs the PDF engine in real Chromium with a 390 × 844 screen, 256 MB of script memory and a
processor four times slower: 23 of 23. A hundred pages joined and numbered took 4.6 s there and 0.3 s without the limits. It is a
simulation; no real phone was used. Service lookup: 137 ms once, then about 3 ms; skill search 15 ms; neither calls a model.

## Not built yet

Nothing from the lists above. The computer agent's methods `local-image-video` (ComfyUI), `many-documents` (MinerU, GROBID, OCRmyPDF) and
`code-rewrite` (ast-grep) are written from the projects' documentation read on 2026-12-26. None of these programs was installed or run here.

## 2026-12-26: second look at all 20 repositories' feature lists

Cloned with file lists only (ComfyUI 42fcf29, FLUJO 021eb24, Flowise 9291856, MinerU fbf5f21, activepieces ccaf937,
airflow efc5542, ast-grep bfe4859, cog 97710e1, dagster 23a6e44, diffusers 0fe91f0, gpt-researcher 5a97acc, grobid 2616c0f,
n8n 869534c, open_deep_research 1b7d2e8, openwop 6957269, paper-qa c692d0d, prefect 07bc6a2, serena 4ae5e87, temporal 3d5633b,
windmill 331e733). This compared their feature units (folders and tool names) with the Workspace. It was **not** a reading of
every file, and the list below is not every single capability of these projects.

**Built now** (Xroga's own code, in every build that imports it, described to DeepSeek):

| Library | From | What |
|---|---|---|
| `xroga-image` | ComfyUI, Diffusers | resize, crop and pad, turn, colour and curves, colour matching, blur, sharpen, edges, colour-key masks, grow and invert masks, layers with blend modes, palette |
| `xroga-soundlab` | ComfyUI | cut, join with crossfade, mix, fade, level, trim silence, speed with pitch kept, tone filter, waveform, tunes from notes, WAV |
| `xroga-video` | ComfyUI (video) | scenes, transitions, camera keyframes, and a .webm with sound written frame by frame; played, sought and its sound decoded in Chromium |
| `xroga-splat` | ComfyUI (Gaussian splats) | reads .splat and .ply and shows them; two splats drawn in Chromium, no large captured scene tried |
| `xroga-app` | Windmill | a form and result screen made from a function's fields; tried in Chromium |
| `xroga-effects` | ComfyUI (GLSL) | 14 moving backgrounds and picture effects on the graphics card, own shaders allowed; all 14 drawn once in Chromium |
| `xroga-graph` | ComfyUI, n8n, Flowise, FLUJO, Windmill | drag-and-connect node editor that runs what it draws; connect, move, run and delete tried in Chromium |
| `xroga-mesh` | ComfyUI | STL read and write, weld, find and fill holes, measure, simplify, terrain |
| `xroga-image` additions | ComfyUI | in-between frames, deflicker |
| `xroga-tools` | Activepieces, Airflow | ZIP, Excel read and write, Word write, XML, hashes, webhook signatures, sign-in tokens, grouping and totals |

**Still not built**

| Repository | Not built | Why |
|---|---|---|
| ComfyUI, Diffusers | Making or changing pictures, video, sound or 3D with AI models (generation, inpainting, upscaling models, pose, depth) | Needs models and graphics hardware Xroga does not host; DeepSeek makes text only. Paid providers would need the owner's approval |
| ComfyUI | Editing and training Gaussian splats | Viewing only |
| Activepieces, n8n, Windmill, Dagster, Airflow | Their hundreds of ready service connectors as running actions | Each needs an account and key; app actions go through the existing connected-apps path |
| Prefect, Temporal, Dagster, Airflow | A separate scheduler or worker fleet | Not added: one execution system (INV-01, INV-02). Their methods are in `xroga-flow` |
| Serena | Language-server symbol tools for every language | Not done; Xroga's rename and search cover what `structuralRewrite` can read |
| MinerU, GROBID | Trained layout, formula and reference models | Needs their models |
| gpt-researcher | Extra search providers | Each needs its own key |
| Cog | Packaging and serving a user's own model | Xroga hosts no model |
| openwop | Full protocol conformance | Not done |

The computer agent has the same libraries: copies in `frontend/public/connect/` and a skill that says when to download them. That download works only after the website is deployed. Nothing here was tried with live DeepSeek.

**2026-12-26, hand-over:** by the owner's rule, the unbuilt picture, video, sound, motion and 3D model items of ComfyUI and Diffusers were sent to Batches 5 and 6. The committed libraries stay.

**Correction, 2026-12-26:** two rows above overstated what is missing. Symbol lookup, reference search and reading or changing one part of a file already work across the common languages (`backend/src/ai/symbolIndex.ts`, `symbolParts.ts`, on main); what is not there is the precision of a language server. Ready app connectors come through the Composio connection, where each person connects their own accounts; the service actions of Activepieces and n8n are not run as such.
