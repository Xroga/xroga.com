/**
 * Zero artificial latency guard. Fails when code that shows model output to a person adds waiting that the
 * provider did not cause: a completion split into words and released on a timer, a typewriter that paces
 * text already received, or a streaming relay that holds back the first piece.
 *
 * Donor reference: NexusAI's adapter (Batch 2, entry 27) took a whole completion, split it on spaces and slept
 * 20 ms per word, adding about 10 s to a 500-word answer. These checks keep that pattern out of Xroga.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { partialReporter, withPartialSink } from './progressChannel.js';

const repo = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../..');
const roots = ['backend/src', 'frontend/src', 'apps/xroga-browser-extension/src'].map((path) => join(repo, path));
const SKIP_DIR = new Set(['node_modules', '.next', 'dist', 'upstream', '__fixtures__']);
const isTest = (path: string) => /\.(test|spec|integration)\.[cm]?[jt]sx?$/.test(path) || /[\\/](tests?|__tests__)[\\/]/.test(path);

function sourceFiles(dir: string, out: string[] = []): string[] {
  let entries: string[];
  try { entries = readdirSync(dir); } catch { return out; }
  for (const name of entries) {
    if (SKIP_DIR.has(name)) continue;
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) sourceFiles(path, out);
    else if (/\.[cm]?[jt]sx?$/.test(name) && !isTest(path)) out.push(path);
  }
  return out;
}

const files = roots.flatMap((root) => sourceFiles(root));
const read = (path: string) => readFileSync(path, 'utf8');

/** A loop over a text split into words or characters that waits on a timer inside the loop body. */
const SPLIT_LOOP = /for\s*\((?:const|let|var)\s+\w+\s+(?:of|in)\s+[^)]*\.split\(\s*(?:'\s*'|"\s*"|\/\\s\+?\/|'')\s*\)[^)]*\)\s*\{/g;
const TIMER_WAIT = /await\s+(?:new\s+Promise[^;]*setTimeout|sleep\s*\(|delay\s*\(|wait\s*\(|setTimeout\s*\()/;

test('no source paces split text on a timer (the fake streaming pattern)', () => {
  assert.ok(files.length > 500, `scanned ${files.length} source files`);
  const offenders: string[] = [];
  for (const path of files) {
    const text = read(path);
    for (const match of text.matchAll(SPLIT_LOOP)) {
      const body = text.slice(match.index! + match[0].length, match.index! + match[0].length + 600);
      if (TIMER_WAIT.test(body.slice(0, body.indexOf('}') === -1 ? body.length : body.indexOf('}') + 1))) {
        offenders.push(`${relative(repo, path)}:${text.slice(0, match.index).split('\n').length}`);
      }
    }
  }
  assert.deepEqual(offenders, [], 'Show provider output as it arrives instead of releasing words on a timer.');
});

test('no word-by-word typewriter reveals answer text that has already arrived', () => {
  const offenders = files.filter((path) => {
    const text = read(path);
    // Animated input placeholders are decoration of an empty box, not delivery of model output.
    if (/placeholder/i.test(relative(repo, path)) || /useTypewriterPlaceholder|placeholder=\{typewriter/.test(text)) return false;
    return /typewriter/i.test(text) && /split\(\s*\/\\s\+\//.test(text) && /set(?:Interval|Timeout)\s*\(/.test(text);
  }).map((path) => relative(repo, path));
  assert.deepEqual(offenders, []);
});

test('a finished reply is painted at once, with no timer between arrival and display', () => {
  const source = read(join(repo, 'frontend/src/lib/streamText.ts'));
  const reveal = source.slice(source.indexOf('export async function streamTextReveal'), source.indexOf('export function reconcileAssistantText'));
  assert.match(reveal, /onChunk\(text\)/, 'the whole reply is handed over in one call');
  assert.doesNotMatch(reveal, /setTimeout|setInterval|sleep\(|delay\(|\.split\(/, 'no pacing after the provider has finished');
});

test('the first streamed piece reaches the listener before the provider sends anything more (barrier)', async () => {
  const shown: string[] = [];
  let release!: () => void;
  const barrier = new Promise<void>((done) => { release = done; });
  await withPartialSink((text) => shown.push(text), async () => {
    const report = partialReporter()!;
    report('First complete delta.');
    // The provider is held at the barrier: the first delta must already be visible.
    assert.deepEqual(shown, ['First complete delta.']);
    release();
    await barrier;
    report(' The rest.');
  });
  assert.equal(shown[0], 'First complete delta.');
});

test('the model stream relay sends each delta to the reader without awaiting anything per chunk', () => {
  const source = read(join(repo, 'backend/src/ai/openaiCompat.ts'));
  const header = 'for await (const chunk of stream) {';
  const loop = source.slice(source.indexOf(header) + header.length);
  const body = loop.slice(0, loop.indexOf('if (chunk.usage) usage = chunk.usage;'));
  assert.ok(body.includes('reply.add(delta)'), 'deltas are handed to the reader as they arrive');
  assert.doesNotMatch(body, /\bawait\b/, 'no database write, log flush or timer inside the per-chunk loop');
});

/**
 * Defaults seen in the entry-27 references that would limit or slow the Workspace if copied: Vercel Chatbot's
 * `export const maxDuration = 60` and five-step stop, the AI SDK's re-paced `smoothStream` and one-step default,
 * LangGraph's 25-step recursion limit, and assistant-ui's frame-paced `useSmooth` reveal of text already received.
 */
test('no inherited reference default limits or re-paces the Workspace', () => {
  const INHERITED: Array<[RegExp, string]> = [
    [/export\s+const\s+maxDuration\s*=/, 'a fixed route duration (maxDuration)'],
    [/\bsmoothStream\s*\(/, 're-paced streaming (smoothStream)'],
    [/\b(?:stepCountIs|isStepCount)\s*\(\s*\d{1,2}\s*\)/, 'a small fixed step count'],
    [/\brecursionLimit\s*:\s*\d{1,2}\b/, 'a small fixed recursion limit'],
    [/\buseSmooth\s*\(/, 'frame-paced text reveal (useSmooth)'],
  ];
  const found = files.flatMap((path) => {
    const source = read(path);
    return INHERITED.filter(([pattern]) => pattern.test(source)).map(([, what]) => `${path.slice(repo.length + 1)}: ${what}`);
  });
  assert.deepEqual(found, []);
});
