import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handover } from './handover';

const setup = (answers: Record<string, unknown> = { prepare: { ready: true } }) => {
  const sent: Array<{ body: Record<string, string>; keepalive?: boolean; auth: string }> = [];
  const page = new EventTarget();
  const fetcher = async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init!.body));
    sent.push({ body, keepalive: init!.keepalive, auth: (init!.headers as Record<string, string>).authorization! });
    return new Response(JSON.stringify({ ok: true, result: answers[body.op] ?? {} }));
  };
  const hand = handover({ url: 'http://127.0.0.1:47820', key: () => 'PAIR', runId: 'run-12345678', page, fetch: fetcher,
    token: async () => 'SIGN-IN', job: { request: 'tidy', api: 'https://api.example', origin: 'https://xroga.com', port: 47820 } });
  return { hand, sent, page, close: () => page.dispatchEvent(new Event('pagehide')), ops: () => sent.map(s => s.body.op) };
};
const settle = () => new Promise(done => setTimeout(done, 5));

test('closing the page asks the computer to go on from the last copy it was given', async () => {
  const { hand, sent, close, ops } = setup();
  await hand.keep([], { request: 'tidy', parts: true });
  await hand.keep([{ tool: 'list', args: {}, result: 'a' }], { request: 'tidy', parts: true });
  close();
  assert.deepEqual(ops(), ['prepare', 'put', 'put', 'start']);
  const job = JSON.parse(sent[2]!.body.job);
  assert.equal(job.turns.length, 1);
  assert.equal(job.body.parts, true);
  assert.ok(!sent[2]!.body.job.includes('SIGN-IN'), 'the copy holds no sign-in');
  assert.equal(sent[3]!.body.token, 'SIGN-IN');
  assert.equal(sent[3]!.keepalive, true);
  assert.equal(sent[3]!.auth, 'Bearer PAIR');
});

test('a computer that cannot host tasks is left as it was', async () => {
  const { hand, close, ops } = setup({ prepare: { ready: false } });
  await hand.keep([], {});
  close();
  assert.deepEqual(ops(), ['prepare']);
});

test('a task that ended here is not started again when the page closes', async () => {
  const { hand, close, ops } = setup();
  await hand.keep([], {});
  await hand.end();
  close();
  await settle();
  assert.deepEqual(ops(), ['prepare', 'put', 'take']);
});

test('coming back takes the task and what was done meanwhile', async () => {
  const { hand } = setup({ take: { job: JSON.stringify({ state: 'done', answer: 'Tidied.', turns: [{ tool: 'list', args: {}, result: 'a' }] }) } });
  const back = await hand.take();
  assert.equal(back!.state, 'done');
  assert.equal(back!.answer, 'Tidied.');
});

test('a page that is closing does not take the task back while it falls apart, but a restored page does', async () => {
  const { hand, ops, close, page } = setup();
  await hand.keep([], {});
  close();
  await hand.end();
  assert.deepEqual(ops(), ['prepare', 'put', 'start']);
  page.dispatchEvent(new Event('pageshow'));
  await settle();
  assert.equal(ops().at(-1), 'take');
});
