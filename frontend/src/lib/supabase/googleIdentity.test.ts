import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { googleIdentityAllowed, newNonce } from './googleIdentity';

test('Google gets the hash of the value Supabase is given', async () => {
  const nonce = await newNonce();
  assert.equal(nonce.hashed, createHash('sha256').update(nonce.raw).digest('hex'));
  assert.notEqual((await newNonce()).raw, nonce.raw);
});

test('the Google button is used only where Google allows it', () => {
  assert.equal(googleIdentityAllowed('https://xroga.com'), true);
  assert.equal(googleIdentityAllowed('http://localhost:3000'), false);
  assert.equal(googleIdentityAllowed('https://xroga.com.example.test'), false);
});
