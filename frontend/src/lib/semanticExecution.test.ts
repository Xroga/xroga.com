import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { SemanticRequestPlan } from './api';
import { needsTeam, requiresSoftwareExecution } from './semanticExecution';

function plan(overrides: Partial<SemanticRequestPlan> = {}): SemanticRequestPlan {
  return {
    goalContract: {
      version: '1.0',
      goal: 'Answer a question',
      desiredOutcome: 'A concise answer',
      semanticIntent: 'ANSWER',
      constraints: [],
      acceptance: [],
      historyContext: [],
      projectContext: null,
      deliverables: [],
      requiredCapabilities: ['conversation.respond'],
      requiredAuthorities: [],
      freshnessRequirement: 'NONE',
      sourcePolicy: {
        mode: 'any',
        scope: 'public_web',
        officialDomains: [],
      },
      previewRequirement: 'NONE',
      deploymentRequirement: 'NONE',
      risks: [],
      contextComplexity: 'low',
      blockers: [],
      confidence: 1,
      ...overrides.goalContract,
    },
    dispatch: 'chat',
    capabilityIds: ['conversation.respond'],
    rationale: 'test',
    blockers: [],
    usage: {
      inputTokensUsed: 0,
      outputTokensUsed: 0,
      totalTokensUsed: 0,
      inputTokensRemaining: 1,
      outputTokensRemaining: 1,
      totalTokensRemaining: 1,
      percentUsed: 0,
      quotaPeriodStart: '2026-10-01',
      emergencyTokensAvailable: false,
      emergencyTokensClaimedThisMonth: false,
      totalLimit: 1,
      planTier: 'free',
    },
    ...overrides,
  };
}

test('chat remains on the chat lane', () => {
  assert.equal(requiresSoftwareExecution(plan()), false);
});

test('a Preview contract cannot be sent to chat when the dispatch projection disagrees', () => {
  assert.equal(requiresSoftwareExecution(plan({
    dispatch: 'chat',
    goalContract: {
      ...plan().goalContract,
      previewRequirement: 'REQUIRED',
      requiredCapabilities: ['business.action'],
    },
  })), true);
});

test('software implementation capability remains authoritative when dispatch is stale', () => {
  assert.equal(requiresSoftwareExecution(plan({
    dispatch: 'chat',
    goalContract: {
      ...plan().goalContract,
      requiredCapabilities: ['software.implement', 'validation.run'],
    },
  })), true);
});

test('a real blocked decision remains blocked even if Preview was requested', () => {
  assert.equal(requiresSoftwareExecution(plan({
    dispatch: 'blocked',
    goalContract: {
      ...plan().goalContract,
      previewRequirement: 'REQUIRED',
    },
  })), false);
});

test('one message that needs a build and a connected app goes to the lead, whatever the planner dispatched', () => {
  const both = (capability: string) => plan({ dispatch: 'blocked', goalContract: { ...plan().goalContract, requiredCapabilities: ['software.implement', capability] } });
  assert.equal(needsTeam(both('business.action')), true);
  assert.equal(needsTeam(both('business.read')), true);
  assert.equal(needsTeam(plan({ goalContract: { ...plan().goalContract, requiredCapabilities: ['software.implement'] } })), false);
  assert.equal(needsTeam(plan({ goalContract: { ...plan().goalContract, requiredCapabilities: ['business.action'] } })), false);
  // Several steps in their apps are one piece of work for the server, not for the lead.
  assert.equal(needsTeam(plan({ goalContract: { ...plan().goalContract, requiredCapabilities: ['business.read', 'business.action'] } })), false);
  assert.equal(needsTeam(plan()), false);
});

test('a plan blocked for no stated reason is answered, and a stated reason still stops it', async () => {
  const { withoutEmptyRefusal } = await import('./semanticExecution');
  const plan = (blockers: string[]) => ({ dispatch: 'blocked', blockers, goalContract: { requiredCapabilities: [] } }) as never;
  assert.equal(withoutEmptyRefusal(plan([])).dispatch, 'chat');
  assert.equal(withoutEmptyRefusal(plan(['COMPUTER_NOT_CONNECTED'])).dispatch, 'blocked');
});

test('a web job at the browser still gives way to the first decision, and work on the computer or in an app does not', async () => {
  const { leadHasActed } = await import('./semanticExecution');
  assert.equal(leadHasActed({ icon: 'globe' }), false);
  for (const icon of ['plug', 'code', 'terminal', undefined]) assert.equal(leadHasActed({ icon }), true);
});
