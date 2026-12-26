import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { builderStepMessages, readBuilderStep } from './browserBuilderStep.js';
import { BUILDER_SKILLS, skillCatalog, skillGuidance } from './builderSkills.js';

const source = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const attempt = '11111111-1111-4111-8111-111111111111';

/** A capability listed in one place and missing in the next is offered and then never happens, so the whole way is checked: told to the model, read from its reply, carried by the browser, taken by the route. */
test('every kind of look-up the model is told about is read, carried and answered', () => {
  const prompt = builderStepMessages({ step: 'write', attempt, request: 'change it', plan: ['x'], files: { 'a.ts': '1' }, repository: true, outline: '- b.ts' }).map((message) => JSON.stringify(message.content)).join('\n');
  const steps = source('../../../frontend/src/lib/browserBuilder/modelSteps.ts'), route = source('../routes/browserBuilder.ts');
  for (const kind of ['read', 'search', 'web', 'app', 'docs', 'open', 'skill']) {
    assert.match(prompt, new RegExp(`${kind}: <`), `${kind} is not told to the model`);
    const reply = readBuilderStep('write', `\`\`\`need\n${kind}: something\n\`\`\``) as { need?: Record<string, string[]> };
    assert.deepEqual(reply.need?.[kind], ['something'], `${kind} is not read from the reply`);
    assert.match(steps, new RegExp(`reply\\.need\\.${kind}\\b`), `${kind} is not carried by the browser`);
    assert.match(route, new RegExp(`^  ${kind}: z\\.array`, 'm'), `${kind} is not taken by the route`);
  }
  for (const form of ['open: api ', 'open: mcp ', 'open: skill ', 'docs: api ']) assert.ok(prompt.includes(form), `${form} is not told to the model`);
});

test('every skill in the catalogue has rules behind its name', () => {
  const catalogue = skillCatalog();
  for (const skill of BUILDER_SKILLS) {
    assert.ok(catalogue.includes(skill.name), `${skill.name} is not in the catalogue`);
    assert.ok(skillGuidance([skill.name]).length > 100, `${skill.name} has no rules`);
  }
});
