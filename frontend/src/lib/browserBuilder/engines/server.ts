/**
 * The server side of an app, as ready Supabase Edge Functions: payments, sending, incoming messages, outgoing webhooks,
 * API keys, a calendar feed, reminders and company lookup. Each is one file of plain code with the app's own definition
 * in it. Keys are read from the project's secrets and never reach the page; amounts are worked out on the server.
 */
import { readApp, type AppSpec } from './appData';

export type ServerName = 'pay' | 'pay-webhook' | 'send' | 'inbound' | 'notify' | 'api' | 'calendar' | 'remind' | 'lookup';
export type ServerFile = { name: ServerName; path: string; code: string; secrets: string[]; how: string; verifyJwt: boolean };

const COMMON = String.raw`
const enc = new TextEncoder();
const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
const hmac = async (secret, text) => hex(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), enc.encode(text)));
const same = (a, b) => { const x = String(a ?? ''), y = String(b ?? ''); let out = x.length ^ y.length; for (let i = 0; i < x.length; i += 1) out |= x.charCodeAt(i) ^ (y.charCodeAt(i) || 0); return out === 0 && x.length > 0; };
function tools(request, env, fetcher) {
  const origin = env('APP_ORIGIN');
  const headers = { 'access-control-allow-origin': origin || '*', 'access-control-allow-headers': 'authorization, content-type, apikey, x-client-info', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
  const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { ...headers, 'content-type': 'application/json' } });
  const db = async (path, init = {}) => {
    const key = env('SUPABASE_SERVICE_ROLE_KEY');
    const answer = await fetcher(env('SUPABASE_URL') + '/rest/v1/' + path, { ...init, headers: { apikey: key, authorization: 'Bearer ' + key, 'content-type': 'application/json', ...(init.headers || {}) } });
    if (!answer.ok) throw new Error('The database refused: ' + answer.status);
    const text = await answer.text();
    return text ? JSON.parse(text) : null;
  };
  const where = (kind, id) => 'app=eq.' + encodeURIComponent(APP.slug) + '&kind=eq.' + encodeURIComponent(kind) + (id ? '&id=eq.' + encodeURIComponent(id) : '');
  const rows = (kind) => db('app_records?select=id,data,owner&' + where(kind));
  const row = async (kind, id) => (await db('app_records?select=id,data,owner&' + where(kind, id)))[0];
  const put = (kind, id, data) => db('app_records?' + where(kind, id), { method: 'PATCH', body: JSON.stringify({ data, updated: new Date().toISOString() }) });
  const add = (kind, data) => { const id = kind + '-' + Date.now() + '-' + crypto.randomUUID().slice(0, 8); return db('app_records', { method: 'POST', body: JSON.stringify({ app: APP.slug, kind, id, data: { id, created: new Date().toISOString(), updated: new Date().toISOString(), history: [], notes: [], ...data } }) }).then(() => id); };
  /** The signed-in person, when their role is one that works for the business. */
  const staff = async () => {
    const auth = request.headers.get('authorization');
    if (!auth) return null;
    const answer = await fetcher(env('SUPABASE_URL') + '/auth/v1/user', { headers: { apikey: env('SUPABASE_ANON_KEY'), authorization: auth } });
    if (!answer.ok) return null;
    const user = await answer.json();
    const member = (await db('app_members?select=role&app=eq.' + encodeURIComponent(APP.slug) + '&user_id=eq.' + encodeURIComponent(user.id)))[0];
    return member && APP.staff.includes(member.role) ? user : null;
  };
  return { json, db, rows, row, put, add, staff, headers, origin };
}
const mail = async (env, fetcher, to, subject, text) => {
  const answer = await fetcher('https://api.resend.com/emails', { method: 'POST', headers: { authorization: 'Bearer ' + env('RESEND_API_KEY'), 'content-type': 'application/json' }, body: JSON.stringify({ from: env('MAIL_FROM'), to: [to], subject, text }) });
  return answer.ok;
};
`;

const BODIES: Record<ServerName, string> = {
  // The amount is worked out here from the records, so a changed page cannot choose its own price.
  pay: String.raw`
const WHOLE = ['bif', 'clp', 'djf', 'gnf', 'jpy', 'kmf', 'krw', 'mga', 'pyg', 'rwf', 'ugx', 'vnd', 'vuv', 'xaf', 'xof', 'xpf'];
async function amountOf(t, record) {
  const pay = APP.pay, data = record.data, lines = data[pay.lines] || [];
  let sum = 0;
  if (pay.service) { const item = await t.row(pay.service.kind, data[pay.service.link]); sum = item ? Number(item.data[pay.service.price]) || 0 : 0; }
  for (const line of lines) {
    let price = Number(line[pay.price]) || 0;
    if (pay.catalogue) {
      const item = await t.row(pay.catalogue.kind, line[pay.catalogue.link]);
      if (!item) return 0;
      price = Number(item.data[pay.catalogue.price]) || 0;
      const variant = pay.catalogue.variant;
      if (variant && line[variant.link]) { const one = await t.row(variant.kind, line[variant.link]); if (one && Number(one.data[variant.price])) price = Number(one.data[variant.price]); }
    }
    sum += price * Math.max(0, Number(line[pay.qty]) || 0);
  }
  if (pay.coupons && data.coupon) {
    const today = new Date().toISOString().slice(0, 10);
    const found = (await t.rows(pay.coupons)).map((one) => one.data).find((one) => String(one.code).toLowerCase() === String(data.coupon).toLowerCase() && (!one.until || String(one.until) >= today));
    if (found) sum = Number(found.percent) ? sum * (1 - Math.min(100, Number(found.percent)) / 100) : Math.max(0, sum - (Number(found.amount) || 0));
  }
  if (pay.tax) sum *= 1 + (Number(data[pay.tax]) || 0) / 100;
  return Math.round(sum * (WHOLE.includes(APP.currency.toLowerCase()) ? 1 : 100));
}
async function handler(request, env, fetcher) {
  const t = tools(request, env, fetcher);
  if (request.method === 'OPTIONS') return new Response('ok', { headers: t.headers });
  const { id } = await request.json().catch(() => ({}));
  if (!id || !t.origin) return t.json({ error: t.origin ? 'Which record?' : 'Set the APP_ORIGIN secret.' }, 400);
  const record = await t.row(APP.pay.kind, String(id));
  if (!record) return t.json({ error: 'Not found.' }, 404);
  if (record.data[APP.pay.stage] === APP.pay.paid) return t.json({ error: 'Already paid.' }, 409);
  const amount = await amountOf(t, record);
  if (!(amount > 0)) return t.json({ error: 'There is nothing to pay.' }, 400);
  const form = new URLSearchParams({ mode: 'payment', 'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': APP.currency.toLowerCase(), 'line_items[0][price_data][unit_amount]': String(amount), 'line_items[0][price_data][product_data][name]': APP.name, 'metadata[id]': record.id, success_url: t.origin + '/?paid=1', cancel_url: t.origin + '/?paid=0' });
  const answer = await fetcher('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { authorization: 'Bearer ' + env('STRIPE_SECRET_KEY'), 'content-type': 'application/x-www-form-urlencoded' }, body: form.toString() });
  const session = await answer.json();
  return answer.ok ? t.json({ url: session.url }) : t.json({ error: 'The payment provider refused.' }, 502);
}`,
  'pay-webhook': String.raw`
async function handler(request, env, fetcher) {
  const t = tools(request, env, fetcher), body = await request.text();
  const parts = Object.fromEntries(String(request.headers.get('stripe-signature') || '').split(',').map((one) => one.split('=')));
  if (!env('STRIPE_WEBHOOK_SECRET') || Math.abs(Date.now() / 1000 - Number(parts.t)) > 300 || !same(parts.v1, await hmac(env('STRIPE_WEBHOOK_SECRET'), parts.t + '.' + body))) return t.json({ error: 'Bad signature.' }, 401);
  const event = JSON.parse(body), session = event.data && event.data.object;
  if (event.type !== 'checkout.session.completed' || session.payment_status !== 'paid') return t.json({ ignored: true });
  const record = await t.row(APP.pay.kind, session.metadata.id);
  if (!record || record.data[APP.pay.stage] === APP.pay.paid) return t.json({ ok: true });
  const history = [...(record.data.history || []), { at: new Date().toISOString(), who: 'Stripe', what: 'Paid ' + (session.amount_total / 100) + ' ' + String(session.currency).toUpperCase() }];
  await t.put(APP.pay.kind, record.id, { ...record.data, [APP.pay.stage]: APP.pay.paid, paymentRef: session.payment_intent, history });
  return t.json({ ok: true });
}`,
  send: String.raw`
async function handler(request, env, fetcher) {
  const t = tools(request, env, fetcher);
  if (request.method === 'OPTIONS') return new Response('ok', { headers: t.headers });
  if (!(await t.staff())) return t.json({ error: 'Only staff of this app may send.' }, 403);
  const { channel = 'email', to, subject = APP.name, text } = await request.json().catch(() => ({}));
  const many = [].concat(to || []).filter(Boolean);
  if ((!text && channel !== 'call') || (channel !== 'slack' && !many.length) || many.length > 100) return t.json({ error: 'A message and 1 to 100 receivers are needed.' }, 400);
  const one = async (to) => {
  let ok = false;
  if (channel === 'email') ok = await mail(env, fetcher, to, subject, text);
  else if (channel === 'slack') ok = (await fetcher(env('SLACK_WEBHOOK_URL'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) })).ok;
  else if (channel === 'telegram') ok = (await fetcher('https://api.telegram.org/bot' + env('TELEGRAM_BOT_TOKEN') + '/sendMessage', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: to, text }) })).ok;
  else if (channel === 'whatsapp') ok = (await fetcher('https://graph.facebook.com/v21.0/' + env('WHATSAPP_PHONE_ID') + '/messages', { method: 'POST', headers: { authorization: 'Bearer ' + env('WHATSAPP_TOKEN'), 'content-type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: text } }) })).ok;
  else if (channel === 'sms') ok = (await fetcher('https://api.twilio.com/2010-04-01/Accounts/' + env('TWILIO_SID') + '/Messages.json', { method: 'POST', headers: { authorization: 'Basic ' + btoa(env('TWILIO_SID') + ':' + env('TWILIO_TOKEN')), 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ To: to, From: env('TWILIO_FROM'), Body: text }).toString() })).ok;
  // Rings the business's own phone first, then joins it to the person.
  else if (channel === 'call' && /^\+?[0-9]{6,15}$/.test(to)) ok = (await fetcher('https://api.twilio.com/2010-04-01/Accounts/' + env('TWILIO_SID') + '/Calls.json', { method: 'POST', headers: { authorization: 'Basic ' + btoa(env('TWILIO_SID') + ':' + env('TWILIO_TOKEN')), 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ To: env('TWILIO_AGENT'), From: env('TWILIO_FROM'), Twiml: '<Response><Dial>' + to + '</Dial></Response>' }).toString() })).ok;
  return ok;
  };
  if (!['email', 'slack', 'telegram', 'whatsapp', 'sms', 'call'].includes(channel)) return t.json({ error: 'Unknown channel.' }, 400);
  let ok = true;
  for (const to of channel === 'slack' ? [''] : many) ok = (await one(to)) && ok;
  return ok ? t.json({ sent: true }) : t.json({ error: 'The provider refused. Check its secrets.' }, 502);
}`,
  // Mail, chat apps and lead forms arrive here and become records.
  inbound: String.raw`
async function handler(request, env, fetcher) {
  const t = tools(request, env, fetcher), url = new URL(request.url), from = url.searchParams.get('from') || 'hook';
  if (request.method === 'GET') return same(url.searchParams.get('hub.verify_token'), env('VERIFY_TOKEN')) ? new Response(url.searchParams.get('hub.challenge')) : t.json({ error: 'No.' }, 403);
  const body = await request.text();
  let trusted = false;
  if (from === 'telegram') trusted = same(request.headers.get('x-telegram-bot-api-secret-token'), env('TELEGRAM_SECRET'));
  else if (['whatsapp', 'facebook', 'instagram', 'messenger'].includes(from)) trusted = !!env('META_APP_SECRET') && same(request.headers.get('x-hub-signature-256'), 'sha256=' + await hmac(env('META_APP_SECRET'), body));
  else trusted = !!env('INBOUND_SECRET') && (same(url.searchParams.get('key'), env('INBOUND_SECRET')) || same(request.headers.get('x-signature'), await hmac(env('INBOUND_SECRET'), body)));
  if (!trusted) return t.json({ error: 'Not signed.' }, 401);
  let read;
  try { read = JSON.parse(body); } catch { read = Object.fromEntries(new URLSearchParams(body)); }
  const found = [];
  const say = (sender, subject, message, email) => found.push({ from: String(sender || '').slice(0, 200), subject: String(subject || message || 'Message').slice(0, 120), message: String(message || '').slice(0, 8000), email: String(email || '').slice(0, 200) });
  if (from === 'telegram' && read.message) say(read.message.from.first_name, '', read.message.text, '');
  else if (from === 'whatsapp') for (const entry of read.entry || []) for (const change of entry.changes || []) for (const m of change.value.messages || []) say(m.from, '', m.text && m.text.body, '');
  else if (from === 'instagram' || from === 'messenger') for (const entry of read.entry || []) for (const m of entry.messaging || []) say(m.sender && m.sender.id, '', m.message && m.message.text, '');
  else if (from === 'facebook') for (const entry of read.entry || []) for (const change of entry.changes || []) {
    if (change.field !== 'leadgen') continue;
    const answer = await fetcher('https://graph.facebook.com/v21.0/' + encodeURIComponent(change.value.leadgen_id), { headers: { authorization: 'Bearer ' + env('META_PAGE_TOKEN') } });
    if (!answer.ok) return t.json({ error: 'The lead could not be read.' }, 502);
    const lead = Object.fromEntries(((await answer.json()).field_data || []).map((one) => [one.name, one.values[0]]));
    say(lead.full_name || lead.name || lead.email, 'Lead from Facebook', Object.entries(lead).map((pair) => pair.join(': ')).join('\n'), lead.email);
  }
  else say(read.from || read.From || read.sender, read.subject, read.text || read.message || read.Body || read['body-plain'] || read.TextBody, read.email || read.from);
  for (const one of found) await t.add(APP.inbox.kind, { ...one, name: one.from || one.subject, source: from, stage: APP.inbox.first });
  return t.json({ added: found.length });
}`,
  // Called by a Supabase database webhook on app_records; passes changes on, signed.
  notify: String.raw`
async function handler(request, env, fetcher) {
  const t = tools(request, env, fetcher);
  if (!env('DB_WEBHOOK_SECRET') || !same(request.headers.get('x-db-secret'), env('DB_WEBHOOK_SECRET'))) return t.json({ error: 'No.' }, 401);
  const event = await request.json(), record = event.record || event.old_record;
  if (!record || record.app !== APP.slug) return t.json({ ignored: true });
  const body = JSON.stringify({ event: event.type, kind: record.kind, id: record.id, data: record.data }), title = record.data.title || record.data.subject || record.data.name || record.data.number || record.id;
  const done = [];
  if (env('HOOK_URL')) done.push(fetcher(env('HOOK_URL'), { method: 'POST', headers: { 'content-type': 'application/json', 'x-signature': await hmac(env('HOOK_SECRET'), body) }, body }));
  if (env('SLACK_WEBHOOK_URL') && event.type === 'INSERT') done.push(fetcher(env('SLACK_WEBHOOK_URL'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: APP.name + ': new ' + record.kind + ' – ' + title }) }));
  if (env('GITHUB_TOKEN') && event.type === 'INSERT' && record.kind === env('GITHUB_KIND')) done.push(fetcher('https://api.github.com/repos/' + env('GITHUB_REPO') + '/issues', { method: 'POST', headers: { authorization: 'Bearer ' + env('GITHUB_TOKEN'), accept: 'application/vnd.github+json', 'user-agent': 'app', 'content-type': 'application/json' }, body: JSON.stringify({ title: String(title), body: String(record.data.description || record.data.message || '') }) }));
  await Promise.all(done);
  return t.json({ sent: done.length });
}`,
  // For other programs, with a key that is kept only as its hash.
  api: String.raw`
async function handler(request, env, fetcher) {
  const t = tools(request, env, fetcher);
  if (request.method === 'OPTIONS') return new Response('ok', { headers: t.headers });
  const key = String(request.headers.get('authorization') || '').replace(/^Bearer /, '');
  const held = key.length > 20 && (await t.db('app_keys?select=kinds,can_write&app=eq.' + encodeURIComponent(APP.slug) + '&hash=eq.' + hex(await crypto.subtle.digest('SHA-256', enc.encode(key)))))[0];
  if (!held) return t.json({ error: 'A valid key is needed.' }, 401);
  const url = new URL(request.url), body = request.method === 'POST' ? await request.json().catch(() => ({})) : null, kind = body ? body.kind : url.searchParams.get('kind');
  if (!APP.kinds.includes(kind) || !(held.kinds.includes(kind) || held.kinds.includes('*'))) return t.json({ error: 'This key does not cover that.' }, 403);
  if (!body) return t.json((await t.rows(kind)).map((one) => one.data));
  if (!held.can_write) return t.json({ error: 'This key only reads.' }, 403);
  return t.json({ id: await t.add(kind, body.data || {}) }, 201);
}`,
  // A calendar address Google, Outlook or a phone can subscribe to.
  calendar: String.raw`
async function handler(request, env, fetcher) {
  const t = tools(request, env, fetcher), url = new URL(request.url);
  if (!same(url.searchParams.get('key'), env('CALENDAR_KEY'))) return t.json({ error: 'No.' }, 401);
  const esc = (text) => String(text).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Xroga//App//EN'];
  for (const dated of APP.dated) for (const one of await t.rows(dated.kind)) {
    const day = String(one.data[dated.date] || '').slice(0, 10).replace(/-/g, ''), time = /^(\d\d):(\d\d)/.exec(String(one.data.time || ''));
    if (day.length !== 8) continue;
    out.push('BEGIN:VEVENT', 'UID:' + one.id + '@app', 'DTSTAMP:' + new Date().toISOString().replace(/[-:]|\.\d{3}/g, ''), time ? 'DTSTART:' + day + 'T' + time[1] + time[2] + '00' : 'DTSTART;VALUE=DATE:' + day, 'SUMMARY:' + esc(one.data[dated.title] || dated.kind), 'END:VEVENT');
  }
  out.push('END:VCALENDAR');
  return new Response(out.join('\r\n'), { headers: { 'content-type': 'text/calendar; charset=utf-8' } });
}`,
  // Run once a day by Supabase Cron.
  remind: String.raw`
async function handler(request, env, fetcher) {
  const t = tools(request, env, fetcher);
  if (!env('DB_WEBHOOK_SECRET') || !same(request.headers.get('x-db-secret'), env('DB_WEBHOOK_SECRET'))) return t.json({ error: 'No.' }, 401);
  const soon = new Date(Date.now() + 86400000).toISOString().slice(0, 10), lines = [];
  for (const due of APP.due) for (const one of await t.rows(due.kind)) if (one.data[due.field] && String(one.data[due.field]).slice(0, 10) <= soon && !due.done.includes(one.data[due.stage])) lines.push(one.data[due.field] + '  ' + due.kind + ': ' + (one.data[due.title] || one.id));
  if (lines.length) for (const to of env('REMIND_TO').split(',').filter(Boolean)) await mail(env, fetcher, to.trim(), APP.name + ': ' + lines.length + ' due', lines.sort().join('\n'));
  return t.json({ due: lines.length });
}`,
  // Reads public company pages. Only public host names, checked again after every redirect.
  lookup: String.raw`
const publicHost = async (host) => {
  if (!/^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i.test(host) || /(^|\.)(localhost|local|internal|lan|home|arpa)$/i.test(host)) return false;
  if (typeof Deno === 'undefined' || !Deno.resolveDns) return true;
  const found = [...await Deno.resolveDns(host, 'A').catch(() => []), ...await Deno.resolveDns(host, 'AAAA').catch(() => [])];
  return found.length > 0 && !found.some((ip) => /^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1$|::$|fc|fd|fe80|::ffff:)/i.test(ip));
};
async function read(domain, fetcher) {
  let url = new URL('https://' + String(domain).replace(/^https?:\/\//, '').split('/')[0]);
  for (let hop = 0; hop < 4; hop += 1) {
    if (url.protocol !== 'https:' || url.port || !(await publicHost(url.hostname))) return { domain, error: 'Not a public site.' };
    const answer = await fetcher(url.href, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
    if (answer.status >= 300 && answer.status < 400) { url = new URL(answer.headers.get('location') || '', url); continue; }
    if (!answer.ok) return { domain, error: 'The site answered ' + answer.status + '.' };
    const html = (await answer.text()).slice(0, 300000);
    const meta = (name) => { const tag = (html.match(/<meta[^>]*>/gi) || []).find((one) => new RegExp('(name|property)=["\\\']' + name + '["\\\']', 'i').test(one)); return tag ? (tag.match(/content=["']([^"']*)/i) || [])[1] : undefined; };
    return { domain, name: meta('og:site_name') || ((html.match(/<title[^>]*>([^<]*)/i) || [])[1] || '').trim(), about: meta('description') || meta('og:description') || '', links: [...new Set(html.match(/https?:\/\/(?:www\.)?(?:linkedin\.com\/company|x\.com|twitter\.com|facebook\.com|instagram\.com|youtube\.com)\/[^"'\s<>?]+/gi) || [])].slice(0, 8) };
  }
  return { domain, error: 'Too many redirects.' };
}
async function handler(request, env, fetcher) {
  const t = tools(request, env, fetcher);
  if (request.method === 'OPTIONS') return new Response('ok', { headers: t.headers });
  if (!(await t.staff())) return t.json({ error: 'Only staff of this app may look companies up.' }, 403);
  const { domains } = await request.json().catch(() => ({}));
  if (!Array.isArray(domains) || !domains.length || domains.length > 25) return t.json({ error: 'Give 1 to 25 domains.' }, 400);
  return t.json(await Promise.all(domains.map((one) => read(one, fetcher).catch(() => ({ domain: one, error: 'It could not be read.' })))));
}`,
};

const ABOUT: Record<ServerName, { secrets: string[]; verifyJwt: boolean; how: string }> = {
  pay: { secrets: ['STRIPE_SECRET_KEY', 'APP_ORIGIN'], verifyJwt: false, how: 'Sends the buyer to Stripe Checkout.' },
  'pay-webhook': { secrets: ['STRIPE_WEBHOOK_SECRET'], verifyJwt: false, how: 'In Stripe, add this address for checkout.session.completed; it marks the record paid.' },
  send: { secrets: ['RESEND_API_KEY', 'MAIL_FROM', 'SLACK_WEBHOOK_URL', 'TELEGRAM_BOT_TOKEN', 'WHATSAPP_PHONE_ID', 'WHATSAPP_TOKEN', 'TWILIO_SID', 'TWILIO_TOKEN', 'TWILIO_FROM', 'TWILIO_AGENT'], verifyJwt: true, how: 'Sends email, Slack, Telegram, WhatsApp or SMS to up to 100 receivers, or starts a phone call, for staff. Set only the secrets of the channels used.' },
  inbound: { secrets: ['INBOUND_SECRET', 'VERIFY_TOKEN', 'META_APP_SECRET', 'META_PAGE_TOKEN', 'TELEGRAM_SECRET'], verifyJwt: false, how: 'Point a mail provider’s inbound webhook (?key=…), Telegram (?from=telegram), WhatsApp (?from=whatsapp) or Instagram or Messenger (?from=instagram, ?from=messenger) or Facebook lead forms (?from=facebook) here.' },
  notify: { secrets: ['DB_WEBHOOK_SECRET', 'HOOK_URL', 'HOOK_SECRET', 'SLACK_WEBHOOK_URL', 'GITHUB_TOKEN', 'GITHUB_REPO', 'GITHUB_KIND'], verifyJwt: false, how: 'Add a Database Webhook on app_records with the header x-db-secret; changes go on signed, to Slack and to GitHub issues.' },
  api: { secrets: [], verifyJwt: false, how: 'Other programs read and add records with a key. Make one with the SQL below.' },
  calendar: { secrets: ['CALENDAR_KEY'], verifyJwt: false, how: 'Subscribe to …/calendar?key=… in Google Calendar, Outlook or a phone.' },
  remind: { secrets: ['DB_WEBHOOK_SECRET', 'RESEND_API_KEY', 'MAIL_FROM', 'REMIND_TO'], verifyJwt: false, how: 'Call once a day from Supabase Cron with the header x-db-secret; it mails what is due.' },
  lookup: { secrets: [], verifyJwt: true, how: 'Reads name, description and social links of up to 25 company sites for staff.' },
};

const slugOf = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'app';

/** What the functions need to know of the app, worked out from its definition. */
export function serverConfig(spec: AppSpec) {
  const app = readApp(spec), money = app.currency;
  const staff = Object.entries(app.roles).filter(([, role]) => !role.public && !role.signup).map(([name]) => name);
  const shop = app.store, payKind = app.kinds.find((kind) => kind.id === shop?.orders) ?? app.kinds.find((kind) => kind.fields.some((field) => field.type === 'lines' && field.columns.some((column) => column.type === 'money')) && kind.stage?.steps.includes('Paid'));
  let pay: Record<string, unknown> | undefined;
  if (payKind?.stage) {
    const lines = payKind.fields.find((field) => field.type === 'lines')!;
    const product = shop && lines.columns.find((column) => column.type === 'link' && column.to === shop.products), variant = shop?.variants && lines.columns.find((column) => column.type === 'link' && column.to === shop.variants!.kind);
    const price = shop && (shop.price ?? app.kinds.find((kind) => kind.id === shop.products)!.fields.find((field) => field.type === 'money')!.id);
    pay = { kind: payKind.id, stage: payKind.stage.field, paid: 'Paid', lines: lines.id, qty: lines.columns.find((column) => column.type === 'number')?.id, price: lines.columns.find((column) => column.type === 'money')?.id,
      ...(product ? { catalogue: { kind: shop!.products, link: product.id, price, ...(variant ? { variant: { kind: shop!.variants!.kind, link: variant.id, price: shop!.variants!.price } } : {}) } } : {}),
      ...(shop?.coupons ? { coupons: shop.coupons } : {}), ...(payKind.fields.some((field) => field.id === 'taxRate') ? { tax: 'taxRate' } : {}) };
  }
  const booking = app.booking, bookings = app.kinds.find((kind) => kind.id === booking?.bookings), services = app.kinds.find((kind) => kind.id === booking?.services);
  const link = bookings?.fields.find((field) => field.type === 'link' && field.to === booking?.services), fee = services?.fields.find((field) => field.type === 'money');
  if (!pay && bookings && link && fee) pay = { kind: bookings.id, stage: 'paid', paid: 'Yes', first: 'No', lines: '', service: { kind: services!.id, link: link.id, price: fee.id } };
  const inbox = app.kinds.find((kind) => ['tickets', 'inbox', 'leads', 'requests', 'messages'].includes(kind.id));
  return {
    name: app.name, slug: slugOf(app.name), currency: money, staff, kinds: app.kinds.map((kind) => kind.id), pay,
    inbox: inbox ? { kind: inbox.id, first: inbox.stage?.steps[0] ?? '' } : undefined,
    dated: app.kinds.filter((kind) => kind.date).map((kind) => ({ kind: kind.id, date: kind.date, title: kind.title })),
    due: app.kinds.filter((kind) => kind.due).map((kind) => ({ kind: kind.id, field: kind.due, title: kind.title, stage: kind.stage?.field ?? '', done: kind.done })),
  };
}

/** The functions this app can use, ready to save under supabase/functions/ and deploy. */
export function serverFiles(spec: AppSpec, only?: readonly ServerName[]): ServerFile[] {
  const config = serverConfig(spec);
  const fits: Partial<Record<ServerName, boolean>> = { pay: !!config.pay, 'pay-webhook': !!config.pay, inbound: !!config.inbox, calendar: config.dated.length > 0, remind: config.due.length > 0 };
  return (Object.keys(BODIES) as ServerName[]).filter((name) => fits[name] !== false && (!only || only.includes(name))).map((name) => ({
    name, path: `supabase/functions/${name}/index.ts`, ...ABOUT[name],
    code: `// ${config.name}: ${ABOUT[name].how}\n// Deploy: supabase functions deploy ${name}${ABOUT[name].verifyJwt ? '' : ' --no-verify-jwt'}\n// @ts-nocheck\nconst APP = ${JSON.stringify(config)};\n${COMMON}${BODIES[name]}\nDeno.serve((request) => handler(request, (key) => Deno.env.get(key) ?? '', fetch).catch(() => new Response('{"error":"It failed."}', { status: 500 })));\n`,
  }));
}

/** Run once beside the app's SQL: the table of API keys, and a guard so a visitor cannot send in an order already paid. */
export function serverSql(spec: AppSpec): string {
  const config = serverConfig(spec), quote = (text: string) => `'${text.replace(/'/g, "''")}'`;
  const pay = config.pay as { kind: string; stage: string; paid: string } | undefined;
  const first = pay && ((pay as { first?: string }).first ?? readApp(spec).kinds.find((kind) => kind.id === pay.kind)!.stage!.steps[0]!);
  return `create table if not exists public.app_keys (app text not null, hash text primary key, kinds text[] not null default '{}', can_write boolean not null default false);
alter table public.app_keys enable row level security;
-- A key is shown once; only its hash is kept. Change the text, then run:
-- insert into public.app_keys (app, hash, kinds, can_write) values (${quote(config.slug)}, encode(sha256(convert_to('a-long-random-key-of-your-own', 'utf8')), 'hex'), array['*'], false);
${pay ? `-- Whoever is not staff sends a new ${pay.kind} in as "${first}", never as already paid.
create or replace function public.app_unpaid() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.app = ${quote(config.slug)} and new.kind = ${quote(pay.kind)} and (select auth.role()) <> 'service_role' and not exists (select 1 from public.app_members m where m.app = new.app and m.user_id = (select auth.uid()) and m.role = any (array[${config.staff.map(quote).join(', ')}])) then
    new.data = jsonb_set(new.data - 'paymentRef', array[${quote(pay.stage)}], to_jsonb(${quote(first!)}::text));
  end if;
  return new;
end $$;
drop trigger if exists app_unpaid on public.app_records;
create trigger app_unpaid before insert on public.app_records for each row execute function public.app_unpaid();
` : ''}`;
}
