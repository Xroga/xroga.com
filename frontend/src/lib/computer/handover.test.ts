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
    taskKey: async () => 'xrt_TASK', job: { request: 'tidy', api: 'https://api.example', origin: 'https://xroga.com', port: 47820 } });
  return { hand, sent, page, close: () => page.dispatchEvent(new Event('pagehide')), ops: () => sent.map(s => s.body.op) };
};
const settle = () => new Promise(done => setTimeout(done, 5));

test('closing the page asks the computer to go on from the last copy it was given', async () => {
  const { hand, sent, close, ops } = setup();
  await hand.keep([], { request: 'tidy', parts: true });
  await hand.keep([{ tool: 'list', args: {}, result: 'a' }], { request: 'tidy', parts: true });
  close();
  assert.deepEqual(ops(), ['prepare', 'key', 'put', 'put', 'start']);
  assert.equal(sent[1]!.body.token, 'xrt_TASK');
  const job = JSON.parse(sent[3]!.body.job!);
  assert.equal(job.turns.length, 1);
  assert.equal(job.body.parts, true);
  assert.ok(!sent[3]!.body.job!.includes('xrt_TASK'), 'the copy holds no key');
  assert.equal(sent[4]!.body.token, undefined, 'closing sends no key: the computer has it');
  assert.equal(sent[4]!.keepalive, true);
  assert.equal(sent[4]!.auth, 'Bearer PAIR');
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
  assert.deepEqual(ops(), ['prepare', 'key', 'put', 'take']);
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
  assert.deepEqual(ops(), ['prepare', 'key', 'put', 'start']);
  page.dispatchEvent(new Event('pageshow'));
  await settle();
  assert.equal(ops().at(-1), 'take');
});

test('a computer that already has its key is not given another', async () => {
  const { hand, ops } = setup({ prepare: { ready: true, key: true } });
  await hand.keep([], {});
  assert.deepEqual(ops(), ['prepare', 'put']);
});

test('once the computer has taken the task over, this page leaves it there', async () => {
  const { hand, ops } = setup({ prepare: { ready: true, key: true }, alive: { taken: true } });
  await hand.keep([], {});
  assert.equal(await hand.alive(), true);
  await hand.end();
  assert.deepEqual(ops(), ['prepare', 'put', 'alive']);
});
