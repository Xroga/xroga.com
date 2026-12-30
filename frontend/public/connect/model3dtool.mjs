#!/usr/bin/env node
/*
 * Turns one picture into a textured 3D model with no model on this computer: the work runs on public demos that others
 * host on Hugging Face (free, queued, with a daily limit). Needs Node 18 or newer and nothing else.
 *
 *   node model3dtool.mjs <picture> <out.glb> [--quality 512|1024|1536] [--faces 300000] [--texture 4096] [--engine trellis2|trellis] [--seed 0]
 *
 * THE PICTURE LEAVES THIS COMPUTER. Say so and get a yes before running it on a person's own picture.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { basename, extname } from 'node:path';

/**
 * The person's own Hugging Face token, when they set one, buys a larger free allowance. Anyone can host a demo there, so
 * it goes only to these three, only with the call that spends the allowance, and never to an address a demo answers with.
 */
const TOKEN_HOSTS = new Set(['https://microsoft-trellis-2.hf.space', 'https://trellis-community-trellis.hf.space', 'https://tencentarc-instantmesh.hf.space']);
const allowance = (host) => (process.env.HF_TOKEN && TOKEN_HOSTS.has(host) ? { authorization: `Bearer ${process.env.HF_TOKEN}` } : {});

const argv = process.argv.slice(2), opt = {}, plain = [];
for (let i = 0; i < argv.length; i++) argv[i].startsWith('--') ? (opt[argv[i].slice(2)] = argv[++i]) : plain.push(argv[i]);
const stop = (why) => { console.error(why); process.exit(1); };
const [picture, out] = plain;
if (!picture || !out) stop('write: node model3dtool.mjs <picture> <out.glb>');

/** Each engine: where it is, and its own calls in its own order. */
const ENGINES = {
  // microsoft/TRELLIS.2 (MIT): full PBR materials, the best detail.
  trellis2: { host: process.env.XROGA_TRELLIS2 || 'https://microsoft-trellis-2.hf.space', make: async (call, image) => {
    const seed = Number(opt.seed ?? 0);
    const [clean] = await call('preprocess_image', [image]);
    const [glb] = await call('generate_glb', [clean, seed, String(opt.quality ?? '1024'), 7.5, 0.7, 12, 5, 7.5, 0.5, 12, 3, 1, 0, 12, 3, Number(opt.faces ?? 300000), Number(opt.texture ?? 2048)]);
    return glb;
  } },
  // trellis-community/TRELLIS (MIT): the earlier model, asks for less of the daily limit.
  trellis: { host: process.env.XROGA_TRELLIS || 'https://trellis-community-trellis.hf.space', make: async (call, image) => {
    const [clean] = await call('preprocess_image', [image]);
    const made = await call('generate_and_extract_glb', [clean, [], Number(opt.seed ?? 0), 7.5, 12, 3, 12, 'stochastic', 0.95, Number(opt.texture ?? 1024) > 1536 ? 2048 : 1024]);
    return made[2] ?? made[1];
  } },
  // TencentARC/InstantMesh (Apache 2.0): several views first, then the mesh.
  instantmesh: { host: process.env.XROGA_INSTANTMESH || 'https://tencentarc-instantmesh.hf.space', make: async (call, image) => {
    const [clean] = await call('preprocess', [image, true]);
    const [views] = await call('generate_mvs', [clean, 75, Number(opt.seed ?? 42)]);
    const made = await call('make3d', []);
    return made[1] ?? views;
  } },
};

async function run(name) {
  const { host, make } = ENGINES[name], session = randomUUID().replaceAll('-', '').slice(0, 11);
  const ask = async (url, init) => {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(900000) });
    if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
    return res;
  };
  // The demos keep files for one visitor under one session name, so every call goes through their queue with that name.
  const config = await (await ask(`${host}/config`)).json();
  const call = async (api, data) => {
    console.log(`${name}: ${api} ...`);
    const at = config.dependencies.findIndex((d) => d.api_name === api);
    if (at < 0) throw new Error(`the demo no longer has ${api}`);
    const fn = config.dependencies[at].id ?? at;
    await ask(`${host}/gradio_api/queue/join`, { method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json', ...allowance(host) }, body: JSON.stringify({ data, fn_index: fn, session_hash: session, trigger_id: config.dependencies[at].targets?.[0]?.[0] ?? null, event_data: null }) });
    const stream = await ask(`${host}/gradio_api/queue/data?session_hash=${session}`);
    let text = '';
    const read = new TextDecoder();
    for await (const chunk of stream.body) {
      text += read.decode(chunk, { stream: true });
      const lines = text.split('\n');
      text = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const message = JSON.parse(line.slice(5));
        if (message.msg === 'estimation' && message.rank > 0) console.log(`${name}: ${message.rank} ahead in the queue`);
        if (message.msg !== 'process_completed') continue;
        if (message.success) return message.output.data;
        const why = [message.output?.title, message.output?.error].filter(Boolean).join(': ');
        throw new Error(`${api} failed: ${why ? why.replace(/<[^>]+>/g, '').slice(0, 300) : 'the demo gave no reason (often its daily free GPU limit)'}`);
      }
    }
    throw new Error(`${api}: the demo closed the line before it finished`);
  };
  if (config.dependencies.some((d) => d.api_name === 'start_session')) await call('start_session', []);
  const form = new FormData();
  form.append('files', new Blob([readFileSync(picture)], { type: extname(picture).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg' }), basename(picture));
  const [path] = await (await ask(`${host}/gradio_api/upload`, { method: 'POST', body: form })).json();
  const made = await make(call, { path, meta: { _type: 'gradio.FileData' } });
  const file = made?.value ?? made;
  const url = file?.url ?? (file?.path ? `${host}/gradio_api/file=${file.path}` : null);
  if (!url) throw new Error('the demo finished without a model file');
  const bytes = Buffer.from(await (await ask(url)).arrayBuffer());
  if (bytes.length < 20 || bytes.toString('latin1', 0, 4) !== 'glTF') throw new Error('what came back is not a GLB file');
  writeFileSync(out, bytes);
  const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  const count = (json.meshes ?? []).flatMap((m) => m.primitives).reduce((sum, p) => sum + (json.accessors[p.indices ?? p.attributes.POSITION]?.count ?? 0) / 3, 0);
  console.log(`saved ${out}: ${(bytes.length / 1048576).toFixed(1)} MB, ${Math.round(count)} triangles, ${(json.textures ?? []).length} textures, made by ${name}`);
}

const order = opt.engine ? [String(opt.engine)] : ['trellis2', 'trellis', 'instantmesh'];
// The process is left to end by itself: ending it by force while connections are open crashes Node on Windows.
const failed = [];
let made = false;
for (const name of order) {
  if (!ENGINES[name]) stop(`unknown engine ${name}; there are ${Object.keys(ENGINES).join(', ')}`);
  try { await run(name); made = true; break; } catch (e) { failed.push(`${name}: ${e.message}`); console.log(failed.at(-1)); }
}
if (!made) { console.error(`no model was made.\n${failed.join('\n')}`); process.exitCode = 1; }
