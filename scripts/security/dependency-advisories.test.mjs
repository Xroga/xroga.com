import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarizeAudit } from './dependency-advisories.mjs';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { pathToFileURL, fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);

test('version-qualified Undici replacement preserves every non-v5 receiver in both lock graphs', () => {
  for (const file of ['../../package-lock.json', '../../backend/package-lock.json']) {
    const lock = JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
    // The nearest copy above a package is the one Node gives it; which folder it lies in is up to npm.
    const given = (from) => { for (let at = from; ; at = at.slice(0, Math.max(0, at.lastIndexOf('/node_modules/')))) { const one = lock.packages[`${at ? `${at}/` : ''}node_modules/undici`]; if (one || !at) return one?.version; } };
    assert.equal(given('node_modules/dify-ai-provider/node_modules/@ai-sdk/provider-utils'), '6.29.2');
    assert.equal(given('node_modules/@ai-sdk/provider-utils'), '7.30.5');
    assert.equal(lock.packages['node_modules/@fastify/busboy'], undefined);
    for (const [path, pkg] of Object.entries(lock.packages)) {
      if (path.endsWith('node_modules/undici')) assert.ok(['6.29.2', '7.30.5'].includes(pkg.version));
    }
  }
  const dify = createRequire(require.resolve('dify-ai-provider'));
  const utils = createRequire(dify.resolve('@ai-sdk/provider-utils'));
  assert.equal(utils('undici/package.json').version, '6.29.2');
  const modern = createRequire(require.resolve('@ai-sdk/provider-utils'));
  assert.equal(modern('undici/package.json').version, '7.30.5');
});

test('actual Dify Undici receiver preserves custom DNS, manual redirects, abort and multipart parsing', async () => {
  const dify = createRequire(require.resolve('dify-ai-provider'));
  const utils = createRequire(dify.resolve('@ai-sdk/provider-utils'));
  const { Agent, fetch, Response } = utils('undici');
  let lookups = 0;
  let requests = 0;
  const server = createServer((req, res) => {
    requests++;
    if (req.url === '/redirect') { res.writeHead(302, { location: '/ok' }); res.end(); }
    else { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true}'); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const agent = new Agent({ connect: { lookup: (_host, options, callback) => {
    lookups++;
    if (options.all) callback(null, [{ address: '127.0.0.1', family: 4 }]);
    else callback(null, '127.0.0.1', 4);
  } } });
  try {
    const url = `http://receiver.example.invalid:${server.address().port}`;
    assert.deepEqual(await (await fetch(`${url}/ok`, { dispatcher: agent })).json(), { ok: true });
    const redirect = await fetch(`${url}/redirect`, { dispatcher: agent, redirect: 'manual' });
    assert.equal(redirect.status, 302); await redirect.body.cancel();
    await assert.rejects(fetch(url, { dispatcher: agent, signal: AbortSignal.abort() }), /abort/i);
    assert.ok(lookups > 0);
    const beforeDeniedLookup = requests;
    const deniedAgent = new Agent({ connect: { lookup: (_host, _options, callback) => callback(new Error('Synthetic address-policy denial')) } });
    try {
      await assert.rejects(fetch(url, { dispatcher: deniedAgent }), error => /Synthetic address-policy denial/.test(error.cause?.message ?? ''));
      assert.equal(requests, beforeDeniedLookup, 'A failed DNS policy must prevent the HTTP request');
    } finally { await deniedAgent.close(); }
    const body = '--boundary\r\nContent-Disposition: form-data; name="field"\r\n\r\nvalue\r\n--boundary--\r\n';
    assert.equal((await new Response(body, { headers: { 'content-type': 'multipart/form-data; boundary=boundary' } }).formData()).get('field'), 'value');
  } finally {
    await agent.close(); server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('actual Dify provider preserves local JSON success and rejects malformed responses after receiver upgrade', async () => {
  const { createDifyProvider } = require('dify-ai-provider');
  const requests = [];
  let malformed = false;
  const server = createServer(async (req, res) => {
    let body = ''; for await (const chunk of req) body += chunk;
    requests.push({ path: req.url, body: JSON.parse(body), authorization: req.headers.authorization });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(malformed ? { answer: 42 } : {
      id: 'fixture', answer: 'Local compatibility result', task_id: 'task', conversation_id: 'conversation', message_id: 'message',
      metadata: { usage: { completion_tokens: 2, prompt_tokens: 3, total_tokens: 5 } },
    }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const model = createDifyProvider({ baseURL: `http://127.0.0.1:${server.address().port}` })('fixture', { apiKey: 'SYNTHETIC_LOCAL_ONLY' });
    const options = { prompt: [{ role: 'user', content: [{ type: 'text', text: 'fixture input' }] }], headers: { 'user-id': 'fixture-user' } };
    const result = await model.doGenerate(options);
    assert.equal(result.content[0].text, 'Local compatibility result');
    assert.equal(result.usage.totalTokens, 5);
    assert.equal(requests[0].path, '/chat-messages');
    assert.equal(requests[0].body.response_mode, 'blocking');
    assert.equal(requests[0].body.user, 'fixture-user');
    assert.equal(requests[0].authorization, 'Bearer SYNTHETIC_LOCAL_ONLY');
    malformed = true;
    await assert.rejects(model.doGenerate(options));
    assert.equal(requests.length, 2);
  } finally {
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
  }
});

test('PptxGenJS receiver uses patched image-size and rejects zero-length image records in bounded time', () => {
  const pptx = createRequire(require.resolve('pptxgenjs'));
  for (const file of ['../../package-lock.json', '../../frontend/package-lock.json']) {
    const lock = JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
    const receivers = Object.entries(lock.packages).filter(([path]) => path.endsWith('node_modules/image-size'));
    assert.ok(receivers.length > 0);
    for (const [, pkg] of receivers) assert.equal(pkg.version, '2.0.4');
  }
  // PptxGenJS 4.0.1 declares this dependency but its shipped CJS/ESM code
  // doesn't import it. Fail on new consumers until their ABI is reviewed.
  const cjs = pptx.resolve('pptxgenjs');
  for (const file of [cjs, cjs.replace('pptxgen.cjs.js', 'pptxgen.es.js')]) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /(?:require\s*\(|from\s+|import\s*\()["']image-size/);
  }
  const result = spawnSync(process.execPath, ['-e', `
    const assert = require('node:assert/strict');
    const { imageSize } = require(process.argv[1]);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aK1kAAAAASUVORK5CYII=', 'base64');
    assert.equal(imageSize(png).width, 1);
    const icns = Buffer.alloc(16); icns.write('icns'); icns.writeUInt32BE(16, 4); icns.write('ic07', 8);
    assert.throws(() => imageSize(icns));
    const heif = Buffer.alloc(24); heif.writeUInt32BE(16); heif.write('ftyp', 4); heif.write('heic', 8); heif.write('meta', 20);
    assert.throws(() => imageSize(heif));
    const jxl = Buffer.alloc(24); jxl.write('JXL ', 4); jxl.write('ftyp', 12); jxl.write('jxl ', 16);
    assert.throws(() => imageSize(jxl));
  `, pptx.resolve('image-size')], { encoding: 'utf8', timeout: 3000 });
  assert.equal(result.error, undefined, 'Malformed image must not block the event loop');
  assert.equal(result.status, 0, result.stderr);
});

test('advisory evidence keeps critical paths and unresolved fixes without marking them passing', () => {
  const result = summarizeAudit({auditReportVersion:2,metadata:{vulnerabilities:{critical:1}},vulnerabilities:{fixture:{severity:'critical',isDirect:false,range:'<2',nodes:['node_modules/fixture'],via:[{title:'Synthetic advisory',url:'https://example.invalid/advisory',severity:'critical',range:'<2'}],effects:['consumer'],fixAvailable:false}}}, {packages:{'node_modules/fixture':{version:'1.0.0'}}});
  assert.equal(result.findings[0].installed[0].version,'1.0.0');
  assert.equal(result.findings[0].fixAvailable,false);
  assert.equal(result.findings[0].exposure,'REQUIRES_SEMANTIC_RUNTIME_REVIEW_NOT_WAIVED');
});
test('missing audit results fail closed rather than claiming zero vulnerabilities', () => {
  assert.throws(() => summarizeAudit({error:{code:'NETWORK'}},{packages:{}}));
});

test('all lock graphs retain same-major patched parser receivers', () => {
  const expected = { 'brace-expansion': new Set(['1.1.21','2.1.7','5.0.12']), 'js-yaml': new Set(['4.3.2']), 'source-map-js': new Set(['1.2.2']), nanoid: new Set(['3.3.20','5.1.16','6.0.2']) };
  for (const file of ['../../package-lock.json','../../backend/package-lock.json','../../frontend/package-lock.json']) {
    const lock = JSON.parse(readFileSync(new URL(file, import.meta.url),'utf8'));
    for (const [path, pkg] of Object.entries(lock.packages)) {
      for (const [name, versions] of Object.entries(expected)) {
        if (path.endsWith(`/node_modules/${name}`) || path === `node_modules/${name}`) assert.ok(versions.has(pkg.version), `${file}: ${path} ${pkg.version}`);
      }
    }
  }
});

test('actual ESLint YAML parser bounds empty merge sources while preserving ordinary config', () => {
  const eslint = createRequire(require.resolve('eslint/package.json'));
  const yaml = eslint('js-yaml');
  assert.equal(eslint('js-yaml/package.json').version,'4.3.2');
  assert.deepEqual(yaml.load('base: &base {enabled: true}\nconfig: {<<: *base}'),{base:{enabled:true},config:{enabled:true}});
  assert.throws(()=>yaml.load('arr: &arr [{},{},{},{}]\ntarget: {<<: *arr}',{maxTotalMergeKeys:2}),/maxTotalMergeKeys/);
});

test('actual PostCSS source-map receiver rejects unbounded and malformed section offsets', () => {
  const postcss = createRequire(require.resolve('postcss/package.json'));
  const {SourceMapConsumer} = postcss('source-map-js');
  assert.equal(postcss('source-map-js/package.json').version,'1.2.2');
  const section = (line,column=0) => ({version:3,sections:[{offset:{line,column},map:{version:3,sources:['a.js'],names:[],mappings:'AAAA'}}]});
  for (const offset of [-1,0.5,Infinity,Number.MAX_SAFE_INTEGER]) assert.throws(()=>new SourceMapConsumer(section(offset)),/Section offset/);
  assert.throws(()=>new SourceMapConsumer(section(0,-1)),/Section offset/);
  assert.equal(new SourceMapConsumer(section(0)).originalPositionFor({line:1,column:1}).source,'a.js');
});

test('actual PostCSS Nano ID receiver terminates zero-size custom generators and preserves ordinary IDs', () => {
  const postcss=createRequire(require.resolve('postcss/package.json'));
  assert.equal(postcss('nanoid/package.json').version,'3.3.20');
  // A vulnerable receiver spins synchronously; a test-runner timeout alone cannot
  // interrupt it. Isolate the actual installed module in a bounded child process.
  const result=spawnSync(process.execPath,['-e',`
    const assert=require('node:assert/strict');
    const {customAlphabet,customRandom,nanoid}=require(process.argv[1]);
    assert.equal(customAlphabet('abc',0)(),'');
    assert.equal(customAlphabet('abc',8)(0),'');
    assert.equal(customRandom('abc',0,()=>{throw Error('Must not request randomness for zero size');})(),'');
    assert.equal(customRandom('abc',8,n=>new Uint8Array(n))(),'aaaaaaaa');
    assert.match(customAlphabet('abc',8)(),/^[abc]{8}$/);
    assert.equal(nanoid(21).length,21);
  `,postcss.resolve('nanoid')],{encoding:'utf8',timeout:3000});
  assert.equal(result.error,undefined,'Generator must finish inside the isolated timeout');
  assert.equal(result.status,0,result.stderr);
});

test('actual minimatch receivers preserve glob behavior and bound deep brace expansion', async () => {
  const nodemon = createRequire(require.resolve('nodemon/package.json',{paths:[fileURLToPath(new URL('../../backend/',import.meta.url))]}));
  const receivers = [require.resolve('minimatch'),nodemon.resolve('minimatch')];
  for(const receiver of receivers){
    const resolver=createRequire(receiver);
    const loaded=await import(pathToFileURL(resolver.resolve('brace-expansion')).href);
    const expand=typeof loaded.default==='function'?loaded.default:loaded.expand;
    assert.deepEqual(expand('file-{a,b}.ts'),['file-a.ts','file-b.ts']);
    const input='{'.repeat(1500)+'a,b'+'}'.repeat(1500);
    const bounded=expand(input,{maxDepth:4,max:4,maxLength:10000});
    assert.ok(Array.isArray(bounded));assert.ok(bounded.length<=4);
    assert.ok(bounded.some(value=>value.includes('{')),'Depth-limited nested input is retained literally, not expanded without bound');
  }
});
