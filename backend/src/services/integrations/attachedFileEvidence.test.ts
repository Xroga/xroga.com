import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ATTACHED_FILE, AttachedFileUnreadable, attachedFileEvidence } from './attachedFileEvidence.js';

const file = (name: string, text: string, mimeType = 'text/csv') => ({ name, mimeType, url: `data:${mimeType};base64,${Buffer.from(text).toString('base64')}` });

test('the rows of an attached sheet become bounded evidence, with keys hidden and Xroga\'s own lists left out', async () => {
  const evidence = await attachedFileEvidence([
    file('sales.csv', 'region,revenue\nNorth,1200\nSouth,950\n'),
    file('notes.txt', 'Send it today.\napi_key = sk-proj-' + 'abcdefghijklmnopqrstuvwxyz0123456789ABCD\n', 'text/plain'),
    file('xroga-paper-index.txt', 'PDFs of this conversation', 'text/plain'),
  ], 'Email the figures in this sheet to Maria');
  assert.equal(evidence?.pieces.length, 1);
  assert.equal(evidence.pieces[0]!.toolkit, ATTACHED_FILE);
  assert.match(evidence.pieces[0]!.data, /North,1200/);
  assert.match(evidence.pieces[0]!.data, /Send it today/);
  assert.doesNotMatch(evidence.pieces[0]!.data, /abcdefghijklmnop|PDFs of this conversation/);
  assert.match(evidence.note, /"sales\.csv", "notes\.txt".*the file itself is not sent along/);
});

test('a long file stays inside the limits of the app selectors and says that rows are left out', async () => {
  const rows = Array.from({ length: 6_000 }, (_, at) => `Customer ${at},${at * 3}`).join('\n');
  const evidence = await attachedFileEvidence([file('long.csv', `name,amount\n${rows}\n`)], 'add these people');
  assert.equal(evidence?.pieces.length, 3);
  assert.ok(evidence.pieces.every((piece) => piece.data.length <= 8_000 && piece.sourceRequest.length <= 500));
  assert.match(evidence.pieces.map((piece) => piece.data).join(''), /Only the first rows are shown; the table has 6,000 rows/);
  assert.equal((await attachedFileEvidence([file('long.csv', `name,amount\n${rows}\n`)], 'add these people', 1))?.pieces.length, 1);
});

test('a file nobody can read stops the request; a picture is named as not used; nothing attached is nothing', async () => {
  await assert.rejects(attachedFileEvidence([file('scan.pdf', 'not a pdf', 'application/pdf')], 'email it'), (error: Error) => error instanceof AttachedFileUnreadable && /"scan\.pdf", so nothing was done/.test(error.message));
  const picture = await attachedFileEvidence([file('bug.png', 'x', 'image/png')], 'create a card');
  assert.deepEqual(picture?.pieces, []);
  assert.match(picture!.note, /"bug\.png" is a picture and was not used/);
  assert.equal(await attachedFileEvidence(undefined, 'x'), null);
  assert.equal(await attachedFileEvidence([], 'x'), null);
});
