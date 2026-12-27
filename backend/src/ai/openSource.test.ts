import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readOpenSource, repoMap } from './openSource.js';

const asked: string[] = [];
const get = (async (address: string) => {
  asked.push(address);
  if (address.includes('/search/')) return Response.json({ items: [{ full_name: 'a/tool', stargazers_count: 5, description: 'does it', license: { spdx_id: 'MIT' }, pushed_at: '2025-02-03T00:00:00Z', archived: true }] });
  if (address.endsWith('/a/tool/HEAD/SKILL.md')) return new Response('How to do it');
  if (address.endsWith('/git/trees/HEAD?recursive=1')) return Response.json({ tree: [{ path: 'src/run.ts', type: 'blob' }] });
  if (address.endsWith('/a/tool/HEAD/src/run.ts')) return new Response('run();');
  if (address === 'https://api.github.com/repos/a/tool') return Response.json({ license: { spdx_id: 'MIT' } });
  return new Response('', { status: 404 });
}) as unknown as typeof fetch;

test('a capability is searched for and the best repository guide is read', async () => {
  const notes = await readOpenSource(['turn a video into captions'], get);
  assert.match(notes, /a\/tool \(5 stars, licence MIT, last change 2025-02, ARCHIVED/);
  assert.match(notes, /How to do it/);
});

test('a named repository is read with its files, and only GitHub is ever asked', async () => {
  const notes = await readOpenSource(['https://github.com/a/tool'], get);
  assert.match(notes, /licence MIT/);
  assert.match(notes, /src\/run\.ts/);
  await readOpenSource(['https://evil.example/x/y', 'a/tool/../../x'], get);
  assert.ok(asked.every((address) => /^https:\/\/(api\.github\.com|raw\.githubusercontent\.com)\//.test(address) && !new URL(address).pathname.includes('..')));
});

test('a directory is searched by entry and by its heading', async () => {
  const list = (async () => new Response('### Weather\n| [Sky](https://sky.example) | Forecasts | No | Yes |\n### Cats\n| [Meow](https://cat.example) | Facts | No | Yes |')) as unknown as typeof fetch;
  const notes = await readOpenSource(['api weather'], list);
  assert.match(notes, /Sky/);
  assert.doesNotMatch(notes, /Meow/);
});

test('a large repository is shown as folders, and a folder can be opened', async () => {
  const many = [...Array.from({ length: 300 }, (_, i) => `packages/core/src/f${i}.ts`), 'packages/core/package.json', 'README.md'];
  const map = repoMap(many);
  assert.match(map, /^302 files/);
  assert.match(map, /packages\/core\/src\/ \(300 files\)|packages\/core\/ \(301 files: packages\/core\/package\.json\)/);
  assert.match(map, /README\.md/);
  assert.ok(map.split('\n').length <= 201);
  const notes = await readOpenSource(['a/tool/src'], get);
  assert.match(notes, /The folder src/);
  assert.match(notes, /run\.ts/);
  assert.match(notes, /--- src\//);
});

test('an api lookup also points at the OpenAPI description of a matching provider', async () => {
  const get = (async (address: string) => address.includes('openapi-directory')
    ? Response.json({ tree: [{ path: 'stripe.com' }, { path: 'other.io' }] })
    : new Response('# Payments\n| [Stripe](https://stripe.com) | cards |')) as unknown as typeof fetch;
  assert.match(await readOpenSource(['api stripe'], get), /APIs-guru\/openapi-directory\/APIs\/stripe\.com/);
});

test('projects in other languages say what they need too', async () => {
  const { repoProfile, withoutBlobs } = await import('./openSource.js');
  const said = repoProfile({
    'go.mod': 'module x\n\ngo 1.24\n\nrequire (\n\tgithub.com/gin-gonic/gin v1.10.0\n\tgolang.org/x/net v0.1.0 // indirect\n)\n',
    'requirements.txt': '# web\nFlask==3.0\nrequests>=2\n-r other.txt\n',
    'Cargo.toml': '[package]\nrust-version = "1.80"\n\n[dependencies]\ntokio = { version = "1" }\nserde = "1"\n\n[dev-dependencies]\nrstest = "1"\n',
    'composer.json': '{"require":{"php":">=8.2","laravel/framework":"^11"}}', Gemfile: "ruby '3.3.0'\ngem 'rails', '~> 8'\n",
    'pom.xml': '<java.version>21</java.version><dependency><groupId>g</groupId><artifactId>spring-boot</artifactId></dependency>',
    'build.gradle.kts': 'dependencies {\n  implementation("io.ktor:ktor-server:3.0")\n}\n', Makefile: 'VERSION := 1\nrun: build\n\tgo run .\nbuild:\n\tgo build\n',
    Dockerfile: 'FROM golang:1.24\nEXPOSE 8080\n', 'compose.yml': 'services:\n  web:\n    build: .\n  db:\n    image: postgres\nvolumes:\n  data:\n',
  });
  for (const wanted of [/Needs Go 1\.24/, /Go packages: github\.com\/gin-gonic\/gin$/m, /Python packages: Flask, requests$/m, /Rust packages: tokio, serde$/m, /Needs PHP >=8\.2/, /laravel\/framework/, /Ruby packages: rails/, /Needs Java 21/, /spring-boot/, /io\.ktor:ktor-server/, /make commands: run, build$/m, /golang:1\.24, port 8080/, /together: web, db$/m]) assert.match(said, wanted);
  const data = 'aB3'.repeat(200);
  assert.equal(withoutBlobs(`a data:image/png;base64,${data}== b ${data} c https://x.dev/${'a'.repeat(400)}`), `a data:(left out) b (data left out) c https://x.dev/${'a'.repeat(400)}`);
});

test('named repositories are put side by side, and one that cannot be read is said', async () => {
  const get = (async (url: string) => url.endsWith('/a/one') ? Response.json({ full_name: 'a/one', stargazers_count: 10, language: 'Go', pushed_at: '2020-01-01T00:00:00Z', license: { spdx_id: 'GPL-3.0' } })
    : url.endsWith('/b/two') ? Response.json({ full_name: 'b/two', stargazers_count: 9000, language: 'Rust', pushed_at: new Date().toISOString(), license: { spdx_id: 'MIT' }, description: 'fast | small' }) : new Response('', { status: 404 })) as typeof fetch;
  const said = await readOpenSource(['compare a/one b/two c/gone'], get);
  assert.match(said, /b\/two \| 9000[\s\S]*fast \/ small[\s\S]*a\/one \| 10[\s\S]*method only/);
  assert.match(said, /could not be read.*c\/gone/);
});

test('a GitHub address is read as it is copied from the browser', async () => {
  const seen: string[] = [];
  const files: Record<string, string> = { 'main/src/main/java/App.java': 'class App', 'feature/new-cart/src/cart.ts': 'cart', 'v2/docs/My%20File.md': 'spaced', 'HEAD/README.md': 'Read me', 'v2/README.md': 'Second version' };
  const github = (async (address: string) => {
    seen.push(address);
    const raw = address.split('https://raw.githubusercontent.com/a/tool/')[1];
    if (raw !== undefined) return raw in files ? new Response(files[raw]) : new Response('', { status: 404 });
    if (address === 'https://api.github.com/repos/a/tool') return Response.json({ license: { spdx_id: 'MIT' } });
    if (/\/git\/trees\/(HEAD|v2|feature%2Fnew-cart)\?recursive=1$/.test(address)) return Response.json({ tree: [{ path: 'src/run.ts', type: 'blob' }] });
    if (address.endsWith('/issues/12')) return Response.json({ title: 'It breaks', state: 'open', body: 'On start' });
    if (address.endsWith('/issues/12/comments?per_page=20')) return Response.json([{ user: { login: 'b' }, body: 'Update it' }]);
    return new Response('', { status: 404 });
  }) as unknown as typeof fetch;
  const open = (line: string) => readOpenSource([line], github);
  assert.match(await open('https://github.com/a/tool/blob/main/src/main/java/App.java'), /class App/);
  for (const same of ['https://github.com/a/tool?tab=readme-ov-file#install', 'github.com/a/tool', 'git@github.com:a/tool.git', 'https://github.com/a/tool.git', 'https://github.com/a/tool/', 'https://github.com/a/tool/releases'])
    assert.match(await open(same), /Read me[\s\S]*src\/run\.ts/, same);
  assert.match(await open('https://github.com/a/tool/blob/feature/new-cart/src/cart.ts#L10'), /cart/);
  assert.match(await open('https://raw.githubusercontent.com/a/tool/v2/docs/My%20File.md'), /spaced/);
  const folder = await open('https://github.com/a/tool/tree/feature/new-cart/src');
  assert.match(folder, /version feature\/new-cart[\s\S]*The folder src \(ask for one with "open: a\/tool\/blob\/feature\/new-cart\/src\/<path>"\)[\s\S]*run\.ts/);
  assert.match(await open('https://github.com/a/tool/tree/v2'), /Second version/);
  assert.match(await open('https://github.com/a/tool/issues/12'), /It breaks[\s\S]*On start[\s\S]*Answer by b:\nUpdate it/);
  assert.match(await open('https://github.com/a/tool/blob/gone/x.ts'), /could not be read\. The branch, tag or path may be gone/);
  // A path may not climb out of the project, encoded or not.
  seen.length = 0;
  await open('https://github.com/a/tool/blob/main/%2e%2e/%2e%2e/x');
  assert.ok(seen.every((address) => address.startsWith('https://api.github.com/search/')));
});
