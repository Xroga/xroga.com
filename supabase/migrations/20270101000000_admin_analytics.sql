-- Founder admin console: read-only analytics over the records Xroga already keeps.
--
-- Additive only. Nothing here changes an existing table, policy or function, and no user request writes to any of it,
-- so analytics cannot slow or break the product. No prompt, answer, file or credential is ever returned: the one
-- place free text is read (request categories) returns counts only.
--
-- Rollback: drop the functions named admin_* below, drop schema admin_analytics cascade, and drop the three tables
-- admin_audit_logs, admin_provider_cost_records and admin_export_cursors, plus the two indexes.

CREATE SCHEMA IF NOT EXISTS admin_analytics;
REVOKE ALL ON SCHEMA admin_analytics FROM PUBLIC, anon, authenticated;

-- Append-only record of every administrator read and change.
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id bigserial PRIMARY KEY,
  actor_id uuid NOT NULL,
  action text NOT NULL CHECK (char_length(action) BETWEEN 1 AND 80),
  target_user_id uuid,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_audit_logs_created_idx ON public.admin_audit_logs (created_at DESC);

-- Amounts copied by an administrator from a provider or cloud invoice. These are the only "verified" costs.
CREATE TABLE IF NOT EXISTS public.admin_provider_cost_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL CHECK (provider IN ('zurelay','google_cloud','vercel','supabase','cloudflare','azure','other')),
  period_start date NOT NULL,
  period_end date NOT NULL CHECK (period_end >= period_start),
  amount_usd numeric(14,6) NOT NULL CHECK (amount_usd >= 0),
  invoice_reference text NOT NULL CHECK (char_length(invoice_reference) BETWEEN 1 AND 120),
  recorded_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, invoice_reference)
);

-- How far each optional external export (PostHog, Langfuse) has reached.
CREATE TABLE IF NOT EXISTS public.admin_export_cursors (
  target text PRIMARY KEY CHECK (target IN ('posthog','langfuse')),
  cursor_at timestamptz NOT NULL,
  cursor_id uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_provider_cost_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_export_cursors ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_audit_logs, public.admin_provider_cost_records, public.admin_export_cursors FROM PUBLIC, anon, authenticated, service_role;
-- No UPDATE or DELETE on the audit log or on recorded invoices.
GRANT SELECT, INSERT ON public.admin_audit_logs, public.admin_provider_cost_records TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.admin_export_cursors TO service_role;
GRANT USAGE ON SEQUENCE public.admin_audit_logs_id_seq TO service_role;

CREATE INDEX IF NOT EXISTS xroga_provider_reservations_created_idx ON public.xroga_provider_reservations (created_at DESC);
CREATE INDEX IF NOT EXISTS xroga_build_runs_created_idx ON public.xroga_build_runs (created_at DESC);

-- dispatch_admitted_at is read through to_jsonb because the live database has it and the migration history does not.
-- One row per model, voice or paid web call. Cost is Xroga's own metering, not a provider bill.
CREATE OR REPLACE VIEW admin_analytics.calls AS
SELECT r.id, r.user_id, r.created_at AS at, r.internal_route AS route,
  CASE WHEN r.internal_route LIKE 'web.%' THEN 'search' WHEN r.internal_route LIKE 'voice.%' THEN 'voice' ELSE 'ai' END AS feature,
  CASE
    WHEN r.status IN ('reserved','pending_reconciliation') THEN 'pending'
    WHEN r.error_category IN ('cancelled','superseded','not_sent') OR r.error_category LIKE 'owner_release%' THEN 'cancelled'
    WHEN r.error_category IS NOT NULL THEN 'failed'
    WHEN r.status = 'released' THEN 'cancelled'
    ELSE 'success'
  END AS status,
  r.error_category,
  COALESCE(r.actual_input_tokens, 0) AS input_tokens,
  COALESCE(r.output_tokens, 0) AS output_tokens,
  r.actual_input_tokens IS NOT NULL AS usage_reported,
  COALESCE(r.settled_micro_usd, 0)::numeric / 1000000 AS cost_usd,
  CASE WHEN r.status = 'settled' AND r.error_category IS NULL AND r.settled_at IS NOT NULL
    -- A hold settled long after its call (recovery of an abandoned one) is not a response time.
    AND r.settled_at - COALESCE((to_jsonb(r) ->> 'dispatch_admitted_at')::timestamptz, r.created_at) <= interval '10 minutes'
    THEN round(extract(epoch FROM r.settled_at - COALESCE((to_jsonb(r) ->> 'dispatch_admitted_at')::timestamptz, r.created_at)) * 1000) END AS duration_ms
FROM public.xroga_provider_reservations r;

-- Connected apps. Sign-in handshake rows and permission settings are not connections; one app per person counts once.
CREATE OR REPLACE VIEW admin_analytics.connections AS
SELECT user_id, plugin, min(created_at) AS connected_at FROM (
  SELECT i.user_id, i.created_at,
    CASE WHEN i.provider LIKE 'supabase%' OR i.provider LIKE 'apikey\_supabase%' THEN 'supabase'
      ELSE regexp_replace(regexp_replace(i.provider, '^apikey_', ''), '_oauth$', '') END AS plugin
  FROM public.user_integrations i
  WHERE i.provider NOT LIKE '%\_pkce' AND i.provider NOT LIKE 'xroga\_plugin\_permission\_policy%'
  UNION ALL
  SELECT g.user_id, g.created_at, 'github' FROM public.github_integrations g
) c GROUP BY user_id, plugin;

-- Every recorded product action, one row each, in UTC.
CREATE OR REPLACE VIEW admin_analytics.events AS
SELECT c.user_id, c.at, CASE c.feature WHEN 'search' THEN 'search' WHEN 'voice' THEN 'voice_request' ELSE 'ai_request' END AS type,
  c.feature, c.status, c.duration_ms, c.id::text AS ref FROM admin_analytics.calls c
UNION ALL
SELECT w.user_id, w.created_at, 'search', 'search', 'success', NULL, w.id::text FROM public.xroga_web_usage w
UNION ALL
SELECT b.user_id, b.created_at, 'app_build', 'app_building',
  CASE b.status WHEN 'done' THEN 'success' WHEN 'cancelled' THEN 'cancelled' WHEN 'needs_reader' THEN 'needs_input'
    WHEN 'failed' THEN 'failed' ELSE 'pending' END,
  CASE WHEN b.status = 'done' THEN round(extract(epoch FROM b.updated_at - b.created_at) * 1000) END, b.build_id
FROM public.xroga_build_runs b
UNION ALL
SELECT s.user_id, s.created_at, 'agent_run', 'agent_runs',
  CASE s.status WHEN 'complete' THEN 'success' WHEN 'error' THEN 'failed' WHEN 'cancelled' THEN 'cancelled' ELSE 'pending' END,
  CASE WHEN s.completed_at IS NOT NULL THEN round(extract(epoch FROM s.completed_at - s.created_at) * 1000) END, s.id::text
FROM public.swarm_runs s
UNION ALL
SELECT t.user_id, t.created_at, 'conversation_started', 'chat', 'success', NULL, t.id FROM public.xroga_sidebar_chats t
UNION ALL
SELECT p.user_id, p.created_at, 'project_created', 'projects', 'success', NULL, p.id::text FROM public.projects p
UNION ALL
SELECT r.user_id, r.created_at, 'automation_created', 'automations', 'success', NULL, r.id::text FROM public.business_automation_rules r
UNION ALL
SELECT w.user_id, w.created_at, 'automation_run', 'automations',
  CASE w.status WHEN 'completed' THEN 'success' WHEN 'failed' THEN 'failed' WHEN 'cancelled' THEN 'cancelled'
    WHEN 'awaiting_confirmation' THEN 'needs_input' WHEN 'setup_required' THEN 'needs_input' ELSE 'pending' END,
  CASE WHEN w.status = 'completed' THEN round(extract(epoch FROM w.updated_at - w.created_at) * 1000) END, w.id::text
FROM public.business_workflow_runs w
UNION ALL
SELECT c.user_id, c.connected_at, 'plugin_connected', 'plugins', 'success', NULL, c.plugin FROM admin_analytics.connections c
UNION ALL
SELECT o.user_id, o.started_at, 'computer_step', 'computer',
  CASE WHEN o.state IN ('done','ok','success','completed') THEN 'success' WHEN o.state IN ('failed','error') THEN 'failed' WHEN o.state = 'stopped' THEN 'cancelled' ELSE 'pending' END,
  o.ms, o.run_id::text || ':' || o.seq::text
FROM public.xroga_computer_operations o;

CREATE OR REPLACE FUNCTION public.admin_overview(p_from timestamptz, p_to timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
WITH users AS (SELECT id, created_at FROM auth.users WHERE deleted_at IS NULL),
ev AS (SELECT * FROM admin_analytics.events),
active_days AS (SELECT DISTINCT user_id, (at AT TIME ZONE 'utc')::date AS day FROM ev),
today AS (SELECT (now() AT TIME ZONE 'utc')::date AS d),
days AS (SELECT generate_series((p_from AT TIME ZONE 'utc')::date, ((p_to - interval '1 microsecond') AT TIME ZONE 'utc')::date, interval '1 day')::date AS day),
in_range AS (SELECT * FROM ev WHERE at >= p_from AND at < p_to),
calls AS (SELECT * FROM admin_analytics.calls WHERE at >= p_from AND at < p_to)
SELECT jsonb_build_object(
  'totals', jsonb_build_object(
    'registeredUsers', (SELECT count(*) FROM users),
    'newToday', (SELECT count(*) FROM users, today WHERE (created_at AT TIME ZONE 'utc')::date = today.d),
    'activeToday', (SELECT count(DISTINCT user_id) FROM active_days, today WHERE day = today.d),
    'activeWeek', (SELECT count(DISTINCT user_id) FROM active_days, today WHERE day > today.d - 7),
    'activeMonth', (SELECT count(DISTINCT user_id) FROM active_days, today WHERE day > today.d - 30),
    'returningUsers', (SELECT count(*) FROM (SELECT user_id FROM active_days GROUP BY user_id HAVING count(*) >= 2) x),
    'notReturned', (SELECT count(*) FROM users u WHERE (SELECT count(*) FROM active_days a WHERE a.user_id = u.id) < 2),
    'aiRequests', (SELECT count(*) FROM calls WHERE feature = 'ai'),
    'tokens', (SELECT COALESCE(sum(input_tokens + output_tokens), 0) FROM calls),
    'appBuilds', (SELECT count(*) FROM in_range WHERE type = 'app_build'),
    'searches', (SELECT count(*) FROM in_range WHERE type = 'search'),
    'automationRuns', (SELECT count(*) FROM in_range WHERE type = 'automation_run'),
    'connectedPlugins', (SELECT count(*) FROM admin_analytics.connections),
    'failedAiRequests', (SELECT count(*) FROM calls WHERE status = 'failed'),
    'estimatedSpendUsd', (SELECT COALESCE(sum(cost_usd), 0) FROM calls),
    'invoicedSpendUsd', (SELECT sum(amount_usd) FROM public.admin_provider_cost_records
       WHERE period_start <= (p_to AT TIME ZONE 'utc')::date AND period_end >= (p_from AT TIME ZONE 'utc')::date)
  ),
  'daily', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.day), '[]'::jsonb) FROM (
    SELECT d.day,
      (SELECT count(*) FROM users u WHERE (u.created_at AT TIME ZONE 'utc')::date = d.day) AS "signups",
      (SELECT count(DISTINCT a.user_id) FROM active_days a WHERE a.day = d.day) AS "dau",
      (SELECT count(DISTINCT a.user_id) FROM active_days a WHERE a.day > d.day - 7 AND a.day <= d.day) AS "wau",
      (SELECT count(DISTINCT a.user_id) FROM active_days a WHERE a.day > d.day - 30 AND a.day <= d.day) AS "mau",
      (SELECT count(DISTINCT a.user_id) FROM active_days a WHERE a.day = d.day
         AND EXISTS (SELECT 1 FROM active_days p WHERE p.user_id = a.user_id AND p.day < d.day)) AS "returning",
      (SELECT count(*) FROM calls c WHERE (c.at AT TIME ZONE 'utc')::date = d.day AND c.feature = 'ai') AS "aiRequests",
      (SELECT COALESCE(sum(c.cost_usd), 0) FROM calls c WHERE (c.at AT TIME ZONE 'utc')::date = d.day) AS "costUsd",
      (SELECT count(*) FROM in_range e WHERE (e.at AT TIME ZONE 'utc')::date = d.day AND e.type = 'automation_run') AS "automationRuns"
    FROM days d) x),
  'features', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.operations DESC), '[]'::jsonb) FROM (
    SELECT feature, count(*) AS operations, count(DISTINCT user_id) AS users FROM in_range GROUP BY feature) x)
)
$$;

CREATE OR REPLACE FUNCTION public.admin_users(p_search text, p_filter text, p_sort text, p_limit integer, p_offset integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
WITH activity AS (
  SELECT user_id, max(at) AS last_activity, count(DISTINCT (at AT TIME ZONE 'utc')::date) AS active_days,
    count(*) FILTER (WHERE type = 'app_build') AS apps, count(*) FILTER (WHERE type = 'search') AS searches,
    count(*) FILTER (WHERE type = 'automation_run') AS automations,
    count(DISTINCT feature) AS features
  FROM admin_analytics.events GROUP BY user_id),
usage AS (
  SELECT user_id, count(*) FILTER (WHERE feature = 'ai') AS ai_requests, sum(input_tokens + output_tokens) AS tokens, sum(cost_usd) AS cost
  FROM admin_analytics.calls GROUP BY user_id),
sessions AS (SELECT user_id, count(*) AS open_sessions FROM auth.sessions GROUP BY user_id),
plugins AS (SELECT user_id, count(*) AS plugins FROM admin_analytics.connections GROUP BY user_id),
base AS (
  SELECT u.id, u.email::text AS email, u.created_at AS "signedUpAt", u.last_sign_in_at AS "lastSignInAt",
    a.last_activity AS "lastActivityAt",
    CASE WHEN u.banned_until > now() THEN 'banned' WHEN u.email_confirmed_at IS NULL THEN 'unconfirmed' ELSE 'active' END AS status,
    COALESCE(t.plan_tier, 'none') AS plan,
    COALESCE(s.open_sessions, 0) AS "openSessions", COALESCE(a.active_days, 0) AS "activeDays",
    COALESCE(g.ai_requests, 0) AS "aiRequests", COALESCE(g.tokens, 0) AS tokens, COALESCE(g.cost, 0) AS "costUsd",
    COALESCE(a.apps, 0) AS "appBuilds", COALESCE(a.searches, 0) AS searches, COALESCE(a.automations, 0) AS "automationRuns",
    COALESCE(c.plugins, 0) AS plugins, COALESCE(a.features, 0) AS "featuresUsed"
  FROM auth.users u
  LEFT JOIN activity a ON a.user_id = u.id
  LEFT JOIN usage g ON g.user_id = u.id
  LEFT JOIN sessions s ON s.user_id = u.id
  LEFT JOIN plugins c ON c.user_id = u.id
  LEFT JOIN public.user_token_usage t ON t.user_id = u.id
  WHERE u.deleted_at IS NULL),
filtered AS (
  SELECT * FROM base b WHERE
    (p_search IS NULL OR position(lower(p_search) IN lower(COALESCE(b.email, ''))) > 0 OR b.id::text = lower(p_search))
    AND CASE p_filter
      WHEN 'new' THEN b."signedUpAt" >= now() - interval '7 days'
      WHEN 'returning' THEN b."activeDays" >= 2
      WHEN 'active' THEN b."lastActivityAt" >= now() - interval '7 days'
      WHEN 'inactive' THEN b."lastActivityAt" IS NULL OR b."lastActivityAt" < now() - interval '30 days'
      WHEN 'never_used' THEN b."activeDays" = 0
      ELSE true END),
page AS (
  SELECT * FROM filtered f ORDER BY
    CASE p_sort WHEN 'engaged' THEN f."activeDays"::numeric WHEN 'tokens' THEN f.tokens::numeric
      WHEN 'cost' THEN f."costUsd" WHEN 'activity' THEN extract(epoch FROM f."lastActivityAt")::numeric
      ELSE extract(epoch FROM f."signedUpAt")::numeric END DESC NULLS LAST, f.id
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 25), 1), 100) OFFSET GREATEST(COALESCE(p_offset, 0), 0))
SELECT jsonb_build_object('total', (SELECT count(*) FROM filtered),
  'rows', (SELECT COALESCE(jsonb_agg(row_to_json(page)), '[]'::jsonb) FROM page))
$$;

-- Newest first. With p_user it is one person's timeline; without it, the live feed.
CREATE OR REPLACE FUNCTION public.admin_activity(p_user uuid, p_before timestamptz, p_limit integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.at DESC), '[]'::jsonb) FROM (
  SELECT e.user_id AS "userId", e.at, e.type, e.feature, e.status, e.duration_ms AS "durationMs", e.ref
  FROM (
    SELECT * FROM admin_analytics.events
    UNION ALL SELECT id, created_at, 'signup', 'account', 'success', NULL, id::text FROM auth.users WHERE deleted_at IS NULL
    UNION ALL SELECT user_id, created_at, 'login', 'account', 'success', NULL, id::text FROM auth.sessions
  ) e
  WHERE (p_user IS NULL OR e.user_id = p_user) AND (p_before IS NULL OR e.at < p_before)
  ORDER BY e.at DESC LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200)
) x
$$;

CREATE OR REPLACE FUNCTION public.admin_ai(p_from timestamptz, p_to timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
WITH c AS (SELECT * FROM admin_analytics.calls WHERE at >= p_from AND at < p_to)
SELECT jsonb_build_object(
  'totals', (SELECT row_to_json(x) FROM (SELECT count(*) AS requests,
      count(*) FILTER (WHERE status = 'success') AS succeeded, count(*) FILTER (WHERE status = 'failed') AS failed,
      count(*) FILTER (WHERE status = 'cancelled') AS cancelled, count(*) FILTER (WHERE status = 'pending') AS pending,
      count(*) FILTER (WHERE status = 'success' AND NOT usage_reported) AS "withoutReportedUsage",
      COALESCE(sum(input_tokens), 0) AS "inputTokens", COALESCE(sum(output_tokens), 0) AS "outputTokens",
      COALESCE(sum(cost_usd), 0) AS "costUsd",
      COALESCE(sum(cost_usd) FILTER (WHERE status <> 'success'), 0) AS "unsuccessfulCostUsd",
      percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms) AS "medianMs", max(duration_ms) AS "maxMs",
      percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms) AS "p95Ms" FROM c) x),
  'models', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.requests DESC), '[]'::jsonb) FROM (
    SELECT route, feature, count(*) AS requests, count(DISTINCT user_id) AS users,
      count(*) FILTER (WHERE status = 'success') AS succeeded, count(*) FILTER (WHERE status = 'failed') AS failed,
      COALESCE(sum(input_tokens), 0) AS "inputTokens", COALESCE(sum(output_tokens), 0) AS "outputTokens",
      COALESCE(sum(cost_usd), 0) AS "costUsd", percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms) AS "medianMs"
    FROM c GROUP BY route, feature) x),
  'errors', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.count DESC), '[]'::jsonb) FROM (
    SELECT error_category AS category, status, count(*) AS count, count(DISTINCT user_id) AS users,
      COALESCE(sum(cost_usd), 0) AS "costUsd"
    FROM c WHERE error_category IS NOT NULL GROUP BY error_category, status) x),
  'topUsers', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x."costUsd" DESC), '[]'::jsonb) FROM (
    SELECT user_id AS "userId", count(*) AS requests, sum(input_tokens + output_tokens) AS tokens, sum(cost_usd) AS "costUsd"
    FROM c GROUP BY user_id ORDER BY sum(cost_usd) DESC LIMIT 20) x),
  'daily', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.day), '[]'::jsonb) FROM (
    SELECT (at AT TIME ZONE 'utc')::date AS day, count(*) AS requests, sum(cost_usd) AS "costUsd",
      sum(input_tokens + output_tokens) AS tokens, count(*) FILTER (WHERE status = 'failed') AS failed
    FROM c GROUP BY 1) x),
  'monthly', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.month), '[]'::jsonb) FROM (
    SELECT to_char(at AT TIME ZONE 'utc', 'YYYY-MM') AS month, count(*) AS requests, sum(cost_usd) AS "costUsd"
    FROM admin_analytics.calls WHERE at >= now() - interval '12 months' GROUP BY 1) x),
  'invoices', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x."periodStart" DESC), '[]'::jsonb) FROM (
    SELECT provider, period_start AS "periodStart", period_end AS "periodEnd", amount_usd AS "amountUsd", invoice_reference AS reference
    FROM public.admin_provider_cost_records ORDER BY period_start DESC LIMIT 100) x)
)
$$;

-- "Used once" means one day only, counted among people whose first use is at least a week old.
CREATE OR REPLACE FUNCTION public.admin_features(p_from timestamptz, p_to timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
WITH ev AS (SELECT * FROM admin_analytics.events),
r AS (SELECT * FROM ev WHERE at >= p_from AND at < p_to),
per_user AS (SELECT feature, user_id, min(at) AS first_at, count(DISTINCT (at AT TIME ZONE 'utc')::date) AS days FROM ev GROUP BY feature, user_id),
all_days AS (SELECT user_id, count(DISTINCT (at AT TIME ZONE 'utc')::date) AS days FROM ev GROUP BY user_id),
total AS (SELECT count(*) AS n FROM auth.users WHERE deleted_at IS NULL)
SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.users DESC, x.operations DESC), '[]'::jsonb) FROM (
  SELECT r.feature, count(DISTINCT r.user_id) AS users, count(*) AS operations,
    count(*) FILTER (WHERE r.status = 'success') AS succeeded, count(*) FILTER (WHERE r.status = 'failed') AS failed,
    count(*) FILTER (WHERE r.status = 'cancelled') AS cancelled, count(*) FILTER (WHERE r.status = 'needs_input') AS "needsInput",
    percentile_cont(0.5) WITHIN GROUP (ORDER BY r.duration_ms) AS "medianMs",
    (SELECT count(*) FROM per_user p WHERE p.feature = r.feature) AS "everUsers",
    (SELECT count(*) FROM per_user p WHERE p.feature = r.feature AND p.days >= 2) AS "repeatUsers",
    (SELECT count(*) FROM per_user p WHERE p.feature = r.feature AND p.first_at < now() - interval '7 days') AS "maturedUsers",
    (SELECT count(*) FROM per_user p WHERE p.feature = r.feature AND p.first_at < now() - interval '7 days' AND p.days = 1) AS "usedOnceUsers",
    (SELECT count(*) FROM per_user p JOIN all_days a USING (user_id) WHERE p.feature = r.feature AND a.days >= 2) AS "returningUsers",
    (SELECT round(100.0 * count(*) / NULLIF(total.n, 0), 1) FROM per_user p, total WHERE p.feature = r.feature GROUP BY total.n) AS "adoptionPercent"
  FROM r GROUP BY r.feature
) x
$$;

-- Signup-week cohorts. A week a cohort has not reached yet is null, not zero.
CREATE OR REPLACE FUNCTION public.admin_retention(p_weeks integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
WITH n AS (SELECT LEAST(GREATEST(COALESCE(p_weeks, 8), 1), 26) AS w),
cohort AS (
  SELECT u.id, date_trunc('week', u.created_at AT TIME ZONE 'utc')::date AS week FROM auth.users u, n
  WHERE u.deleted_at IS NULL AND u.created_at >= now() - make_interval(weeks => n.w)),
active AS (SELECT DISTINCT user_id, date_trunc('week', at AT TIME ZONE 'utc')::date AS week FROM admin_analytics.events),
funnel AS (
  SELECT u.id, u.email_confirmed_at IS NOT NULL AS confirmed,
    EXISTS (SELECT 1 FROM admin_analytics.events e WHERE e.user_id = u.id AND e.type = 'ai_request') AS used_ai,
    EXISTS (SELECT 1 FROM admin_analytics.events e WHERE e.user_id = u.id AND e.type = 'app_build') AS built,
    EXISTS (SELECT 1 FROM admin_analytics.connections c WHERE c.user_id = u.id) AS connected,
    (SELECT count(DISTINCT (e.at AT TIME ZONE 'utc')::date) FROM admin_analytics.events e WHERE e.user_id = u.id) >= 2 AS returned
  FROM auth.users u WHERE u.deleted_at IS NULL)
SELECT jsonb_build_object(
  'cohorts', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.week), '[]'::jsonb) FROM (
    SELECT c.week, count(*) AS size,
      (SELECT jsonb_agg(CASE WHEN c.week + o * 7 > (now() AT TIME ZONE 'utc')::date THEN NULL ELSE
          (SELECT count(*) FROM cohort m JOIN active a ON a.user_id = m.id AND a.week = m.week + o * 7 WHERE m.week = c.week) END ORDER BY o)
        FROM n, generate_series(0, n.w - 1) o) AS active
    FROM cohort c GROUP BY c.week) x),
  'funnel', (SELECT jsonb_build_array(
    jsonb_build_object('step', 'Signed up', 'users', count(*)),
    jsonb_build_object('step', 'Confirmed email', 'users', count(*) FILTER (WHERE confirmed)),
    jsonb_build_object('step', 'Made an AI request', 'users', count(*) FILTER (WHERE confirmed AND used_ai)),
    jsonb_build_object('step', 'Came back on another day', 'users', count(*) FILTER (WHERE confirmed AND used_ai AND returned))
  ) FROM funnel),
  'milestones', (SELECT jsonb_build_object('builtAnApp', count(*) FILTER (WHERE built), 'connectedAPlugin', count(*) FILTER (WHERE connected), 'users', count(*)) FROM funnel)
)
$$;

CREATE OR REPLACE FUNCTION public.admin_plugins()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x."connectedUsers" DESC, x.plugin), '[]'::jsonb) FROM (
  SELECT plugin, count(*) AS "connectedUsers", min(connected_at) AS "firstConnectedAt", max(connected_at) AS "lastConnectedAt",
    count(*) FILTER (WHERE connected_at >= now() - interval '30 days') AS "newIn30Days"
  FROM admin_analytics.connections GROUP BY plugin) x
$$;

CREATE OR REPLACE FUNCTION public.admin_automations(p_from timestamptz, p_to timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
WITH runs AS (SELECT * FROM public.business_workflow_runs WHERE created_at >= p_from AND created_at < p_to)
SELECT jsonb_build_object(
  'rules', (SELECT row_to_json(x) FROM (SELECT count(*) AS created, count(*) FILTER (WHERE enabled) AS active,
      count(*) FILTER (WHERE last_run_at IS NULL) AS "neverRun", count(DISTINCT user_id) AS users FROM public.business_automation_rules) x),
  'byType', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.count DESC), '[]'::jsonb) FROM (
    SELECT COALESCE(run_kind, 'unknown') AS kind, schedule_kind AS schedule, count(*) AS count FROM public.business_automation_rules GROUP BY 1, 2) x),
  'runs', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.count DESC), '[]'::jsonb) FROM (
    SELECT status, count(*) AS count, count(DISTINCT user_id) AS users,
      round(avg(extract(epoch FROM updated_at - created_at)) FILTER (WHERE status = 'completed')) AS "avgSeconds"
    FROM runs GROUP BY status) x),
  'byUser', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.runs DESC), '[]'::jsonb) FROM (
    SELECT user_id AS "userId", count(*) AS runs, count(*) FILTER (WHERE status = 'failed') AS failed FROM runs GROUP BY user_id ORDER BY count(*) DESC LIMIT 20) x)
)
$$;

-- The request text is matched against keywords inside the database and only counts leave it. It is an estimate.
CREATE OR REPLACE FUNCTION public.admin_request_categories(p_from timestamptz, p_to timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
WITH texts AS (
  SELECT user_id, lower(left(prompt, 500)) AS t FROM public.xroga_sidebar_chats
  WHERE created_at >= p_from AND created_at < p_to AND COALESCE(prompt, '') <> ''),
labelled AS (
  SELECT user_id, CASE
    WHEN t ~ '\m(app|website|web site|landing page|dashboard|game|saas|portfolio)\M' AND t ~ '\m(build|create|make|design|banao|bana)\M' THEN 'App building'
    WHEN t ~ '\m(automate|automation|schedule|every day|every week|remind|workflow)\M' THEN 'Automation'
    WHEN t ~ '\m(code|bug|error|function|typescript|javascript|python|sql|api|repo|deploy|compile)\M' THEN 'Coding'
    WHEN t ~ '\m(research|compare|analyse report|study|paper|sources)\M' THEN 'Research'
    WHEN t ~ '\m(search|find|look up|latest|news|price of)\M' THEN 'Search'
    WHEN t ~ '\m(write|essay|email|letter|blog|caption|rewrite|translate|resume)\M' THEN 'Writing'
    WHEN t ~ '\m(data|csv|excel|spreadsheet|chart|analytics|statistics)\M' THEN 'Data analysis'
    WHEN t ~ '^(what|why|how|when|where|who|is|are|can|does|do)\M' THEN 'General questions'
    ELSE 'Other' END AS category
  FROM texts)
SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.count DESC), '[]'::jsonb) FROM (
  SELECT category, count(*) AS count, count(DISTINCT user_id) AS users FROM labelled GROUP BY category) x
$$;

CREATE OR REPLACE FUNCTION public.admin_health(p_from timestamptz, p_to timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
SELECT jsonb_build_object(
  'systemErrors', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.count DESC), '[]'::jsonb) FROM (
    SELECT api, severity, count(*) AS count, max("timestamp") AS "lastAt" FROM public.system_errors
    WHERE "timestamp" >= p_from AND "timestamp" < p_to GROUP BY api, severity) x),
  'operations', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.total DESC), '[]'::jsonb) FROM (
    SELECT feature, count(*) AS total, count(*) FILTER (WHERE status = 'failed') AS failed,
      count(*) FILTER (WHERE status = 'pending' AND at < now() - interval '1 hour') AS "stuck"
    FROM admin_analytics.events WHERE at >= p_from AND at < p_to GROUP BY feature) x),
  'recordsReachBackTo', (SELECT min(at) FROM admin_analytics.events)
)
$$;

-- Rows for the optional PostHog and Langfuse export: internal ids and counts only, oldest first after a cursor.
CREATE OR REPLACE FUNCTION public.admin_export_batch(p_after timestamptz, p_after_id uuid, p_limit integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.at, x.id), '[]'::jsonb) FROM (
  SELECT id, user_id AS "userId", at, route, feature, status, error_category AS "errorCategory",
    input_tokens AS "inputTokens", output_tokens AS "outputTokens", cost_usd AS "costUsd", duration_ms AS "durationMs"
  FROM admin_analytics.calls
  WHERE status <> 'pending' AND at < now() - interval '15 minutes' AND (at, id) > (p_after, p_after_id)
  ORDER BY at, id LIMIT LEAST(GREATEST(COALESCE(p_limit, 500), 1), 1000)) x
$$;

DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = ANY (ARRAY['admin_overview','admin_users','admin_activity','admin_ai','admin_features',
      'admin_retention','admin_plugins','admin_automations','admin_request_categories','admin_health','admin_export_batch'])
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
