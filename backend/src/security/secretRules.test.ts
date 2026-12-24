import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { redactCriticalSecrets, scanProjectFiles } from '../ai/securityScan.js';
import { containsCredentialSecretText } from './egress/dataClassification.js';
import { findSecrets } from './secretRules.js';

const samples = JSON.parse(readFileSync(new URL('./secretSamples.json', import.meta.url), 'utf8')) as Record<'secret' | 'open', Record<string, string[]>>;
const secrets = Object.entries(samples.secret).map(([name, parts]) => [name, parts.join('')] as const);
const open = Object.entries(samples.open).map(([name, parts]) => [name, parts.join('')] as const);

test('every kind of secret is stopped before a push, and taken out whole', () => {
  for (const [name, value] of secrets) {
    const files = [{ path: 'src/config.ts', content: `// settings\nexport const value = \`${value}\`;\n` }];
    const scan = scanProjectFiles(files);
    assert.equal(scan.blocked, true, name);
    assert.match(scan.findings[0]!.message, /line 2\)/, name);
    assert.ok(!JSON.stringify(scan).includes(value.slice(-20)), `${name}: the finding must not show the key`);
    const clean = redactCriticalSecrets(files);
    assert.equal(clean[0]!.content, '// settings\nexport const value = `[REDACTED_SECRET]`;\n'.replace('`[', name === 'slackWebhook' ? '`https://[' : '`['), name);
    assert.equal(scanProjectFiles(clean).blocked, false, name);
  }
});

test('public keys, setting names, local addresses and ordinary words are left alone', () => {
  for (const [name, value] of open) assert.deepEqual(findSecrets(`const value = "${value}";`), [], name);
});

test('a real key in a README or the example settings is found; a stand-in there is not', () => {
  const real = samples.secret.stripeLive!.join('');
  assert.equal(scanProjectFiles([{ path: 'README.md', content: `Run with ${real}` }]).blocked, true);
  assert.equal(scanProjectFiles([{ path: '.env.example', content: `KEY=${real}` }]).blocked, true);
  const shown = [{ path: 'README.md', content: `KEY=${'sk'}-${'x'.repeat(30)}\nAWS=${'AK'}IAIOSFODNN7EXAMPLE` }];
  assert.equal(scanProjectFiles(shown).blocked, false);
  assert.deepEqual(redactCriticalSecrets(shown), shown);
});

test('keys that cannot be mistaken for anything else are never sent to a model or a service', () => {
  // These are left to the push check: an access key id is not itself secret, and an address or bot token can be part of a question.
  const pushOnly = new Set(['awsLongLived', 'awsTemporary', 'telegram', 'databaseAddress', 'supabaseAdminToken']);
  for (const [name, value] of secrets) if (!pushOnly.has(name)) assert.equal(containsCredentialSecretText(`my key is ${value}`), true, name);
  for (const [name, value] of open) assert.equal(containsCredentialSecretText(`value ${value}`), false, name);
});

test('a key that is split, escaped or in base64 is found, and the code still reads when it is taken out', () => {
  const key = samples.secret.stripeLive!.join('');
  const ways = {
    joined: `const k = '${key.slice(0, 5)}' + '${key.slice(5, 14)}' +\n  '${key.slice(14)}';`,
    escaped: `const k = '${Array.from(key, (letter) => `\\x${letter.charCodeAt(0).toString(16)}`).join('')}';`,
    entities: `<i data-k="${Array.from(key, (letter) => `&#${letter.charCodeAt(0)};`).join('')}">`,
    base64: `const k = atob('${Buffer.from(key).toString('base64')}');`,
    inside: `const k = JSON.parse(atob('${Buffer.from(JSON.stringify({ stripe: key })).toString('base64')}'));`,
  };
  for (const [name, content] of Object.entries(ways)) {
    const files = [{ path: 'src/a.ts', content: `\n${content}\n` }], scan = scanProjectFiles(files);
    assert.match(scan.findings[0]?.message ?? 'not found', /Stripe secret key, disguised, line 2/, name);
    const clean = redactCriticalSecrets(files)[0]!.content;
    assert.ok(!clean.includes(key.slice(14)), name);
    assert.equal(scanProjectFiles([{ path: 'src/a.ts', content: clean }]).blocked, false, name);
    if (name === 'joined') assert.equal(clean, `\nconst k = '[REDACTED_SECRET]';\n`);
  }
  assert.deepEqual(findSecrets(`const title = 'Hello ' + 'world'; const icon = 'data:image/png;base64,${'iVBORw0KGgo'.repeat(300)}'; const path = '/a/long/path/of/a/file/in/a/folder';`), []);
});
