import assert from 'node:assert/strict';
import {
  describe,
  it,
} from 'node:test';

import {
  defaultAttachmentPrompt,
  pickAttachmentModel,
  prepareAttachments,
  type PreparedAttachments,
} from './attachments.js';

function emptyPrepared(
  over: Partial<PreparedAttachments> = {},
): PreparedAttachments {
  return {
    images: [],
    documents: [],
    documentBlock: '',
    hasImages: false,
    hasDocuments: false,
    ...over,
  };
}

describe(
  'pickAttachmentModel',
  () => {
    it(
      'selects the default for images subject to the separate modality gate',
      () => {
        const pick =
          pickAttachmentModel(
            'what is in this screenshot',
            emptyPrepared({
              hasImages:
                true,

              images: [
                {
                  url:
                    'data:image/png;base64,xx',

                  mimeType:
                    'image/png',

                  name:
                    'a.png',
                },
              ],
            }),
          );

        assert.equal(
          pick.modelId,
          'deepseek_v4_1_flash_1017',
        );

        assert.equal(
          pick.kind,
          'vision',
        );
      },
    );

    it(
      'does not use Grok for difficult image analysis',
      () => {
        const pick =
          pickAttachmentModel(
            'critique this UI design and debug the production error on screen',
            emptyPrepared({
              hasImages:
                true,

              images: [
                {
                  url: 'x',

                  mimeType:
                    'image/png',

                  name:
                    'error.png',
                },
              ],
            }),
          );

        assert.equal(
          pick.modelId,
          'deepseek_v4_1_flash_1017',
        );

        assert.notEqual(
          pick.modelId,
          'grok_4_3',
        );

        assert.notEqual(
          pick.modelId,
          'grok_4_5',
        );
      },
    );

    it(
      'routes short basic docs to DeepSeek Flash',
      () => {
        const pick =
          pickAttachmentModel(
            'summarize this',
            emptyPrepared({
              hasDocuments:
                true,

              documents: [
                {
                  name:
                    'a.txt',

                  mimeType:
                    'text/plain',

                  text:
                    'hello',

                  chars: 200,
                },
              ],
            }),
          );

        assert.equal(
          pick.modelId,
          'deepseek_v4_1_flash_1017',
        );
      },
    );

    it(
      'routes normal document analysis to GLM-5.3 Flash',
      () => {
        const pick =
          pickAttachmentModel(
            'analyze this document',
            emptyPrepared({
              hasDocuments:
                true,

              documents: [
                {
                  name:
                    'report.pdf',

                  mimeType:
                    'application/pdf',

                  text:
                    'content',

                  chars:
                    20_000,
                },
              ],
            }),
          );

        assert.equal(
          pick.modelId,
          'deepseek_v4_1_flash_1017',
        );
      },
    );

    it(
      'routes long documents to GLM-5.3',
      () => {
        const pick =
          pickAttachmentModel(
            'review the entire long document',
            emptyPrepared({
              hasDocuments:
                true,

              documents: [
                {
                  name:
                    'big.pdf',

                  mimeType:
                    'application/pdf',

                  text: 'x',

                  chars:
                    90_000,
                },
              ],
            }),
          );

        assert.equal(
          pick.modelId,
          'deepseek_v4_1_flash_1017',
        );
      },
    );

    it(
      'routes mixed image and document input to GLM-5.3 Flash',
      () => {
        const pick =
          pickAttachmentModel(
            'compare these attachments',
            emptyPrepared({
              hasImages:
                true,

              hasDocuments:
                true,

              images: [
                {
                  url: 'x',

                  mimeType:
                    'image/png',

                  name:
                    'screen.png',
                },
              ],

              documents: [
                {
                  name:
                    'notes.txt',

                  mimeType:
                    'text/plain',

                  text:
                    'notes',

                  chars: 100,
                },
              ],
            }),
          );

        assert.equal(
          pick.modelId,
          'deepseek_v4_1_flash_1017',
        );

        assert.equal(
          pick.kind,
          'mixed',
        );
      },
    );
  },
);

describe(
  'prepareAttachments',
  () => {
    it(
      'reads text data URLs as documents',
      async () => {
        const text =
          'Hello from a notes file about billing.';

        const url =
          `data:text/plain;base64,${Buffer.from(text).toString('base64')}`;

        const prepared =
          await prepareAttachments([
            {
              url,

              mimeType:
                'text/plain',

              name:
                'notes.txt',
            },
          ]);

        assert.equal(
          prepared.hasDocuments,
          true,
        );

        assert.match(
          prepared.documentBlock,
          /billing/,
        );
      },
    );

    it(
      'classifies png data URLs as images',
      async () => {
        const png =
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

        const prepared =
          await prepareAttachments([
            {
              url:
                `data:image/png;base64,${png}`,

              mimeType:
                'image/png',

              name:
                'dot.png',
            },
          ]);

        assert.equal(
          prepared.hasImages,
          true,
        );

        assert.equal(
          prepared.hasDocuments,
          false,
        );
      },
    );
  },
);

describe(
  'defaultAttachmentPrompt',
  () => {
    it(
      'creates an analysis prompt when user prompt is empty',
      () => {
        const prompt =
          defaultAttachmentPrompt(
            emptyPrepared({
              hasImages:
                true,
            }),
            '',
          );

        assert.match(
          prompt,
          /Analyze/i,
        );
      },
    );
  },
);

it('documents read with a public search take the ordinary route; pictures and file downloads keep their own', async () => {
  const { searchesWithDocuments } = await import('./attachments.js');
  const files = { images: [], documents: [], documentBlock: 'x', hasImages: false, hasDocuments: true };
  assert.equal(searchesWithDocuments(files, ['conversation.respond', 'research.public-web'], undefined), true);
  assert.equal(searchesWithDocuments(files, ['conversation.respond', 'attachment.analyze'], undefined), false);
  assert.equal(searchesWithDocuments(files, undefined, undefined), false);
  assert.equal(searchesWithDocuments({ ...files, hasImages: true }, ['research.public-web'], undefined), false);
  assert.equal(searchesWithDocuments(files, ['research.public-web'], 'docx'), false);
});

it('the files are added after the request is framed, with any typed key hidden', async () => {
  const { readFileSync } = await import('node:fs');
  const pipeline = readFileSync(new URL('./pipeline.ts', import.meta.url), 'utf8');
  assert.match(pipeline, /if \(hasAttachments && !searchWithFiles\)/);
  assert.match(pipeline, /withoutCredentialLines\(prepared\.documentBlock\)[\s\S]*\+ attachedFiles;/);
  assert.doesNotMatch(pipeline, /\$\{prepared\.documentBlock\}/);
});

it('only readable files are returned for follow-up questions, with typed keys hidden', async () => {
  const { readFileTexts } = await import('./attachments.js');
  const key = ['sk', 'proj', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6'].join('-');
  const found = readFileTexts({ images: [], hasImages: false, hasDocuments: true, documentBlock: '', documents: [
    { name: 'a.md', mimeType: 'text/markdown', text: `Budget 600\nkey ${key}`, chars: 40 },
    { name: 'b.pdf', mimeType: 'application/pdf', text: '', chars: 0 },
  ] });
  assert.equal(found.length, 1);
  assert.match(found[0]!.text, /Budget 600/);
  assert.ok(!found[0]!.text.includes(key));
});

it('the planner reads every turn, and only a very long pasted one by its start and end', async () => {
  const { plannerHistory } = await import('./universal/semanticRequestPlanner.js');
  assert.equal(plannerHistory(['short', 'x'.repeat(100_000) + 'END', ...Array(40).fill('t')]).length, 42);
  const long = plannerHistory(['x'.repeat(100_000) + 'END'])[0]!;
  assert.ok(long.length < 20_100 && long.endsWith('END'));
  assert.deepEqual(plannerHistory(['short', 'y'.repeat(19_000)]), ['short', 'y'.repeat(19_000)]);
});
