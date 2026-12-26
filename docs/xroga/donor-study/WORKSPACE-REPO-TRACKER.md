# Workspace repository tracker

Source: the owner's repository list as recorded in memory (18 batches, 173 entries after joining a split line). The owner counts **172**; one entry may be a repeat or an organisation counted differently. Status says what was really done, not what is planned. The owner's direction (2026-12-12): every repository is read for the whole Workspace (builder, computer, normal chat, browser extension, media, 3D, MCP, security, startups), and anything that cannot be extracted is built from scratch.

| Batch in list | Repository | Status |
| --- | --- | --- |
| 1 | OpenHands/OpenHands | Read for rule files and skills; stuck-repair idea wired. Runtime sandbox not applicable (runs on the person's computer). |
| 1 | OpenHands/software-agent-sdk | Read lightly. |
| 1 | Aider-AI/aider | Wired: SEARCH/REPLACE edits, repository outline. |
| 1 | SWE-agent/mini-swe-agent (the listed path 404s) | Wired: long errors keep head and tail. |
| 1 | badlogic/pi-mono | Wired: rule files and key files read first. |
| 1 | crewAIInc/crewAI | Read: skills format, memory recall scoring, tools catalogue (86 tools). Wired: guardrail idea. Memory design needs the owner's yes (schema). |
| 1 | langchain-ai/langgraph | Read: retry and timeout policy (wired as retry with jitter and stall guard), interrupt and checkpoint. Pause-and-resume already exists in Xroga. |
| 1 | microsoft/autogen | Read lightly. Not adopted (extra agents add cost without evidence). |
| 1 | microsoft/semantic-kernel | Read lightly. OpenAPI-to-tools idea not built: needs a consumer first. |
| 1 | Significant-Gravitas/AutoGPT | Polyform Shield: read only. About 150 blocks read as a capability map. |
| 2 | dyad-sh/dyad | Deep read (prompts, guides): chat compaction and sign-in rules built. See WORKSPACE-STUDY-BATCH-2-DEEP-20261212.md. |
| 2 | onlook-dev/onlook | Deep read (instruction modules): evidence-not-orders repair framing built. Visual click-to-edit REMOVED on 12-12 by owner decision: changes are asked for by voice or typing. |
| 2 | stackblitz-labs/bolt.diy | Deep read (prompts, security): confirmed split of question vs change; WebContainer not adopted (licence). |
| 2 | abi/screenshot-to-code | Read: copy-a-design skill built. |
| 2 | ToolJet/ToolJet | Module map and UBIQUITOUS_LANGUAGE.md (roles, groups, app types front end, workflow, module, draft versus released) read; ideas shared with appsmith and budibase (queries separate from screens, workflow run history). AGPL, read only. Code read 12-13 (parts): see WORKSPACE-STUDY-BATCH-2-CODE-20261213.md and -DEEP-20261213.md. |
| 2 | appsmithorg/appsmith | Re-read 12-12: cursor rules (agent behaviour, plain-language writing), Playwright diagnose skill, layout. Client binding code still not read. Taken: one named function per data read or change, run logs, test run, import-from-sheet. Apache-2.0. Code read 12-13 (parts): see WORKSPACE-STUDY-BATCH-2-CODE-20261213.md and -DEEP-20261213.md. |
| 2 | nocobase/nocobase | Re-read 12-12: AGENTS.md, rules (database-migrations, http-api, package-dependencies, templates), create-app skill. Taken: immutable migrations, one route shape with error reasons, order sign-in/permission/validation/write, person-only actions, setup skill stops with the exact fix. |
| 2 | Budibase/budibase | Read: AGENTS.md, packages, automation triggers and the step list (create, update, query row, email, delay, filter, api request, script, ai). Taken: trigger, condition, ordered steps, test progress, loop stop. GPL, read only. Code read 12-13 (parts): see WORKSPACE-STUDY-BATCH-2-CODE-20261213.md and -DEEP-20261213.md. |
| 2 | Protovibe-Studio/protovibe-studio | Re-read 12-12: template PROTOVIBE_AGENTS.md (37 KB of rules), spec and comment skills, verify skill. Taken: named design values, reuse components, state in the address. Its click-to-edit canvas is not wanted. |
| 2 | getumbrel/umbrel | Re-read 12-12: AGENTS.md, VM test skill, photos contract. Taken: durable data apart from rebuildable index, claim only what was shown, private endpoints refuse unsigned callers. Noncommercial licence, read only. |
| 3 | nmarijane/saas-boilerplate | Read: CLAUDE.md (conventions, feature layout, interface and quality rules), agents and commands. Extracted: 44px touch targets, one main button, paged lists, loading/empty/error states, dark values, language files (interface-design, saas-app-parts skills). |
| 3 | backblaze-labs/ai-saas-starter-kit | Read: AGENTS.md (keep-as-is vs adapt contract, layering). Nothing new beyond the SaaS skills. |
| 3 | moutsea/agentflowing | Read: README, architecture (ledger, reservation settlement, replay protection, tenant files). Extracted into payments-and-billing and ai-features skills. |
| 3 | velobase/velobase-harness | Read: AGENTS.md routers, design phase, completion checklist, payment and security docs. Extracted: product brief, billing plan table, completion checks. |
| 3 | delmalih/saas-genai-starter | Read: CLAUDE.md (tenant filter in a base repository, LLM layer, usage records, resilience, evals, BYO keys). Extracted: ai-features and teams-and-api-access skills. |
| 3 | nikandr-surkov/ai-saas-starter | Read: AGENTS.md, rules (billing, database, design), skills (add-feature, db-migration), reviewer agent. Extracted: ledger rules, migration safety. |
| 3 | Giants-Ware/NexusAI-Production-Ready-AI-SaaS-Boilerplate | Read: README, lib (context engine, RAG chunking, BM25-style scoring). Xroga already ranks with BM25 and asks for files by need; nothing added. |
| 3 | buildproven/saas-starter-kit | Read: CLAUDE.md, release checklist, deployment guide. Extracted: deploy list in the README, fail-closed limits. |
| 3 | mimukit/saasaloy | Read: AGENTS.md, llms.txt, module list, create-module, multitenant, api-keys, ratelimit skills. Extracted: stand-in providers behind one interface, tenant helper, API keys, rate levels. |
| 3 | supabase/supabase | Read: AGENTS.md, docs guides for row level security, storage access, rate limits, background tasks. Extracted: RLS gotchas, private files, jobs. |
| 4 | neondatabase/neon | Read: README, architecture overview (sparse clone). Idea taken: give a preview or test its own copy or branch of the data. AGPL-free Apache-2.0. |
| 4 | redis/redis | Read: top-level files and README (sparse clone). Nothing code-level taken; in-memory counters caveat added to the rate-limit rule. |
| 4 | hasura/graphql-engine | Read: AGENTS.md (commit and dependency-licence tables). Nothing taken. |
| 4 | duckdb/duckdb | Read: AGENTS.md, AI policy. Idea taken: query large CSV or Parquet in the page with DuckDB-WASM. |
| 4 | ClickHouse/ClickHouse | Read through git objects (Windows checkout fails on long file names): .claude/CLAUDE.md, learnings.md, investigate hook. Idea taken: a short NOTES file of non-obvious facts. Xroga's own helper already approves only exact read-only commands by default. |
| 4 | airbytehq/airbyte | Read: README (sparse clone). Idea taken: incremental sync with a saved position, keyed writes, per-run counts. ELv2 for parts, read only. |
| 4 | dbt-labs/dbt-core | Read: AGENTS.md (core rules and hard-rule skills). Idea taken: keep raw and derived data apart, tests on keys; quiet passing output with complete failure output. |
| 4 | Infisical/infisical | Read: AGENTS.md (dependency policy, auth, approvals module, AI features). Ideas taken: untrusted text out of fixed instructions, structured answers, missing answer is a refusal, package age and install scripts. MIT core, ee folder read only. |
| 4 | docker/compose | Read: AGENTS.md (architecture notes, output conventions). Ideas taken: compose file with health checks; result to stdout, progress to stderr. |
| 4 | cloudflare/workers-sdk | Read: AGENTS.md, REVIEW.md. Idea noted: point to authoritative configuration instead of copying details that go stale. Cloudflare publish targets already exist. |
| 5 | oomol-lab/open-connector | Read: AGENTS.md (architecture, event verification checklist, provider layout). Taken: webhook receiver checks (signature on raw body, constant time, size cap, stale timestamp, guarded fetch). Apache-2.0. |
| 5 | Anil-matcha/open-agent-connector | Read: README (gateway shape: discover, find action, read schema, execute; honest note that registered is not verified). Idea: say what was and was not verified live. |
| 5 | NangoHQ/nango | Read: README, AGENTS.md (gated features stay visible with a reason, design-system rules, analytics catalogue). Taken: gated feature rule. Elastic licence, read only. |
| 5 | prefecthq/fastmcp | Read: AGENTS.md (tools, resources, prompts as one surface; root-cause review rules; relevant tests first). Taken into mcp-servers skill. |
| 5 | mcp-use/mcp-use | Read: AGENTS.md, AI policy (disclosure, concrete testing evidence). Nothing code-level taken. |
| 5 | modelcontextprotocol/inspector | Read: AGENTS.md (120 KB: test rules, no warning tier, waiting rules). Taken: test with the official inspector; fix flaky tests by waiting on conditions; warnings are defects. |
| 5 | github/github-mcp-server | Read (batch 2 study). |
| 5 | supabase-community/supabase-mcp | Read: AGENTS.md, README options. Taken: read-only mode, feature groups, project scoping for tools. |
| 5 | UsefulSoftwareCo/executor | Read: AGENTS.md, CONTEXT.md vocabulary. Taken: account versus app link, management access differs from use of credentials, zero-downtime migration order, never bend a test to pass. |
| 5 | tarunjandra/agent-tools-mcp-hub | Read: README, registry shape (one folder per tool). Nothing taken beyond catalogue idea. |
| 6 | punkpeye/awesome-mcp-servers | Wired 12-13: searched live ("open: mcp <topic>"). Its format and licence (MIT) checked; entries not read one by one. |
| 6 | Wellux/awesome-mcp-connectors | Cloned 12-13; CC0 list. Not wired (awesome-mcp-servers covers it). |
| 6 | APIs-guru/openapi-directory | Not read: the clone brought no files. Retry. |
| 6 | public-apis/public-apis | Wired 12-13: searched live ("open: api <topic>"). |
| 6 | yamadashy/repomix | Read (batch 2 study). |
| 6 | maxgfr/codeindex | Cloned 12-13; code not read yet. |
| 6 | AbinashBalaraman/repo-to-skill | Read SKILL.md (12-13): extract, review, convert. Idea built: open-source lookup plus writing-skills-and-agents skill. Its Python CLI not adopted. |
| 6 | javiermorron/repo-radar-mcp | Cloned 12-13; idea (find repositories by capability) built as "open:". Code not read in depth. |
| 6 | joshrotenberg/skillet | Cloned 12-13; not read yet. |
| 6 | Context7/context7 | Cloned earlier in this session; reading depth was not recorded, so it is re-read in its batch. |
| 7 | ast-grep/ast-grep | Read (batch 2 study). |
| 7 | serena-ai/serena | Cloned earlier in this session; reading depth was not recorded, so it is re-read in its batch. |
| 7 | langchain-ai/open-deep-research | Not read yet. |
| 7 | assafelovic/gpt-researcher | Not read yet. |
| 7 | Future-House/paper-qa | Not read yet. |
| 7 | opendatalab/MinerU | Not read yet. |
| 7 | kermitt2/grobid | Not read yet. |
| 7 | temporalio/temporal | Not read yet. |
| 7 | openwop/openwop | Not read yet. |
| 7 | windmill-labs/windmill | Not read yet. |
| 8 | activepieces/activepieces | Not read yet. |
| 8 | n8n-io/n8n | Not read yet. |
| 8 | FlowiseAI/Flowise | Not read yet. |
| 8 | mario-andreschak/FLUJO | Not read yet. |
| 8 | PrefectHQ/prefect | Not read yet. |
| 8 | dagster-io/dagster | Not read yet. |
| 8 | apache/airflow | Not read yet. |
| 8 | Comfy-Org/ComfyUI | Not read yet. |
| 8 | replicate/cog | Not read yet. |
| 8 | huggingface/diffusers | Not read yet. |
| 9 | lllyasviel/ControlNet | Not read yet. |
| 9 | ultralytics/ultralytics | Not read yet. |
| 9 | danielgatis/rembg | Not read yet. |
| 9 | opencv/opencv | Not read yet. |
| 9 | FFmpeg/FFmpeg | Not read yet. |
| 9 | openai/whisper | Not read yet. |
| 9 | RVC-Project/Retrieval-based-Voice-Conversion-WebUI | Not read yet. |
| 9 | fishaudio/fish-speech | Not read yet. |
| 9 | voicepaw/so-vits-svc | Not read yet. |
| 9 | any2any-mllm/Omni-IO-Skill | Not read yet. |
| 10 | video-db/skills | Not read yet. |
| 10 | dhiasaied/FERROVA- | Not read yet. |
| 10 | NexusSk/NexusClothes | Not read yet. |
| 10 | eryon-ai/ATELIER_Clothing_Store | Not read yet. |
| 10 | Rohit7008/RoonityShop | Not read yet. |
| 10 | JS-Aakash/SpinShop-360 | Not read yet. |
| 10 | nasserrajah/loqta-store | Not read yet. |
| 10 | avnimujawdiya/Vestro | Not read yet. |
| 10 | Elfoslav/3d-virtual-store | Not read yet. |
| 10 | AETumiApp (organization) | Not read yet. |
| 11 | wistant/suburbia | Not read yet. |
| 11 | malzinger/nimbus-configurator | Batch 6, 2026-12-23: Built: checked links, undo, price, pictures. See BATCH6-AUDIT-20261223.md. Fourth pass 2026-12-25: every area has an outcome. |
| 11 | gorhorvat/product-configurator-3d | Batch 6, 2026-12-23: No licence: ideas only. Built: fit, exploded view, soft recolour. See BATCH6-AUDIT-20261223.md. Fourth pass 2026-12-25: every area has an outcome. |
| 11 | afilahkle/3D-Clothing-Configurator | Batch 6, 2026-12-23: No licence: ideas only. Built: labels kept by face, wrapped decals. See BATCH6-AUDIT-20261223.md. Fourth pass 2026-12-25: every area has an outcome. |
| 11 | mechtech-star/product_studio_3D | Batch 6, 2026-12-23: No licence: ideas only. Built: reading a person’s model (GLB, STL, OBJ, PLY, 3MF, FBX, Collada), studio light, sizes, saving. See BATCH6-AUDIT-20261223.md. Fourth pass 2026-12-25: every area has an outcome. |
| 11 | mrdoob/three.js | Batch 6, 2026-12-23: Used by generated apps; light, copies, decals, player built on it. See BATCH6-AUDIT-20261223.md. Fourth pass 2026-12-25: every area has an outcome. |
| 11 | pmndrs/react-three-fiber | Batch 6, 2026-12-23: Guidance. See BATCH6-AUDIT-20261223.md. Fourth pass 2026-12-25: every area has an outcome. |
| 11 | pmndrs/drei | Batch 6, 2026-12-23: Built: adaptive sharpness, shadow, picking, labels, outline, camera path. See BATCH6-AUDIT-20261223.md. Fourth pass 2026-12-25: every area has an outcome. |
| 11 | donmccurdy/glTF-Transform | Batch 6, 2026-12-23: Built: inspection, unpacking, simplifying, shrinking. See BATCH6-AUDIT-20261223.md. Fourth pass 2026-12-25: every area has an outcome. |
| 11 | greensock/GSAP | Batch 6, 2026-12-23: Not bundled. Own motion library built. See BATCH6-AUDIT-20261223.md. Fourth pass 2026-12-25: every area has an outcome. |
| 12 | theatre-js/theatre | Batch 6, 2026-12-23: Built: seekable, savable timeline. See BATCH6-AUDIT-20261223.md. Fourth pass 2026-12-25: every area has an outcome. |
| 12 | darkroomengineering/lenis | Batch 6, 2026-12-23: Built: soft wheel, scroll-tied lines. See BATCH6-AUDIT-20261223.md. Fourth pass 2026-12-25: every area has an outcome. |
| 12 | blender/blender | Batch 6, 2026-12-23: GPL: not copied. Handed over on `claude/blender-handover-20261223`; not tried in Blender. See BATCH6-AUDIT-20261223.md. Fourth pass 2026-12-25: every area has an outcome. |
| 12 | promptfoo/promptfoo | Batch 6, 2026-12-23: Built: answer checks, judge, source check, attack test (`xroga-ai`). See BATCH6-AUDIT-20261223.md. Fourth pass 2026-12-25: every area has an outcome. |
| 12 | langfuse/langfuse | Batch 6, 2026-12-23: Built: prompt versions, sampling, judge agreement, alarms, tracing. See BATCH6-AUDIT-20261223.md. Fourth pass 2026-12-25: every area has an outcome. |
| 12 | PostHog/posthog | Batch 6, 2026-12-23: Built: experiments safe to look at daily, lifecycle, paths, switches, error groups, surveys (`xroga-product`). See BATCH6-AUDIT-20261223.md. Fourth pass 2026-12-25: every area has an outcome. |
| 12 | Helicone/helicone | Batch 6, 2026-12-23: Built: spending limits, cache, next provider. See BATCH6-AUDIT-20261223.md. Fourth pass 2026-12-25: every area has an outcome. |
| 12 | semgrep/semgrep | Batch 6, 2026-12-23: Not called. Built: own check of data paths in nine languages, in Builder and server builds. See BATCH6-AUDIT-20261223.md. Fourth pass 2026-12-25: every area has an outcome. |
| 12 | aquasecurity/trivy | Batch 6, 2026-12-23: Built: packages of eight languages, those behind them, licences, open settings. See BATCH6-AUDIT-20261223.md. Fourth pass 2026-12-25: every area has an outcome. |
| 12 | trufflesecurity/trufflehog | Batch 6, 2026-12-23: AGPL: never copy. Own key list built. See BATCH6-AUDIT-20261223.md. Fourth pass 2026-12-25: every area has an outcome. |
| 13 | microsoft/presidio | Batch 6, 2026-12-23: Built: personal data, about 40 kinds, names and streets in notes. See BATCH6-AUDIT-20261223.md. Fourth pass 2026-12-25: every area has an outcome. |
| 13 | dsh-verify/dsh-verify | Batch 7, 2026-12-25: 404; read 263311487-ux/dsh-verify instead. Built: page audit. Third round 2026-12-26: whole file list compared, gaps closed or explained. See BATCH7-AUDIT-20261225.md. |
| 13 | GoogleChrome/lighthouse | Batch 7, 2026-12-25: Built: page and site audit. Third round 2026-12-26: whole file list compared, gaps closed or explained. See BATCH7-AUDIT-20261225.md. |
| 13 | great-expectations/great_expectations | Batch 7, 2026-12-25: Read as fivetran/great_expectations. Built: table checks, comparison of versions. Third round 2026-12-26: whole file list compared, gaps closed or explained. See BATCH7-AUDIT-20261225.md. |
| 13 | twentyhq/twenty | Batch 7, 2026-12-25: Built: duplicates, access, formula fields. No code used. Third round 2026-12-26: whole file list compared, gaps closed or explained. See BATCH7-AUDIT-20261225.md. |
| 13 | frappe/crm | Batch 7, 2026-12-25: Built: leads, answer times, forecast. Third round 2026-12-26: whole file list compared, gaps closed or explained. See BATCH7-AUDIT-20261225.md. |
| 13 | espocrm/espocrm | Batch 7, 2026-12-25: Built: access levels, open hours, formulas. Third round 2026-12-26: whole file list compared, gaps closed or explained. See BATCH7-AUDIT-20261225.md. |
| 13 | chatwoot/chatwoot | Batch 7, 2026-12-25: Built: sharing work, rules, surveys. Third round 2026-12-26: whole file list compared, gaps closed or explained. See BATCH7-AUDIT-20261225.md. |
| 13 | makeplane/plane | Batch 7, 2026-12-25: Built: board order, burndown, shared text. Third round 2026-12-26: whole file list compared, gaps closed or explained. See BATCH7-AUDIT-20261225.md. |
| 13 | opf/openproject | Batch 7, 2026-12-25: Built: scheduling, time and cost, earned value. Third round 2026-12-26: whole file list compared, gaps closed or explained. See BATCH7-AUDIT-20261225.md. |
| 14 | taigaio/taiga | Batch 7, 2026-12-25: Read as kaleidos-ventures/taiga. Built: board order, steps. Third round 2026-12-26: whole file list compared, gaps closed or explained. See BATCH7-AUDIT-20261225.md. |
| 14 | frappe/erpnext | Batch 7, 2026-12-25: Built: stock, production, books, machines, quality, budgets. Third round 2026-12-26: whole file list compared, gaps closed or explained. See BATCH7-AUDIT-20261225.md. |
| 14 | odoo/odoo | Batch 7, 2026-12-25: Built: tax, terms, matching, till, leave, price lists, bank files. Third round 2026-12-26: whole file list compared, gaps closed or explained. See BATCH7-AUDIT-20261225.md. |
| 14 | akaunting/akaunting | Batch 7, 2026-12-25: BSL: ideas only. Built: invoices, repeats. Third round 2026-12-26: whole file list compared, gaps closed or explained. See BATCH7-AUDIT-20261225.md. |
| 14 | bigcapitalhq/bigcapital | Batch 7, 2026-12-25: Built: ledger, statements, results by branch. Third round 2026-12-26: whole file list compared, gaps closed or explained. See BATCH7-AUDIT-20261225.md. |
| 14 | calcom/cal.com | Batch 7, 2026-12-25: Read as calcom/cal.diy. Built: free times and bookings. Third round 2026-12-26: whole file list compared, gaps closed or explained. See BATCH7-AUDIT-20261225.md. |
| 14 | medusajs/medusa | Batch 7, 2026-12-25: Built: offers, orders, price lists. Third round 2026-12-26: whole file list compared, gaps closed or explained. See BATCH7-AUDIT-20261225.md. |
| 14 | saleor/saleor | Batch 7, 2026-12-25: Built: payment states, parcels, gift cards, preorders. Third round 2026-12-26: whole file list compared, gaps closed or explained. See BATCH7-AUDIT-20261225.md. |
| 14 | vendure-ecommerce/vendure | Batch 7, 2026-12-25: Read as vendurehq/vendure. Built: order steps, shared discounts. Third round 2026-12-26: whole file list compared, gaps closed or explained. See BATCH7-AUDIT-20261225.md. |
| 14 | learningequality/kolibri | Batch 7, 2026-12-25: Built: offline changes, resumable files, mastery, class reports. Third round 2026-12-26: whole file list compared, gaps closed or explained. See BATCH7-AUDIT-20261225.md. |
| 15 | penpot/penpot | Batch 7, 2026-12-25: Built: design engine, grid, paths, joined shapes, prototypes. Third round 2026-12-26: whole file list compared, gaps closed or explained. See BATCH7-AUDIT-20261225.md. |
| 15 | excalidraw/excalidraw | Not read yet. |
| 15 | appflowy-io/appflowy | Not read yet. |
| 15 | vercel/next.js | Not read yet. |
| 15 | vercel/turbo | Not read yet. |
| 15 | vercel/ai | Read (batch 2 study). |
| 15 | aframevr/aframe | Not read yet. |
| 15 | CapSoftware/Cap | Not read yet. |
| 15 | steipete/openwhispr | Not read yet. |
| 15 | NVIDIA/SkillSpector | Not read yet. |
| 16 | stacklok/toolhive | Not read yet. |
| 16 | awesome-selfhosted/awesome-selfhosted | Not read yet. |
| 16 | ergonlabs-io/ai-tools-index | Not read yet. |
| 16 | QAInsights/awesome-ai-tools | Not read yet. |
| 17 | railwayapp/railpack | Cloned earlier in this session; reading depth was not recorded, so it is re-read in its batch. |
| 17 | dagger/dagger | Read (batch 2 study). |
| 17 | jdx/mise | Cloned earlier in this session; reading depth was not recorded, so it is re-read in its batch. |
| 17 | devcontainers/cli | Read (batch 2 study). |
| 17 | scip-code/scip | Not read yet. |
| 17 | microsoft/playwright (the test framework, not Playwright MCP) | Not read yet. |
| 17 | testcontainers (org) | Not read yet. |
| 17 | OpenAPITools/openapi-generator | Not read yet. |
| 17 | judge0/judge0 | Not read yet. |
| 17 | paketo-buildpacks (org) | Not read yet. |
| 18 | cachix/devenv | Not read yet. |
| 18 | bazelbuild/bazel | Not read yet. |
| 18 | pact-foundation (org) | Not read yet. |
| 18 | Graphify-Labs/graphify | Not read yet. |
| 18 | jetify-com/devbox | Not read yet. |
| 18 | munhq/codeindex (not maxgfr/codeindex of batch 6) | Not read yet. |
| 18 | dokku/dokku | Not read yet. |
| 18 | coollabsio/coolify | Not read yet. |
| 18 | bufbuild/buf | Not read yet. |

## Claude Code ecosystem list (owner, 2026-12-13)

| Repository | Status |
| --- | --- |
| github/spec-kit | Read the clarify command; spec-and-plan skill built from the idea. Templates and the rest not read. |
| DeadInternetStudios/100x-engineer-skill | Read two of its 13 skills; "ask one question with a best guess" taken. |
| obra/superpowers | Skill list seen; debugging and verification already covered by Xroga skills. Not read in full. |
| anthropics/skills | Cloned; no licence file at the root, so read only. Not read in full. |
| affaan-m/everything-claude-code, wshobson/agents, oraios/serena, upstash/context7, nizos/tdd-guard, thedotmack/claude-mem | Cloned; not read yet. |
| The other repositories of that list | Not cloned yet. |

## Batch 3 source reading (2026-12-13, second pass)

Ten repositories cloned. Supabase (18,595 files) was cloned sparsely: examples, guides, its assistant code and agent skills. Feature code was read by module; not every file or line.

| Repository | Read | Taken into Xroga |
| --- | --- | --- |
| nmarijane/saas-boilerplate | plan limits, outbound webhooks | Limit check and write in one locked transaction; guarded calls to supplied addresses. |
| nikandr-surkov/ai-saas-starter | credit ledger | Same key must mean the same operation; refund by the spend it reverses. |
| moutsea/agentflowing | credit grant, manual QR payments | Manual bank or QR payment with a reference a person confirms. |
| delmalih/saas-genai-starter | model retries and circuit breaker | Pause a failing provider; no retry after streamed text. |
| backblaze-labs/ai-saas-starter-kit | upload checks, body limit | First-bytes check, confirm after direct upload, sweep unconfirmed. |
| velobase/velobase-harness | payment recovery, promo codes, referrals, fraud warning, support desk, scheduled mail | New skills: referrals-and-discounts, support-desk. |
| mimukit/saasaloy | shop, phone codes, feature flags, notifications, storage, queues, roles | New skill: online-store. Phone code limits, gradual switches. |
| Giants-Ware/NexusAI (no licence: read only) | retrieval | Keyword plus meaning search with a filter inside the query. |
| buildproven/saas-starter-kit | retry and billing helpers | Nothing new. |
| supabase/supabase | assistant tool limits, database, storage, realtime, row rules prompts, SQL safety skill | New skill: live-updates-and-chat. Model-written SQL is not auto run; row rule and storage points; computer playbook database-work. |

Already present in Xroga, so nothing built: guarded public fetch (boundedPublicGet) and upload signature checks (storage/policy.ts).
Not applicable: the browser extension (these are web app boilerplates). Normal chat answers do not load builder skills.

## Batch 4 second pass (2026-12-13)

All ten cloned (no checkout; files read from git). Read: compose wait, up and dependencies; dbt freshness; DuckDB type and header detection; Hasura actions, column presets, permissions and event triggers; Infisical secret scanning, references, rotation and approvals; Airbyte cursor, retry, resumability and heartbeats; Neon core notes; Wrangler error handling and validators. Redis and ClickHouse code was not re-read. Engine source mostly has nothing a browser builder can run.

Taken: at-least-once and out-of-order delivery, resumable stable paging, heartbeats, batched log cleanup, server-set columns, CSV type confirmation, secret rotation overlap; a save-time secret check (Infisical).
