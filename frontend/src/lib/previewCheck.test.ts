import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CHECK_SANDBOX, previewCheckDocument, previewCheckHeadline, readPreviewCheckReport } from './previewCheck';
import { Script } from 'node:vm';

test('the guard runs before the built site, and every script in the check parses', () => {
  const page = previewCheckDocument('<button id="go">Go</button>', '', 'window.siteRan = true;', 'n1');
  assert.ok(page.indexOf('__xrogaErrors=[]') < page.indexOf('window.siteRan'));
  assert.ok(page.indexOf("xrogaCheck:\"n1\"") < page.indexOf('window.siteRan'));
  for (const [, script] of page.matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => new Script(script!));
});

test('the check runs in the sealed preview frame and reads the answer defensively', () => {
  // No origin, popups or dialogs, and every form submission and link is stopped.
  assert.equal(CHECK_SANDBOX, 'allow-scripts allow-forms');
  const guarded = previewCheckDocument('<a href="#x">x</a>', '', '', 'n2');
  assert.match(guarded, /addEventListener\('submit',function\(e\)\{e\.preventDefault\(\)\}/);
  assert.match(guarded, /var to=a\.getAttribute\('href'\);e\.preventDefault\(\);/);
  const view = readFileSync(new URL('../components/terminal/PreviewCheck.tsx', import.meta.url), 'utf8');
  assert.match(view, /sandbox=\{CHECK_SANDBOX\}/);
  assert.match(view, /event\.source !== frame\.current\?\.contentWindow \|\| event\.data\?\.xrogaCheck !== nonce/);
  assert.equal(readPreviewCheckReport({ pressed: '3' }), undefined);
  const report = readPreviewCheckReport({ pressed: 999, failed: [{ name: 'Save', error: 'x'.repeat(500) }], quiet: [], loadErrors: [] })!;
  assert.equal(report.pressed, 40);
  assert.equal(report.failed[0]!.error.length, 160);
});

test('the result says plainly what was found', () => {
  assert.equal(previewCheckHeadline({ pressed: 1, failed: [], quiet: [], loadErrors: [] }), 'Tried 1 control in your browser: no script errors');
  assert.equal(previewCheckHeadline({ pressed: 4, failed: [{ name: 'a', error: 'b' }], quiet: [], loadErrors: ['c'] }), 'Tried 4 controls in your browser: 2 script errors found');
});
