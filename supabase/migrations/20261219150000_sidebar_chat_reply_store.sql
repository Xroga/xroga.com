-- Durable Normal Chat replies on the table the Workspace really reads.
-- Repository-free chats are saved by the browser straight into public.xroga_sidebar_chats, so the API must patch that table.
-- Additive. Nothing here is callable by browser roles except the trigger, which only protects finished replies.

-- 1) Atomic, owner-scoped patch of one assistant message under a row lock. Creates the row from the question when the
--    browser never saved it (p_create). Never replaces a message that already has words.
create or replace function public.xroga_sidebar_chat_patch_message(
  p_user uuid, p_session text, p_message text, p_patch jsonb, p_prompt text default null, p_create boolean default false)
returns text language plpgsql security definer set search_path = public as $$
declare
  current_messages jsonb;
  at_index integer;
  existing jsonb;
  merged jsonb;
  asked text := left(btrim(coalesce(p_prompt, '')), 20000);
begin
  select messages into current_messages from public.xroga_sidebar_chats where user_id = p_user and id = p_session for update;
  if not found then
    if not p_create then return 'no_session'; end if;
    insert into public.xroga_sidebar_chats (user_id, id, title, prompt, messages, kind, status, message_count)
    values (p_user, p_session, left(coalesce(nullif(asked, ''), 'Untitled conversation'), 60), asked,
            case when asked <> '' then jsonb_build_array(jsonb_build_object('id', 'q-' || p_message, 'role', 'user', 'content', asked,
                   'createdAt', (extract(epoch from now()) * 1000)::bigint - 1)) else '[]'::jsonb end,
            'chat', 'active', 0)
    on conflict (user_id, id) do nothing;
    select messages into current_messages from public.xroga_sidebar_chats where user_id = p_user and id = p_session for update;
    if not found then return 'no_session'; end if;
  end if;
  select (ord - 1)::integer, elem into at_index, existing
    from jsonb_array_elements(current_messages) with ordinality as t(elem, ord)
   where elem ->> 'id' = p_message limit 1;
  if existing is not null and length(btrim(coalesce(existing ->> 'content', ''))) > 0 then return 'kept'; end if;
  if existing is null then
    merged := jsonb_build_object('id', p_message, 'role', 'assistant', 'content', '', 'createdAt', (extract(epoch from now()) * 1000)::bigint) || p_patch;
    current_messages := current_messages || jsonb_build_array(merged);
  else
    merged := (existing - 'replyState' - 'replyError') || p_patch;
    current_messages := jsonb_set(current_messages, array[at_index::text], merged);
  end if;
  update public.xroga_sidebar_chats
     set messages = current_messages, message_count = jsonb_array_length(current_messages), updated_at = now()
   where user_id = p_user and id = p_session;
  return 'saved';
end;
$$;
revoke all on function public.xroga_sidebar_chat_patch_message(uuid, text, text, jsonb, text, boolean) from public, anon, authenticated;
grant execute on function public.xroga_sidebar_chat_patch_message(uuid, text, text, jsonb, text, boolean) to service_role;

-- 2) A browser autosave can carry an empty copy of a reply the server has since finished. This keeps the finished copy,
--    matched by message id, whoever writes (browser upsert, API, any tab). Runs only when the new row has an empty assistant message.
create or replace function public.chat_keep_finished_replies() returns trigger language plpgsql as $$
declare merged jsonb;
begin
  if jsonb_typeof(new.messages) <> 'array' or jsonb_typeof(old.messages) <> 'array' then return new; end if;
  if not exists (select 1 from jsonb_array_elements(new.messages) e
                  where e ->> 'role' = 'assistant' and length(btrim(coalesce(e ->> 'content', ''))) = 0) then return new; end if;
  select coalesce(jsonb_agg(
           case when n.e ->> 'role' = 'assistant' and length(btrim(coalesce(n.e ->> 'content', ''))) = 0 and o.elem is not null
                then o.elem else n.e end order by n.ord), '[]'::jsonb)
    into merged
    from jsonb_array_elements(new.messages) with ordinality as n(e, ord)
    left join lateral (
      select oe as elem from jsonb_array_elements(old.messages) oe
       where oe ->> 'id' = n.e ->> 'id' and oe ->> 'role' = 'assistant' and length(btrim(coalesce(oe ->> 'content', ''))) > 0
       limit 1) o on true;
  new.messages := merged;
  return new;
end;
$$;
drop trigger if exists xroga_sidebar_chats_keep_finished on public.xroga_sidebar_chats;
create trigger xroga_sidebar_chats_keep_finished before update of messages on public.xroga_sidebar_chats
  for each row execute function public.chat_keep_finished_replies();
drop trigger if exists terminal_sessions_keep_finished on public.terminal_sessions;
create trigger terminal_sessions_keep_finished before update of messages on public.terminal_sessions
  for each row execute function public.chat_keep_finished_replies();
