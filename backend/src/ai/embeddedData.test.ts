import test from 'node:test';
import assert from 'node:assert/strict';
import { withEmbedded, withoutEmbedded } from './embeddedData.js';
import { builderStepMessages, readBuilderStep, repositoryForBuilder, type BuilderStep } from './browserBuilderStep.js';

const picture = 'iVBORw0KGgo' + 'AbC9+/z'.repeat(9_000) + '==';
const page = `<h1>Shop</h1>\n<img src="data:image/png;base64,${picture}">\n<p>Open</p>`;
const step = { step: 'write', attempt: '4f0e2a3e-6a52-4b8c-9d43-6f1f0d1a2b3c', request: 'Say Closed', plan: ['Change the text'], files: { 'index.html': page } } as BuilderStep;

test('the model is given a short name for a picture inside a file, and told what it is', () => {
  const asked = builderStepMessages(step)[1]!.content as string;
  assert.ok(!asked.includes(picture.slice(0, 200)));
  assert.match(asked, /data:image\/png;base64,\[embedded-[0-9a-f]{12}\]">/);
  assert.match(asked, /stands for the data of a picture/);
  assert.doesNotMatch(builderStepMessages({ ...step, files: { 'index.html': '<p>Open</p>' } } as BuilderStep)[1]!.content as string, /\[embedded-/);
});

test('an edit beside the picture, an edit across it, a whole file and a copy elsewhere all keep the picture', () => {
  const shown = withoutEmbedded(page);
  const line = shown.split('\n')[1]!;
  const reply = (body: string, name = 'index.html') => readBuilderStep('write', `Done.\n\n\`\`\`html path=${name}\n${body}\n\`\`\``, { 'index.html': page }) as { files: Record<string, string>; unapplied?: string[] };
  const across = reply(`<<<<<<< SEARCH\n${line}\n<p>Open</p>\n=======\n${line}\n<p>Closed</p>\n>>>>>>> REPLACE`);
  assert.equal(across.unapplied, undefined);
  assert.equal(across.files['index.html'], page.replace('Open', 'Closed'));
  assert.equal(reply(`<<<<<<< SEARCH\n<p>Open</p>\n=======\n<p>Closed</p>\n>>>>>>> REPLACE`).files['index.html'], page.replace('Open', 'Closed'));
  assert.equal(reply(shown.replace('Open', 'Closed')).files['index.html']!.trim(), page.replace('Open', 'Closed'));
  assert.ok(reply(`<div>${line}</div>`, 'about.html').files['about.html']!.includes(picture));
});

test('a name nobody gave is left as it is, and short data is never shortened', () => {
  assert.equal(withEmbedded('[embedded-000000000000]', { a: page }), '[embedded-000000000000]');
  assert.equal(withoutEmbedded('url(data:image/gif;base64,R0lGODlhAQABAAAAACw=)'), 'url(data:image/gif;base64,R0lGODlhAQABAAAAACw=)');
});

test('a picture inside a file does not push other files out of what the model is shown', () => {
  const got = repositoryForBuilder([{ path: 'index.html', content: page }, { path: 'cart.js', content: 'export const a = 1;\n' }], 10_000);
  assert.deepEqual(Object.keys(got.files).sort(), ['cart.js', 'index.html']);
  assert.equal(got.files['index.html'], page);
});
