/**
 * Live check of the Browser Operator model on the real Zurelay route. Skipped unless ZURELAY_API_KEY is set (it spends a few thousandths of a cent).
 *   ZURELAY_API_KEY=... npx tsx --test src/ai/zurelay1214.live.test.ts
 * It records request ids and the answering model, never the key or page contents.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { deflateSync } from 'node:zlib';

const key = process.env.ZURELAY_API_KEY;
const MODEL = 'deepseek-v4.1-flash-1214';
const run = key ? test : test.skip;
const evidence: Array<Record<string, unknown>> = [];

async function call(body: Record<string, unknown>) {
  const res = await fetch('https://api.zurelay.com/v1/chat/completions', {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: MODEL, stream: false, ...body }),
  });
  const json = await res.json() as any;
  evidence.push({ status: res.status, requestId: res.headers.get('x-request-id'), answered: res.headers.get('x-zurelay-model'), body: json.model, usage: json.usage });
  assert.equal(res.status, 200, JSON.stringify(json).slice(0, 300));
  assert.equal(res.headers.get('x-zurelay-model'), MODEL, 'Zurelay answered with a different model');
  assert.equal(json.model, MODEL);
  return json;
}
const tools = [
  { type: 'function', function: { name: 'read_title', description: 'Read the title of a page by tab number.', parameters: { type: 'object', properties: { tab: { type: 'number' } }, required: ['tab'] } } },
  { type: 'function', function: { name: 'click', description: 'Click the element with this ref. Needs a ref from find.', parameters: { type: 'object', properties: { ref: { type: 'string' } }, required: ['ref'] } } },
  { type: 'function', function: { name: 'find', description: 'Find an element by its label and return its ref.', parameters: { type: 'object', properties: { label: { type: 'string' } }, required: ['label'] } } },
];
function png(w: number, h: number, rgb: [number, number, number]): string {
  const crc = (buf: Buffer) => { let c, t = [] as number[]; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = 0xffffffff; for (const b of buf) r = t[(r ^ b) & 255]! ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(body)); return Buffer.concat([len, body, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => rgb).flat())]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64');
}

run('the exact model id answers, with a single tool call', async () => {
  const r = await call({ messages: [{ role: 'user', content: 'Read the title of tab 3.' }], tools, reasoning_effort: 'none', max_tokens: 2000 });
  const calls = r.choices[0].message.tool_calls;
  assert.equal(calls.length, 1);
  assert.equal(calls[0].function.name, 'read_title');
});

run('independent calls come back together, each with its own id, and results match by id', async () => {
  const messages: any[] = [{ role: 'user', content: 'Read the titles of tab 1, tab 2 and tab 3 (use the tool once per tab, all at once).' }];
  const r = await call({ messages, tools, reasoning_effort: 'none', max_tokens: 2000 });
  const calls = r.choices[0].message.tool_calls as any[];
  assert.ok(calls.length >= 3, `expected 3 parallel calls, got ${calls.length}`);
  assert.equal(new Set(calls.map(c => c.id)).size, calls.length, 'ids must be distinct');
  messages.push(r.choices[0].message, ...calls.map(c => ({ role: 'tool', tool_call_id: c.id, content: `Title of tab ${JSON.parse(c.function.arguments).tab}: Page-${JSON.parse(c.function.arguments).tab}` })));
  const done = await call({ messages, tools, reasoning_effort: 'none', max_tokens: 2000 });
  const text = String(done.choices[0].message.content);
  assert.match(text, /Page-1/); assert.match(text, /Page-2/); assert.match(text, /Page-3/);
});

run('dependent calls are ordered (find, then click with the ref), and a failed tool is recovered from on the same model', async () => {
  const messages: any[] = [{ role: 'user', content: 'Click the button labelled Save. Use find first, then click with the ref it returns.' }];
  const first = await call({ messages, tools, reasoning_effort: 'high', max_tokens: 8000 });
  const c1 = first.choices[0].message.tool_calls as any[];
  assert.equal(c1.length, 1); assert.equal(c1[0].function.name, 'find');
  messages.push(first.choices[0].message, { role: 'tool', tool_call_id: c1[0].id, content: 'ref=e7' });
  const second = await call({ messages, tools, reasoning_effort: 'high', max_tokens: 8000 });
  const c2 = second.choices[0].message.tool_calls as any[];
  assert.equal(c2[0].function.name, 'click'); assert.equal(JSON.parse(c2[0].function.arguments).ref, 'e7');
  messages.push(second.choices[0].message, { role: 'tool', tool_call_id: c2[0].id, content: 'ERROR: ref e7 is stale, the page changed. Find the element again.' });
  const third = await call({ messages, tools, reasoning_effort: 'none', max_tokens: 4000 });
  assert.equal(third.choices[0].message.tool_calls?.[0]?.function.name, 'find', 'after a failed tool the model asks again');
});

run('a page picture goes in and the model reads it (image input)', async () => {
  const url = `data:image/png;base64,${png(64, 64, [255, 0, 0])}`;
  const r = await call({ messages: [{ role: 'user', content: [{ type: 'text', text: 'This is a screenshot. What is the single dominant colour? One word.' }, { type: 'image_url', image_url: { url } }] }], reasoning_effort: 'none', max_tokens: 200 });
  assert.match(String(r.choices[0].message.content).toLowerCase(), /red/);
});

run('output room: 128,000 tokens is accepted at high, and a short plain answer is not cut at 2,048', async () => {
  const r = await call({ messages: [{ role: 'user', content: 'Write the numbers 1 to 3000 separated by spaces and nothing else.' }], reasoning_effort: 'none', max_tokens: 32_000 });
  assert.ok(r.usage.completion_tokens > 2_048, `delivered ${r.usage.completion_tokens}`);
  assert.equal(r.choices[0].finish_reason, 'stop');
  await call({ messages: [{ role: 'user', content: 'Say OK.' }], reasoning_effort: 'high', max_tokens: 128_000 });
});

test('write evidence', { skip: !key }, () => {
  console.log('[evidence]', JSON.stringify(evidence.map(e => ({ ...e, usage: undefined, tokens: (e.usage as any)?.completion_tokens }))));
});
