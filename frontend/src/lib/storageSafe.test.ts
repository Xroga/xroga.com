import assert from 'node:assert/strict';
import { test } from 'node:test';

import { lightCopy, madeWhole, messagesForStorage, sidebarMessagesForStorage } from './storageSafe';

test('landing snapshots keep authoritative recovery and shipping evidence', () => {
  const [stored] = messagesForStorage([
    {
      id: 'assistant-1',
      role: 'assistant',
      content: '',
      featureOutput: {
        type: 'landing_page',
        artifactRunId: 'run-b',
        repositorySourceRecovered: true,
        html: '<main>large generated source</main>',
        css: 'body { color: white; }',
        js: 'console.log("built")',
        githubRepoName: 'Xroga/orbit-coffee',
        githubPushConfirmed: true,
        githubBranch: 'xroga/run-b',
        commitSha: 'c55c7a2',
        buildOk: true,
        isUpdate: true,
        shipBlockers: ['Connect Vercel'],
        changesSummary: ['Added Eclipse Blend'],
      },
    },
  ]);

  const output = stored?.featureOutput as Record<string, unknown>;
  assert.equal(output.html, '', 'large source stays outside terminal snapshots');
  assert.equal(output.css, '');
  assert.equal(output.js, '');
  assert.equal(output.artifactRunId, 'run-b');
  assert.equal(output.repositorySourceRecovered, true);
  assert.equal(output.githubPushConfirmed, true);
  assert.equal(output.githubRepoName, 'Xroga/orbit-coffee');
  assert.equal(output.githubBranch, 'xroga/run-b');
  assert.equal(output.commitSha, 'c55c7a2');
  assert.equal(output.buildOk, true);
  assert.equal(output.isUpdate, true);
  assert.deepEqual(output.shipBlockers, ['Connect Vercel']);
  assert.deepEqual(output.changesSummary, ['Added Eclipse Blend']);
});

test('cloud snapshots preserve the user turn and settled fallback without a blank assistant row', () => {
  const user = { id: 'u', role: 'user' as const, content: 'Explain the architecture.' };
  const pending = { id: 'a', role: 'assistant' as const, content: '' };
  const fallback = { ...pending, content: 'The app verifies membership before opening a tenant workspace.' };
  assert.deepEqual(sidebarMessagesForStorage([user, pending]).map(message => message.id), ['u']);
  assert.equal(sidebarMessagesForStorage([user, fallback])[1]?.content, fallback.content);
});

test('one long task no longer fills the small storage, and the whole chat comes back from the local database', () => {
  const step = (id: string, body: string) => ({ id, kind: 'command', label: 'Ran a script', status: 'complete', startedAt: 1, body }) as never;
  const long = Array.from({ length: 60 }, (_, at) => step(`s${at}`, `${at} `.repeat(6_000)));
  const chat = [{ id: 'u', role: 'user' as const, content: 'make a jet game' }, { id: 'a', role: 'assistant' as const, content: 'Done.', executionActivity: long }];
  const light = lightCopy(chat);
  assert.ok(JSON.stringify(chat).length > 1_000_000);
  assert.ok(JSON.stringify(light).length < 150_000);
  assert.equal(light[1]!.content, 'Done.');
  assert.deepEqual(madeWhole(light, chat), chat, 'nothing is lost');
  assert.equal(lightCopy(chat.slice(0, 1))[0], chat[0], 'a small chat is not touched');
});

test('a step that went on after the light copy keeps its new text', () => {
  const steps = (body: string) => [{ id: 'a', role: 'assistant' as const, content: '', executionActivity: [{ id: 's', kind: 'command', label: 'x', status: 'complete', startedAt: 1, body } as never] }];
  assert.equal(madeWhole(steps('other text\n…'), steps('something else, longer than that'))[0]!.executionActivity![0]!.body, 'other text\n…');
  assert.equal(madeWhole(steps('new text'), steps('old text, longer'))[0]!.executionActivity![0]!.body, 'new text');
});
