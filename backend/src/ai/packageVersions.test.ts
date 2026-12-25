import assert from 'node:assert/strict';
import test from 'node:test';
import { forgetPackages, packageReport } from './packageAdvisories.js';
import { packagesOf } from './packagesAdded.js';
import { meets, resolveVersion } from './packageVersions.js';

const wanted = (files: Record<string, string>, base?: Record<string, string>) => packagesOf(files, base).map((item) => `${item.kind} ${item.name} ${item.wants}${item.dev ? ' dev' : ''}`);

test('the package lists of every language are read, without what comes from a folder or a repository', () => {
  assert.deepEqual(wanted({ 'go.mod': 'module x\ngo 1.22\nrequire (\n\tgithub.com/gin-gonic/gin v1.7.0\n\tgolang.org/x/net v0.10.0 // indirect\n)\nrequire github.com/a/b v1.0.0\nreplace github.com/a/b => ../b\n' }), ['go github.com/gin-gonic/gin v1.7.0', 'go golang.org/x/net v0.10.0']);
  assert.deepEqual(wanted({ 'Cargo.toml': '[package]\nname = "x"\nversion = "0.1.0"\n[dependencies]\nserde = { version = "1", features = ["derive"] }\nlocal = { path = "../l" }\n[dependencies.tokio]\nversion = "1.30"\n[dev-dependencies]\ntempfile = "3"\n' }), ['cargo serde 1', 'cargo tokio 1.30', 'cargo tempfile 3 dev']);
  assert.deepEqual(wanted({ Gemfile: "gem 'rails', '~> 6.0.0', '>= 6.0.3'\ngem \"pg\"\ngem 'mine', path: '../mine'\n" }), ['rubygems rails ~> 6.0.0, >= 6.0.3', 'rubygems pg ']);
  assert.deepEqual(wanted({ 'composer.json': '{"require":{"php":"^8.1","ext-json":"*","a/b":"^8.0"},"require-dev":{"c/d":"2.*"}}' }), ['packagist a/b ^8.0', 'packagist c/d 2.* dev']);
  assert.deepEqual(wanted({ 'src/A.csproj': '<Project><ItemGroup><PackageReference Include="A.B" Version="12.0.1" /><PackageReference Include="Dapper"><Version>2.0.30</Version></PackageReference></ItemGroup></Project>' }), ['nuget A.B 12.0.1', 'nuget Dapper 2.0.30']);
  assert.deepEqual(wanted({ 'pom.xml': '<project><properties><l.v>2.14.0</l.v></properties><dependencies><dependency><groupId>g.x</groupId><artifactId>core</artifactId><version>${l.v}</version></dependency><dependency><groupId>g</groupId><artifactId>none</artifactId></dependency></dependencies></project>' }), ['maven g.x:core 2.14.0']);
  assert.deepEqual(wanted({ 'app/build.gradle.kts': 'dependencies {\n  implementation("com.google.guava:guava:31.0-jre")\n  testImplementation("junit:junit:4.12")\n}' }), ['maven com.google.guava:guava 31.0-jre', 'maven junit:junit 4.12 dev']);
  assert.deepEqual(wanted({ 'pyproject.toml': '[project]\nname = "x"\ndependencies = [\n  "flask==2.2.0",\n  "requests[socks]>=2.0",\n]\n[tool.poetry.dependencies]\npython = "^3.11"\nhttpx = "^0.27"\n' }), ['pypi flask 2.2.0', 'pypi requests >=2.0', 'pypi httpx ~=0.27']);
  assert.deepEqual(wanted({ 'go.mod': 'require a.io/b v1.0.0\nrequire a.io/c v1.1.0' }, { 'go.mod': 'require a.io/b v1.0.0' }), ['go a.io/c v1.1.0'], 'only what a change adds');
});

test('a wish is read as its own language means it', () => {
  const yes: Array<[string, string, Parameters<typeof meets>[2]]> = [['1.9.0', '1.2', 'cargo'], ['0.2.9', '^0.2.3', 'cargo'], ['6.0.6', '~> 6.0.0', 'rubygems'], ['7.9', '~> 7.0', 'rubygems'], ['8.83.0', '^8.0', 'packagist'], ['2.5.1', '2.*', 'packagist'], ['9.1', '^8.0 || ^9.0', 'packagist'], ['1.5.0', '>=1.2, <2.0', 'cargo'], ['3.1', '*', 'packagist']];
  const no: typeof yes = [['2.0.0', '1.2', 'cargo'], ['0.3.0', '^0.2.3', 'cargo'], ['6.1.0', '~> 6.0.0', 'rubygems'], ['8.0', '~> 7.0', 'rubygems'], ['9.0', '^8.0', 'packagist'], ['2.0.0', '>=1.2, <2.0', 'cargo']];
  for (const one of yes) assert.equal(meets(...one), true, one.join(' '));
  for (const one of no) assert.equal(meets(...one), false, one.join(' '));
  assert.equal(meets('1.0', 'whatever is new', 'cargo'), undefined);
});

test('the version that would be installed is found, an invented name is missing, and a private Go or Java name is only unknown', async () => {
  const gives = (text: string, status = 200) => async () => new Response(text, { status });
  const crate = [['1.0.0'], ['1.4.2'], ['1.5.0', true], ['2.0.0']].map(([vers, yanked]) => JSON.stringify({ vers, yanked })).join('\n');
  assert.deepEqual(await resolveVersion({ kind: 'cargo', name: 'x', wants: '1' }, gives(crate)), { state: 'found', version: '1.4.2' }, 'not one that was taken back');
  assert.deepEqual(await resolveVersion({ kind: 'cargo', name: 'x', wants: '3' }, gives(crate)), { state: 'no-version' });
  assert.deepEqual(await resolveVersion({ kind: 'nuget', name: 'X', wants: '1.1.0' }, gives('{"versions":["1.0.0","1.2.0","2.0.0-beta","2.0.0"]}')), { state: 'found', version: '1.2.0' }, '.NET takes the lowest that fits');
  assert.deepEqual(await resolveVersion({ kind: 'rubygems', name: 'x', wants: '' }, gives('', 404)), { state: 'missing' });
  assert.deepEqual(await resolveVersion({ kind: 'maven', name: 'g:a', wants: '1.0' }, async () => { throw new Error('asked'); }), { state: 'found', version: '1.0' });
  forgetPackages();
  const asked: string[] = [];
  const report = await packageReport([{ kind: 'go', name: 'corp.example/private', wants: 'v1.0.0' }, { kind: 'cargo', name: 'no-such', wants: '1' }], (async (url: string, init?: RequestInit) => { asked.push(`${url} ${typeof init?.body === 'string' ? init.body : ''}`); return url.includes('osv') ? new Response('{}') : new Response('', { status: 404 }); }) as unknown as typeof fetch);
  assert.match(report.problems[0]!, /no package named “no-such” on crates\.io/);
  assert.equal(report.problems.length, 1);
  assert.ok(asked.some((one) => one.includes('"ecosystem":"Go"') && one.includes('"version":"1.0.0"')));
  forgetPackages();
});

test('the packages of a Dart app and an Elixir app are read, and what lies in a folder or repository is not looked up', async () => {
  const pubspec = 'name: app\ndependencies:\n  flutter:\n    sdk: flutter\n  http: ^0.13.0 # calls\n  dio: ">=4.0.0 <5.0.0"\n  mine:\n    path: ../mine\n  path: any\n\ndev_dependencies:\n  test: 1.2.0\nflutter:\n  uses-material-design: true\n';
  assert.deepEqual(packagesOf({ 'pubspec.yaml': pubspec }), [{ kind: 'pub', name: 'http', wants: '^0.13.0' }, { kind: 'pub', name: 'dio', wants: '>=4.0.0 <5.0.0' }, { kind: 'pub', name: 'path', wants: '' }, { kind: 'pub', name: 'test', wants: '1.2.0', dev: true }]);
  assert.deepEqual(packagesOf({ 'mix.exs': 'defp deps do\n [\n  {:plug, "~> 1.3"},\n  {:jason, ">= 1.0.0 and < 2.0.0"},\n  # {:old, "~> 1.0"},\n  {:credo, "~> 1.7", only: [:dev, :test], runtime: false},\n  {:own, "~> 1.0", path: "../own"},\n  {:fork, github: "a/b"}\n ]\nend' }), [{ kind: 'hex', name: 'plug', wants: '~> 1.3' }, { kind: 'hex', name: 'jason', wants: '>= 1.0.0, < 2.0.0' }, { kind: 'hex', name: 'credo', wants: '~> 1.7', dev: true }]);
  const gives = (body: unknown) => async () => new Response(JSON.stringify(body));
  assert.deepEqual(await resolveVersion({ kind: 'pub', name: 'http', wants: '^0.13.0' }, gives({ versions: [{ version: '0.13.0' }, { version: '0.13.6' }, { version: '0.13.7', retracted: true }, { version: '1.2.0' }] })), { state: 'found', version: '0.13.6' });
  assert.deepEqual(await resolveVersion({ kind: 'hex', name: 'plug', wants: '~> 1.3' }, gives({ releases: [{ version: '2.0.0' }, { version: '1.9.0' }, { version: '1.8.0' }, { version: '1.10.0-rc.1' }], retirements: { '1.9.0': { reason: 'security' } } })), { state: 'found', version: '1.8.0' });
});
