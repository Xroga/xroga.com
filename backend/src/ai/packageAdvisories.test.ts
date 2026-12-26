import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { before, forgetPackages, packageReport } from './packageAdvisories.js';

beforeEach(forgetPackages);
const json = (value: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(value), { status });
const advisory = (id: string, fixed: string | undefined, severity = 'HIGH', aliases: string[] = []) => ({ id, aliases, summary: 'Bad thing', ...(severity ? { database_specific: { severity } } : {}), affected: [{ package: { name: 'lib', ecosystem: 'npm' }, ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }, ...(fixed ? [{ fixed }] : [])] }] }] });
/** Stands in for the public lists; it records every address and body asked. */
function lists(answers: { version?: string | null; status?: number; vulns?: unknown[]; registry?: number }) {
  const asked: string[] = [];
  const get = (async (url: string, init?: RequestInit) => {
    // The packages behind and the licences have their own test, packageGraph.test.ts.
    if (url.includes('deps.dev')) return json(url.endsWith(':dependencies') ? { nodes: [], error: '' } : { licenses: ['MIT'] });
    asked.push(`${url} ${typeof init?.body === 'string' ? init.body : ''}`);
    if (url.includes('jsdelivr')) return json({ version: answers.version === undefined ? '1.2.0' : answers.version }, answers.status ?? 200);
    if (url.includes('registry.npmjs')) return new Response(null, { status: answers.registry ?? 404 });
    return json({ vulns: answers.vulns });
  }) as unknown as typeof fetch;
  return { get, asked };
}
const lib = { kind: 'npm' as const, name: 'lib', wants: '^1.0.0' };

test('a grave problem with a mended version of the same kind is to be repaired, once', async () => {
  const { get, asked } = lists({ vulns: [advisory('GHSA-1', '1.4.0', 'HIGH', ['CVE-1']), advisory('PYSEC-1', '1.4.0', '', ['CVE-1']), advisory('GHSA-2', '1.10.0', 'CRITICAL'), advisory('GHSA-3', '1.3.0', 'LOW')] });
  const report = await packageReport([lib], get);
  assert.equal(report.problems.length, 1);
  assert.match(report.problems[0]!, /^lib 1\.2\.0 has a known security problem \(GHSA-1: Bad thing; GHSA-2: Bad thing\)\. Use version 1\.10\.0 or later\.$/);
  assert.equal(report.checked, 1);
  await packageReport([lib], get);
  assert.equal(asked.length, 2, 'the second look is answered from memory');
});

test('a problem solved only in a newer main version, or not at all, is told and not forced', async () => {
  const report = await packageReport([lib], lists({ vulns: [advisory('GHSA-1', '2.0.0')] }).get);
  assert.deepEqual(report.problems, []);
  assert.match(report.notes[0]!, /newer main version \(2\.0\.0\)/);
  forgetPackages();
  assert.match((await packageReport([lib], lists({ vulns: [advisory('GHSA-1', undefined)] }).get)).notes[0]!, /no solved version yet/);
});

test('an invented package and a version that does not exist are problems; a private name is only unchecked', async () => {
  assert.match((await packageReport([lib], lists({ status: 404 }).get)).problems[0]!, /no package named “lib” on npm/);
  forgetPackages();
  assert.match((await packageReport([lib], lists({ version: null }).get)).problems[0]!, /No published version of “lib” fits/);
  forgetPackages();
  const own = await packageReport([{ ...lib, name: '@company/lib' }], lists({ status: 404 }).get);
  assert.deepEqual([own.problems, own.unchecked, own.checked], [[], ['@company/lib'], 0]);
  forgetPackages();
  assert.deepEqual((await packageReport([lib], lists({ status: 404, registry: 200 }).get)).problems, [], 'one list not knowing it is not enough');
});

test('malicious packages are always a problem, other problems of build tools are not', async () => {
  const tool = { ...lib, dev: true };
  assert.deepEqual((await packageReport([tool], lists({ vulns: [advisory('GHSA-1', '1.4.0')] }).get)).problems, []);
  forgetPackages();
  assert.match((await packageReport([tool], lists({ vulns: [advisory('MAL-2026-1', undefined, '')] }).get)).problems[0]!, /reported as malicious \(MAL-2026-1\)\. Remove it/);
});

test('what could not be looked up is said, and a failure is not remembered', async () => {
  const down = (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch;
  assert.deepEqual(await packageReport([lib], down), { problems: [], notes: [], checked: 0, unchecked: ['lib'] });
  assert.equal((await packageReport([lib], lists({ vulns: [] }).get)).checked, 1);
  const slow = ((_url: string, init: RequestInit) => new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(new Error('late'))))) as unknown as typeof fetch;
  // Something must keep Node alive while its own timer, which does not, runs out.
  const awake = setInterval(() => {}, 1_000);
  assert.deepEqual((await packageReport([{ ...lib, name: 'slow' }], slow, 30)).unchecked, ['slow']);
  clearInterval(awake);
});

test('only names and versions leave, and a name that is no name is never asked for', async () => {
  const { get, asked } = lists({ vulns: [] });
  const report = await packageReport([{ ...lib, name: '../../etc/passwd' }, { ...lib, wants: '1.2.3' }], get);
  assert.deepEqual(report.unchecked, ['../../etc/passwd']);
  assert.deepEqual(asked, ['https://api.osv.dev/v1/query {"version":"1.2.3","package":{"name":"lib","ecosystem":"npm"}}']);
});

test('versions are ordered as numbers', () => {
  assert.deepEqual([before('1.9.0', '1.10.0'), before('2.0.0', '1.10.0'), before('1.0.0-rc.1', '1.0.0'), before('1.0.0', '1.0.0')], [true, false, true, false]);
});
