import assert from 'node:assert/strict';
import test from 'node:test';
import { readBuilderStep, repositoryForBuilder } from './browserBuilderStep.js';
import { brokenRules, readProjectRules } from './projectRules.js';

const NO_LOG = 'id: no-console-log\nlanguage: TypeScript\nseverity: error\nmessage: Use the logger\nfiles: ["src/**"]\nignores: ["src/**/*.test.ts"]\nrule:\n  pattern: console.log($$$)\nfix: logger.info($$$)\n';

test('a rule file is known by what it says, and holds for its language and places only', () => {
  const bad = 'const a = 1;\nconsole.log(a, "x");\n';
  const found = brokenRules({ 'anywhere/a.yml': NO_LOG, 'docker-compose.yml': 'services: {}' }, { 'src/deep/a.ts': bad, 'src/a.test.ts': bad, 'tools/a.ts': bad, 'src/a.py': 'console.log(1)' });
  assert.equal(found.errors.length, 1); assert.match(found.errors[0]!, /^src\/deep\/a\.ts line 2 breaks the project’s own rule no-console-log: Use the logger \(its fix: logger\.info/);
  assert.deepEqual(found.warnings, []);
});

test('text, comments, code that was so before and places marked to be let be are no fault', () => {
  const was = 'console.log(1);\n';
  assert.deepEqual(brokenRules({ 'r.yml': NO_LOG, 'src/a.ts': was }, { 'src/a.ts': was + 'const b = "console.log(2)"; // console.log(3)\n' }).errors, []);
  assert.match(brokenRules({ 'r.yml': NO_LOG, 'src/a.ts': was }, { 'src/a.ts': was + 'console.log(2);\n' }).errors[0]!, /line 1, 2/);
  assert.deepEqual(brokenRules({ 'r.yml': NO_LOG }, { 'src/a.ts': '// ast-grep-ignore\nconsole.log(1);\n// ast-grep-ignore: no-console-log\nconsole.log(1);\n' }).errors, []);
});

test('conditions and choices work in several languages; what is not understood is said', () => {
  const rules = `id: await-in-loop
language: js
severity: warning
message: Ask for all at once
rule:
  pattern: await $CALL($$$)
  inside: { pattern: "for ($$$) { $$$ }", stopBy: end }
---
id: no-bare-print
language: python
severity: error
rule:
  any:
    - pattern: print($$$)
    - pattern: pprint($$$)
---
id: needs-tool
language: go
severity: error
rule: { kind: call_expression }
`;
  assert.deepEqual(readProjectRules({ 'rules.yaml': rules }).rules.map((one) => one.id), ['await-in-loop', 'no-bare-print']);
  const found = brokenRules({}, { 'rules.yaml': rules, 'a.js': 'await one(1);\nfor (const x of list) { await two(x); }\n', 'b.py': 'def f():\n    pprint(1)\n' });
  assert.match(found.warnings[0]!, /a\.js line 2 /); assert.match(found.warnings[1]!, /needs-tool uses kind/); assert.match(found.errors[0]!, /b\.py line 2 /);
  assert.match(brokenRules({}, { 'x.yml': 'id: a\nlanguage: js\nrule: [\n' }).warnings[0]!, /not valid YAML/);
});

test('a build that breaks an error rule is sent back, and a warning only stands in the report', () => {
  const reply = 'Done.\n\n### src/a.ts\n```ts path=src/a.ts\nconsole.log(1);\n```\n';
  const error = readBuilderStep('write', reply, { 'rules/a.yml': NO_LOG }) as { files: Record<string, string>; unapplied?: string[] };
  assert.ok(error.files['src/a.ts']); assert.match(error.unapplied![0]!, /no-console-log/);
  const warning = readBuilderStep('write', reply, { 'rules/a.yml': NO_LOG.replace('error', 'warning') }) as { unapplied?: string[]; report?: string };
  assert.equal(warning.unapplied, undefined); assert.match(warning.report!, /no-console-log/);
});

test('the rules of a large repository always come along', () => {
  const many = Array.from({ length: 150 }, (_, index) => ({ path: `f${index}.ts`, content: 'x' }));
  assert.ok(repositoryForBuilder([...many, { path: 'tools/lint/deep/rules/a.yml', content: NO_LOG }]).files['tools/lint/deep/rules/a.yml']);
});
