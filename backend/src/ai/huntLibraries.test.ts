import assert from 'node:assert/strict';
import test from 'node:test';
import { huntLibraries, huntQueries } from './huntLibraries.js';

test('motion and effects are searched for, plain work is not', () => {
  assert.deepEqual(huntQueries('Make a to-do list'), []);
  assert.ok(huntQueries('A site with motion graphics and special effects').length >= 2);
  assert.ok(huntQueries('इस पर मोशन और इफेक्ट लगाओ').length >= 2);
  assert.equal(huntQueries('A shop', ['Find libraries — open: fluid cursor trail; open: svg morph']).join('|'), 'fluid cursor trail|svg morph');
  assert.equal(huntQueries('cinematic 3d particles with effects and motion', [], true).length, 4);
});

test('only packages a page may use are offered, each with an address to import', async () => {
  const one = (name: string, license: string, weekly: number) => ({ package: { name, version: '1.0.0', license, description: 'does it' }, downloads: { weekly } });
  const get = (async (address: string) => address.includes('registry.npmjs.org/-/v1/search')
    ? new Response(JSON.stringify({ objects: [one('good-fx', 'MIT', 9000), one('closed-fx', 'UNLICENSED', 9000), one('react-fx', 'MIT', 9000), one('unused-fx', 'MIT', 3)] }))
    : new Response('', { status: 404 })) as typeof fetch;
  const notes = await huntLibraries(['fx'], get);
  assert.match(notes, /import from "https:\/\/esm\.sh\/good-fx@1\.0\.0"/);
  assert.doesNotMatch(notes, /closed-fx|react-fx|unused-fx/);
  assert.equal(await huntLibraries([], get), '');
});
