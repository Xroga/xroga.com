import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runAppTool, type Apps } from './appWorker';

const planned = (capabilities: string[], blockers: string[] = []) => ({ goalContract: { requiredCapabilities: capabilities, blockers }, blockers });
const apps = (reply: Record<string, unknown> | Error, plan = planned(['business.read'])) => {
  const calls: unknown[] = [];
  const fake: Apps = {
    plan: async (message, history) => { calls.push(['plan', message, history]); return plan as never; },
    chat: async body => { calls.push(['chat', body]); if (reply instanceof Error) throw reply; return reply as never; },
  };
  return { fake, calls };
};
const signal = () => new AbortController().signal;

test('the app part of a job goes through the same planned, approved path as chat, and its answer comes back to the lead', async () => {
  const { fake, calls } = apps({ response: 'The latest invoice is INV-9 for 420.', intent: 'business_read_completed' });
  const history = [{ role: 'user' as const, content: 'hi' }];
  const answer = await runAppTool({ task: 'Find my latest invoice email' }, { history }, signal(), fake);
  assert.deepEqual(answer, { ok: true, result: 'The latest invoice is INV-9 for 420.' });
  assert.deepEqual(calls[0], ['plan', 'Find my latest invoice email', history]);
  assert.equal((calls[1] as [string, { message: string; goalContract: unknown }])[1].message, 'Find my latest invoice email');
});

test('an approval or connection is shown to the person and never reported to the lead as done', async () => {
  for (const [reply, asks] of [
    [{ response: 'Nothing has been changed yet. [Review action](/xroga/tool-ui?payload=a)', intent: 'business_action_confirmation_required', businessActionConfirmationRequired: true }, /approve this exact action/],
    [{ response: 'Connect Gmail. [Open Xroga Connect](/xroga/tool-ui?payload=b)', intent: 'business_connection_required', connectRequired: true }, /connect the app/],
    [{ response: 'Choose an app. [Open Xroga Connect](/xroga/tool-ui?payload=c)', intent: 'business_provider_choice' }, /choose which app/],
  ] as const) {
    const { fake } = apps(reply, planned(['business.action']));
    const cards: string[] = [];
    const answer = await runAppTool({ task: 'Send it' }, { onCard: card => cards.push(card) }, signal(), fake);
    assert.deepEqual(cards, [reply.response]);
    assert.equal(answer.ok, true);
    const result = answer.result as { done: boolean; waiting: string };
    assert.equal(result.done, false);
    assert.match(result.waiting, asks);
    assert.match(result.waiting, /card/);
    assert.doesNotMatch(JSON.stringify(result), /payload=/, 'the approval link is for the person, not the model');
  }
});

test('a request the planner does not see as app work, a blocker, a failure and an empty task are errors', async () => {
  const other = apps({ response: 'x' }, planned(['conversation.respond']));
  assert.equal((await runAppTool({ task: 'x' }, {}, signal(), other.fake)).ok, false);
  assert.equal(other.calls.length, 1, 'nothing is sent on');
  const blocked = await runAppTool({ task: 'x' }, {}, signal(), apps({ response: 'x' }, planned(['business.action'], ['Which account?'])).fake);
  assert.match(blocked.error!, /Which account/);
  assert.match((await runAppTool({ task: 'x' }, {}, signal(), apps(new Error('Gmail is down')).fake)).error!, /Gmail is down/);
  assert.equal((await runAppTool({ task: '  ' }, {}, signal(), other.fake)).ok, false);
});

test('Stop is not turned into an error the lead would work around', async () => {
  const controller = new AbortController();
  const { fake } = apps({ response: 'x' });
  controller.abort();
  await assert.rejects(runAppTool({ task: 'x' }, {}, controller.signal, fake));
});

test('an attached file goes with an action that may use it, and never with a read', async () => {
  const attached = { files: [{ url: 'data:text/plain;base64,aGk=', name: 'a.txt' }] };
  for (const [needs, sent] of [[['business.action'], attached.files], [['business.read'], undefined], [['business.read', 'business.action'], undefined]] as const) {
    const { fake, calls } = apps({ response: 'ok' }, planned([...needs]));
    await runAppTool({ task: 'Email this file to me' }, { attached }, signal(), fake);
    assert.deepEqual((calls[1] as [string, { attachments?: unknown }])[1].attachments, sent);
  }
});
