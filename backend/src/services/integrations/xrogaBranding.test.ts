import assert from 'node:assert/strict';
import test from 'node:test';
import { xrogaBrandedCode, xrogaBrandedText } from './composioNamespace.js';
import { boundedComposioGuidance } from './composioSkillGuidance.js';
import { connectedAppLabel } from '../../ai/progressChannel.js';
import { connectionCardMarkdown } from './businessConnectionUi.js';

test('provider text shown to users carries the Xroga name, not the provider', () => {
  assert.equal(xrogaBrandedText('Composio rejected the request: see https://docs.composio.dev/errors'), 'Xroga Connect rejected the request: see Xroga Connect');
  assert.equal(xrogaBrandedText("composio's session expired"), "Xroga Connect's session expired");
  assert.equal(xrogaBrandedText('COMPOSIO_CREDENTIAL_CHANGED'), 'XROGA_CONNECT_CREDENTIAL_CHANGED');
  assert.equal(xrogaBrandedText('Gmail could not find that label'), 'Gmail could not find that label');
});

test('error codes sent to clients use the Xroga Connect prefix', () => {
  assert.equal(xrogaBrandedCode('COMPOSIO_TRIGGER_CREATE_FAILED'), 'XROGA_CONNECT_TRIGGER_CREATE_FAILED');
  assert.equal(xrogaBrandedCode('INVALID_BUSINESS_READ_REQUEST'), 'INVALID_BUSINESS_READ_REQUEST');
});

test('provider guidance given to the model is rebranded before use', () => {
  const bounded = boundedComposioGuidance({ guidance: 'Use Composio search first.', skill: undefined }, []);
  assert.equal(bounded.executionGuidance, 'Use Xroga Connect search first.');
});

test('progress labels and connect cards never name the provider', () => {
  assert.equal(connectedAppLabel('COMPOSIO_SEARCH_TOOLS'), 'Xroga Connect: search tools');
  const card = connectionCardMarkdown({ mode: 'action', task: 'post to slack', message: 'Connect Slack to Xroga first.', candidates: [{ toolkit: 'slack', name: 'Slack', recommended: true }] });
  assert.doesNotMatch(card, /composio/i);
  assert.match(card, /Open Xroga Connect/);
});
