import assert from 'node:assert/strict';
import test from 'node:test';
import { packagesOf } from './packagesAdded.js';
import { resolveVersion } from './packageVersions.js';

const wanted = (files: Record<string, string>) => packagesOf(files).map((one) => [one.kind, one.name, one.wants].join(' '));

test('pods and Conda packages are read, leaving local ones alone', () => {
  assert.deepEqual(wanted({ 'Podfile.lock': 'PODS:\n  - Alamofire (5.9.1)\n  - Firebase/Core (10.0.0):\n    - FirebaseCore (~> 10.0)\n  - Mine (0.1.0)\n\nDEPENDENCIES:\n  - Alamofire\n  - Mine (from `../Mine`)\n\nSPEC REPOS:\n  trunk:\n    - Alamofire\n' }), ['cocoapods Alamofire 5.9.1', 'cocoapods Firebase 10.0.0']);
  assert.deepEqual(wanted({ 'Podfile': "target 'A' do\n  pod 'Alamofire', '~> 5.9'\n  pod 'Mine', :path => '../Mine'\n  # pod 'Old'\nend\n" }), ['cocoapods Alamofire ~> 5.9']);
  assert.deepEqual(wanted({ 'environment.yml': 'name: a\nchannels:\n  - conda-forge\ndependencies:\n  - python=3.12\n  - numpy=1.26\n  - scipy>=1.10\n  - other::thing\n  - pip:\n    - requests==2.32.3\n  - zlib\n' }), ['conda numpy 1.26', 'conda scipy >=1.10', 'pypi requests 2.32.3', 'conda zlib ']);
});

test('their versions come from their own lists', async () => {
  const pages: Record<string, string> = { 'https://cdn.cocoapods.org/all_pods_versions_d_a_2.txt': 'Other/1.0\nAlamofire/5.8.0/5.9.1\n', 'https://api.anaconda.org/package/anaconda/mkl': '{}' };
  const conda: Record<string, string[]> = { numpy: ['2.0.0', '1.26.4'] };
  const read = async (url: string, init?: RequestInit) => {
    if (url.includes('prefix.dev')) { const versions = conda[(JSON.parse(String(init!.body)) as { variables: { n: string } }).variables.n]; return new Response(JSON.stringify({ data: { package: versions ? { versions: { page: versions.map((version) => ({ version })) } } : null } })); }
    return url in pages ? new Response(pages[url]) : new Response('', { status: 404 });
  };
  const { createHash } = await import('node:crypto'), key = createHash('md5').update('Alamofire').digest('hex').slice(0, 3).split('').join('_');
  pages[`https://cdn.cocoapods.org/all_pods_versions_${key}.txt`] = 'Other/1.0\nAlamofire/5.8.0/5.9.1\n';
  assert.deepEqual(await resolveVersion({ kind: 'cocoapods', name: 'Alamofire', wants: '' }, read), { state: 'found', version: '5.9.1' });
  assert.deepEqual(await resolveVersion({ kind: 'conda', name: 'numpy', wants: '' }, read), { state: 'found', version: '2.0.0' });
  assert.deepEqual(await resolveVersion({ kind: 'conda', name: 'numpy', wants: '1.26' }, read), { state: 'found', version: '1.26.4' });
  assert.deepEqual(await resolveVersion({ kind: 'conda', name: 'mkl', wants: '' }, read), { state: 'unknown' }, 'it is in the other channel');
  assert.deepEqual(await resolveVersion({ kind: 'conda', name: 'nothing-here', wants: '' }, read), { state: 'missing' });
});
