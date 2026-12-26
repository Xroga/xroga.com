import assert from 'node:assert/strict';
import { test } from 'node:test';
import { argumentGate, checkArguments, compactSchema } from './toolArguments.js';

const schema = {
  type: 'object', required: ['to', 'subject'], additionalProperties: false,
  properties: { to: { type: 'array', items: { type: 'string' } }, subject: { type: 'string' }, limit: { type: 'integer', maximum: 50 }, draft: { type: 'boolean' }, priority: { enum: ['High', 'Low'] }, when: { anyOf: [{ type: 'string' }, { type: 'null' }] } },
};

test('every problem is told at once, with the closest field name', () => {
  const { problems } = checkArguments(schema, { recipients: 'a@b.c', subjet: 'Hi', limit: 80, priority: 'Soon' });
  assert.ok(problems.some((line) => /subjet is not a field.*did you mean subject/.test(line)));
  assert.ok(problems.some((line) => /limit must be at most 50/.test(line)));
  assert.ok(problems.some((line) => /priority must be one of "High", "Low"/.test(line)));
  assert.ok(problems.some((line) => /^to is required and missing/.test(line)));
});

test('only the form of a value is put right; a name or a value is never made up', () => {
  const { arguments: args, problems } = checkArguments(schema, { to: 'a@b.c', subject: 42, limit: '10', draft: 'true', priority: 'high', when: null });
  assert.deepEqual(problems, []);
  assert.deepEqual(args, { to: ['a@b.c'], subject: '42', limit: 10, draft: true, priority: 'High', when: null });
  assert.deepEqual(checkArguments(schema, { to: ['x'], subject: 's', limit: null }).arguments, { to: ['x'], subject: 's' });
  assert.deepEqual(checkArguments(schema, { to: ['x'], subjet: 's' }).arguments, { to: ['x'], subjet: 's' });
});

test('a tool without a schema, or one that takes any field, is left alone', () => {
  assert.deepEqual(checkArguments(undefined, { a: 1 }).problems, []);
  assert.deepEqual(checkArguments({ type: 'object', properties: { a: { type: 'number' } }, additionalProperties: true }, { b: 1 }).problems, []);
});

test('the model is told once, then the app has the last word', () => {
  const gate = argumentGate([{ slug: 'MAIL_SEND', inputSchema: schema }]);
  assert.match(gate('MAIL_SEND', { to: 'a' }).error!, /do not fit MAIL_SEND: subject is required/);
  assert.equal(gate('MAIL_SEND', { to: 'a' }).error, undefined);
});

test('a large schema stays whole and keeps every required field', () => {
  const properties = Object.fromEntries(Array.from({ length: 80 }, (_, at) => [`field_${at}`, { type: 'string', description: 'x'.repeat(400), examples: ['y'.repeat(200)] }]));
  const big = { type: 'object', properties, required: ['field_79'] };
  for (const room of [6_000, 3_000, 1_200]) {
    const small = compactSchema(big, room) as { properties: Record<string, unknown>; required: string[] };
    assert.ok(JSON.stringify(small).length <= room, String(room));
    assert.deepEqual(small.required, ['field_79']);
    assert.ok(small.properties.field_79);
  }
  assert.equal(compactSchema(schema, 6_000), schema);
});
