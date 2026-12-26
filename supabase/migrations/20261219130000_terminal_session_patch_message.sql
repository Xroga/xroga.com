-- Patches one assistant message inside a saved conversation under a row lock, so a reply the server finishes after the
-- browser left cannot be lost to (or lose) a simultaneous autosave. Additive; the API falls back to read-modify-write
-- until this exists. Owner-scoped: the row must belong to p_user. Not callable by browser roles.
create or replace function public.terminal_session_patch_message(p_user uuid, p_session text, p_message text, p_patch jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare
  current_messages jsonb;
  at_index integer;
  existing jsonb;
  merged jsonb;
begin
  select messages into current_messages from public.terminal_sessions where id = p_session and user_id = p_user for update;
  if not found then return 'no_session'; end if;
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
  update public.terminal_sessions
     set messages = current_messages, message_count = jsonb_array_length(current_messages), updated_at = now()
   where id = p_session and user_id = p_user;
  return 'saved';
end;
$$;
revoke all on function public.terminal_session_patch_message(uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.terminal_session_patch_message(uuid, text, text, jsonb) to service_role;
