# Founder admin console (`/admin`)

Read-only analytics over records Xroga already keeps. Not deployed and not applied to production yet.

## Who can open it

All of these, checked on the server for the page and again for every `/api/admin/insights/*` request:

- signed in, with a confirmed email on the allowlist (`hello@xroga.com`, plus `XROGA_ADMIN_EMAILS`);
- not banned;
- `profiles.role` is `owner` or `admin`.

No two-factor step is asked for (owner decision 2027-01-02). Anyone who gets an administrator's sign-in can read
every person's details and prompts and send them messages, so that password and mailbox need to be strong.

Reads are written to `admin_audit_logs` first; if that write fails, no data is returned.

## Where the numbers come from

No new tracking code runs during user requests. `supabase/migrations/20270101000000_admin_analytics.sql` adds
views over existing tables.

| View `admin_analytics.*` | Contents |
| --- | --- |
| `calls` | one row per model, voice or paid web call: route, feature, outcome, tokens, metered cost, duration |
| `connections` | one row per person per connected app |
| `events` | one row per recorded product action: user, time, type, feature, outcome, duration |

| New table | Contents | Service role may |
| --- | --- | --- |
| `admin_audit_logs` | administrator reads and changes | select, insert |
| `admin_provider_cost_records` | amounts copied from provider invoices | select, insert |
| `admin_export_cursors` | how far each export has reached | select, insert, update |

Costs are Xroga's own metering unless entered from an invoice. Durations over 10 minutes are left out of model
call timing. Prompts, answers, files and credentials are never returned; request categories are counts only.

## API settings (all optional)

| Variable | Purpose | Default |
| --- | --- | --- |
| `XROGA_ADMIN_EMAILS` | extra allowed administrators, comma separated (set on both API and website) | none |
| `ADMIN_POSTHOG_PROJECT_KEY` | turns on PostHog export | off |
| `ADMIN_POSTHOG_HOST` | PostHog host | `https://us.i.posthog.com` |
| `ADMIN_LANGFUSE_PUBLIC_KEY`, `ADMIN_LANGFUSE_SECRET_KEY` | turn on Langfuse export | off |
| `ADMIN_LANGFUSE_HOST` | Langfuse host | `https://cloud.langfuse.com` |

Export is manual (a button), sends records from first use onward, and carries internal user id, model route,
feature, outcome, tokens, cost and timing. Add the chosen service to the privacy notice before turning it on.
Neither has been tested against the real service.

## Going live (each step needs the owner's go-ahead)

1. Get CI green. The security and inventory registers under `docs/xroga/` need a review of the changed files.
2. Apply the migration to production. Rollback steps are in the file header.
3. Give the `hello@xroga.com` profile the `owner` role. This also grants the existing owner and community powers.
4. Deploy the API (Cloud Run), then the website (Vercel).

`/admin` now requires the checks above; ordinary staff who could open the old page no longer can.
`/admin/feedback` and `/admin/community` are unchanged.

## Not built

Session replay, heatmaps, feature flags, experiments, page-view and click tracking, prompt inspection, plugin
run and disconnection history, per-feature cost on model calls, automatic scheduled export, and an Azure cost
connection (no Azure integration exists in this codebase; invoices can be entered by hand). Helicone, OpenReplay,
OpenObserve, Umami, Activepieces and Metabase are not integrated.

## Part two: prompts, people, sources and messages

Migration `20270102000000_admin_people.sql`; same founder-only access and audit log.

- **All Prompts** shows what people typed in saved conversations. Credential shapes and card numbers are hidden by
  pattern, which cannot catch everything. Guest chats and deleted conversations are not included. The privacy page
  states that staff can read prompts.
- **What Users Do** groups prompts by keyword, so the percentages are estimates.
- **User Details** shows name, email, phone (only if the person added one), username, sign-in method, approximate
  country and city, and arrival source.
- **Traffic Sources** counts from the release day. The referring site, campaign tags and first page are remembered in
  the visitor's browser and recorded after sign-in; location comes from the hosting edge's headers, and IP addresses
  are not stored. Accounts older than a day when first recorded are labelled "Joined before tracking". A visitor can
  alter their own values, so use them for counting only.
- **Messages** writes to the existing in-app notifications and shows a card until it is closed. It sends no email and
  has no replies.
