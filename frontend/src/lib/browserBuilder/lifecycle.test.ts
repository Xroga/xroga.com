import assert from 'node:assert/strict';
import test from 'node:test';
import { SERVER_RUNTIME } from './serverRuntime';

const run = (code: string) => new Function('files', 'compiled', 'note', 'window', SERVER_RUNTIME + 'load("server.js");return serve;')({ 'server.js': code }, () => code, () => {}, { crypto: {} }) as
  (method: string, url: string) => Promise<{ status: number; body: string }>;

test('an app can time every request with res.on("finish") and process.hrtime, as in Node', async () => {
  const code = `const express=require('express');const app=express();let seen=[];
app.use((req,res,next)=>{const t=process.hrtime.bigint();res.on('finish',()=>{seen.push([req.path,res.statusCode,Number(process.hrtime.bigint()-t)>=0])});next()});
app.get('/ok',(req,res)=>res.json({ok:true}));
app.get('/bad',(req,res)=>res.status(500).json({ok:false}));
app.get('/seen',(req,res)=>res.json(seen));
app.listen(3000);`;
  const serve = run(code);
  assert.equal((await serve('GET', '/ok')).status, 200);
  assert.equal((await serve('GET', '/bad')).status, 500);
  assert.deepEqual(JSON.parse((await serve('GET', '/seen')).body), [['/ok', 200, true], ['/bad', 500, true]]);
});
