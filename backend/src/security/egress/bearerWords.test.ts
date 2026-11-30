import assert from 'node:assert/strict';
import { test } from 'node:test';
import { containsCredentialSecretText } from './dataClassification.js';

test('talking about bearer tokens, and placeholders, are not credentials', () => {
  for (const text of ['How does a Bearer token work?', 'bearer authentication is common.', 'The flag bearer of the team',
    'Authorization: Bearer <token>', 'Authorization: Bearer YOUR_ACCESS_TOKEN', 'Bearer ${token}', 'Authorization: Bearer {{token}}', 'Bearer TOKEN']) {
    assert.equal(containsCredentialSecretText(text), false, text);
  }
});

test('anything shaped like a real credential is still refused', () => {
  for (const text of ['Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln', 'Bearer EAAGm0PX4ZCpsBA7', 'Bearer abc.def', 'Bearer example-secret-token',
    'Bearer PRIVATE_TOKEN', 'Bearer SYNTHETIC_ONLY', 'Bearer abcdefghijklmnopqrstuvwx', 'sk-abcdefghijklmnopqrstuv', 'ghp_abcdefghijklmnop1234']) {
    assert.equal(containsCredentialSecretText(text), true, text);
  }
});
