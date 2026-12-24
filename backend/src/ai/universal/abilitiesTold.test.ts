import assert from 'node:assert/strict';
import { test } from 'node:test';
import { currentPublicProductTruth } from './productTruth.js';
import { universalCapabilityRegistry } from '../../capabilities/index.js';
import { builderStepMessages } from '../browserBuilderStep.js';
import { HAND_ON_RULE } from '../pipeline.js';

/** An ability the model is never told about does not exist for the person, so each one is tied here to the text that tells it. */
const ANSWER: Array<[string, RegExp]> = [
  ['searching the web', /Search the live public web/], ['open data figures', /exact figures from open data services/],
  ['videos', /plays them inside the answer/], ['reading several apps at once', /read at the same time/],
  ['whole lists and exact totals', /page after page with counts and totals worked out exactly/], ['files inside an app', /files kept in an app are opened/],
  ['sending an attached file to an app', /saving an attached file/], ['reading attachments', /PDF, Word, Excel, PowerPoint/],
  ['building software', /websites, web tools, apps, games/], ['their own computer', /works on their own computer/], ['their own browser', /signed-in browser/],
  ['reminders, tasks and alerts', /a reminder, a report, a check of a website, an alert/], ['several app jobs in one message', /can hold several jobs across their connected apps/], ['work for each new thing', /for each new email, order/], ['why a check failed on GitHub', /why a GitHub check, test or deployment failed/],
];
const BUILDER = ['docs: <package', 'docs: pypi', 'docs: api ', 'docs: database"', 'docs: database function', 'docs: database logs', 'docs: checks', 'docs: source ', 'docs: upgrade ',
  'open: <', 'open: api ', 'open: skill ', 'open: mcp ', 'open: compare ', 'open: owner/name', 'web: <', 'app: <', 'search: unused files', 'functions and classes nothing uses', 'skill: <'];
const HAND_ON = ['search', 'report', 'build new', 'build earlier', 'computer', 'browser', 'app read', 'app do', 'apps', 'repo', 'schedule'];

test('every answer is written with every ability in sight', () => {
  const told = currentPublicProductTruth();
  for (const [ability, words] of ANSWER) assert.match(told, words, ability);
});

test('own MCP servers are named only where they are switched on', () => {
  const before = process.env.XROGA_CUSTOM_MCP_EXECUTION;
  delete process.env.XROGA_CUSTOM_MCP_EXECUTION;
  assert.doesNotMatch(currentPublicProductTruth(), /MCP server/);
  process.env.XROGA_CUSTOM_MCP_EXECUTION = 'on';
  assert.match(currentPublicProductTruth(), /MCP server/);
  if (before === undefined) delete process.env.XROGA_CUSTOM_MCP_EXECUTION; else process.env.XROGA_CUSTOM_MCP_EXECUTION = before;
});

test('the first decision can reach every worker', () => {
  for (const worker of HAND_ON) assert.ok(HAND_ON_RULE.includes(`[[more:${worker}`), worker);
  assert.ok(universalCapabilityRegistry.list().every((one) => one.description.length > 40));
});

test('the Builder is told every look-up it has', () => {
  const told = builderStepMessages({ step: 'write', attempt: '11111111-1111-4111-8111-111111111111', request: 'change it', plan: ['x'], files: { 'a.ts': '1' }, repository: true, outline: '- b.ts' })
    .map((message) => String(message.content)).join('\n');
  for (const form of BUILDER) assert.ok(told.includes(form), form);
});
