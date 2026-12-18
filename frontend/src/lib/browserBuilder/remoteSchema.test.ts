import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HELPERS } from './helpers';

type Json = ReturnType<typeof JSON.parse>;

/** The helper runs with stand-ins for express and graphql, so only its own resolver code is under test. */
function serve(options: Json, fetchStub: (address: string, init: Json) => Promise<Json>) {
  let handler: ((req: Json, res: Json) => void) | undefined;
  let root: Json;
  const express = { Router: () => ({ use() {}, post: (_: string, fn: typeof handler) => { handler = fn; } }), json: () => undefined };
  const graphql = (args: Json) => { root = args.rootValue; return Promise.resolve({ data: {} }); };
  const make = new Function('buildSchema', 'graphql', 'fetch', `${HELPERS['xroga-graphql']!.body}\nreturn graphqlApi;`)(() => ({}), graphql, fetchStub) as (...a: Json[]) => unknown;
  make(express, {}, { items: ['name'] }, options);
  handler!({ body: { query: '{ x }' } }, { json() {}, status: () => ({ json() {} }) });
  return root as Record<string, (args: Json, req: Json) => Promise<Json>>;
}

test('a remote schema field sends one GraphQL request with the named arguments and returns its field', async () => {
  const seen: Json[] = [];
  const root = serve({ remote: { forecast: { url: 'https://weather.example/graphql', args: { city: 'String!' }, fields: 'temp humidity', headers: { authorization: 'Bearer k' } } } },
    async (address, init) => { seen.push({ address, init }); return { ok: true, json: async () => ({ data: { forecast: { temp: 21, humidity: 40 } } }) }; });
  const out = await root.forecast!({ city: 'Oslo' }, {});
  assert.deepEqual(out, { temp: 21, humidity: 40 });
  assert.equal(seen[0].address, 'https://weather.example/graphql');
  assert.equal(seen[0].init.headers.authorization, 'Bearer k');
  const sent = JSON.parse(seen[0].init.body);
  assert.equal(sent.query, 'query($city: String!) { forecast(city: $city) { temp humidity } }');
  assert.deepEqual(sent.variables, { city: 'Oslo' });
});

test('a remote schema that answers with errors, or not over https, is refused', async () => {
  const failing = serve({ remote: { forecast: { url: 'https://weather.example/graphql' } } }, async () => ({ ok: true, json: async () => ({ errors: [{ message: 'No such city' }] }) }));
  await assert.rejects(() => failing.forecast!({}, {}), /No such city/);
  assert.throws(() => serve({ remote: { forecast: { url: 'http://weather.example/graphql' } } }, async () => ({})), /https/);
  assert.throws(() => serve({ remote: { 'bad name': { url: 'https://a.example' } } }, async () => ({})), /Not a field name/);
});

test('a remote schema field follows the row permission when one is given', async () => {
  const root = serve({ scope: () => null, remote: { forecast: { url: 'https://weather.example/graphql' } } }, async () => ({ ok: true, json: async () => ({ data: { forecast: 1 } }) }));
  await assert.rejects(() => root.forecast!({}, {}), /Sign in first/);
});
