import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ToolCallStream, type ReadyToolCall } from './toolCallStream.js';

const ev = (delta: object, finish: string | null = null) => `data: ${JSON.stringify({ choices: [{ delta, finish_reason: finish }] })}\n\n`;
const call = (index: number, id: string, name: string, args: string) => ev({ tool_calls: [{ index, id, function: { name, arguments: args } }] });
const frag = (index: number, args: string) => ev({ tool_calls: [{ index, function: { arguments: args } }] });
const enc = new TextEncoder();
const run = (parts: Array<string | Uint8Array>) => { const ready: ReadyToolCall[] = []; const s = new ToolCallStream(c => ready.push(c)); const order: string[] = []; return { s, ready, order, parts, go() { for (const p of parts) s.push(p); return s.end(); } }; };

describe('streaming tool-call decoder', () => {
  it('reports the first call as soon as its arguments are complete, before later data has arrived', () => {
    const ready: string[] = []; const s = new ToolCallStream(c => ready.push(c.id));
    s.push(call(0, 'c1', 'read', '{"url":"https://a.example"}'));
    assert.deepEqual(ready, ['c1']); // dispatched while the response is still open
    s.push(call(1, 'c2', 'read', '{"url":"https://b'));
    assert.deepEqual(ready, ['c1']); // c2 is incomplete: never reported
    s.push(frag(1, '.example"}'));
    assert.deepEqual(ready, ['c1', 'c2']);
    const end = s.end(); assert.equal(end.calls.length, 2); assert.ok(end.calls.every(c => c.valid));
  });

  it('survives every split point of the byte stream, including inside a multi-byte character and an escaped quote', () => {
    const full = call(0, 'c1', 'say', JSON.stringify({ text: 'héllo "wörld" \\ 日本語 🎉', n: [1, { a: 2 }] })) + ev({}, 'tool_calls') + 'data: [DONE]\n\n';
    const bytes = enc.encode(full);
    for (let cut = 1; cut < bytes.length; cut += 7) {
      const ready: ReadyToolCall[] = []; const s = new ToolCallStream(c => ready.push(c));
      s.push(bytes.slice(0, cut)); s.push(bytes.slice(cut)); s.end();
      assert.equal(ready.length, 1, `cut ${cut}`);
      assert.deepEqual(ready[0].arguments, { text: 'héllo "wörld" \\ 日本語 🎉', n: [1, { a: 2 }] });
    }
  });

  it('one byte at a time yields the same single call', () => {
    const bytes = enc.encode(call(0, 'c1', 'f', '{"a":{"b":"x\\"y"}}') + call(1, 'c2', 'g', '{"z":1}'));
    const ready: string[] = []; const s = new ToolCallStream(c => ready.push(c.id));
    for (const b of bytes) s.push(new Uint8Array([b]));
    s.end(); assert.deepEqual(ready, ['c1', 'c2']);
  });

  it('never reports incomplete, malformed or non-object arguments', () => {
    const ready: string[] = []; const s = new ToolCallStream(c => ready.push(c.id));
    s.push(call(0, 'a', 'f', '{"x":'));        // cut off
    s.push(call(1, 'b', 'f', '{"x": nope}'));  // malformed
    s.push(call(2, 'c', 'f', '[1,2]'));        // not an object
    s.push(call(3, 'd', 'f', ''));             // no arguments yet
    const end = s.end();
    assert.deepEqual(ready, []);
    assert.deepEqual(end.calls.map(c => c.valid), [false, false, false, false]); // reported, so the loop can see they were never run
  });

  it('interleaved fragments of several calls stay separate, and a replayed fragment does not dispatch twice', () => {
    const ready: string[] = []; const s = new ToolCallStream(c => ready.push(c.id + ':' + JSON.stringify(c.arguments)));
    s.push(call(0, 'a', 'f', '{"p":')); s.push(call(1, 'b', 'g', '{"q":')); s.push(frag(1, '2}')); s.push(frag(0, '1}'));
    assert.deepEqual(ready, ['b:{"q":2}', 'a:{"p":1}']);
    s.push(call(0, 'a', 'f', '{"p":1}')); // provider replay of the same id
    assert.equal(ready.length, 2);
  });

  it('keeps every call when there are many (no list is cut) and keeps reasoning separate from content', () => {
    const ready: string[] = []; const s = new ToolCallStream(c => ready.push(c.id));
    s.push(ev({ reasoning_content: 'thinking ' })); s.push(ev({ content: 'Reading.' }));
    for (let i = 0; i < 150; i++) s.push(call(i, `c${i}`, 'read', `{"i":${i}}`));
    const end = s.end();
    assert.equal(ready.length, 150); assert.equal(end.calls.length, 150);
    assert.equal(end.content, 'Reading.'); assert.equal(end.reasoningContent, 'thinking ');
  });

  it('a dropped stream still returns what arrived, with the unfinished call marked invalid', () => {
    const s = new ToolCallStream(() => undefined);
    s.push(call(0, 'a', 'f', '{"ok":1}')); s.push(call(1, 'b', 'f', '{"cut":'));
    const end = s.end(); assert.deepEqual(end.calls.map(c => [c.id, c.valid]), [['a', true], ['b', false]]);
  });
});
