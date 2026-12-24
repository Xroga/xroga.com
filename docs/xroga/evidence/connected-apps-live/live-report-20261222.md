# Connected apps: live test report, 2026-12-22

Real Composio project key (stored only in the git-ignored `backend/.env` of this worktree). Owner's own account only; no
other user's account was read. Nothing pushed or deployed. Content of the owner's data is not recorded here.

## A. Through Xroga's own client, from this machine (scripts in `backend/scripts/live/`)

| Check | Result | Evidence |
|---|---|---|
| Catalog: top 10 apps (Gmail, Calendar, Drive, Sheets, Slack, GitHub, Notion, Linear, HubSpot, Jira) with tools, schemas, triggers | PASS | `catalog-20261222.json` |
| Full catalog, every page (2,590 apps, 11 pages), 811 categories | PASS after fix | `catalog-20261222.json` |
| Owner: read session created, connected apps listed (gmail, googlesheets, googledocs, canva_mcp) | PASS | `account-reads-20261222.json` |
| Owner: tool search and reads from this machine | BLOCKED (no database here; egress evidence store fails closed, as designed) | `account-reads-20261222.json` |
| Read capability refuses a delete tool | PASS | `account-reads-20261222.json` |

## B. Live on xroga.com (production code, before these commits), signed in as the owner

| Check | Result |
|---|---|
| Plugins → Connected lists the owner's 5 apps (GitHub, Gmail, Sheets, Docs, Canva MCP) | PASS |
| Plugins → Discover "Installed" shelf | FAIL on production: said "No Plugins installed yet" while loading. Fixed (a82b6b85d). |
| 609-character Gmail request | FAIL on production: "Business-data request must be between 2 and 500 characters." Fixed earlier (dcbeb5b7e), not deployed. |
| Short Gmail read: planned `GMAIL_FETCH_EMAILS`, asked consent ("Always ask"), executed after confirm | PASS (provider reported success) |
| Chat shows the confirmed read's result | FAIL on production: only "The provider reported completion"; result lost on reload. Fixed (73ca9ca21). |
| Review page result display | FAIL on production: one run-together paragraph. Fixed (a82b6b85d). |
| Two apps in one message (Sheets + Docs): 2-step durable workflow, each step confirmed | PASS (both provider-reported success) |
| Create a Google Doc: stops at Confirm action / Cancel, nothing created | PASS (not confirmed) |
| Create a Google Doc, owner-approved: `GOOGLEDOCS_CREATE_DOCUMENT` {title only}, confirmed | Write PASS (provider success; the Docs connection finds the doc by title). Finding: the doc is not in the owner's Drive. The Drive connection (owner's Google account, checked) gets "not found" for its id, and the owner's Drive/Docs web lists don't show it, so the Google Docs connection (ca_D6NTEm6Q4F91, older) is signed in to a different Google account. Xroga shows no account identity for a connection, so the user can't see this. |
| Canva MCP read | FAIL: account expired at the provider although listed ACTIVE (`ActionExecute_ConnectedAccountExpired`, 410). Xroga said "dispatch outcome uncertain". Message fixed to "connection has expired, reconnect" (this commit). The durable "uncertain" classification is the database's conservative rule and is unchanged. |
| Google Calendar: reconnected from Xroga's Connect button (Google sign-in by the owner) | PASS (account ACTIVE) |
| Google Calendar read "next 7 days": planned `GOOGLECALENDAR_EVENTS_LIST`, executed after confirm | Read PASS, answer WRONG: no date range was sent, so it returned events from November 2025. The selectors never received the current time. Fixed (this commit): read and action selectors get `currentTime` and a rule to turn relative dates into exact ones. |
| Permission badge showed "Full access" then the real "Always ask" | Display bug: default shown while loading. Fixed (d8aabcb92). |
| Google Drive: connected (by the Batch 2 session's browser, owner's approval), ACTIVE in Composio | PASS |
| Google Drive read "5 most recently modified files": `GOOGLEDRIVE_FIND_FILE` after confirm | Read PASS (newest first). Minor: no limit sent, 38 files returned instead of 5. Fixed: the read selector now sets limit and sort when the request names a count or order. |
| Observation | Google's consent screen names backend.composio.dev (provider-hosted, dashboard setting). |
| Google Docs reconnected to the owner's Gmail account (2026-12-23, owner-approved) | PASS. Xroga has no reconnect for a connected app (button disabled), so a Composio link was made for the same auth config; owner's Google account chosen and allowed. Checked: the new connection (ca__ENHq8T5dxzg) cannot see the stray test doc, and its docs are visible to the owner's Drive connection. Old connection ca_D6NTEm6Q4F91 set INACTIVE (reversible, not deleted). |
| Google Docs read on the new connection: `GOOGLEDOCS_SEARCH_DOCUMENTS` {order_by modifiedTime desc, max_results 3} | PASS: 3 docs, the stray test doc not among them. |

## Not tested (needs the owner)

- Owner has no Slack account. Apps expired at the provider: Notion, Vercel, Stripe, YouTube, Sentry and others; Canva MCP too. Reconnect in Plugins.
- Not connected: Linear, HubSpot, Jira (catalog only).
- Parallel independent reads and long requests in the chat run on the new code only after deployment.

## Checks after the last fix (local, not deployed)

- backend and frontend `tsc --noEmit`: pass.
- Connected-app backend tests 86/86, frontend Plugins/actions tests 94/94.
- `mission-check.mjs`: FAIL, not from this work. Two older manifests (account-recovery-google-contact-20261028, response-experience-v2-906) reference frontend/src/lib/onboarding.test.ts, deleted in adf7ca21b.

## Still needs the owner

- Canva MCP, Notion and the other expired apps: reconnect in Plugins to test them.
- Google Sheets checked (read only): it opens 3 of 3 spreadsheets the owner owns, so it is on the owner's account. The empty test doc stays in the other Google account.
- Product follow-ups: show which account each connection is signed in to; Reconnect for a connected app is now built (72add291b, local, not deployed): new sign-in with the same setup, then the replaced account is switched off. Tested with a fake provider only; the live run used the same steps by hand.
- Push and deploy: not done. Live xroga.com still runs the old code.

## Workspace simplification (2026-12-23, local, not deployed)

- 2989b4eb7: reads are approved inside the chat card ("Allow and read"), other actions with "Allow"; no move to the review page. App search in the chat connects in place. Plain wording ("Done.", "This did not work", "Read from your <app> to answer your request"); receipt ids and "not independent verification" no longer shown.
- Automatic runs already exist: under any permission except "Always ask", reads run at once and Full access runs everyday create/edit without asking; delete, pay, send to others, publish and sharing changes still ask (INV-06). The owner's apps are set to "Always ask", which is why every live test asked.
- The permission dropdown already shows on every pending chat card and on each plugin page.
- All catalog apps are open to every user; only the provider's own meta tools and other users' private custom servers are refused (tenant isolation).
- Custom MCP: servers can be added; running their tools needs `XROGA_CUSTOM_MCP_EXECUTION=on` in production configuration (owner decision, not changed here).
- Checks: backend/frontend tsc pass; 98 backend + 98 frontend related tests pass. Not checked live: needs deployment.

## Full access (2026-12-23, owner-approved)

- Set Full access on Gmail, Google Sheets, Google Docs, Google Calendar, Google Drive and Canva MCP from each plugin page. The database confirms full_access for all six (plus account-wide since 2026-12-22).
- Live check FAIL: a Calendar question still asked and showed "Always ask". Cause: permission rows are plain text on purpose, but were read through the legacy-credential reader, which production refuses, so every saved setting read as "Always ask" for every user. Fixed locally (see the commit "saved plugin permissions are honoured in production"); needs deployment to take effect.

## Create, edit, read and delete on the owner's apps (2026-12-23)

Real actions through Xroga Connect on the owner's own accounts, with test items named "Xroga test …", nothing sent to anyone, every item removed at the end. Each step took about 1 to 2 seconds.

| App | Create | Read | Edit | Delete / trash | Result |
|---|---|---|---|---|---|
| Gmail | draft | draft | draft subject and body | draft deleted | PASS (never sent) |
| Google Calendar | event tomorrow, no guests | — | title changed | event deleted | PASS (first try failed on my own wrong test input; re-run passed) |
| Google Docs | document with text | document | text appended | moved to trash | PASS |
| Google Sheets | spreadsheet | values read back match | values written | moved to trash | PASS |
| Google Drive | folder | — | renamed | deleted | PASS |

Found and fixed locally while checking which of these Xroga runs by itself under Full access:
- Edits named PATCH, INSERT, PUT (Calendar "patch event", Docs "insert text") were "unknown" and always asked. Now ordinary edits.
- "Move to trash" was "unknown". Now treated like delete (asks first). Emptying the trash and clearing a sheet also ask.
- Creating or editing a Gmail draft asked because of the word EMAIL. A draft reaches no one, so it now runs under Full access; a draft already addressed to someone, sending, and deleting still ask.
- A test's fake permission rows did not match real saved rows; updated (the production reader receives user_id and provider).

Not yet tested live: the other popular apps (Notion, GitHub, Todoist, Trello, Asana, Airtable, Dropbox, Outlook, Linear, HubSpot, Canva). Each needs the owner to sign in once from Plugins; Slack is not used.

## Workspace: model-led app choice, plain results, instant app line (2026-12-23, local)

- The request planner (the same model call that already decides a request needs an app) now also writes `appSearch`: one plain sentence naming the app and operation, with no names, addresses, values or private text. It replaces the fixed 50-word list as the app search, so naturally worded requests find the right action and the app suggestions shown when nothing is connected follow the request. Text with an address, link, long number or code-like characters is dropped and the old search is used. No extra model call.
- The check before an action runs searches at most twice (second time by the action's exact name), instead of up to three times.
- After "Allow and read", the chat shows what was found as a plain list (title and date, sender or status), never the app's raw data.
- When a message names one of the person's connected apps, the chat shows "Using <App>" at once while the answer is prepared (display only, in parallel; one provider call remembered for a minute).
- Not built: connecting an arbitrary custom API with the person's own key. Custom MCP works but stays off live until XROGA_CUSTOM_MCP_EXECUTION=on is set in production.
- Checks: backend and frontend type-check pass; full backend suite 5,952 of 6,003 pass, the 26 failures and 11 cancellations are the missing production encryption key on this computer, Python not installed, test-only billing setup and heavy browser tests over the time limit; the chat route files that timed out pass alone (22/22). Frontend connected-app tests 64/64.

## Notion, GitHub, Todoist (2026-12-23)

- Notion connected on the owner's account (ca_DeU1VO_mMEva). Read PASS: search works. Write not testable: the only item the owner shared with the connection is a row in Notion's people-profile database. Notion refuses new pages inside it and new rows in it (400 validation_error), so the create step failed before anything was written. Needs the owner to share an ordinary page with the connection.
- GitHub and Todoist: sign-in links opened but the app sign-ins were never finished (INITIALIZING), so they were not tested.
- Connect on xroga.com Plugins works: it creates the link and opens the app's sign-in window (or the same tab if a window is blocked).

## Re-run and wider check (2026-12-23 evening)

- Gmail, Calendar, Docs, Sheets, Drive: create, read, edit and delete re-run, 19 of 19 steps PASS (about 1 s each), test items removed.
- Apps needing no sign-in (2,604 apps in the catalogue, 41 need no sign-in), one real action each, run in parallel: Hacker News, DefiLlama, GLEIF, Microsoft Learn, DeepWiki PASS; OSV failed on the test's own wrong arguments (the product's model reads the action's inputs).
- GitHub is connected through Xroga's own GitHub connection (encrypted, 2026-08-01), not Composio; it is tested only through the live Workspace.
- Slack: sign-in started, not finished (INITIATED); the sign-in window was still open.
- Notion: still shares only one people-profile row, so writing remains untestable.

## Slack, Todoist, ClickUp, Asana (2026-12-23 night)

- Slack connected on the owner's own workspace (ca_UoCXd_cSuKFt). List channels, create channel, post, edit, read back, delete message, archive channel: 8 of 8 PASS (under 1.3 s each). The first edit attempt failed on the test's own input (Slack wants markdown_text).
- Fixed locally (ce83bf3e2): SLACK_UPDATES_A_SLACK_MESSAGE and SLACK_DELETES_A_MESSAGE_FROM_A_CHAT were "unknown"; every action word now also counts in its base form (UPDATES -> UPDATE, DELETES -> DELETE), for every app.
- Todoist: Google sign-in reached Todoist, which refused it ("Captcha verification failed"). Bot checks are not bypassed; the owner must sign in.
- ClickUp: "Continue with Google" opens a separate window, which the browser pane opens only from the owner's own click.
- Asana: Google sign-in reached "Create a new account"; creating the account and accepting Asana's terms waits for the owner's explicit OK.

## Asana (2026-12-23 night, owner-approved account creation)

- Owner approved creating a free Asana account with evanderthorne.help@gmail.com via Google sign-in (no password). Connected (ca_bG7YthKt4Mxt); the xroga.com callback showed "App connected to Xroga".
- Read workspaces and tasks, create a task, edit it (rename and complete), read back, delete: all PASS (about 1 to 2 s each). The first try's task was left by the test's own wrong ID parsing and was found and deleted.
- Sorting under Full access is right: reads and create/edit/duplicate run; delete asks.
- The first Asana link expired while waiting for the owner's OK (links last 10 minutes); a fresh link went straight to Allow.

## ClickUp (2026-12-24, owner signed in; Todoist skipped by the owner)

- Owner signed in to ClickUp; on a fresh link I chose "ABDULLAH's Workspace" and pressed Connect Workspace (ca_9-bXL3IaRrrV).
- Read workspace, spaces and lists, create a task, rename it, read back, delete: all PASS (about 1 to 2 s each). A first try failed only on the test's own ID parsing ("Team not authorized").
- Fixed locally: adding a guest, user or follower to an item changes who can see it, but ran without asking under Full access (CLICKUP_ADD_GUEST_TO_TASK). GUEST, USER, TEAMMATE and FOLLOWER words now ask, for every app. Reads like ASANA_GET_CURRENT_USER are unaffected. 98/98 connected-app tests pass.

## LLM-led multi-app steps (2026-12-24)

- The planner (DeepSeek in production) now returns appSteps for requests with two or more app steps, in any language; each step must be an unbroken piece of the person's message. English word rules are only the fallback.
- Read-then-act in one message ("find overdue ClickUp tasks and post them to Slack") runs as a saved workflow instead of being refused.
- Up to 25 steps (was 12), search across every connected app (was the first 20), 2-minute hang guard per app action (was 30 s).
- Tests: 274/274 planner and workflow, 164/165 connected-app group (phase1.quota passes alone, 100 s). Live planner output is BLOCKED locally: no DeepSeek key in the local env; verify on the deployed site.

## Notion write and Custom API merge (2026-12-24)

- The earlier Notion connection could only see the workspace "People" profile page, which Notion never lets anyone write into ("Person profile ... cannot have content"). Reconnected and shared the ordinary "Welcome to Notion" page only (ca_fBCGlIImaXpX).
- Search, add a paragraph, read it back, delete it, confirm it is gone, create a sub-page, rename it, archive it: 11 of 11 PASS (about 1 to 5 s each). The two older Notion connections were turned off (reversible) so the Workspace uses the one that can see the page.
- Custom API pull request Xroga/xroga.com#1107 fast-forwarded into this branch (6d2a879bb). Its red CI checks also fail on this branch without it: a frontend manifest/lock mismatch from a328c93f8, a mission file that references a deleted file, and the frozen Phase 2 register hash. None comes from the connected-apps or Custom API work.
- Deploy remains BLOCKED: production on Vercel is released by CLI from commits that are not on GitHub (latest 97fa29e1), so a deploy from this branch would remove that release.
