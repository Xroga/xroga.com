# Handover for the browser-extension session (2026-12-15)

For the developer session that owns the **Xroga browser extension** (Chrome Manifest V3 operator). The Workspace session (builder, normal chat, computer agent) does not touch the extension. Read `docs/xroga/HANDOFF-BROWSER-EXTENSION.md` first (what exists, how to run it, rules). This file only adds what is new or still open as of 2026-12-15.

## 1. Owner rules (unchanged)

- Reply in English. Universal and adaptive: skills help the operator, they never limit it. No caps, no stop rules as a fix; completion, not guards. Speed without losing quality. Honest results, no fake completion.
- One presentation everywhere: the extension side panel must show the same step view as the Workspace (plan card, quiet small notes, Lucide icons, company logos, plain English, no raw code or icons). The shared answer renderer is the one in the Workspace (`frontend/src/components/native-openui`).
- Runs on the person's computer, never on Xroga Cloud Run. Consequential actions need the approval gate; secrets never pass through the model.
- Extension source and push target are in the old handoff (section 2). Do not deploy production. Do not touch the Workspace release line.

## 2. Open extension-side items (batch 4 and earlier)

1. **Data check and profile** for CSV/Excel work: the Workspace builder now has column checks (not empty, unique, allowed values, relations between files) and a profile step (column types, leading zeros, unclear dates). The extension has `data-ops.ts`; bring the same `check` and `profile` steps and the "did you mean" suggestion for a wrong column or skill name (`agent/suggest.ts`) in line with `WORKSPACE-STUDY-BATCH-4-SOURCE-20261214.md` rows (ClickHouse NamePrompter, dbt generic tests, DuckDB CSV sniffer).
2. **One retry of a busy public read** (`xroga/plugins.ts`), from the cloudflare/workers-sdk retry pattern, with jitter. The Workspace already retries gateway and model busy replies this way.
3. **Client search** over saved pages and skills (batch 4 list), not built.
4. **MCP in the extension.** Authenticated MCP servers are deliberately not built (a token would pass through the model). Unauthenticated, read-only MCP over the web transport is allowed; use the lessons in the Workspace `mcp-servers` skill (`backend/src/ai/builderSkills.ts`): session and protocol-version headers, destructive-tool confirmation asked of the person by exact name, no batch that contains a request with its own cancellation, tool-count warning, a Reconnect banner, a half-finished turn kept across sign-in redirects.
5. **Side panel**: keep the reply font rule (quiet 13.5px sans notes, larger reading font for the final answer). Check the panel in a narrow window (about 400 px) like the owner's screenshot: nothing may overflow, buttons stay reachable.
6. **Open from the previous handoff (section 5):** `S4-complex-workflow` fails in full Chromium runs but passes alone; `S5-convert` flake under load; lint baseline; leftover folders `C:\b5reg` to `C:\b8reg` and `C:\Users\hp\xr-swc-cache` to delete by hand.
7. **Computer-agent progress lines** (every ~20 s during long local commands) were asked of the computer-agent session, not yours; no action unless the owner says so.

## 3. Lessons from the Workspace you can reuse (read the code, do not copy blindly)

- **Preview frames and Copy buttons.** A sandboxed page often cannot use the clipboard API. A copy button must try the API and, if it refuses (not only if missing), fall back to a hidden textarea and the older copy command. The Workspace adds this in `frontend/src/lib/isolatedPreview.ts` for every preview, and frames carry `allow="clipboard-write"`.
- **Step limits.** Length caps on builder step fields caused "This builder step is not valid" on long documentation. Caps were removed; keep only caps on paths and total request size.
- **Small page requests** (a page with a text box and a Copy button) are builds, not snippets: the planner now says so (`backend/src/ai/universal/semanticRequestPlanner.ts`). If the extension has its own router for "build" requests, use the same rule.
- **Styling traps.** The answer renderer has very specific global `!important` serif rules; quiet note styles need repeated-class selectors (`frontend/src/components/activity/processing.module.css`).

## 4. How to start

1. Read `AGENTS.md`, `docs/xroga/HANDOFF-BROWSER-EXTENSION.md`, `docs/xroga/OSS-REUSE-LEDGER.md` (rows only for the area you work on) and this file.
2. In the extension folder: `npx vitest run`, `npx tsc --noEmit -p .`.
3. Pick item 1, 2, 4 above one at a time: unit test, then the Chromium scenario for it, then commit to `claude/ops-integrated-20261112` only. Record what you did in the ledger and the handoff file.

## 5. First message to paste into the extension session

```
You are the Xroga browser-extension developer session. Work only in the extension (apps/xroga-browser-extension, worktree at C:\xr-final, push target claude/ops-integrated-20261112). Do not touch the Workspace release line or deploy production. Reply in English.

Read, in order: AGENTS.md, docs/xroga/HANDOFF-BROWSER-EXTENSION.md, docs/xroga/donor-study/HANDOVER-EXTENSION-NEW-SESSION-20261215.md, then the ledger rows you need. Then: run npx vitest run and npx tsc --noEmit -p . and report the state. Work through the open items in section 2 of the new handover one at a time (data check and profile, one retry of a busy public read with jitter, client search, unauthenticated read-only MCP with the Workspace lessons, side-panel check at 400 px width), each with a unit test and a real Chromium scenario, and record each in the ledger. Keep the operator universal: skills help, never limit; no caps as a fix. Be honest about what is verified.
```
