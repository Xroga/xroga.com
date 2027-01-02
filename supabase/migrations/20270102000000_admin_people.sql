-- Founder console, second part: what people ask for, who they are, where they came from, and messages to them.
--
-- Additive only. Needs 20270101000000_admin_analytics.sql. Unlike the first part, admin_prompts returns the words
-- people typed: it is reachable by the service role only, the API hides credential shapes before sending it, and
-- every read is written to admin_audit_logs. The privacy page says staff can read prompts.
--
-- One function is callable by signed-in people: record_visit, which writes their own row and returns nothing.
-- Its values come from the visitor's browser and the website's location headers, so they are for counting only and
-- must never decide access, billing or anything else.
--
-- Rollback: drop the functions created below, view admin_analytics.prompts, index notifications_admin_message_idx,
-- and tables user_acquisition and admin_messages. Messages already delivered stay in people's notifications.

CREATE TABLE IF NOT EXISTS public.user_acquisition (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  source text NOT NULL,
  referrer_host text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  landing_path text,
  first_country text,
  first_city text,
  last_country text,
  last_region text,
  last_city text,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_messages (
  id uuid PRIMARY KEY,
  actor_id uuid NOT NULL,
  audience text NOT NULL CHECK (audience IN ('all','selected')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  link text CHECK (link IS NULL OR (link ~ '^/([^/\\]|$)' AND char_length(link) <= 300)),
  recipients integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_acquisition ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_messages ENABLE ROW LEVEL SECURITY;
-- Read and written only through the functions below.
REVOKE ALL ON public.user_acquisition, public.admin_messages FROM PUBLIC, anon, authenticated, service_role;

CREATE INDEX IF NOT EXISTS notifications_admin_message_idx ON public.notifications ((metadata ->> 'adminMessageId'))
  WHERE metadata ? 'adminMessageId';

-- A keyword estimate, not an understanding of the request.
CREATE OR REPLACE FUNCTION admin_analytics.category(p_text text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
SELECT CASE
  WHEN t ~ '\m(app|website|web site|landing page|dashboard|game|saas|portfolio)\M' AND t ~ '\m(build|create|make|design|banao|bana)\M' THEN 'App building'
  WHEN t ~ '\m(image|picture|photo|logo|poster|video|thumbnail|drawing)\M' AND t ~ '\m(generate|create|make|design|draw|edit|banao|bana)\M' THEN 'Images and video'
  WHEN t ~ '\m(automate|automation|schedule|every day|every week|remind|workflow)\M' THEN 'Automation'
  WHEN t ~ '\m(code|bug|error|function|typescript|javascript|python|sql|api|repo|deploy|compile)\M' THEN 'Coding'
  WHEN t ~ '\m(research|compare|analyse report|study|paper|sources)\M' THEN 'Research'
  WHEN t ~ '\m(search|find|look up|latest|news|price of|weather|today)\M' THEN 'Web search'
  WHEN t ~ '\m(write|essay|email|letter|blog|caption|rewrite|translate|resume)\M' THEN 'Writing'
  WHEN t ~ '\m(data|csv|excel|spreadsheet|chart|analytics|statistics)\M' THEN 'Data analysis'
  WHEN t ~ '^(what|why|how|when|where|who|is|are|can|does|do)\M' THEN 'Questions'
  ELSE 'Chat and other' END
FROM (SELECT lower(left(COALESCE(p_text, ''), 500)) AS t) x
$$;

-- Every message a person typed in a saved conversation. Deleted conversations and guest chats are not here.
CREATE OR REPLACE VIEW admin_analytics.prompts AS
SELECT c.user_id, c.id AS chat_id, c.kind, m.position,
  CASE WHEN m.message ->> 'createdAt' ~ '^[0-9]{13}$' THEN to_timestamp((m.message ->> 'createdAt')::numeric / 1000) ELSE c.created_at END AS at,
  m.message ->> 'content' AS content,
  admin_analytics.category(m.message ->> 'content') AS category
FROM public.xroga_sidebar_chats c
CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(c.messages) = 'array' THEN c.messages ELSE '[]'::jsonb END)
  WITH ORDINALITY AS m(message, position)
WHERE m.message ->> 'role' = 'user' AND COALESCE(m.message ->> 'content', '') <> '';

CREATE OR REPLACE FUNCTION public.admin_prompts(p_from timestamptz, p_to timestamptz, p_user uuid, p_category text, p_search text, p_limit integer, p_offset integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
WITH matched AS (
  SELECT p.* FROM admin_analytics.prompts p
  WHERE p.at >= p_from AND p.at < p_to
    AND (p_user IS NULL OR p.user_id = p_user)
    AND (p_category IS NULL OR p.category = p_category)
    AND (p_search IS NULL OR position(lower(p_search) IN lower(p.content)) > 0)),
page AS (
  SELECT * FROM matched ORDER BY at DESC, chat_id, position DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 200) OFFSET GREATEST(p_offset, 0))
SELECT jsonb_build_object(
  'total', (SELECT count(*) FROM matched),
  'rows', (SELECT COALESCE(jsonb_agg(jsonb_build_object('userId', g.user_id, 'email', u.email, 'at', g.at, 'category', g.category,
      'mode', g.kind, 'text', left(g.content, 4000)) ORDER BY g.at DESC, g.chat_id, g.position DESC), '[]'::jsonb)
    FROM page g LEFT JOIN auth.users u ON u.id = g.user_id))
$$;

CREATE OR REPLACE FUNCTION public.admin_usage_mix(p_from timestamptz, p_to timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
WITH p AS (
  SELECT user_id, category,
    CASE WHEN category IN ('App building','Coding') THEN 'Building'
      WHEN category IN ('Web search','Research') THEN 'Searching'
      WHEN category IN ('Writing','Images and video','Data analysis') THEN 'Creating'
      WHEN category = 'Automation' THEN 'Automating'
      ELSE 'Chatting' END AS activity
  FROM admin_analytics.prompts WHERE at >= p_from AND at < p_to),
per_category AS (SELECT user_id, category, count(*) AS n FROM p GROUP BY user_id, category),
per_user AS (
  SELECT user_id, sum(n) AS prompts, (array_agg(category ORDER BY n DESC, category))[1] AS main, max(n) AS main_count
  FROM per_category GROUP BY user_id)
SELECT jsonb_build_object(
  'totals', jsonb_build_object('prompts', (SELECT count(*) FROM p), 'users', (SELECT count(*) FROM per_user)),
  'activities', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.prompts DESC), '[]'::jsonb) FROM (
    SELECT activity, count(*) AS prompts, count(DISTINCT user_id) AS users,
      round(100.0 * count(*) / NULLIF((SELECT count(*) FROM p), 0), 1) AS percent FROM p GROUP BY activity) x),
  'categories', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.prompts DESC), '[]'::jsonb) FROM (
    SELECT category, count(*) AS prompts, count(DISTINCT user_id) AS users,
      round(100.0 * count(*) / NULLIF((SELECT count(*) FROM p), 0), 1) AS percent FROM p GROUP BY category) x),
  'mainUse', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.users DESC), '[]'::jsonb) FROM (
    SELECT main AS category, count(*) AS users,
      round(100.0 * count(*) / NULLIF((SELECT count(*) FROM per_user), 0), 1) AS percent FROM per_user GROUP BY main) x),
  'people', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.prompts DESC), '[]'::jsonb) FROM (
    SELECT g.user_id AS "userId", u.email, g.prompts, g.main,
      round(100.0 * g.main_count / g.prompts, 1) AS "mainPercent"
    FROM per_user g LEFT JOIN auth.users u ON u.id = g.user_id ORDER BY g.prompts DESC LIMIT 200) x)
)
$$;

-- Identity, as the person gave it or as their sign-in provider returned it. Nothing is looked up elsewhere.
CREATE OR REPLACE FUNCTION public.admin_people(p_search text, p_limit integer, p_offset integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
WITH matched AS (
  SELECT u.id, u.email::text AS email, u.created_at, u.last_sign_in_at, u.raw_user_meta_data AS meta,
    pr.display_name, pr.username, pr.contact_phone, u.phone::text AS auth_phone, pr.timezone, pr.language
  FROM auth.users u LEFT JOIN public.profiles pr ON pr.id = u.id
  WHERE u.deleted_at IS NULL AND (p_search IS NULL
    OR position(lower(p_search) IN lower(concat_ws(' ', u.id::text, u.email, pr.display_name, pr.username, pr.contact_phone,
      u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'user_name'))) > 0)),
page AS (SELECT * FROM matched ORDER BY created_at DESC, id LIMIT LEAST(GREATEST(p_limit, 1), 200) OFFSET GREATEST(p_offset, 0))
SELECT jsonb_build_object(
  'total', (SELECT count(*) FROM matched),
  'rows', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', g.id, 'email', g.email,
      'name', COALESCE(NULLIF(g.display_name, ''), g.meta ->> 'full_name', g.meta ->> 'name'),
      'username', COALESCE(NULLIF(g.username, ''), g.meta ->> 'user_name', g.meta ->> 'preferred_username'),
      'phone', COALESCE(NULLIF(g.contact_phone, ''), NULLIF(g.auth_phone, '')),
      'signInWith', (SELECT string_agg(DISTINCT i.provider, ', ') FROM auth.identities i WHERE i.user_id = g.id),
      'signedUpAt', g.created_at, 'lastSignInAt', g.last_sign_in_at,
      'source', COALESCE(a.source, 'Not recorded'), 'referrer', a.referrer_host, 'campaign', a.utm_campaign, 'landingPage', a.landing_path,
      'firstCountry', a.first_country, 'firstCity', a.first_city, 'country', a.last_country, 'region', a.last_region, 'city', a.last_city,
      'lastSeenAt', a.last_seen_at, 'timezone', g.timezone, 'language', g.language
    ) ORDER BY g.created_at DESC, g.id), '[]'::jsonb)
    FROM page g LEFT JOIN public.user_acquisition a ON a.user_id = g.id))
$$;

CREATE OR REPLACE FUNCTION public.admin_sources(p_from timestamptz, p_to timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
WITH joined AS (
  SELECT u.id, a.source, a.referrer_host, a.utm_source, a.utm_campaign, a.landing_path, a.last_country, a.last_city,
    (SELECT count(DISTINCT (e.at AT TIME ZONE 'utc')::date) FROM admin_analytics.events e WHERE e.user_id = u.id) AS days
  FROM auth.users u LEFT JOIN public.user_acquisition a ON a.user_id = u.id
  WHERE u.deleted_at IS NULL AND u.created_at >= p_from AND u.created_at < p_to),
total AS (SELECT count(*) AS n FROM joined)
SELECT jsonb_build_object(
  'totals', jsonb_build_object('signups', (SELECT n FROM total), 'tracked', (SELECT count(*) FROM joined WHERE source IS NOT NULL AND source <> 'Joined before tracking'),
    'viaBlog', (SELECT count(*) FROM joined WHERE landing_path LIKE '/blog%'), 'trackingSince', (SELECT min(recorded_at) FROM public.user_acquisition)),
  'sources', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.users DESC), '[]'::jsonb) FROM (
    SELECT COALESCE(source, 'Not recorded') AS source, count(*) AS users, count(*) FILTER (WHERE days >= 2) AS returned,
      round(100.0 * count(*) / NULLIF((SELECT n FROM total), 0), 1) AS percent FROM joined GROUP BY 1) x),
  'referrers', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.users DESC), '[]'::jsonb) FROM (
    SELECT referrer_host AS referrer, utm_source AS "utmSource", utm_campaign AS campaign, count(*) AS users FROM joined
    WHERE referrer_host IS NOT NULL OR utm_source IS NOT NULL GROUP BY 1, 2, 3 ORDER BY 4 DESC LIMIT 50) x),
  'landingPages', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.users DESC), '[]'::jsonb) FROM (
    SELECT landing_path AS page, count(*) AS users FROM joined WHERE landing_path IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 50) x),
  'countries', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.users DESC), '[]'::jsonb) FROM (
    SELECT last_country AS country, count(*) AS users FROM joined WHERE last_country IS NOT NULL GROUP BY 1) x),
  'cities', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.users DESC), '[]'::jsonb) FROM (
    SELECT last_city AS city, last_country AS country, count(*) AS users FROM joined WHERE last_city IS NOT NULL GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 50) x),
  'signInMethods', (SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.users DESC), '[]'::jsonb) FROM (
    SELECT i.provider, count(DISTINCT i.user_id) AS users, round(100.0 * count(DISTINCT i.user_id) / NULLIF((SELECT n FROM total), 0), 1) AS percent
    FROM auth.identities i JOIN joined j ON j.id = i.user_id GROUP BY i.provider) x)
)
$$;

-- Where a visit came from, decided from the referring host, the campaign tags and the first page opened.
CREATE OR REPLACE FUNCTION admin_analytics.source_of(p_referrer text, p_utm_source text, p_utm_medium text, p_landing text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
SELECT CASE
  WHEN medium ~ '^(cpc|ppc|ads?|paid.*)$' THEN 'Paid ads'
  WHEN who ~ '(chatgpt|openai|perplexity|claude\.ai|gemini|copilot|phind|grok|deepseek|you\.com)' THEN 'AI suggestion'
  WHEN medium = 'email' THEN 'Email'
  WHEN who ~ '(^|[ .])google($|[ .])' THEN 'Google search'
  WHEN who ~ '(bing|duckduckgo|yahoo|yandex|baidu|ecosia|search\.brave)' THEN 'Other web search'
  WHEN who ~ '(facebook|instagram|(^|[ .])t\.co($| )|twitter|(^|[ .])x\.com|linkedin|lnkd\.in|reddit|youtube|youtu\.be|tiktok|whatsapp|telegram|(^|[ .])t\.me($| )|discord|producthunt|threads\.net|pinterest)' THEN 'Social'
  WHEN who ~ 'github' THEN 'GitHub'
  WHEN who <> ' ' THEN 'Other website'
  WHEN landing LIKE '/blog%' THEN 'Xroga blog'
  ELSE 'Direct or unknown' END
FROM (SELECT lower(COALESCE(p_referrer, '') || ' ' || COALESCE(p_utm_source, '')) AS who,
  lower(COALESCE(p_utm_medium, '')) AS medium, COALESCE(p_landing, '') AS landing) x
$$;

-- Called by the website for the signed-in person. The first call decides the source; later calls only move "last seen".
CREATE OR REPLACE FUNCTION public.record_visit(p_referrer text, p_utm_source text, p_utm_medium text, p_utm_campaign text,
  p_landing text, p_country text, p_region text, p_city text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  person uuid := auth.uid();
  joined_at timestamptz;
  early boolean;
BEGIN
  IF person IS NULL THEN RETURN; END IF;
  SELECT created_at INTO joined_at FROM auth.users WHERE id = person AND deleted_at IS NULL;
  IF joined_at IS NULL THEN RETURN; END IF;
  -- An account more than a day old when first seen here joined before this was counted: its source is not guessed.
  early := joined_at < now() - interval '1 day';
  INSERT INTO public.user_acquisition AS a (user_id, source, referrer_host, utm_source, utm_medium, utm_campaign, landing_path,
    first_country, first_city, last_country, last_region, last_city)
  VALUES (person,
    CASE WHEN early THEN 'Joined before tracking' ELSE admin_analytics.source_of(left(p_referrer, 120), left(p_utm_source, 80), left(p_utm_medium, 80), left(p_landing, 200)) END,
    CASE WHEN early THEN NULL ELSE NULLIF(lower(left(p_referrer, 120)), '') END,
    CASE WHEN early THEN NULL ELSE NULLIF(left(p_utm_source, 80), '') END,
    CASE WHEN early THEN NULL ELSE NULLIF(left(p_utm_medium, 80), '') END,
    CASE WHEN early THEN NULL ELSE NULLIF(left(p_utm_campaign, 120), '') END,
    CASE WHEN early THEN NULL ELSE NULLIF(left(p_landing, 200), '') END,
    CASE WHEN early THEN NULL ELSE NULLIF(left(p_country, 2), '') END,
    CASE WHEN early THEN NULL ELSE NULLIF(left(p_city, 80), '') END,
    NULLIF(left(p_country, 2), ''), NULLIF(left(p_region, 80), ''), NULLIF(left(p_city, 80), ''))
  ON CONFLICT (user_id) DO UPDATE SET
    last_country = COALESCE(EXCLUDED.last_country, a.last_country), last_region = COALESCE(EXCLUDED.last_region, a.last_region),
    last_city = COALESCE(EXCLUDED.last_city, a.last_city), last_seen_at = now()
  WHERE a.last_seen_at < now() - interval '1 hour';
END $$;

-- One notification per recipient, in the inbox people already have. The id makes a repeated click send nothing.
CREATE OR REPLACE FUNCTION public.admin_send_message(p_id uuid, p_actor uuid, p_users uuid[], p_title text, p_body text, p_link text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE sent integer;
BEGIN
  IF p_users IS NOT NULL AND cardinality(p_users) = 0 THEN RAISE EXCEPTION 'no recipients'; END IF;
  INSERT INTO public.admin_messages (id, actor_id, audience, title, body, link)
  VALUES (p_id, p_actor, CASE WHEN p_users IS NULL THEN 'all' ELSE 'selected' END, p_title, p_body, p_link);
  INSERT INTO public.notifications (user_id, title, message, type, link, metadata)
  SELECT u.id, p_title, p_body, 'info', p_link, jsonb_build_object('kind', 'team_message', 'adminMessageId', p_id::text)
  FROM auth.users u WHERE u.deleted_at IS NULL AND (p_users IS NULL OR u.id = ANY (p_users));
  GET DIAGNOSTICS sent = ROW_COUNT;
  IF sent = 0 THEN RAISE EXCEPTION 'no recipients'; END IF;
  UPDATE public.admin_messages SET recipients = sent WHERE id = p_id;
  RETURN sent;
END $$;

CREATE OR REPLACE FUNCTION public.admin_message_history(p_limit integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x."sentAt" DESC), '[]'::jsonb) FROM (
  SELECT m.id, m.created_at AS "sentAt", m.audience, m.title, m.body, m.link, m.recipients,
    (SELECT count(*) FROM public.notifications n WHERE n.metadata ->> 'adminMessageId' = m.id::text AND n.read) AS "read"
  FROM public.admin_messages m ORDER BY m.created_at DESC LIMIT LEAST(GREATEST(p_limit, 1), 200)) x
$$;

DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = ANY (ARRAY['admin_prompts','admin_usage_mix','admin_people','admin_sources',
      'admin_send_message','admin_message_history'])
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.record_visit(text, text, text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_visit(text, text, text, text, text, text, text, text) TO authenticated;
