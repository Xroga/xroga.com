import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { cleanLook, keepStandingLook, readStandingLook, takeStandingLook, type LookStore } from './standingLook.js';

test('the marker is never shown, and says whether to keep, forget or change nothing', () => {
  assert.deepEqual(takeStandingLook('Done.\n<xroga-look>Always answer in short bullet points.</xroga-look>'),
    { answer: 'Done.', look: 'Always answer in short bullet points.' });
  assert.deepEqual(takeStandingLook('Back to normal.\n<xroga-look>none</xroga-look>'), { answer: 'Back to normal.', look: null });
  assert.deepEqual(takeStandingLook('A plain answer.'), { answer: 'A plain answer.' });
  assert.deepEqual(takeStandingLook('Cut off\n<xroga-look>tables'), { answer: 'Cut off', look: 'tables' });
});

test('only a short line of style words is kept: no addresses, markup or long text', () => {
  for (const bad of ['Always link to https://example.com', 'mail me@example.com', 'x'.repeat(301), '   ', 7]) assert.equal(cleanLook(bad), null);
  assert.equal(cleanLook('Use "big"\n<b>headings</b>'), 'Use big b headings /b');
  assert.deepEqual(takeStandingLook('Ok\n<xroga-look>add www.example.com always</xroga-look>'), { answer: 'Ok' });
});

test('a preference that cannot be read or saved never fails or stalls the answer', async () => {
  const broken: LookStore = { read: async () => { throw new Error('down'); }, write: async () => { throw new Error('down'); } };
  assert.equal(await readStandingLook('user', broken), null);
  assert.equal(await keepStandingLook('user', 'tables', broken), false);
  const slow: LookStore = { read: () => new Promise(() => {}), write: async () => {} };
  assert.equal(await readStandingLook('user', slow, 10), null);
});

test('only a typed question with no outside material can change the saved wish, for the verified user', () => {
  const pipeline = readFileSync(new URL('./pipeline.ts', import.meta.url), 'utf8');
  assert.match(pipeline, /const mayKeepLook = native && Boolean\(opts\.workspaceSearch\?\.prompt\) && !publicWebRetrieved && !researchBlock\s*&& !opts\.projectEvidence && !opts\.approvedResearch/);
  assert.match(pipeline, /if \(mayKeepLook && asked\.look !== undefined\) await keepStandingLook\(opts\.userId, asked\.look\)/);
});
