/**
 * Tests for the enabled universal execution path.
 *
 * The fallback rules carry most of the weight. A fallback is the easiest place to
 * reintroduce the failure this whole command removes — legacy would not error on a Rust
 * CLI, it would succeed at building a website — so most of these assert on refusing to
 * fall back rather than on the happy path.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { ProjectFile } from '../ai/patches.js';
import { readUniversalAgentFlags } from '../config/universalAgentFlags.js';
import {
  goalContractSchema,
} from '../ai/universal/goalContract.js';

import {
  createBuildContract,
} from './buildContract.js';
import { InMemoryUniversalStore, type Owner } from './universalPersistence.js';
import {
  canFallBack,
  executeUniversalRun,
  resumePolicy,
  type ExecutionAdapters,
} from './universalExecution.js';

const f = (path: string, content = ''): ProjectFile => ({ path, content });
const owner: Owner = { userId: 'user-1', projectId: 'demo-project' };

const enabled = readUniversalAgentFlags({
  UNIVERSAL_AGENT_ENABLED: 'enabled',
  UNIVERSAL_AGENT_ALLOWLIST: 'demo-project',
});
const shadow = readUniversalAgentFlags({ UNIVERSAL_AGENT_ENABLED: 'shadow' });
const off = readUniversalAgentFlags({});

const rustCrate: ProjectFile[] = [
  f('Cargo.toml', '[package]\nname = "csvjson"\nversion = "0.1.0"\n'),
  f('src/main.rs', 'fn main() { println!("ok"); }'),
  f('tests/cli.rs', '#[test]\nfn converts() { assert!(true); }'),
];

const adapters = (overrides: Partial<ExecutionAdapters> = {}): ExecutionAdapters => ({
  implement: async () => rustCrate,
  runValidation: async () => ({ exitCode: 0, stdout: '', stderr: '' }),
  review: async () => ({ approved: true, findings: [] }),
  commit: async () => ({ commitSha: 'abc123def456' }),
  ...overrides,
});

describe('routing controls whether anything happens at all', () => {
  it('does nothing when the flag is off', async () => {
    const result = await executeUniversalRun({
      prompt: 'Build a Rust CLI that converts CSV files to JSON',
      owner, runId: 'run-1', flags: off,
      adapters: adapters({ implement: async () => { throw new Error('must not implement'); } }),
    });
    assert.equal(result.outcome, 'not_selected');
    assert.equal(result.mutationBegan, false);
  });

  it('does nothing in shadow mode, because shadow never writes', async () => {
    const result = await executeUniversalRun({
      prompt: 'Build a Rust CLI that converts CSV files to JSON',
      owner, runId: 'run-1', flags: shadow,
      adapters: adapters({ commit: async () => { throw new Error('must not commit'); } }),
    });
    assert.equal(result.outcome, 'not_selected');
    assert.equal(result.commitSha, null);
  });

  it('runs for an allowlisted project when enabled', async () => {
    const result = await executeUniversalRun({
      prompt: 'Build a Rust CLI that converts CSV files to JSON',
      owner, runId: 'run-1', flags: enabled, adapters: adapters(),
    });
    assert.equal(result.outcome, 'completed');
  });
});

describe('typed implementation failures remain truthful at the public boundary', () => {
  it('surfaces sanitized capacity detail without provider identity or a false safety label', async () => {
    const result = await executeUniversalRun({
      prompt: 'Build a Rust CLI that converts CSV files to JSON',
      owner,
      runId: 'run-typed-implementation-failure',
      flags: enabled,
      adapters: adapters({
        implement: async () => {
          throw Object.assign(new Error('openrouter internal response'), {
            code: 'SOFTWARE_IMPLEMENTATION_FAILED',
            safeReasons: ['implementation capacity was unavailable'],
          });
        },
      }),
    });

    assert.equal(result.outcome, 'failed');
    assert.match(result.reason, /implementation capacity was unavailable/);
    assert.match(result.reason, /no repository changes were published/);
    assert.doesNotMatch(result.reason, /openrouter|safety/i);
  });

  it('never accepts an unchanged existing product as a successful implementation', async () => {
    const existingFiles = [
      f('index.html', '<h1>Previous product</h1>'),
      f('tests/app.test.js', 'assertPreviousProduct()'),
    ];
    let validationCalls = 0;
    let reviewCalls = 0;

    const result = await executeUniversalRun({
      prompt: 'Create a different responsive appointment application with tests',
      owner,
      runId: 'run-no-op-implementation',
      flags: enabled,
      existingFiles,
      adapters: adapters({
        implement: async () => existingFiles,
        repair: undefined,
        runValidation: async () => {
          validationCalls += 1;
          return { exitCode: 0, stdout: 'old tests pass', stderr: '' };
        },
        review: async () => {
          reviewCalls += 1;
          return { approved: true, findings: [] };
        },
      }),
    });

    assert.equal(result.outcome, 'failed');
    assert.equal(result.phaseReached, 'implementation');
    assert.match(result.reason, /did not change the project/i);
    assert.deepEqual(result.blockers, ['No project changes were produced.']);
    assert.equal(validationCalls, 0, 'old-project checks must not validate a new request');
    assert.equal(reviewCalls, 0);
    assert.equal(result.mutationBegan, false);
  });

  it('gives the same run one bounded repair for a no-op implementation', async () => {
    const existingFiles = [f('index.html', '<h1>Previous product</h1>')];
    let repairCalls = 0;

    const result = await executeUniversalRun({
      prompt: 'Create a responsive appointment application',
      owner,
      runId: 'run-no-op-repair',
      flags: enabled,
      existingFiles,
      adapters: adapters({
        implement: async () => existingFiles,
        repair: async ({ failures, files }) => {
          repairCalls += 1;
          assert.match(failures[0] ?? '', /no project changes/i);
          assert.deepEqual(files, existingFiles);
          return [f('index.html', '<h1>Appointment booking</h1>')];
        },
      }),
    });

    assert.equal(repairCalls, 1);
    assert.equal(result.outcome, 'completed');
    assert.ok(result.evidence.some((entry) =>
      entry.phase === 'repair' && /no-op implementation repaired/i.test(entry.statement),
    ));
  });
});

describe('a complete enabled run', () => {
  it('walks every phase and produces an exact commit', async () => {
    const result = await executeUniversalRun({
      prompt: 'Build a Rust CLI that converts CSV files to JSON',
      owner, runId: 'run-1', flags: enabled, adapters: adapters(),
      store: new InMemoryUniversalStore(),
    });

    assert.equal(result.outcome, 'completed');
    assert.equal(result.phaseReached, 'complete');
    assert.equal(result.commitSha, 'abc123def456');
    assert.equal(result.mutationBegan, true);

    const phases = result.evidence.map((entry) => entry.phase);
    for (const phase of ['routing', 'spec', 'architecture', 'security', 'planning', 'implementation', 'validation', 'review', 'commit']) {
      assert.ok(phases.includes(phase as never), `phase ${phase} produced no evidence`);
    }
    const publicEvidence = JSON.stringify(result.evidence);
    assert.doesNotMatch(publicEvidence, /model=/i);
    assert.doesNotMatch(publicEvidence, /glm|deepseek|kimi|grok|moonshot|zhipu|openrouter/i);
    assert.match(publicEvidence, /role=implementation attempts=1/);
  });

  it(
  'does not publish when BuildContract says publication was not requested even when a commit adapter exists',
  async () => {
    let commitCalled =
      false;

    const goal =
      goalContractSchema.parse({
        version:
          '1.0',

        goal:
          'Build a Rust CLI',

        desiredOutcome:
          'A working Rust CLI',

        semanticIntent:
          'MODIFY',

        publicationRequirement:
          'NONE',

        deploymentRequirement:
          'NONE',

        confidence:
          1,
      });

    const buildContract =
      createBuildContract({
        projectId:
          owner.projectId,

        runId:
          'run-no-publication',

        sourcePrompt:
          'Build a Rust CLI',

        goal,

        existingFileCount:
          0,
      });

    const result =
      await executeUniversalRun({
        prompt:
          'Build a Rust CLI that converts CSV files to JSON',

        buildContract,

        owner,

        runId:
          'run-no-publication',

        flags:
          enabled,

        adapters:
          adapters({
            commit:
              async () => {
                commitCalled =
                  true;

                return {
                  commitSha:
                    'must-not-happen',
                };
              },
          }),
      });

    assert.equal(
      result.outcome,
      'completed',
    );

    assert.equal(
      result.commitSha,
      null,
    );

    assert.equal(
      result.publication
        ?.status,
      'not_requested',
    );

    assert.equal(
      commitCalled,
      false,
    );
  },
);

  it('derives security controls for what it is actually building', async () => {
    const result = await executeUniversalRun({
      prompt: 'Build a Rust CLI that converts CSV files to JSON',
      owner, runId: 'run-1', flags: enabled, adapters: adapters(),
    });
    const ids = result.securityControls.map((control) => control.id);
    assert.ok(ids.includes('sec:process-execution'));
    assert.ok(!ids.includes('sec:csrf'), 'a CLI gets no browser controls');
  });

  it('persists the spec and plan for a later follow-up', async () => {
    // §51 depends on this: a follow-up must load the spec rather than re-derive it.
    const store = new InMemoryUniversalStore();
    await executeUniversalRun({
      prompt: 'Build a Rust CLI that converts CSV files to JSON',
      owner, runId: 'run-1', flags: enabled, adapters: adapters(), store,
    });

    const spec = await store.loadLatestSpec(owner);
    const plan = await store.loadLatestPlan(owner);
    assert.ok(spec, 'the spec must be persisted');
    assert.ok(spec!.surfaces.some((declaration) => declaration.surface === 'cli'));
    assert.ok(plan, 'the plan must be persisted');
  });

  it('claims verification from evidence rather than from finishing', async () => {
    const result = await executeUniversalRun({
      prompt: 'Build a Rust CLI that converts CSV files to JSON',
      owner, runId: 'run-1', flags: enabled, adapters: adapters(),
    });
    assert.equal(result.verified, true);
    assert.match(result.reason, /every planned validation ran/);
  });

  it('completes without claiming verification when no test ran', async () => {
    // A repository with no test command produces none. Passing then proves only that the
    // toolchain executed.
    const result = await executeUniversalRun({
      prompt: 'Build a TypeScript library',
      owner, runId: 'run-1', flags: enabled,
      adapters: adapters({ implement: async () => [f('package.json', '{"name":"lib","scripts":{"build":"tsc"}}')] }),
    });
    assert.equal(result.outcome, 'completed');
    assert.equal(result.verified, false);
    assert.match(result.reason, /no test command ran/);
  });
});

describe('falling back to legacy is tightly bounded', () => {
  // The easiest place to reintroduce the failure this command removes: legacy would not
  // error on a Rust CLI, it would succeed at building a website.
  it('refuses fallback for a product legacy cannot build', () => {
    const verdict = canFallBack({ mutationBegan: false, surfaces: ['cli'] });
    assert.equal(verdict.allowed, false);
    assert.match(verdict.reason, /succeed at building the wrong product rather than fail/);
  });

  it('refuses fallback once anything has been written', () => {
    const verdict = canFallBack({ mutationBegan: true, surfaces: ['web_frontend'] });
    assert.equal(verdict.allowed, false);
    assert.match(verdict.reason, /half-built by two different pipelines/);
  });

  it('refuses fallback when no surface is known', () => {
    const verdict = canFallBack({ mutationBegan: false, surfaces: [] });
    assert.equal(verdict.allowed, false);
    assert.match(verdict.reason, /how an unfamiliar request becomes a website/);
  });

  it('allows fallback only for a web product before any write', () => {
    assert.equal(canFallBack({ mutationBegan: false, surfaces: ['web_frontend'] }).allowed, true);
    assert.equal(canFallBack({ mutationBegan: false, surfaces: ['mobile_app'] }).allowed, true);
  });

  it('fails rather than falling back when a Rust build breaks mid-implementation', async () => {
    const result = await executeUniversalRun({
      prompt: 'Build a Rust CLI that converts CSV files to JSON',
      owner, runId: 'run-1', flags: enabled,
      adapters: adapters({ implement: async () => { throw new Error('model unavailable'); } }),
    });

    assert.equal(result.outcome, 'failed', 'must not fall back for a CLI');
    assert.match(result.reason, /cannot build cli/);
    assert.equal(result.commitSha, null);
  });

  it('may fall back for a web product that fails before any write', async () => {
    const result = await executeUniversalRun({
      prompt: 'Build a marketing website with a pricing page',
      owner, runId: 'run-1', flags: enabled,
      adapters: adapters({ implement: async () => { throw new Error('model unavailable') } }),
    });
    assert.equal(result.outcome, 'fell_back_to_legacy');
    assert.equal(result.mutationBegan, false);
  });
});

describe('refusal and blocking short-circuit before implementation', () => {
  it('refuses an unintelligible request without implementing anything', async () => {
    let implemented = false;
    const result = await executeUniversalRun({
      prompt: 'make it better', owner, runId: 'run-1', flags: enabled,
      adapters: adapters({ implement: async () => { implemented = true; return []; } }),
    });

    assert.equal(result.outcome, 'refused');
    assert.equal(implemented, false, 'nothing may be generated for a request nobody understood');
    assert.equal(result.mutationBegan, false);
  });

  it('blocks when no adapter can build the selected language', async () => {
    let implemented = false;
    const result = await executeUniversalRun({
      prompt: 'Build a Go API for managing tasks', owner, runId: 'run-1', flags: enabled,
      adapters: adapters({ implement: async () => { implemented = true; return []; } }),
    });

    assert.equal(result.outcome, 'blocked');
    assert.equal(implemented, false);
    assert.ok(result.blockers.length > 0);
  });
});

describe('validation, repair and review gate the commit', () => {
  it('does not commit when validation fails', async () => {
    let committed = false;
    const result = await executeUniversalRun({
      prompt: 'Build a Rust CLI that converts CSV files to JSON',
      owner, runId: 'run-1', flags: enabled,
      adapters: adapters({
        runValidation: async () => ({ exitCode: 1, stdout: '', stderr: 'error[E0308]: mismatched types' }),
        commit: async () => { committed = true; return { commitSha: 'x' }; },
      }),
    });

    assert.equal(result.outcome, 'failed');
    assert.equal(committed, false);
    assert.equal(result.mutationBegan, false);
  });

  it('runs a bounded repair and revalidates', async () => {
    // Keyed on whether the repair has run rather than on a call count: validation stops at
    // the first real failure, so the number of commands in a pass is not fixed.
    let repaired = false;
    const result = await executeUniversalRun({
      prompt: 'Build a Rust CLI that converts CSV files to JSON',
      owner, runId: 'run-1', flags: enabled,
      adapters: adapters({
        runValidation: async () =>
          repaired
            ? { exitCode: 0, stdout: '', stderr: '' }
            : { exitCode: 1, stdout: '', stderr: 'error[E0308]: mismatched types' },
        repair: async () => { repaired = true; return rustCrate; },
      }),
    });

    assert.equal(result.outcome, 'completed');
    assert.ok(result.evidence.some((entry) => entry.phase === 'repair'));
  });

  it('hands repair the actionable validation tail rather than setup chatter', async () => {
    let received = '';
    const chatter = 'downloading package '.repeat(400);
    const result = await executeUniversalRun({
      prompt: 'Build a Rust CLI that converts CSV files to JSON',
      owner, runId: 'run-actionable-tail', flags: enabled,
      adapters: adapters({
        runValidation: async () => ({
          exitCode: 1,
          stdout: '',
          stderr: `${chatter}\nImportError: cannot import name 'render' from 'module'`,
        }),
        repair: async ({ failures }) => { received = failures[0] ?? ''; return null; },
      }),
    });

    assert.equal(result.outcome, 'failed');
    assert.match(received, /ImportError: cannot import name 'render'/);
    assert.ok(received.length <= 4_100, 'repair evidence must stay bounded');
  });

  it('does not commit when review blocks', async () => {
    let committed = false;
    const result = await executeUniversalRun({
      prompt: 'Build a Rust CLI that converts CSV files to JSON',
      owner, runId: 'run-1', flags: enabled,
      adapters: adapters({
        review: async () => ({ approved: false, findings: ['a credential is written into source'] }),
        commit: async () => { committed = true; return { commitSha: 'x' }; },
      }),
    });

    assert.equal(result.outcome, 'failed');
    assert.equal(committed, false);
    assert.match(result.reason, /credential is written into source/);
  });

  it('does not fall back after a review failure', async () => {
    // Review failing means the generated code has a problem; legacy would not fix it.
    const result = await executeUniversalRun({
      prompt: 'Build a marketing website with a pricing page',
      owner, runId: 'run-1', flags: enabled,
      adapters: adapters({ review: async () => ({ approved: false, findings: ['xss in template'] }) }),
    });
    assert.equal(result.outcome, 'failed');
    assert.notEqual(result.outcome, 'fell_back_to_legacy');
  });
});

describe('an interrupted run resumes on the path that started it', () => {
  it('resumes universally once anything was written', () => {
    const policy = resumePolicy({ mutationBegan: true, commitSha: null, phaseReached: 'commit' });
    assert.equal(policy.resumeUniversally, true);
    assert.match(policy.reason, /must continue on the path that started it/);
  });

  it('resumes universally once a spec and plan exist', () => {
    // Resuming elsewhere would discard them and re-derive a different product.
    const policy = resumePolicy({ mutationBegan: false, commitSha: null, phaseReached: 'architecture' });
    assert.equal(policy.resumeUniversally, true);
  });

  it('leaves a run that never got past routing free to take either path', () => {
    const policy = resumePolicy({ mutationBegan: false, commitSha: null, phaseReached: 'routing' });
    assert.equal(policy.resumeUniversally, false);
  });
});

describe('security problems a passing build brings in', () => {
  const weak = [...rustCrate, f('tools/a.js', 'exec(req.query.x)')], mended = [...rustCrate, f('tools/a.js', 'run()')], broken = [...rustCrate, f('tools/a.js', 'broken')];
  const go = async (repairWith: ProjectFile[] | null) => {
    const seen: string[][] = [];
    let reviewed: readonly ProjectFile[] = [];
    const result = await executeUniversalRun({
      prompt: 'Build a Rust CLI that converts CSV files to JSON', owner, runId: `run-inspect-${repairWith?.at(-1)?.content ?? 'none'}`, flags: enabled,
      adapters: adapters({
        implement: async () => weak,
        runValidation: async (_validation, files) => ({ exitCode: JSON.stringify(files ?? '').includes('broken') ? 1 : 0, stdout: '', stderr: '' }),
        inspect: async (files) => ({ problems: files.some((file) => file.content?.includes('exec(')) ? ['tools/a.js runs a command'] : [], notes: [] }),
        repair: async ({ failures }) => { seen.push([...failures]); return repairWith; },
        review: async (files) => { reviewed = files; return { approved: true, findings: [] }; },
      }),
    });
    return { result, seen, tool: reviewed.find((file) => file.path === 'tools/a.js')?.content };
  };

  it('are repaired once and the mended files go on', async () => {
    const { result, seen, tool } = await go(mended);
    assert.equal(result.outcome, 'completed', result.reason);
    assert.deepEqual(seen, [['tools/a.js runs a command']]);
    assert.equal(tool, 'run()');
  });

  it('never cost a working build: a repair that breaks it, or does nothing, leaves the working files', async () => {
    for (const outcome of [broken, null]) {
      const { result, tool } = await go(outcome);
      assert.equal(result.outcome, 'completed', result.reason);
      assert.equal(tool, 'exec(req.query.x)');
    }
  });
});
