import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

test('actual table component preserves captured model rows and safe identities in both layouts', () => {
  // The script writes only where it is told. Outside the maintenance runner it gets a folder of its own, removed again here.
  const own = process.env.XROGA_LOCAL_ARTIFACTS ? undefined : mkdtempSync(path.join(tmpdir(), 'xroga-table-'));
  try {
    const output = execFileSync(process.execPath, ['scripts/xroga/test-response-table-resources.mjs'], {
      encoding: 'utf8', timeout: 60_000, maxBuffer: 1_000_000, ...(own ? { env: { ...process.env, XROGA_LOCAL_ARTIFACTS: own } } : {}),
    });
    assert.match(output, /PASS: captured role table and stacked layout/);
  } finally { if (own) rmSync(own, { recursive: true, force: true }); }
});
