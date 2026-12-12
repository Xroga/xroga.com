# Batch 3 (SaaS starters and Supabase), read 2026-12-12

Method: shallow clones, then read of each repo's agent files, conventions, docs and the code that carries its main ideas. Nothing was copied; every extraction was written in Xroga's own words as builder skills.

Depth, stated plainly: the starters are 175 to 2,580 files each. I read their agent guides, rule files, architecture and billing/security documents and the central library code; I did not read every UI component or test. Supabase's monorepo (about 10,000 files) was read through its agent guide and the documentation guides on row level security, storage access control, auth limits and background tasks, not its Studio dashboard or Postgres tooling.

## What was built from it

| Idea | Source | Where in Xroga |
| --- | --- | --- |
| Payments: provider webhook is truth, signature on raw body, idempotent grants keyed by provider id, append-only ledger, conditional spend, reserve then settle | ai-saas-starter, agentflowing, velobase | `payments-and-billing` skill |
| Stand-in providers (console email, mock payment) behind one interface so the preview works with no keys | saasaloy | `payments-and-billing` skill |
| Product brief with plans, prices and credit costs before building a new product | velobase design phase | `startup-and-mvp` skill |
| Team ownership on every record, server-side tenant from membership, one helper adds the filter, roles as rights, last owner protected, API keys with scopes shown once and stored hashed, named rate levels with 429 | saasaloy, saas-genai-starter | `teams-and-api-access` skill |
| AI features: server-side calls, provider interface, retries without hammering, usage records per feature, own keys write-only, document questions with citations, example set as regression test | saas-genai-starter, agentflowing | `ai-features` skill |
| First-run path, settings, notices, activity history, feedback, waiting list, plan limits, language files, signed webhooks with retries | saas-boilerplate, agentflowing | `saas-app-parts` skill |
| Private files in an owner folder, expiring links, server checks, background jobs with visible status and safe re-runs | Supabase guides | `files-and-background-work` skill |
| RLS gotchas: check old and new row on update, name the role, views obey rules, never authorise from self-editable metadata, two-account proof | Supabase guides | `accounts-and-database` skill |
| Foreign key indexes, time zones, read generated migrations for hidden drops | ai-saas-starter | `accounts-and-database` skill |
| Deploy list in the README, fail-closed limits | buildproven | `server-and-api` skill |
| 44px targets, one main button, paged lists, loading/empty/error states, dark values | saas-boilerplate | `interface-design` skill |
| Save the preview as PDF or image from the side panel | Onlook (batch 2) | side-panel buttons, shared picture script |

## Not taken, with reasons

- A full starter template: Xroga writes each product fresh from the request.
- The questionnaire before building (velobase, saasaloy): the owner decided against it; the brief is written for the person to correct.
- Vector databases and Redis queues: outside what runs in a browser preview; the skills say where a preview cannot run them.
- NexusAI's code index: Xroga already ranks with BM25 and lets the model ask for files it needs.

## Found while testing live

- Reopening an old chat and pressing Open preview showed an empty panel when a project was open. Fixed so Open preview always fills the panel from that build.
