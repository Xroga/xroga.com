import assert from 'node:assert/strict';
import test from 'node:test';
import { goalContractSchema, normalizeGoalContractCandidate, normalizePlannerDecisionCandidate } from './goalContract.js';

const base = {
  version: '1.0',
  goal: 'Determine the newest supported protocol behavior from authoritative evidence.',
  desiredOutcome: 'A current evidence-backed answer.',
  semanticIntent: 'INVESTIGATE',
  requiredCapabilities: ['research.public-web', 'conversation.respond'],
  confidence: 0.91,
};

test('old persisted contracts receive safe freshness and release defaults', () => {
  const value = goalContractSchema.parse(base);
  assert.equal(value.freshnessRequirement, 'NONE');
  assert.equal(value.previewRequirement, 'NONE');
  assert.equal(
  value.publicationRequirement,
  'NONE',
);
  assert.equal(value.deploymentRequirement, 'NONE');
  assert.deepEqual(value.sourcePolicy, { mode: 'any', scope: 'public_web', officialDomains: [] });
});

test('current evidence, Preview, and deployment are independent contract requirements', () => {
  const value = goalContractSchema.parse({
    ...base,
    freshnessRequirement: 'CURRENT_REQUIRED',
    sourcePolicy: { mode: 'official_only', scope: 'public_web', officialDomains: ['standards.example'] },
    previewRequirement: 'REQUIRED',
    deploymentRequirement: 'NONE',
  });
  assert.equal(value.freshnessRequirement, 'CURRENT_REQUIRED');
  assert.equal(value.previewRequirement, 'REQUIRED');
  assert.equal(value.deploymentRequirement, 'NONE');
});

test('normalization removes commentary but does not coerce invalid semantics', () => {
  const normalized = normalizeGoalContractCandidate({ ...base, commentary: 'ignore me', semanticIntent: 'LOOK_AROUND' });
  const parsed = goalContractSchema.safeParse(normalized);
  assert.equal(parsed.success, false);
  assert.equal('commentary' in (normalized as Record<string, unknown>), false);
});

test('a minimal planner decision is bound to the server canonical project context', () => {
  const normalized = normalizePlannerDecisionCandidate({
    semanticIntent: 'investigate',
    requiredCapabilities: ['conversation.respond'],
    freshnessRequirement: 'none',
    projectContext: { repo: 'attacker/other', branch: 'main', projectRoot: '/' },
    requiredAuthorities: ['repository:write'],
  }, {
    message: 'describe the concept',
    history: ['user: earlier context'],
    attachments: [],
    projectContext: { repo: 'arbitrary-owner/arbitrary-repo', branch: 'feature/arbitrary', projectRoot: '/packages/core' },
  });
  const contract = goalContractSchema.parse(normalized);
  assert.equal(contract.semanticIntent, 'INVESTIGATE');
  assert.deepEqual(contract.projectContext, {
    repo: 'arbitrary-owner/arbitrary-repo', branch: 'feature/arbitrary', projectRoot: '/packages/core',
  });
  assert.deepEqual(contract.requiredAuthorities, []);
  assert.equal(contract.goal, 'describe the concept');
});

test('a planner decision cannot silently omit freshness', () => {
  const normalized = normalizePlannerDecisionCandidate({
    semanticIntent: 'ANSWER',
    requiredCapabilities: ['conversation.respond'],
  }, {
    message: 'arbitrary request', history: [], attachments: [], projectContext: null,
  });
  assert.equal(goalContractSchema.safeParse(normalized).success, false);
});

test('a project context without repository identity normalizes to null instead of failing validation', () => {
  const builder = normalizeGoalContractCandidate({ ...base, projectContext: { projectRoot: '/' } });
  assert.equal(goalContractSchema.parse(builder).projectContext, null);
  const partial = normalizeGoalContractCandidate({ ...base, projectContext: { repo: 'owner/name' } });
  assert.equal(goalContractSchema.parse(partial).projectContext, null);
});

test('a complete project context is preserved', () => {
  const value = goalContractSchema.parse(
    normalizeGoalContractCandidate({ ...base, projectContext: { repo: 'owner/name', branch: 'main' } }),
  );
  assert.deepEqual(value.projectContext, { repo: 'owner/name', branch: 'main', projectRoot: '/' });
});

test('the planner says whether a build request is new or a change to the earlier build, and nothing else is invented', () => {
  const input = { message: 'Now build me a stickman game', history: ['assistant: built a website'], attachments: [], projectContext: null };
  const plan = (buildTarget?: unknown) => goalContractSchema.parse(normalizePlannerDecisionCandidate({
    semanticIntent: 'MODIFY', requiredCapabilities: ['software.implement'], freshnessRequirement: 'NONE', ...(buildTarget === undefined ? {} : { buildTarget }),
  }, input));
  assert.equal(plan('new').buildTarget, 'new');
  assert.equal(plan('earlier').buildTarget, 'earlier');
  // Anything else, or nothing, leaves the choice to the caller's fallback.
  assert.equal(plan('both').buildTarget, undefined);
  assert.equal(plan().buildTarget, undefined);
});

test('a build number is kept only with an earlier target and only when it is a whole number from 1', () => {
  const input = { message: 'Go back to the website', history: [], attachments: [], projectContext: null };
  const plan = (extra: Record<string, unknown>) => goalContractSchema.parse(normalizePlannerDecisionCandidate({
    semanticIntent: 'MODIFY', requiredCapabilities: ['software.implement'], freshnessRequirement: 'NONE', ...extra,
  }, input));
  assert.equal(plan({ buildTarget: 'earlier', buildRef: 2 }).buildRef, 2);
  assert.equal(plan({ buildTarget: 'new', buildRef: 2 }).buildRef, undefined);
  assert.equal(plan({ buildTarget: 'earlier', buildRef: 0 }).buildRef, undefined);
  assert.equal(plan({ buildTarget: 'earlier', buildRef: 1.5 }).buildRef, undefined);
  assert.equal(plan({ buildTarget: 'earlier', buildRef: '2' }).buildRef, undefined);
});

test('a computer-not-connected blocker from the planner is kept as a blocker', () => {
  const normalized = normalizePlannerDecisionCandidate({
    semanticIntent: 'EXTERNAL_ACTION', requiredCapabilities: [], freshnessRequirement: 'NONE', blockers: ['COMPUTER_NOT_CONNECTED'],
  }, { message: 'rename the files in my Downloads folder', history: [], attachments: [], projectContext: null });
  assert.deepEqual(goalContractSchema.parse(normalized).blockers, ['COMPUTER_NOT_CONNECTED']);
});

test('the planner says when a finished picture, sound or video is wanted, and nothing is read from the words', () => {
  const plan = (media: unknown, message = 'arbitrary request') => goalContractSchema.parse(normalizePlannerDecisionCandidate({
    semanticIntent: 'answer', requiredCapabilities: ['conversation.respond'], freshnessRequirement: 'none', ...(media === undefined ? {} : { media }),
  }, { message, history: [], attachments: [], projectContext: null }));
  for (const wish of ['make', 'change', 'build']) assert.equal(plan(wish).media, wish);
  assert.equal(plan(true).media, 'make');
  for (const none of [undefined, null, '', 'none', false]) assert.equal(plan(none, 'make a video').media, undefined);
});
