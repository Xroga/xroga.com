import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { lucideNameForText } from './textIcons';

const require = createRequire(import.meta.url);
const lucide = path.dirname(require.resolve('lucide-react/package.json'));
const loadKnown = async (): Promise<Set<string>> => new Set(Object.keys(((await import(pathToFileURL(path.join(lucide, 'dynamicIconImports.mjs')).href)) as { default: Record<string, unknown> }).default));

test('every icon the synonym table names exists in the installed Lucide', async () => {
  const known = await loadKnown();
  const source = readFileSync(new URL('./textIcons.ts', import.meta.url), 'utf8');
  const table = source.slice(source.indexOf('const SYNONYMS'), source.indexOf('};', source.indexOf('const SYNONYMS')));
  const missing = [...table.matchAll(/:\s*'([a-z0-9-]+)'/g)].map(m => m[1]!).filter(name => !known.has(name));
  assert.deepEqual(missing, []);
});

test('steps about different things get different fitting pictures', async () => {
  const known = await loadKnown();
  const pick = (text: string) => lucideNameForText(text, known);
  assert.equal(pick('Comparing flight prices to Dubai'), 'plane');
  assert.equal(pick('Reading your invoice'), 'receipt');
  assert.equal(pick('Updating the graphics driver'), 'cpu');
  assert.equal(pick('Checking the weather forecast'), 'cloud-sun');
  assert.equal(pick('Looking for a recipe'), 'utensils');
  assert.equal(pick('Opening the credit card page'), 'credit-card');
  assert.equal(pick('Reading the passport rules'), 'id-card');
});

test('a plain icon name works without a synonym, and unrelated steps match nothing', async () => {
  const known = await loadKnown();
  assert.equal(lucideNameForText('Checking the battery', known), 'battery-medium');
  assert.equal(lucideNameForText('Drawing a rocket', known), 'pen-tool');
  assert.equal(lucideNameForText('Running 9 commands', known), undefined);
  assert.equal(lucideNameForText('Thinking', known), undefined);
  assert.equal(lucideNameForText('', known), undefined);
});

test('a word that is itself an icon name needs no table entry', async () => {
  const known = await loadKnown();
  assert.equal(lucideNameForText('Opening the umbrella shop', known), 'umbrella');
});
