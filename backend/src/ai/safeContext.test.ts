import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { containsCredentialSecretText } from '../security/egress/dataClassification.js';
import { snapshotModelEgressPayload } from './openaiCompat.js';
import { withoutCredentialLines } from './safeContext.js';

const evidence = 'WhatsApp sends order messages.\nSet the header Authorization: Bearer EAAG-example-token\nMessages arrive in seconds. Use key sk-abcdefghijklmnopqrstuv to test.';

test('public examples that look like credentials are left out and the rest of the evidence is kept', () => {
  assert.throws(() => snapshotModelEgressPayload([{ content: evidence }], ''), /credential egress policy/);
  const safe = withoutCredentialLines(evidence);
  assert.equal(containsCredentialSecretText(safe), false);
  assert.doesNotMatch(safe, /EAAG-example-token|sk-abcdefghij/);
  assert.match(safe, /Set the header Authorization: Bearer \[key hidden\]/);
  assert.match(safe, /WhatsApp sends order messages\.[\s\S]*Messages arrive in seconds\./);
  assert.doesNotThrow(() => snapshotModelEgressPayload([{ content: safe }], ''));
});

test('ordinary text is unchanged, and the pipeline cleans search results and earlier turns only', () => {
  assert.equal(withoutCredentialLines('Plain words.\nMore words.'), 'Plain words.\nMore words.');
  const pipeline = readFileSync(new URL('./pipeline.ts', import.meta.url), 'utf8');
  assert.match(pipeline, /content: withoutCredentialLines\(h\.content\)/);
  assert.match(pipeline, /withoutCredentialLines\(researchBlock\)/);
  assert.doesNotMatch(pipeline, /withoutCredentialLines\(opts\.prompt\)/);
});

test('a refused message says what to change instead of reporting an internal error', async () => {
  const { publicRuntimeFailure } = await import('./universal/runtimeFailure.js');
  const failure = publicRuntimeFailure(Object.assign(new Error('x'), { code: 'MODEL_CREDENTIAL_EGRESS_DENIED' }));
  assert.equal(failure.status, 422);
  assert.match(failure.body.error, /password or secret key/);
  assert.doesNotMatch(failure.body.error, /internal/);
});
