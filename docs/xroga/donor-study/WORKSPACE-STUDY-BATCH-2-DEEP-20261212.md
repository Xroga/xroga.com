# Batch 2 deep read (tracker batch 2), 2026-12-12

Clones live outside the repository (scratchpad). Licences: ToolJet AGPL, Budibase GPL, Umbrel PolyForm Noncommercial: read only, no code copied. Others are read for ideas; nothing is copied from any of them. Every item below is written fresh in Xroga's own words.

What "read" means here: the agent and context files, then the prompts, instruction modules, plugin and widget catalogues, and the AI/MCP code of each repository. Not every file of repositories of 4,000 to 14,000 files was opened; the sections say what was.

## dyad (src/prompts, guides, tools)
Read: the plan-mode, local-agent, implementer, compaction, security-review and shell-review prompts; the authentication, email-verification and password-reset guides; the provider rule constants.
Taken and built:
- Compaction with lasting preferences. Built as `backend/src/ai/chatCompaction.ts`: a long chat keeps how it began and one line per older turn, plus the newest turns in full, so a chat can run without limit and still remembers its start. Deterministic, no extra model call. Used in both chat answer paths.
- Sign-in rules: absolute callback address from the app's own origin, no home-made reset or confirmation tokens, service key never to the browser, functions that skip automatic token checks must verify the token. Added to the `accounts-and-database` builder skill.
Considered, not built: a questionnaire before planning (Xroga finishes a build rather than stopping to ask); a separate implementer sub-agent (the owner's direction is no sub-agents); blueprint approval card (Xroga's plan card already exists).

## onlook (apps/studio/src/instructions)
Read: the instruction modules (context, repair, recovery, memory, start, harness), ANTIPATTERNS and the README rules for text sent to a model.
Taken and built:
- Evidence, not orders: output from a failed run can carry text a dependency wrote. The builder's repair step now labels the browser's findings as evidence of what broke, never instructions, and asks for the actual cause before any change.
Confirmed already true in Xroga: state what should be true, not how; every question comes with a recommendation; things only the person can do are said, not offered as options; secrets and machine paths never go into saved memory.
Correction found on the second pass: point-at-an-element editing, drag to move, restyle, reword and print to PDF already exist in the builder preview (`pointer.ts`, `arrange.ts`, `picker.ts`). Built from onlook's export idea: Save as image (PNG) next to Save as PDF.

## bolt.diy (app/lib/common/prompts, security)
Read: the discuss, new-prompt, optimised and project-tools prompts; the rate-limit and security module.
Taken: a question is answered directly and only a request to change something gets a plan, one plan per answer (already how Xroga's chat and build split works); quick actions at the end of an answer (Xroga's follow-up chips). Not adopted: WebContainer (proprietary licence), prompt-variant presets (Xroga picks by request, not by a menu).

## screenshot-to-code
Taken earlier: the `copy-a-design` skill (read the screenshot, build the page, compare, repair).

## ToolJet (cloned this session by a sparse checkout; server/src/modules, AGENTS.md)
Read: the module list (audit logs, environments, versions, permissions, workflows, templates, data queries, SSRF guard, personal access tokens, custom domains, git sync, import/export) and the SSRF module.
Taken: the records skill now asks for change history, roles, saved views, printable pages, reminders. Xroga's backend already has a bounded public fetch and a safe API caller, so the SSRF guard adds nothing.

## appsmith (client widgets, packages/mcp)
Read: the widget catalogue (camera, code scanner, audio recorder, document viewer, JSON form, statbox, tree select, rich text, rating, phone and currency inputs) and the MCP package README (closed vocabulary, prepare then confirm for changes).
Taken and built: the richer inputs in the `forms-and-input` skill. The prepare/confirm idea is already Xroga's approval boundary.

## nocobase (skills, plugin list)
Read: the three skills and the plugin catalogue (authorization with default, restriction and sharing rules, i18n, file, notification, scheduler, table views, template print, knowledge, verification).
Taken and built: roles with default rights, own-records-only views, files on records, printable pages, change history, concurrent-edit warning, notices and reminders, in the `records-and-admin` skill.

## budibase, protovibe, umbrel
Read: agent files and package layout. Protovibe: work inside one sub-project, nearest AGENTS.md wins (Xroga's repository reader already orders by depth). Budibase: type and style conventions only (covered by following the repository's own rules). Umbrel: app manifest and store layout; no use for browser builds.

## Second pass (more depth)
- dyad tools: path safety and symlink escape (the computer helper already checks), BM25 tool ranking (already in `computerSkills.ts` and `pagePassages.ts`), shell review policy (the helper's `Test-NeedsApproval` already gates risky commands), explore-chat-history (covered by chat folding).
- bolt.diy: Expo and React Native support became the `mobile-apps` skill.
- budibase: approval requests and automations (filter, delay, loop, webhook, notify) became visible status flows and visible rules in the `records-and-admin` skill.
- nocobase: default, restriction and sharing rules for access, scheduler, notifications, template print: all in the records skill.

## Still open from this batch
Feature-code reading of appsmith's query and JS layer and NocoBase's workflow engine beyond the catalogues above.
