/**
 * Live chat, team chat, typing, who is here and other people's pointers, on the person's own Supabase project. A visitor
 * gets a room of their own that only they and the staff can read; other rooms are for staff.
 * The client is the one the app installs (createClient from @supabase/supabase-js).
 */
import { h } from './dom';

// The client is the app's own; it is not a dependency here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = any;
type Message = { id?: string; name: string; body: string; at: string; author?: string };

const STYLE = `.xc{font:15px system-ui,sans-serif;display:grid;gap:.4rem;max-width:26rem;border:1px solid #c3cad8;border-radius:12px;padding:.6rem;background:#fff;color:#17202e}
.xc .said{height:16rem;overflow:auto;display:grid;gap:.3rem;align-content:start}.xc .said p{margin:0;padding:.35rem .6rem;border-radius:10px;background:#eef0f4;justify-self:start;white-space:pre-wrap;overflow-wrap:anywhere;max-width:85%}
.xc .said p.own{justify-self:end;background:#dbe6ff}.xc small{color:#5a6475}.xc form{display:flex;gap:.35rem}.xc input{flex:1;min-width:0}.xc input,.xc button{font:inherit;min-height:2.6rem;border:1px solid #c3cad8;border-radius:8px;padding:.4rem .6rem}`;

async function signedIn(client: Client): Promise<string> {
  const { data } = await client.auth.getUser();
  if (data?.user) return data.user.id;
  const made = await client.auth.signInAnonymously();
  if (made.error) throw new Error('Turn on anonymous sign-ins in the Supabase project, or ask people to sign in first.');
  return made.data.user.id;
}

/** createChat('#chat', { supabase, room, name }): without a room, a visitor talks to the staff in their own room. */
export function createChat(target: Element | string, options: { supabase: Client; room?: string; name?: string; title?: string; words?: Record<string, string> }) {
  const root = typeof target === 'string' ? document.querySelector(target)! : target, client = options.supabase, t = (text: string) => options.words?.[text] ?? text;
  if (!document.getElementById('xroga-chat-style')) document.head.append(h('style', { id: 'xroga-chat-style', textContent: STYLE }));
  const said = h('div', { class: 'said', role: 'log', 'aria-label': t('Messages') }), here = h('small', {}), typing = h('small', { role: 'status' });
  const words = h('input', { 'aria-label': t('Message'), placeholder: t('Message'), maxLength: 2000 }) as HTMLInputElement;
  let me = '', room = options.room ?? '', channel: Client, quiet: ReturnType<typeof setTimeout> | undefined, told = 0;
  const name = () => options.name || t('Visitor');
  const seen = new Set<string>();
  const add = (message: Message) => {
    if (message.id && seen.has(message.id)) return;
    if (message.id) seen.add(message.id);
    said.append(h('p', { class: message.author === me ? 'own' : '' }, h('small', {}, `${message.name} · ${new Date(message.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`), '\n', message.body));
    said.scrollTop = said.scrollHeight;
  };
  const form = h('form', { onsubmit: (event: Event) => {
    event.preventDefault();
    const body = words.value.trim();
    if (!body || !channel) return;
    words.value = '';
    void client.from('chat_messages').insert({ room, name: name(), body }).select().single().then(({ data, error }: { data: Message; error: unknown }) => { if (error) { words.value = body; typing.textContent = t('Not sent. Try again.'); } else add(data); });
  } }, words, h('button', {}, t('Send')));
  words.addEventListener('input', () => { if (channel && Date.now() - told > 1500) { told = Date.now(); void channel.send({ type: 'broadcast', event: 'typing', payload: { name: name() } }); } });
  root.replaceChildren(h('section', { class: 'xc' }, h('strong', {}, options.title ?? t('Chat with us')), here, said, typing, form));
  const ready = (async () => {
    me = await signedIn(client);
    room ||= me;
    const { data, error } = await client.from('chat_messages').select().eq('room', room).order('at').limit(200);
    if (error) throw new Error('The chat tables are missing. Run the chat SQL in Supabase once.');
    (data as Message[]).forEach(add);
    channel = client.channel(`chat:${room}`, { config: { presence: { key: me } } })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `room=eq.${room}` }, (change: { new: Message }) => add(change.new))
      .on('broadcast', { event: 'typing' }, ({ payload }: { payload: { name: string } }) => { typing.textContent = `${payload.name} ${t('is typing…')}`; clearTimeout(quiet); quiet = setTimeout(() => { typing.textContent = ''; }, 2500); })
      .on('presence', { event: 'sync' }, () => { const others = Object.keys(channel.presenceState()).filter((key) => key !== me).length; here.textContent = others ? `● ${t('Someone is here')}` : ''; })
      .subscribe((status: string) => { if (status === 'SUBSCRIBED') void channel.track({ name: name() }); });
  })().catch((failure: Error) => { typing.textContent = failure.message; });
  return { ready, room: () => room, close: () => { if (channel) void client.removeChannel(channel); } };
}

/** Run once. Staff are added by hand: insert into public.chat_staff (user_id) values ('…'). */
export const chatSql = () => `create table if not exists public.chat_staff (user_id uuid primary key references auth.users on delete cascade);
create table if not exists public.chat_messages (id uuid primary key default gen_random_uuid(), room text not null, author uuid not null default auth.uid(), name text not null check (char_length(name) <= 80), body text not null check (char_length(body) between 1 and 2000), at timestamptz not null default now());
create index if not exists chat_messages_room on public.chat_messages (room, at);
alter table public.chat_staff enable row level security;
alter table public.chat_messages enable row level security;
drop policy if exists chat_staff_self on public.chat_staff; create policy chat_staff_self on public.chat_staff for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists chat_see on public.chat_messages; create policy chat_see on public.chat_messages for select to authenticated using (room = (select auth.uid())::text or exists (select 1 from public.chat_staff s where s.user_id = (select auth.uid())));
drop policy if exists chat_say on public.chat_messages; create policy chat_say on public.chat_messages for insert to authenticated with check (author = (select auth.uid()) and (room = (select auth.uid())::text or exists (select 1 from public.chat_staff s where s.user_id = (select auth.uid()))));
grant select, insert on public.chat_messages to authenticated;
grant select on public.chat_staff to authenticated;
do $$ begin alter publication supabase_realtime add table public.chat_messages; exception when duplicate_object then null; end $$;
`;

/**
 * createPointers(element, { supabase, room, name }): shows where the others point on the same element, as shares of its
 * size. Anyone who knows the room name can join, so give it one that cannot be guessed; only a name and a place are sent.
 */
export function createPointers(element: HTMLElement, options: { supabase: Client; room: string; name?: string }) {
  const client = options.supabase, me = Math.random().toString(36).slice(2), marks = new Map<string, HTMLElement>();
  if (getComputedStyle(element).position === 'static') element.style.position = 'relative';
  const drop = (id: string) => { marks.get(id)?.remove(); marks.delete(id); };
  let sent = 0;
  const channel = client.channel(`pointers:${options.room}`, { config: { presence: { key: me } } })
    .on('broadcast', { event: 'at' }, ({ payload }: { payload: { id: string; name: string; x: number; y: number } }) => {
      let mark = marks.get(payload.id);
      if (!mark) { mark = h('div', { 'aria-hidden': 'true', style: 'position:absolute;pointer-events:none;z-index:9;font:12px system-ui;background:#e0447c;color:#fff;border-radius:0 8px 8px 8px;padding:1px 6px;transition:left .1s,top .1s' }, String(payload.name).slice(0, 30)); marks.set(payload.id, mark); }
      if (!mark.isConnected) element.append(mark);
      mark.style.left = `${Math.min(Math.max(Number(payload.x) || 0, 0), 1) * 100}%`;
      mark.style.top = `${Math.min(Math.max(Number(payload.y) || 0, 0), 1) * 100}%`;
    })
    .on('presence', { event: 'leave' }, ({ key }: { key: string }) => drop(key))
    .subscribe((status: string) => { if (status === 'SUBSCRIBED') void channel.track({ name: options.name }); });
  const move = (event: PointerEvent) => {
    if (Date.now() - sent < 60) return;
    sent = Date.now();
    const box = element.getBoundingClientRect();
    void channel.send({ type: 'broadcast', event: 'at', payload: { id: me, name: options.name ?? 'Guest', x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height } });
  };
  element.addEventListener('pointermove', move);
  return { close: () => { element.removeEventListener('pointermove', move); [...marks.keys()].forEach(drop); void client.removeChannel(channel); } };
}
