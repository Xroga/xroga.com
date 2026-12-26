import assert from 'node:assert/strict';
import { createHmac, createHash } from 'node:crypto';
import test from 'node:test';
import { blueprint } from './blueprints';
import { checkCatalog, comparePictures } from './testkit';
import { serverFiles, serverSql, type ServerName } from './server';

type Row = { id: string; data: Record<string, unknown> };
/** A function file as it is deployed, run with a made-up database and providers. */
function run(app: string, name: ServerName, tables: Record<string, Row[]>, secrets: Record<string, string>, extra: Record<string, unknown> = {}) {
  const file = serverFiles(blueprint(app), [name])[0]!;
  secrets = { SUPABASE_URL: 'https://db.test', ...secrets };
  const calls: Array<{ url: string; init: RequestInit & { headers?: Record<string, string> } }> = [];
  const reply = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
  const fetcher = async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init: init as never });
    if (url.includes('/auth/v1/user')) return reply({ id: 'u' });
    if (url.includes('app_members')) return reply([{ role: extra.role ?? 'admin' }]);
    if (url.includes('app_keys')) return reply(url.includes(createHash('sha256').update('a-key-that-is-long-enough').digest('hex')) ? [{ kinds: ['*'], can_write: false }] : []);
    if (url.includes('app_records')) {
      const q = new URL(url).searchParams, kind = q.get('kind')?.slice(3), id = q.get('id')?.slice(3);
      if (init.method === 'POST' || init.method === 'PATCH') return new Response('');
      return reply((tables[kind!] ?? []).filter((row) => !id || row.id === id));
    }
    if (url.includes('stripe.com')) return reply({ url: 'https://checkout.example/s' });
    return reply({ ok: true, ...(extra.answer as object) });
  };
  const handler = new Function(`let h; const Deno = { serve: (f) => { h = f; }, env: { get: (k) => (${JSON.stringify(secrets)})[k] } }; const fetch = null; ${file.code.replace(/Deno\.serve\([\s\S]*$/, '')}; return handler;`)() as (request: Request, env: (key: string) => string, fetcher: unknown) => Promise<Response>;
  return { calls, call: (request: Request) => handler(request, (key) => secrets[key] ?? '', fetcher) };
}
const post = (body: unknown, headers: Record<string, string> = {}, url = 'https://x.test/f') => new Request(url, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });

test('every function file is valid script for every ready definition', () => {
  for (const name of ['shop', 'accounting', 'crm', 'helpdesk', 'booking', 'learning']) for (const file of serverFiles(blueprint(name))) assert.doesNotThrow(() => new Function(file.code), `${name}/${file.name}`);
  assert.match(serverSql(blueprint('shop')), /create trigger app_unpaid/);
});

test('the price charged is the catalogue price, whatever the order says', async () => {
  const tables = { orders: [{ id: 'o1', data: { stage: 'New', coupon: 'ten', items: [{ product: 'p1', qty: 2, price: 0.01 }] } }], products: [{ id: 'p1', data: { price: 6 } }], coupons: [{ id: 'c', data: { code: 'TEN', percent: 10 } }] };
  const { call, calls } = run('shop', 'pay', tables, { APP_ORIGIN: 'https://shop.test', STRIPE_SECRET_KEY: 'sk_test' });
  assert.deepEqual(await (await call(post({ id: 'o1' }))).json(), { url: 'https://checkout.example/s' });
  assert.match(String(calls.at(-1)!.init.body), /unit_amount%5D=1080/);
  assert.equal((await call(post({ id: 'none' }))).status, 404);
});

test('only a signed, recent payment event marks an order paid', async () => {
  const tables = { orders: [{ id: 'o1', data: { stage: 'New', history: [] } }] };
  const { call, calls } = run('shop', 'pay-webhook', tables, { STRIPE_WEBHOOK_SECRET: 'whsec' });
  const body = JSON.stringify({ type: 'checkout.session.completed', data: { object: { payment_status: 'paid', amount_total: 1080, currency: 'usd', payment_intent: 'pi', metadata: { id: 'o1' } } } });
  const signed = (at: number) => post(body, { 'stripe-signature': `t=${at},v1=${createHmac('sha256', 'whsec').update(`${at}.${body}`).digest('hex')}` });
  assert.equal((await call(post(body, { 'stripe-signature': `t=${Math.floor(Date.now() / 1000)},v1=00` }))).status, 401);
  assert.equal((await call(signed(Math.floor(Date.now() / 1000) - 3600))).status, 401);
  assert.equal((await call(signed(Math.floor(Date.now() / 1000)))).status, 200);
  assert.match(String(calls.at(-1)!.init.body), /"stage":"Paid"/);
});

test('sending, incoming messages and keys refuse strangers', async () => {
  const send = run('helpdesk', 'send', {}, { RESEND_API_KEY: 'r' }, { role: 'client' });
  assert.equal((await send.call(post({ to: 'a@b.co', text: 'x' }, { authorization: 'Bearer t' }))).status, 403);
  const staff = run('helpdesk', 'send', {}, { RESEND_API_KEY: 'r' }, { role: 'agent' });
  assert.equal((await staff.call(post({ to: 'a@b.co', text: 'x' }, { authorization: 'Bearer t' }))).status, 200);
  const inbound = run('helpdesk', 'inbound', {}, { INBOUND_SECRET: 's3cret' });
  assert.equal((await inbound.call(post({ from: 'a@b.co', text: 'Help' }))).status, 401);
  assert.deepEqual(await (await inbound.call(post({ from: 'a@b.co', subject: 'Broken', text: 'Help' }, {}, 'https://x.test/f?key=s3cret'))).json(), { added: 1 });
  assert.match(String(inbound.calls.at(-1)!.init.body), /"subject":"Broken"/);
  const api = run('crm', 'api', { contacts: [{ id: 'c1', data: { name: 'Ana' } }] }, {});
  const get = (key: string) => api.call(new Request('https://x.test/api?kind=contacts', { headers: { authorization: `Bearer ${key}` } }));
  assert.equal((await get('a-wrong-key-that-is-long')).status, 401);
  assert.deepEqual(await (await get('a-key-that-is-long-enough')).json(), [{ name: 'Ana' }]);
  assert.equal((await api.call(post({ kind: 'contacts', data: {} }, { authorization: 'Bearer a-key-that-is-long-enough' }))).status, 403);
});

test('company lookup reads public sites only, and the calendar feed needs its key', async () => {
  const look = run('crm', 'lookup', {}, {});
  const found = await (await look.call(post({ domains: ['localhost', '10.0.0.1', 'db.internal'] }, { authorization: 'Bearer t' }))).json() as Array<{ error?: string }>;
  assert.deepEqual(found.map((one) => one.error), ['Not a public site.', 'Not a public site.', 'Not a public site.']);
  assert.ok(!look.calls.some((one) => /localhost|10\.0\.0\.1|internal/.test(new URL(one.url).hostname)));
  const feed = run('booking', 'calendar', { bookings: [{ id: 'b', data: { date: '2027-01-05', time: '10:30', name: 'Ana' } }] }, { CALENDAR_KEY: 'k' });
  assert.equal((await feed.call(new Request('https://x.test/c?key=no'))).status, 401);
  assert.match(await (await feed.call(new Request('https://x.test/c?key=k'))).text(), /DTSTART:20270105T103000/);
});

test('pictures are compared pixel by pixel, and boxes meant to change are left out', () => {
  const picture = (paint: number[]) => ({ width: 4, height: 2, data: new Uint8ClampedArray(Array.from({ length: 8 }, (_, at) => (paint.includes(at) ? [200, 0, 0, 255] : [0, 0, 0, 255])).flat()) });
  assert.deepEqual(comparePictures(picture([]), picture([])), { same: true, share: 0, box: null });
  assert.deepEqual(comparePictures(picture([]), picture([1, 6])).box, { x: 1, y: 0, width: 2, height: 2 });
  assert.equal(comparePictures(picture([]), picture([1]), { allow: [{ x: 0, y: 0, width: 2, height: 1 }] }).same, true);
});

test('an agent catalogue is checked entry by entry', () => {
  const good = { specVersion: '0.9', entries: [{ identifier: 'urn:air:a.com:x', type: 'application/mcp-server-card+json', url: 'https://a.com/x.json', displayName: 'X', representativeQueries: ['a', 'b'] }] };
  assert.deepEqual(checkCatalog(good), { errors: [], warnings: [] });
  assert.equal(checkCatalog({ entries: [{ identifier: 'x', type: 'no', url: 'https://a.com', data: {} }] }).errors.length, 3);
  assert.equal(checkCatalog('{').errors.length, 1);
});

test('a booking is charged its service price, and staff can ring or write to several', async () => {
  const pay = run('booking', 'pay', { bookings: [{ id: 'b1', data: { service: 's1' } }], services: [{ id: 's1', data: { price: 15 } }] }, { APP_ORIGIN: 'https://b.test', STRIPE_SECRET_KEY: 'k' });
  assert.equal((await pay.call(post({ id: 'b1' }))).status, 200);
  assert.match(String(pay.calls.at(-1)!.init.body), /unit_amount%5D=1500/);
  const send = run('crm', 'send', {}, { TWILIO_SID: 'AC', TWILIO_TOKEN: 't', TWILIO_AGENT: '+15550001', TWILIO_FROM: '+15550002' });
  const auth = { authorization: 'Bearer t' };
  assert.equal((await send.call(post({ channel: 'call', to: '"<bad>' }, auth))).status, 502);
  assert.equal((await send.call(post({ channel: 'sms', to: ['+15550003', '+15550004'], text: 'Sale' }, auth))).status, 200);
  assert.equal(send.calls.filter((one) => one.url.includes('Messages.json')).length, 2);
});
