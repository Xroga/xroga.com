# Workspace study, batch 2 (2026-12-12)

Scope set by the owner on 2026-12-12: the shared repositories are for the whole Xroga Workspace (images, video, 3D,
audio, games, animated sites, MCPs, APIs, plugins, security, startups), not only builder mode. Each repository is read
for what it gives every part of the Workspace. This is a reading record, not an implementation claim.

Depth reached: licence, layout and the main capability code of each repository. Nothing here was run. Where a
capability was not read in depth it says so.

| Repository | Licence | May we copy code? |
| --- | --- | --- |
| vercel/ai | Apache-2.0 | Yes, with notice |
| ast-grep/ast-grep | MIT | Yes, with notice |
| repomix | MIT | Yes, with notice |
| github/github-mcp-server | MIT | Yes, with notice |
| devcontainers/cli | MIT | Yes, with notice |
| dagger/dagger | Apache-2.0 | Yes, with notice |
| GoogleChrome/lighthouse | Apache-2.0 | Yes, with notice |
| semgrep/semgrep | LGPL-2.1 (rules have their own licence) | Call the program only; no copying |
| trufflesecurity/trufflehog | AGPL-3.0 | Read only; never copy; write our own patterns |
| NangoHQ/nango | Elastic-2.0 | Read only; not to be offered as a service; ideas only |

## What each gives the Workspace

**vercel/ai (Apache-2.0).** Not adopted as a dependency: Xroga has its own model layer and the architecture rule
forbids a second orchestrator. Taken as design:
- One provider list for media: image (fal, black-forest-labs, replicate, luma, prodia, bytedance), video (klingai,
  luma, bytedance, minimax, heygen), speech and music (elevenlabs, cartesia, hume, fish-audio), transcription
  (assemblyai, gladia, deepgram, revai). This is the map of free and paid media routes the Workspace can offer.
- Deferred tool discovery (`tool-search`): the model sees a search tool and loads a tool only when it needs it. Xroga's
  prompts for planner and lead are already small (2.6 and 3.7 KB measured), so it is not the cause of slowness; keep for
  when connected-app tool lists grow.
- `code-mode`: the model writes code that calls tools inside a sandbox. Candidate for multi-step data and media tasks
  on the user's own computer; not for Cloud Run (user code stays local).
- `decide` and `policy-opa`: structured decisions checked against policy before an action. Matches INV-03 and INV-06.
- `skills/` and `upload-skill`: a skill is a folder with instructions the model loads on demand. This is the shape for
  Xroga's own skills (see below).

**github/github-mcp-server (MIT).** Tool groups (toolsets) switched on per task, read-only mode, a lockdown mode that
limits what content from other people the model sees, scope checks that compare the token's scopes with what a tool
needs, and weighted tool search (name, description, parameter names). Fits the connected-app boundary (INV-06):
read-only and lockdown as defaults for repositories the user did not write.

**repomix (MIT).** Packs a repository into one model-readable file with token counts; "compress" keeps signatures and
drops bodies using tree-sitter; secret scanning before output. Fits "give Xroga a GitHub repository and use it": a
compressed map first, files on request. Xroga's outline and symbol lookup already do a lighter version in the builder.

**ast-grep (MIT).** Structural search and rewrite by code pattern, with a WebAssembly build that runs in the browser,
and an `outline` crate. It would give exact, language-aware refactors across a project in the browser builder and in
repository work. Not added now: the wasm and per-language parsers are large, and the existing SEARCH/REPLACE and
rename blocks cover small builds.

**lighthouse (Apache-2.0).** Audits for performance, accessibility, SEO and best practice, plus new agent-readiness
audits (a well-formed accessibility tree, `llms.txt`, an agent resource description). Gives the Workspace an "audit this
site" skill and a quality check on everything it builds. Idea for the builder check, not yet built: flag unnamed
buttons and links, images without alt text, missing page title, language and viewport, as notes before the build is
declared done. Kept out of the repair loop until measured, because each extra repair costs a model round.

**dagger (Apache-2.0).** Pipelines as code that run the same in any container, with reusable modules. For the
Workspace: build, test and package a user's project the same way every time, on the user's computer. Not adopted: needs
a container engine.

**devcontainers/cli (MIT).** Reads `devcontainer.json` to know how a project is set up (image, features, setup
commands). Idea: when a repository has one, read its setup commands before guessing how to run the project.

**semgrep (LGPL-2.1).** Static security rules over many languages. Use as a program on the user's computer when it is
installed; never copy its code or bundle its rules. Gives a security pass over generated and imported code.

**trufflehog (AGPL-3.0).** About 900 detectors for leaked secrets, with live verification of found keys. Read only. We
write our own patterns and never send a found secret anywhere.

**nango (Elastic-2.0).** One layer for sign-in, authenticated requests through a proxy, and written integration
functions across about 1,600 APIs. Read only (partial copy: the repository download was cut off). Xroga already has
connected apps; the ideas worth keeping are a proxy that injects credentials on the server so the model never sees
them (INV-08) and integration logic written as small typed functions.

## Xroga's own skills (the owner's direction, 2026-12-12)

A user gives a repository, or none. With one, Xroga reads its capabilities and uses them. With none, Xroga searches for
open-source repositories that fit the request, reads their capabilities and uses them. If the request is outside what it
knows, it searches again. The shape taken from vercel/ai and repomix: a skill is a folder with a short description,
instructions, and optional scripts, loaded only when the request needs it. This needs a design before any build:
licence check per repository, where the code runs (the user's computer), and what authority the skill gets (INV-06).

## Not done

- No code from these repositories was added to Xroga in this batch.
- Batch 1 was read for builder mode only; it still needs a pass for the wider Workspace.
- Nango's repository is incomplete locally.

## Batch 1 again, for the whole Workspace (second pass, partly read)

Read for what each repository gives beyond builder mode. Checked directly: skill folders in OpenHands and dyad (both use
`<name>/SKILL.md`, the shared Agent Skills format), the interrupt primitive in langgraph, the checkpoint packages. Not
read in depth: crewAI flows, semantic-kernel plugins, AutoGPT platform blocks, autogen's Magentic-One agents.

- **Agent Skills format** (`SKILL.md` in a folder; OpenHands `.agents/skills`, dyad `.claude/skills`, context7 `skills/`):
  one format used across tools. Xroga should read these from a repository the person gives, as extra instructions for that
  repository, and use the same shape for its own skills (see `XROGA-SKILLS-DESIGN-20261212.md`).
- **langgraph** (MIT): checkpointers (memory, SQLite, Postgres) and `interrupt()` that pauses a run for a person's answer
  and resumes it. This is the pattern for the approval boundary and for work that must survive a closed browser (INV-06,
  INV-09). Xroga already stores runs durably; the interrupt-and-resume contract is the part worth matching for
  approvals in long Workspace tasks.
- **OpenHands** (MIT outside its enterprise folder): a sandboxed runtime per task and skill triggers. Fits "run on the
  person's computer", not our servers.
- **Aider**: repository map and search/replace edits, already wired in builder mode; the same map helps any task that reads
  a large repository.
- **crewAI, autogen, semantic-kernel, AutoGPT**: role and team patterns and plugin import from an OpenAPI description
  (semantic-kernel). The OpenAPI import idea matters for the Workspace: an API's spec (see APIs-guru/openapi-directory in
  batch 6) can become a set of callable tools without writing each by hand. Extra agents debating were not adopted in
  builder mode (cost, no evidence of benefit) and stay out of scope until measured. AutoGPT's platform is Polyform
  Shield: read only.

## Batch 1 closing (2026-12-12): what was read and what each part gives

- **langgraph.** Read: retry policy (initial interval, backoff factor, cap, jitter, attempts), `TimeoutPolicy` with a hard
  run limit and an idle limit that any progress refreshes, `interrupt()` with checkpointers. Wired in the builder: retry
  with backoff and now jitter, and the idle limit as the 25 s stall guard. Pause-and-resume exists in Xroga already
  (`resumeRunId` in the chat and the durable run records); nothing to add.
- **crewAI.** Read: the Agent Skills implementation (frontmatter name 1-64 lowercase and hyphens, description up to 1024,
  license, compatibility, metadata, `allowed-tools`, three disclosure levels, body capped at 50,000 characters, resource
  folders `scripts`, `references`, `assets`), the memory package (recall scored by meaning, recency and importance, with
  reasons and de-duplication) and a catalogue of 86 tools (search, scraping, OCR, vision, image, code sandboxes). Decision:
  an `allowed-tools` line in a skill is a claim, never a grant (INV-03). Not built: a user memory with importance and
  recency. Xroga's stored project memory is a per-repository summary, so this is a schema and design change that needs the
  owner's yes before any migration (INV-12).
- **AutoGPT platform (Polyform Shield, read only).** About 150 blocks, a map of what a workspace is expected to do:
  images (ideogram, flux, fal, replicate), talking-head and short video (heygen), music and speech (elevenlabs), web data
  (exa, tavily, perplexity, firecrawl, jina, google maps, rss), social posting, email, CRM, payments, spreadsheets,
  memory stores, `human_in_the_loop`, orchestration. Used as a checklist for gaps, never as code.
- **semantic-kernel.** Read lightly: plugins can be made from an OpenAPI description. Xroga has only a request validator
  (`safeApi.ts`), no importer. Needs a consumer before it is worth building: the place to connect an API by its spec.
- **autogen.** Teams with termination conditions and Magentic-One style orchestration; Xroga's lead plus builder already
  split work this way, and extra agents add cost without evidence of benefit. Not adopted.
- **OpenHands, aider, mini-swe-agent, pi-mono.** Wired earlier for the builder (edits, outline, rule files, error
  trimming). The Workspace gain is the same repository map and rule-file reading for any task on a repository.
