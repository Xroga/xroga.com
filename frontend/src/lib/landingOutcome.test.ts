import assert from 'node:assert/strict';
import { describe, it, it as test } from 'node:test';
import { deriveLandingOutcome, isLegacyFabricatedLiveText } from './landingOutcome';

describe('deriveLandingOutcome', () => {
  it('never calls an unpushed preview ready or live', () => {
    const view = deriveLandingOutcome(
      {
        type: 'landing_page',
        buildOk: true,
        githubRepoName: 'Xroga/defi-test',
        githubPushConfirmed: false,
        fullyShipped: false,
        shipBlockers: ['GitHub push did not complete'],
      },
      { projectName: 'DeFi dashboard', isUpdate: false },
    );

    assert.equal(view.headline, 'DeFi dashboard built · shipping incomplete');
    assert.equal(view.workspaceStatus, 'degraded');
    assert.match(view.completionNote, /not shipped/i);
    assert.ok(view.statusLines.some((line) => /not pushed/i.test(line)));
    assert.ok(view.statusLines.some((line) => /GitHub push did not complete/i.test(line)));
  });

  it('requires verified deployment evidence before claiming a web ship', () => {
    const unverified = deriveLandingOutcome(
      {
        githubRepoName: 'Xroga/defi-test',
        githubPushConfirmed: true,
        fullyShipped: true,
        deployUrl: 'https://defi-test.vercel.app',
        deployVerified: false,
      },
      { projectName: 'DeFi dashboard', isUpdate: false },
    );
    assert.equal(unverified.fullyShipped, false);
    assert.notEqual(unverified.workspaceStatus, 'live');

    const verified = deriveLandingOutcome(
      {
        githubRepoName: 'Xroga/defi-test',
        githubPushConfirmed: true,
        fullyShipped: true,
        deployUrl: 'https://defi-test.vercel.app',
        deployVerified: true,
      },
      { projectName: 'DeFi dashboard', isUpdate: false },
    );
    assert.equal(verified.headline, 'Shipped DeFi dashboard');
    assert.equal(verified.workspaceStatus, 'live');
  });

  it('deduplicates persisted blocker evidence', () => {
    const view = deriveLandingOutcome(
      {
        buildOk: false,
        shipOutcome: { blockers: ['Compile failed'] },
        shipBlockers: ['Compile failed'],
      },
      { projectName: 'Project', isUpdate: false },
    );
    assert.deepEqual(view.blockers, ['Compile failed']);
  });

  it('recognizes the legacy fabricated live fallback', () => {
    assert.equal(isLegacyFabricatedLiveText('🎉 YOUR PROJECT IS LIVE!'), true);
    assert.equal(isLegacyFabricatedLiveText('Shipped Project'), false);
  });

  it('does not read a missing build claim as a passing build', () => {
    // The pre-QA preview no longer sends `buildOk`, because at that point nothing has
    // compiled. The old `output.buildOk !== false` turned that absence into a pass.
    const view = deriveLandingOutcome(
      { githubRepoName: 'Xroga/defi-test', githubPushConfirmed: false },
      { projectName: 'DeFi dashboard', isUpdate: false },
    );
    assert.doesNotMatch(view.headline, /preview ready · not shipped/i);
  });

  it('separates "not checked yet" from "the checks failed"', () => {
    const unverified = deriveLandingOutcome(
      { verificationState: 'generated_unverified', githubPushConfirmed: false },
      { projectName: 'DeFi dashboard', isUpdate: false },
    );
    assert.equal(unverified.headline, 'DeFi dashboard preview ready · not verified');
    assert.match(unverified.completionNote, /nothing has been installed, compiled or tested/i);
    assert.match(unverified.terminalLine, /checks not run yet/i);
    assert.equal(unverified.fullyShipped, false);

    const failed = deriveLandingOutcome(
      { buildOk: false, shipBlockers: ['Compile failed'] },
      { projectName: 'DeFi dashboard', isUpdate: false },
    );
    assert.match(failed.headline, /needs attention/i);
    assert.equal(failed.workspaceStatus, 'degraded');
  });

  it('never lets an unverified generated state claim a ship', () => {
    const view = deriveLandingOutcome(
      {
        verificationState: 'generated_unverified',
        fullyShipped: true,
        deployUrl: 'https://defi-test.vercel.app',
      },
      { projectName: 'DeFi dashboard', isUpdate: false },
    );
    // fullyShipped needs a confirmed push and a verified deploy, neither of which exist.
    assert.equal(view.fullyShipped, false);
    assert.notEqual(view.workspaceStatus, 'live');
    assert.doesNotMatch(view.terminalLine, /verified live/i);
  });
});

test('a verified live build that only waits for GitHub approval reads as live, not as unshipped', () => {
  const view = deriveLandingOutcome({ buildOk: true, handoffReady: true, deployUrl: 'https://site.example.com', deployVerified: true }, { projectName: 'Todo', isUpdate: false });
  assert.equal(view.headline, 'Todo is live');
  assert.equal(view.workspaceStatus, 'live');
  assert.match(view.completionNote, /Nothing has been written to GitHub/);
  const unverified = deriveLandingOutcome({ buildOk: true, deployUrl: 'https://site.example.com' }, { projectName: 'Todo', isUpdate: false });
  assert.notEqual(unverified.workspaceStatus, 'live');
});

test('a build that was not asked to publish reads as ready to preview', () => {
  const view = deriveLandingOutcome({ buildOk: true, handoffReady: true, previewOnly: true }, { projectName: 'Todo', isUpdate: false });
  assert.equal(view.headline, 'Todo is ready to preview');
  assert.deepEqual(view.statusLines, ['Preview only · nothing was published']);
});
