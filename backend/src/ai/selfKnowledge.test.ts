import test from 'node:test';
import assert from 'node:assert/strict';
import { findSkills, lookUpSkill, readSkill } from './skillLibrary.js';
import { currentPublicProductTruth } from './universal/productTruth.js';

test('chat is told a public repository needs nothing connected, and that published skills exist', () => {
  const truth = currentPublicProductTruth();
  assert.match(truth, /public GitHub or GitLab repository can be read here .* with nothing to connect/);
  assert.match(truth, /library of hundreds of published skills/);
  // No fixed count: the list grows and shrinks.
  assert.doesNotMatch(truth, /\b9\d\d skills/);
});

test('Graphify is found by its name, so it can be opened where code is mapped', () => {
  assert.equal(findSkills('graphify')[0]?.place, 'Graphify-Labs/graphify/skills/graphify');
});

test('each code tool leads to the method that says how to use it, without a network read', async () => {
  const offline = (async () => { throw new Error('no network'); }) as typeof fetch;
  for (const asked of ['code mapping tools', 'codegraph', 'serena', 'codebase-memory-mcp', 'gortex', 'xerj'])
    assert.ok(findSkills(asked).some((one) => one.place === 'xroga/code-mapping-tools'), asked);
  const text = await readSkill('xroga/code-mapping-tools', offline);
  for (const part of [/codegraph init/, /cli index_repository/, /serena-agent/, /Ask before installing/, /GPL/]) assert.match(text, part);
  assert.match(await lookUpSkill('codegraph', offline), /codegraph explore/);
  // Graphify keeps its own published skill first.
  assert.equal(findSkills('graphify')[0]?.name, 'graphify');
});
