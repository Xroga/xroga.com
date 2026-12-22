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
| Canva MCP read | FAIL: account expired at the provider although listed ACTIVE (`ActionExecute_ConnectedAccountExpired`, 410). Xroga said "dispatch outcome uncertain". Message fixed to "connection has expired, reconnect" (this commit). The durable "uncertain" classification is the database's conservative rule and is unchanged. |

## Not tested (needs the owner)

- Apps expired at the provider: Slack, Google Calendar, Vercel, Stripe, YouTube, Sentry and others; Canva MCP too. Reconnect in Plugins.
- Not connected: Google Drive, Notion, Linear, HubSpot, Jira (catalog only).
- Parallel independent reads and long requests in the chat run on the new code only after deployment.
