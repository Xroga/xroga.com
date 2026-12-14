import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SERVER_RUNTIME, serverEntry } from './serverRuntime';
import { projectKind, programDocument } from './programs';

const files = {
  'package.json': '{"dependencies":{"express":"4"}}',
  'server.js': "const express=require('express');const path=require('path');const app=express();app.use(express.json());app.use(express.static(path.join(__dirname,'public')));const items=[];"
    + "const r=express.Router();r.get('/',(q,s)=>s.json(items));r.post('/',(q,s)=>{items.push(q.body);s.status(201).json(q.body)});r.delete('/:id',(q,s)=>{items.splice(Number(q.params.id),1);s.sendStatus(204)});app.use('/api/items',r);app.listen(3000);",
  'public/index.html': '<h1>Items</h1>',
};

const start = () => new Function('files', 'compiled', 'note', 'window', SERVER_RUNTIME + 'load("server.js");return serve;')(files, (name: string) => files[name as keyof typeof files], () => {}, { crypto: {} }) as
  (method: string, url: string, body?: string) => Promise<{ status: number; body: string }>;

test('an express app is recognised and given a runnable document', () => {
  assert.equal(serverEntry(files), 'server.js');
  assert.equal(projectKind(files), 'server');
  assert.ok(programDocument(files, 'preview'));
  assert.equal(projectKind({ 'app.py': 'from flask import Flask' }), 'server');
  assert.equal(projectKind({ 'Main.java': 'class Main {}' }), 'program');
});

test('routes, routers, static files and errors answer as the server would', async () => {
  const serve = start();
  assert.equal((await serve('GET', '/')).body, '<h1>Items</h1>');
  assert.equal((await serve('POST', '/api/items', '{"name":"tea"}')).status, 201);
  assert.equal((await serve('GET', '/api/items')).body, '[{"name":"tea"}]');
  assert.equal((await serve('DELETE', '/api/items/0')).status, 204);
  assert.equal((await serve('GET', '/api/items')).body, '[]');
  assert.equal((await serve('GET', '/nothing')).status, 404);
});

test('a server written with plain node http answers too', async () => {
  const code = "const http=require('http');http.createServer((req,res)=>{let b='';req.on('data',c=>b+=c);req.on('end',()=>{res.writeHead(201,{'content-type':'text/plain'});res.end(req.method+' '+req.url+' '+b)})}).listen(3000);";
  assert.equal(serverEntry({ 'server.js': code }), 'server.js');
  const serve = new Function('files', 'compiled', 'note', 'window', SERVER_RUNTIME + 'load("server.js");return serve;')({ 'server.js': code }, () => code, () => {}, { crypto: {} }) as
    (method: string, url: string, body?: string) => Promise<{ status: number; body: string }>;
  const got = await serve('POST', '/x?y=1', 'tea');
  assert.equal(got.status, 201);
  assert.equal(got.body, 'POST /x?y=1 tea');
});

test('named imports from node:crypto and node:url work on their own, as in Node', async () => {
  const code = "const {randomUUID,randomBytes,randomInt}=require('node:crypto');const {fileURLToPath}=require('url');const app=require('express')();app.get('/',(q,s)=>s.json({id:randomUUID().length,hex:randomBytes(8).toString('hex').length,n:randomInt(5,6),at:fileURLToPath('file:///a/b.js')}));app.listen(3000);";
  const serve = new Function('files', 'compiled', 'note', 'window', SERVER_RUNTIME + 'load("server.js");return serve;')({ 'server.js': code }, () => code, () => {}, { crypto: globalThis.crypto }) as
    (method: string, url: string) => Promise<{ status: number; body: string }>;
  assert.equal((await serve('GET', '/')).body, '{"id":36,"hex":16,"n":5,"at":"/a/b.js"}');
});

test('response headers can be read back, added to and removed', async () => {
  const code = "const app=require('express')();app.disable('x-powered-by');app.get('/',(q,s)=>{s.set('X-Id','7');s.append('vary','a');s.append('vary','b');const had=s.get('x-id');s.removeHeader('X-Id');s.status(400).json({had,now:s.getHeader('x-id')??null,vary:s.get('Vary')})});app.listen(3000);";
  const serve = new Function('files', 'compiled', 'note', 'window', SERVER_RUNTIME + 'load("server.js");return serve;')({ 'server.js': code }, () => code, () => {}, { crypto: {} }) as
    (method: string, url: string) => Promise<{ status: number; body: string }>;
  const got = await serve('GET', '/');
  assert.equal(got.status, 400);
  assert.equal(got.body, '{"had":"7","now":null,"vary":"a, b"}');
});

test('the everyday Express and Node calls a server makes are all there', async () => {
  const code = [
    "const express=require('express');const helmet=require('helmet');const session=require('express-session');const os=require('os');const qs=require('querystring');",
    "const app=express();app.set('name','x');app.locals.n=1;app.use(helmet());app.use(express.json());app.use(session({secret:'a'}));",
    "app.get('/',(req,res)=>{req.session.seen=(req.session.seen||0)+1;res.cookie('t','1');res.vary('accept');res.json({name:app.get('name'),seen:req.session.seen,ip:req.ip,is:req.is('json')!==false,accepts:req.accepts('json'),os:os.platform(),q:qs.parse('a=1').a,env:process.env.NODE_ENV,type:req.header('accept')})});",
    "app.get('/later',(req,res)=>{process.nextTick(()=>setImmediate(()=>res.format({json:()=>res.json({c:req.cookies.t})})))});app.listen(3000);",
  ].join('');
  const serve = new Function('files', 'compiled', 'note', 'window', SERVER_RUNTIME + 'load("server.js");return serve;')({ 'server.js': code }, () => code, () => {}, { crypto: {} }) as
    (method: string, url: string, body?: string, headers?: Record<string, string>) => Promise<{ status: number; body: string }>;
  const headers = { accept: 'application/json', 'content-type': 'application/json' };
  await serve('GET', '/', undefined, headers);
  assert.deepEqual(JSON.parse((await serve('GET', '/', undefined, headers)).body), { name: 'x', seen: 2, ip: '127.0.0.1', is: true, accepts: 'json', os: 'linux', q: '1', env: 'development', type: 'application/json' });
  assert.equal((await serve('GET', '/later', undefined, headers)).body, '{"c":"1"}');
});

test('a server can use the timers module in a browser, which refuses a bare setTimeout called through an object', () => {
  const strict = function (this: unknown, f: () => void) { if (this && this !== globalThis) throw new TypeError('Illegal invocation'); return f(); };
  const code = "const t=require('timers');t.setTimeout(()=>{},1);const app=require('express')();app.listen(3000);";
  assert.doesNotThrow(() => new Function('files', 'compiled', 'note', 'window', 'setTimeout', SERVER_RUNTIME + 'load("server.js");')({ 'server.js': code }, () => code, () => {}, { crypto: {} }, strict));
});

test('a request and its response know each other, as in Express', async () => {
  const code = "const app=require('express')();app.get('/limit',(req,res)=>res.status(429).json({path:res.req.path,same:req.res===res}));app.listen(3000);";
  const serve = new Function('files', 'compiled', 'note', 'window', SERVER_RUNTIME + 'load("server.js");return serve;')({ 'server.js': code }, () => code, () => {}, { crypto: {} }) as
    (method: string, url: string) => Promise<{ status: number; body: string }>;
  const got = await serve('GET', '/limit');
  assert.equal(got.status, 429);
  assert.deepEqual(JSON.parse(got.body), { path: '/limit', same: true });
});
