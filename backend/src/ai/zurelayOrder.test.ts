import assert from 'node:assert/strict';
import test from 'node:test';
import { orderedReply } from './openaiCompat.js';
import { verifyZurelayResponse } from './zurelayWire.js';

// The two halves work only together: the wire check lets words after the stop mark through, and the reader puts them in front.
test('a reply whose end came first passes the check and reads in its right order', async () => {
  const model = 'deepseek-v4.1-flash-1214';
  const line = (body: object) => `data: ${JSON.stringify({ model, ...body })}\n\n`;
  const words = (content: string) => line({ choices: [{ index: 0, delta: { content } }] });
  const wire = words('"complete"}') + line({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }) + words('{"done":"Ready","status":')
    + line({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 9, total_tokens: 19 } }) + 'data: [DONE]\n\n';
  const passed = await (await verifyZurelayResponse(new Response(wire, { headers: { 'x-request-id': 'req_1', 'x-zurelay-model': model } }), model, true, true)).text();
  const reply = orderedReply();
  for (const row of passed.split('\n').filter(row => row.startsWith('data: {'))) {
    const choice = JSON.parse(row.slice(6)).choices[0];
    if (choice?.delta?.content) reply.add(choice.delta.content);
    if (choice?.finish_reason) reply.stop();
  }
  reply.end();
  assert.deepEqual(JSON.parse(reply.text()), { done: 'Ready', status: 'complete' });
});
