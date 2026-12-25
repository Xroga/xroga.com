/** Fifty requests nobody planned for, against every fixed rule on the server's side. The model's own choice is given; only rules that could overturn it are tested. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { aboutPendingAction, connectionStatusTarget, explicitConfirmationIntent } from '../../routes/phase1BusinessPreflight.js';
import { requestedNativeDocumentFormat } from '../nativeDocumentDownload.js';
import { boundedSemanticHistory } from './semanticHistory.js';
import { goalContractSchema } from './goalContract.js';
import { dispatchForGoal, enforceExplicitExecutionControls, enforceExplicitPublicResearchControls, enforceInlineAnswerIntent, planProtocolSocialTurn } from './semanticRequestPlanner.js';

const { requests } = JSON.parse(readFileSync(new URL('../../../../scripts/xroga/unplanned-requests.json', import.meta.url), 'utf8')) as { requests: Array<{ who: string; say: string; want: string; intent?: 'MODIFY'; has?: string[] }> };
const needs: Record<string, string[]> = { a: ['conversation.respond'], f: ['conversation.respond', 'attachment.analyze'], s: ['conversation.respond', 'research.public-web'], b: ['software.implement', 'validation.run'], x: ['business.read'], d: ['computer.use'] };

test('no fixed rule overturns a sensible choice', async () => {
  process.env.DEEPSEEK_WEBSEARCH_FETCH_API ||= 'test-key';
  assert.ok(requests.length >= 40);
  const wrong: string[] = [];
  for (const { say, want, intent, has = [] } of requests) {
    if (want === 'd') continue;
    const files = has.filter((one) => ['picture', 'pdf', 'text', 'table', 'video', 'zip'].includes(one)).map((name) => ({ name, mimeType: '' }));
    const capabilities = [...needs[want]!, ...(files.length && want === 'a' ? ['attachment.analyze'] : [])];
    const goal = enforceInlineAnswerIntent(goalContractSchema.parse({ version: '1.0', goal: say, desiredOutcome: say, semanticIntent: intent ?? (want === 'b' ? 'MODIFY' : 'ANSWER'), requiredCapabilities: capabilities, requiredAuthorities: [], confidence: 0.9, previewRequirement: want === 'b' ? 'REQUIRED' : 'NONE', ...(want === 's' ? { publicWebQuery: 'a public subject' } : {}) }), { message: say, attachments: files as never });
    const planned = { goalContract: goal, dispatch: dispatchForGoal(goal, goal.requiredCapabilities), capabilityIds: goal.requiredCapabilities, rationale: '', blockers: [], usage: {} as never };
    const final = enforceExplicitExecutionControls(enforceExplicitPublicResearchControls(planned, say), say);
    if (final.dispatch !== (want === 'b' ? 'build' : 'chat')) wrong.push(`${say} -> ${final.dispatch} ${final.blockers.join(' ')}`);
    if (connectionStatusTarget(say)) wrong.push(`${say} -> taken for a question about connections`);
    if (explicitConfirmationIntent(say) && aboutPendingAction(say, [])) wrong.push(`${say} -> taken for a confirmation`);
    if (requestedNativeDocumentFormat(say)) wrong.push(`${say} -> a document nobody asked for`);
    if (!has.includes('question') && await planProtocolSocialTurn({ userId: 'u', message: say }).catch(() => null)) wrong.push(`${say} -> answered as small talk`);
  }
  assert.deepEqual(wrong, []);
});

test('going on with a conversation is not a confirmation of an app action', async () => {
  const talk = [{ role: 'assistant', content: 'I can rewrite it in a warmer tone. Shall I?' }];
  for (const say of ['Go ahead', 'Do it in blue', 'Stop using emojis', 'Proceed with the second plan', 'Cancel the last change']) assert.equal(aboutPendingAction(say, talk), false, say);
  for (const say of ['Stop smoking plan for my father', 'Cancel culture essay, 300 words']) assert.equal(aboutPendingAction(say, []), false, say);
  assert.equal(aboutPendingAction('Go ahead', [...talk, { role: 'assistant', content: '[Review action](/dashboard/actions/confirm/9d2d8830-8daa-4d5e-9b52-6ba547a118b8)' }]), true);
  assert.equal(aboutPendingAction('Confirm it', undefined), true);
  assert.equal(await planProtocolSocialTurn({ userId: 'u', message: 'ok', history: boundedSemanticHistory(talk) }), null);
  const long = boundedSemanticHistory([{ role: 'assistant', content: 'Here is the plan. '.repeat(2_000) + 'Shall I start with the second part?' }]);
  assert.match(long[0]!, /second part\?$/);
  assert.equal(await planProtocolSocialTurn({ userId: 'u', message: 'ok', history: long }), null);
});
