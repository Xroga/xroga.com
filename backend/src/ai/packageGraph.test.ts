import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { forgetPackages, packageReport } from './packageAdvisories.js';
import { licenceTerms } from './packageGraph.js';

beforeEach(forgetPackages);
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const problem = (id: string, name: string, fixed: string | undefined, severity = 'HIGH') => ({ id, summary: 'Bad thing', database_specific: { severity }, affected: [{ package: { name }, ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }, ...(fixed ? [{ fixed }] : [])] }] }] });
/** top 1.0.0 brings deep 6.7.0, which brings deeper 1.0.0. */
function lists(known: Record<string, ReturnType<typeof problem>[]>, licenses = ['MIT'], graphStatus = 200) {
  const asked: string[] = [], all = Object.values(known).flat();
  const get = (async (url: string, init?: RequestInit) => {
    asked.push(url);
    if (url.endsWith(':dependencies')) return json({ nodes: [['top', '1.0.0', 'SELF'], ['deep', '6.7.0', 'DIRECT'], ['deeper', '1.0.0', 'INDIRECT']].map(([name, version, relation]) => ({ versionKey: { name, version }, relation })), error: '' }, graphStatus);
    if (url.includes('deps.dev')) return json({ licenses });
    if (url.endsWith('querybatch')) return json({ results: (JSON.parse(init!.body as string) as { queries: Array<{ package: { name: string } }> }).queries.map((query) => ({ vulns: known[query.package.name]?.map(({ id }) => ({ id })) })) });
    if (url.includes('/vulns/')) return json(all.find((one) => url.endsWith(one.id)));
    return json({ vulns: known.top });
  }) as unknown as typeof fetch;
  return { get, asked };
}
const top = { kind: 'npm' as const, name: 'top', wants: '1.0.0' };

test('a grave problem in a package behind another is found, with the change that mends it', async () => {
  const { get, asked } = lists({ deep: [problem('GHSA-1', 'deep', '6.7.3'), problem('GHSA-2', 'deep', '6.7.1', 'LOW')] });
  const report = await packageReport([top], get);
  assert.deepEqual(report.problems, ['deep 6.7.0, which top brings along, has a known security problem (GHSA-1: Bad thing). Add "overrides": { "deep": "6.7.3" } to package.json, or use a newer top.']);
  assert.deepEqual([report.checked, report.nested, report.unchecked], [1, 2, []]);
  const first = asked.length;
  await packageReport([top], get);
  assert.equal(asked.length, first, 'the second look is answered from memory');
});

test('one that needs a new main version is told, a malicious one is always a problem', async () => {
  assert.match((await packageReport([top], lists({ deeper: [problem('GHSA-3', 'deeper', '2.0.0')] }).get)).notes[0]!, /deeper 1\.0\.0, which top brings along, .*small version change does not solve/);
  forgetPackages();
  assert.match((await packageReport([top], lists({ deeper: [problem('MAL-1', 'deeper', undefined, '')] }).get)).problems[0]!, /malicious \(MAL-1\)\. Remove top/);
});

test('a package that is to be changed anyway, or is only a build tool, is not followed', async () => {
  const { get, asked } = lists({ top: [problem('GHSA-9', 'top', '1.2.0')], deep: [problem('GHSA-1', 'deep', '6.7.3')] });
  assert.equal((await packageReport([top], get)).problems.length, 1);
  assert.ok(!asked.some((url) => url.endsWith(':dependencies')));
  forgetPackages();
  assert.deepEqual((await packageReport([{ ...top, dev: true }], lists({ deep: [problem('GHSA-1', 'deep', '6.7.3')] }).get)).problems, []);
});

test('what could not be followed is said, and what is known of the package itself still counts', async () => {
  const report = await packageReport([top], lists({}, ['MIT'], 500).get);
  assert.deepEqual([report.checked, report.nested, report.unchecked], [1, undefined, ['what top brings along']]);
});

test('licences that ask something of the person are told in plain words', async () => {
  assert.match((await packageReport([top], lists({}, ['AGPL-3.0-only']).get)).notes[0]!, /top \(AGPL-3\.0-only\) asks you to give everyone/);
  for (const free of ['MIT', 'Apache-2.0', 'MIT OR GPL-3.0-only', '(BSD-3-Clause AND MIT)', 'LGPL-3.0', 'MPL-2.0', 'ISC']) assert.equal(licenceTerms(free), undefined, free);
  assert.match(licenceTerms('CC-BY-NC-4.0')!, /commercial/);
  assert.match(licenceTerms('MIT AND GPL-2.0')!, /source/);
});
