# Batch 3 (2026-12-12): app builders and internal-tool platforms, read for the whole Workspace

Read: each repository's AGENTS.md, CLAUDE.md or contributing guide, its prompts and its layout. Licences were checked
first; code is read, not copied, unless the licence allows it and a reason is written here.

| Repo | Licence | Read | What it gives the Workspace | Done in Xroga |
|---|---|---|---|---|
| dyad | Apache-2.0 (its `src/pro` folder is separate) | AGENTS.md, rules/, prompts (consent policy for tool calls, compaction summary), layout | A reviewer prompt that allows or asks for each tool call by its real effect, with always-ask classes (exfiltration, secret reads, shared state, access changes, bulk loss, deferred effects, real-world effects). A chat summary that keeps standing preferences. | Standing-preference idea: the first message of a long chat now stays with the latest turns, and saved notes (Memory) hold lasting preferences. Xroga's own approval boundary (INV-06) already stricter than the reviewer idea: model text never grants permission. |
| onlook | Apache-2.0 | AGENTS.md, layout | Design on a canvas, an agent that never touches the user's own checkout (a worktree per project), a typed event log the UI projects from, tools that register running servers. | Builder already works on a browser copy; the durable run records are the event log. Click-to-edit on a canvas is a later design item (the builder's edit strip was removed). |
| bolt.diy | MIT | prompts (discuss mode, project tools), hooks, services | A discuss mode that only plans, and a prompt enhancer; connectors for GitHub, GitLab, Netlify, Supabase. | The planner already decides answer or build from meaning; suggested next steps exist. Nothing copied. |
| screenshot-to-code | MIT | system prompt, asset extraction, preview screenshot tool | Rebuild a design from a picture, extract assets, check the page at desktop and phone sizes against the picture, pinned CDN versions for in-browser React. | New builder skill `copy-a-design`: structure, colours, fonts, exact text, responsive rule, compare section by section. The builder already checks pages at phone width. |
| NocoBase | Apache-2.0 / AGPL parts | AGENTS.md, repo-local skills and rules folders | Skills and rules shipped inside the repository (`.agents/rules`, `app-skills/skills`). | Already handled: `.agents`, `.claude`, `.cursor`, `.openhands` skills and rules are read first when changing a repository. |
| Budibase | GPL-3.0 (read only) | AGENTS.md, packages | Low-code app platform with data sources, automations, a client and builder split. | Skill `records-and-admin` already covers table, form, filter, import. No code taken. |
| Appsmith | Apache-2.0 | layout | Admin panels with query + widget binding. | Same as above. |
| Protovibe | read | AGENTS.md | One sub-project per working context, never mix. | Matches the builder rule to keep one build per chat. |
| Umbrel | PolyForm Noncommercial (read only) | AGENTS.md | `.agents/skills` convention and a worktree per piece of work. | Skill and rule discovery covered. |
| ToolJet | not downloaded (clone failed) | none | internal tools | Pending retry. |

## Gaps found and closed in this batch
- Two builder skills for people who were not served: `copy-a-design` (from a screenshot or reference) and
  `startup-and-mvp` (smallest proof of one promise, honest placeholders, what to add next).
- User memory (see USER-MEMORY-DESIGN) is built: Settings → Memory; read by chat, builder, computer and extension.
- A real fault was found while checking memory live: the chat plan request failed on every call because the abort signal
  was lost when the planner copied its input. Fixed (commit 6e4f1c422).

## Still open
- Click-to-edit visual editing, suggested notes after a chat, and saving a note by saying so in chat (needs the planner
  to detect the intent, no keyword list).
- OpenAPI import for connected APIs: needs the screen that consumes it.
