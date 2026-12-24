import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { appFileAddress, attachedFiles, filesGiven, heldFiles, receivedFile, receiveFiles, refsIn, schemaWithFiles, sendFiles, storageAddress, withFiles } from './appFiles.js';

const schema = { type: 'object', required: ['to'], properties: { to: { type: 'string' },
  attachment: { description: 'File to send.', anyOf: [{ $ref: '#/$defs/File' }, { type: 'null' }] }, more: { type: 'array', items: { $ref: '#/$defs/File' } } },
  $defs: { File: { type: 'object', file_uploadable: true, properties: { name: {}, mimetype: {}, s3key: {} } } } };
const data = (text: string, type = 'text/plain') => `data:${type};base64,${Buffer.from(text).toString('base64')}`;

test('the model sees a file field as a choice of attached names, never as a storage key', () => {
  const seen = schemaWithFiles(schema, ['a.txt']);
  assert.equal(seen.takesFiles, true);
  assert.doesNotMatch(JSON.stringify((seen.schema as { properties: unknown }).properties), /s3key/);
  assert.match(JSON.stringify(seen.schema), /"enum":\["a.txt"\]/);
  assert.equal(schemaWithFiles({ type: 'object', properties: { to: { type: 'string' } } }, ['a.txt']).takesFiles, false);
});

test('two attachments with one name stay apart', async () => {
  const files = await attachedFiles([{ url: data('one'), name: 'a.txt' }, { url: data('two'), name: 'a.txt' }, { url: 'data:text/plain,hi%20you', name: '../../b.txt' }]);
  assert.deepEqual(files.map((file) => [file.name, file.bytes.toString()]), [['a.txt', 'one'], ['a (2).txt', 'two'], ['_.._b.txt', 'hi you']]);
});

test('a plan carries the fingerprint, and the approved bytes go to the app only when sent', async () => {
  const files = await attachedFiles([{ url: data('the report'), name: 'a.txt' }, { url: data('two'), name: 'b.txt' }]);
  const { arguments: args, missing } = withFiles('u1', schema, { to: 'x@y.z', attachment: 'a.txt', more: ['b.txt'] }, files);
  assert.equal(missing, false);
  assert.deepEqual(refsIn(args).map((ref) => ref.name), ['a.txt', 'b.txt']);
  assert.doesNotMatch(JSON.stringify(args), /the report/);
  const put: Array<[string, string]> = [];
  const sent = await sendFiles(args, heldFiles('u1', args), { toolkit: 'gmail', toolSlug: 'GMAIL_SEND_EMAIL',
    place: async (request) => { assert.equal(request.toolkit_slug, 'gmail'); return { key: `k/${request.filename}`, new_presigned_url: `https://storage.composio.dev/${request.filename}?sig=1` }; },
    put: (async (address: string, init: RequestInit) => { put.push([String(address), Buffer.from(init.body as Uint8Array).toString()]); return new Response(null, { status: 200 }); }) as typeof fetch });
  assert.deepEqual(sent, { to: 'x@y.z', attachment: { name: 'a.txt', mimetype: 'text/plain', s3key: 'k/a.txt' }, more: [{ name: 'b.txt', mimetype: 'text/plain', s3key: 'k/b.txt' }] });
  assert.deepEqual(put.map(([, text]) => text).sort(), ['the report', 'two']);
});

test('another person, or a changed fingerprint, never gets the file', async () => {
  const { arguments: args } = withFiles('u1', schema, { attachment: 'a.txt' }, await attachedFiles([{ url: data('mine'), name: 'a.txt' }]));
  assert.throws(() => heldFiles('u2', args), /nothing was sent/);
  assert.throws(() => heldFiles('u1', { attachment: { ...(args.attachment as object), sha256: createHash('sha256').update('other').digest('hex') } }), /nothing was sent/);
});

test('a name that was not attached is told, not sent', () => {
  assert.equal(withFiles('u1', schema, { attachment: 'secret.txt' }, []).missing, true);
  assert.deepEqual(withFiles('u1', schema, { to: 'a', attachment: null }, []), { arguments: { to: 'a', attachment: null }, missing: false });
});

test('a file goes to the provider\'s storage only', async () => {
  for (const address of ['https://evil.example/x', 'http://storage.composio.dev/x', 'https://composio.dev.evil.example/x', 'https://169.254.169.254/x', '']) assert.throws(() => storageAddress(address), /nothing was sent/);
  assert.match(storageAddress('https://b.s3.us-east-1.amazonaws.com/x?X-Amz-Signature=1'), /^https:\/\/b\.s3/);
});

test('a file an app gave back is read and can be downloaded by its random address', async () => {
  const given = { data: { file: { s3url: 'https://storage.composio.dev/out/plan.txt?sig=1', mimetype: 'text/plain', name: 'plan.txt' } }, other: { s3url: 'https://evil.example/a' } };
  assert.equal(filesGiven(given).length, 1);
  const [file] = await receiveFiles(given, undefined, async () => ({ bytes: Buffer.from('step one'), contentType: 'text/plain', finalUrl: '', statusCode: 200 }));
  assert.equal(file!.text, 'step one');
  assert.match(appFileAddress(file!), /\/api\/app-files\/[A-Za-z0-9_-]{43}$/);
  assert.equal(receivedFile(file!.id)?.bytes.toString(), 'step one');
  assert.equal(receivedFile('x'), undefined);
});
