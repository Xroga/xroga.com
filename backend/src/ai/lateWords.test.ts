import assert from 'node:assert/strict';
import test from 'node:test';
import { orderedReply } from './openaiCompat.js';
import { verifyZurelayResponse } from './zurelayWire.js';

test('a short reply whose beginning came after "finished" is kept and read in the right order', async () => {
  const model = 'deepseek-v4.1-flash-1214';
  const frame = (value: object) => `data: ${JSON.stringify({ model, ...value })}\n\n`;
  const words = (content: string, finish: string | null = null) => frame({ choices: [{ index: 0, delta: { content }, finish_reason: finish }] });
  const body = [words(' S26 comparison]]'), words('', 'stop'), words('[[more:search, iPhone 17 vs Galaxy'),
    frame({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 9, total_tokens: 19 } }), 'data: [DONE]\n\n'].join('');
  const checked = await verifyZurelayResponse(new Response(body, { headers: { 'x-request-id': 'req_1', 'x-zurelay-model': model } }), model, true);
  const reply = orderedReply();
  for (const line of (await checked.text()).split('\n')) {
    if (!line.startsWith('data:') || line.includes('[DONE]')) continue;
    const choice = JSON.parse(line.slice(5)).choices?.[0];
    if (choice?.delta?.content) reply.add(choice.delta.content);
    if (choice?.finish_reason) reply.stop();
  }
  reply.end();
  assert.equal(reply.text(), '[[more:search, iPhone 17 vs Galaxy S26 comparison]]');
});
