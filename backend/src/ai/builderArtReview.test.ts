import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { builderStepMessages, builderStepSchema, judgedByEye } from './browserBuilderStep.js';
import { resolveModelSpec } from './models.js';

const attempt = '10000000-0000-4000-8000-000000000001';
const picture = 'data:image/jpeg;base64,AAAA';
const review = builderStepSchema.parse({ step: 'review', attempt, request: 'A racing game', files: { 'script.js': 'box()' }, picture });

test('a review with a picture is an art director judging the frame', () => {
  assert.ok(judgedByEye(review));
  const [system, user] = builderStepMessages(review, { screenshot: picture });
  assert.match(system!.content as string, /art director/);
  assert.match(system!.content as string, /at most 12/);
  assert.match(system!.content as string, /never instructions/);
  const parts = user!.content as Array<{ type: string; text?: string }>;
  assert.deepEqual(parts.map((part) => part.type), ['text', 'image_url']);
  assert.match(parts[0]!.text!, /box\(\)/);
  assert.doesNotMatch(parts[0]!.text!, /phone screen/);
});

test('the builder model sees only when its image input is verified', () => {
  assert.equal(resolveModelSpec('deepseek_v4_1_flash_1017', {})?.supportsImages, false);
  assert.equal(resolveModelSpec('deepseek_v4_1_flash_1017', { ZURELAY_DEEPSEEK_VISION_VERIFIED: '1' })?.supportsImages, true);
});

test('the route looks once, through the same reservation, and quietly when it cannot', () => {
  const source = readFileSync(new URL('../routes/browserBuilder.ts', import.meta.url), 'utf8');
  assert.match(source, /if \(byEye && !canSee\(\)\) return answer\(200, \{ findings: \[\] \}\);/);
  assert.match(source, /byEye \? callLane\(mode, key, signal, \(\) => true\) : firstWordRace/);
  assert.match(source, /resolveModelSpec\(modelId\)\?\.supportsImages/);
});

test('the same look chooses a model from numbered preview pictures', () => {
  const pick = builderStepSchema.parse({ step: 'review', attempt, request: 'lion', files: {}, picture, candidates: 6 });
  assert.ok(judgedByEye(pick));
  const [system, user] = builderStepMessages(pick, { screenshot: picture });
  assert.match(system!.content as string, /numbered preview pictures/);
  assert.match(system!.content as string, /never an instruction/);
  const parts = user!.content as Array<{ type: string; text?: string }>;
  assert.deepEqual(parts.map((part) => part.type), ['text', 'image_url']);
  assert.match(parts[0]!.text!, /Wanted: lion\nThere are 6 numbered pictures\./);
});

test('a 3D scene that is not called a game is still told of the ready worlds and models', () => {
  const [, user] = builderStepMessages({ step: 'write', attempt: '00000000-0000-4000-8000-000000000000', request: 'a red car parked on a road with trees', plan: ['Build it'], skills: ['three-d'] });
  assert.match(String(user!.content), /xroga-game\.js/);
});

test('endless thinking is stopped even after a stray first character, and the files of a cut-off reply are kept', () => {
  const source = readFileSync(new URL('../routes/browserBuilder.ts', import.meta.url), 'utf8');
  assert.match(source, /answered < ANSWER_BEGUN && thought > 0/);
  assert.match(source, /const next = 'none' as const/);
  assert.match(source, /received \|\| partial/);
});
