#!/usr/bin/env node
/*
 * Xroga game tool. node gametool.mjs <what>:
 *   new <folder>                              folder with the game kit, a small playable start and its packages
 *   find <hdris|textures|models> <words> [--look 8]   free assets from Poly Haven, ambientCG, Grab3D and a search over many more 3D sites,
 *                                             each with its licence; --look saves their preview pictures in candidates/ so the right one is chosen by eye
 *   get <id> [--res 1k|2k|4k] [--to assets]   sky as .hdr, model as one .glb, texture as pictures; ambientcg:<id> and site:<id> as their own files
 *   build [--in main.js] [--out game.html] [--title "Name"]    one file that starts with a double click, everything inside
 *   play <game.html> [--do "hold KeyD 800; press Space; wait 500; click 400 300; step 600; shot name; state"] [--webgl] [--size 1280x720]
 * play uses the browser that is already there, without a window: it says whether the game started, what it drew, frames a second,
 * the answers of game.state(), every error, and saves the pictures it was asked for in shots/. It ends with code 1 when something is wrong.
 */
import { createHash } from 'node:crypto';
import { execFileSync, execSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [what, ...rest] = process.argv.slice(2), words = [], opt = {};
for (let i = 0; i < rest.length; i++) if (rest[i].startsWith('--')) opt[rest[i].slice(2)] = rest[i + 1] === undefined || rest[i + 1].startsWith('--') ? true : rest[++i]; else words.push(rest[i]);
const stop = text => { console.error(`GAME FAILED ${text}`); process.exit(1); };
const HOME = process.env.XROGA_CONNECT || 'https://xroga.com/connect', HAVEN = process.env.XROGA_HAVEN || 'https://api.polyhaven.com', GRAB = process.env.XROGA_GRAB3D || 'https://grab3d.com';
const AMBIENT = process.env.XROGA_AMBIENT || 'https://ambientcg.com', SITES = process.env.XROGA_SITES || 'https://3d.shep.bot';
const load = async url => { for (let i = 0; ; i++) { try { const r = await fetch(url, { headers: { 'user-agent': 'XrogaGameTool/1.0 (https://xroga.com; game assets)' }, signal: AbortSignal.timeout(120000) }); if (!r.ok) throw Error(`${r.status} for ${url}`); return Buffer.from(await r.arrayBuffer()); } catch (e) { if (i === 2 || /^4\d\d/.test(e.message)) stop(e.message); } } };
/** One source that does not answer must not stop the search of the others. */
const listing = async url => { try { const r = await fetch(url, { headers: { 'user-agent': 'XrogaGameTool/1.0 (https://xroga.com; game assets)' }, signal: AbortSignal.timeout(60000) }); return r.ok ? await r.json() : null; } catch { return null; } };
const own = name => createRequire(pathToFileURL(resolve('package.json')))(name);

const START = `import { createGame, THREE, materials, land, grass, scatter, rock, fbm } from './gamekit.js';
// A small start: walk, collect, win. Replace it with your own game.
const height = (x, z) => fbm(x / 60 + 50, z / 60 + 50) * 10, ground = land({ height }), orbs = [];
let score = 0, up = 0, high = 0;
const game = await createGame({ sky: 'day', reach: 45, fog: 0.004, state: () => ({ score, x: player.position.x, z: player.position.z }), update(dt) {
  const m = game.input.move(); player.position.x += m.x * 9 * dt; player.position.z -= m.y * 9 * dt;
  if (game.input.pressed('Space', 'Pad0') && high === 0) { up = 7; game.sound.tone({ from: 260, to: 620, type: 'sine' }); }
  up -= 18 * dt; high = Math.max(0, high + up * dt); player.position.y = height(player.position.x, player.position.z) + 0.9 + high;
  for (const o of [...orbs]) { o.rotation.y += dt * 2; if (o.position.distanceTo(player.position) < 1.6) { game.explode(o.position, 0.4); game.sound.tone({ from: 700, to: 1500, type: 'triangle' }); game.scene.remove(o); orbs.splice(orbs.indexOf(o), 1); score++; hud.textContent = score + ' / 12'; } }
} });
const player = new THREE.Mesh(new THREE.CapsuleGeometry(0.45, 0.9, 12, 32), materials.paint(0x1f6fd6)); player.castShadow = true;
game.scene.add(player, ground, grass(ground), scatter(rock(), materials.rock(), 60, (i, r) => { const x = (r() - 0.5) * 160, z = (r() - 0.5) * 160; return { at: [x, height(x, z), z], size: 0.3 + r() ** 3 * 4, tilt: 2 }; }));
for (let i = 0; i < 12; i++) { const a = i * 2.4, o = new THREE.Mesh(new THREE.OctahedronGeometry(0.5), materials.glow(0xffb030, 5)); o.position.set(Math.cos(a) * (6 + i * 3), 0, Math.sin(a) * (6 + i * 3)); o.position.y = height(o.position.x, o.position.z) + 1.2; orbs.push(o); game.scene.add(o); }
const hud = document.body.appendChild(document.createElement('div')); hud.style.cssText = 'position:fixed;left:28px;top:22px;font:600 26px system-ui;color:#fff;text-shadow:0 2px 8px #0008'; hud.textContent = '0 / 12';
game.follow(player, { offset: [0, 4, 9], ahead: [0, 1, -6], turn: false });
`;

/** .gltf with its files beside it -> one .glb */
function pack(gltf, file) {
  const parts = []; let at = 0;
  const add = bytes => { const start = at, pad = (4 - bytes.length % 4) % 4; parts.push(bytes, Buffer.alloc(pad)); at += bytes.length + pad; return start; };
  const starts = (gltf.buffers ?? []).map(b => add(file(b.uri)));
  gltf.bufferViews ??= [];
  for (const v of gltf.bufferViews) { v.byteOffset = (v.byteOffset ?? 0) + starts[v.buffer ?? 0]; v.buffer = 0; }
  for (const i of gltf.images ?? []) if (i.uri) { const bytes = file(i.uri); gltf.bufferViews.push({ buffer: 0, byteOffset: add(bytes), byteLength: bytes.length }); i.bufferView = gltf.bufferViews.length - 1; i.mimeType = /png$/i.test(i.uri) ? 'image/png' : 'image/jpeg'; delete i.uri; }
  gltf.buffers = [{ byteLength: at }];
  let json = Buffer.from(JSON.stringify(gltf)); json = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 32)]);
  const head = (n, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(n, 0); b.writeUInt32LE(type, 4); return b; }, top = Buffer.alloc(12);
  top.writeUInt32LE(0x46546C67, 0); top.writeUInt32LE(2, 4); top.writeUInt32LE(28 + json.length + at, 8);
  return Buffer.concat([top, head(json.length, 0x4E4F534A), json, head(at, 0x004E4942), ...parts]);
}

if (what === 'new') {
  const to = resolve(words[0] ?? '.'); mkdirSync(to, { recursive: true });
  writeFileSync(join(to, 'gamekit.js'), await load(`${HOME}/gamekit.js`)); writeFileSync(join(to, 'gamephysics.js'), await load(`${HOME}/gamephysics.js`)); writeFileSync(join(to, 'gametool.mjs'), readFileSync(new URL(import.meta.url)));
  if (!existsSync(join(to, 'main.js'))) writeFileSync(join(to, 'main.js'), START);
  if (!existsSync(join(to, 'package.json'))) writeFileSync(join(to, 'package.json'), JSON.stringify({ name: 'game', private: true, type: 'module', scripts: { build: 'node gametool.mjs build' }, dependencies: { three: '0.188.0', '@dimforge/rapier3d-compat': '0.21.0' }, devDependencies: { esbuild: '^0.25.0', 'playwright-core': '^1.50.0' } }, null, 2));
  if (!existsSync(join(to, 'node_modules', 'three'))) execSync('npm install --no-audit --no-fund --prefer-offline --loglevel=error', { cwd: to, stdio: 'inherit' });
  console.log(`GAME READY ${to}: write main.js, then node gametool.mjs build, then node gametool.mjs play game.html`);
} else if (what === 'find') {
  const [kind, ...ask] = words; if (!/^(hdris|textures|models)$/.test(kind ?? '') || !ask.length) stop('write: find hdris|textures|models <words>');
  const q = encodeURIComponent(ask.join(' ')), models = kind === 'models';
  const [haven, grab, ambient, sites] = await Promise.all([listing(`${HAVEN}/assets?type=${kind}`), models ? listing(`${GRAB}/api/v1/models.json`) : null,
    listing(`${AMBIENT}/api/v3/assets?type=${models ? '3d-model' : kind === 'hdris' ? 'hdri' : 'material'}&q=${q}&limit=8&include=title,thumbnails`),
    models ? listing(`${SITES}/v1/search?q=${q}&type=model&free=true&downloadable=true&limit=12`) : null]);
  if (!haven && !grab && !ambient && !sites) stop('no asset library answered; try again');
  // A short word must be a word of its own: "sea" is not in "Searsia".
  const hitsIn = text => ask.filter(w => { const t = text.toLowerCase().replace(/_/g, ' '), k = w.toLowerCase(); return k.length > 3 ? t.includes(k) : new RegExp(`(^|[^a-z])${k.replace(/[^a-z0-9]/g, '')}s?([^a-z]|$)`).test(t); }).length;
  const best = (entries, most) => entries.map(a => ({ ...a, hits: hitsIn(a.text) })).filter(a => a.hits).sort((a, b) => b.hits - a.hits || b.loved - a.loved).slice(0, most);
  const scans = best(Object.entries(haven ?? {}).map(([id, a]) => ({ id, line: `${id}  (${a.name}; CC0, Poly Haven)`, text: `${id} ${a.name} ${a.category ?? ''} ${(a.categories ?? []).join(' ')} ${(a.tags ?? []).join(' ')}`, loved: a.download_count ?? 0, picture: a.thumbnail_url })), 12);
  const made = best((grab?.models ?? []).map(m => ({ id: `grab3d:${m.slug}`, line: `grab3d:${m.slug}  (${m.name?.en ?? m.slug}; ${m.specs?.triangles ?? '?'} triangles, ${m.specs?.texturePx ?? '?'} px${m.rigged ? ', rigged' : ''}; ${m.style ?? ''}; CC0)`, text: `${m.slug} ${m.name?.en ?? ''} ${m.summary ?? ''} ${m.category ?? ''} ${(m.tags ?? []).join(' ')}`, loved: m.specs?.triangles ?? 0, picture: m.media?.thumbnail })), 14);
  // These two searched for the words themselves, so their order is kept.
  const cg = (ambient?.assets ?? []).map(a => ({ id: `ambientcg:${a.id}`, line: `ambientcg:${a.id}  (${a.title ?? a.id}; CC0, ambientCG)`, hits: Math.max(1, hitsIn(`${a.id} ${a.title ?? ''}`)), picture: a.thumbnails?.['256-PNG'] ?? Object.values(a.thumbnails ?? {})[0] }));
  const known = new Set(made.map(m => m.id.slice(7)).concat(scans.map(a => a.id)));
  const far = (sites?.results ?? []).filter(r => !(known.has(r.nativeId) && /^(grab3d|polyhaven)$/.test(r.provider)) && (r.formats ?? ['?']).some(f => f !== 'blend')).map(r => ({ id: `site:${r.id}`, line: `site:${r.id}  (${String(r.title).slice(0, 80)}; ${r.license?.name ?? 'licence not named'}${r.license?.attributionRequired ? ', credit the author' : ''}; ${(r.formats ?? []).join(' ')}; ${r.url})`, hits: Math.max(1, hitsIn(`${r.title} ${(r.tags ?? []).join(' ')}`)), picture: r.thumbnailUrl }));
  // One of each library in turn, those that match more words first, so no single library fills the list.
  const lists = [scans, made, cg, far], found = [];
  for (let i = 0; lists.some(l => l[i]); i++) for (const l of lists) if (l[i]) found.push({ ...l[i], turn: i });
  found.sort((a, b) => b.hits - a.hits || a.turn - b.turn);
  // Results that match only some of the words are shown when few match them all.
  const full = found.filter(a => a.hits >= ask.length), shown = (full.length >= 8 ? full : found).slice(0, 40);
  console.log(shown.length ? shown.map(a => a.line).join('\n') : 'Nothing for these words. Try one plain word.');
  if (opt.look) {
    mkdirSync('candidates', { recursive: true });
    const seen = await Promise.all(shown.filter(a => /^https?:/.test(a.picture ?? '')).slice(0, Math.min(Number(opt.look) || 8, 20)).map(async a => {
      try { const r = await fetch(a.picture, { signal: AbortSignal.timeout(30000) }), type = r.headers.get('content-type') ?? ''; if (!r.ok || !/^image\//.test(type)) return null;
        const file = join('candidates', `${a.id.replace(/[^\w-]+/g, '_').slice(0, 80)}.${/png/.test(type) ? 'png' : /webp/.test(type) ? 'webp' : 'jpg'}`); writeFileSync(file, Buffer.from(await r.arrayBuffer())); return `${resolve(file)}  = ${a.id}`; } catch { return null; }
    }));
    for (const line of seen.filter(Boolean)) console.log(`picture ${line}`);
  }
  for (const [answer, name] of [[haven, 'Poly Haven'], [ambient, 'ambientCG'], ...(models ? [[grab, 'Grab3D'], [sites, 'The many-sites search']] : [])]) if (!answer) console.log(`${name} did not answer, so its results are not in this list.`);
} else if (what === 'get') {
  const id = words[0], res = opt.res === true ? '1k' : opt.res ?? '1k'; if (!/^(grab3d:|ambientcg:)?[\w-]+$|^site:[\w.-]+:[^\s"'<>]+$/.test(id ?? '')) stop('write: get <id from find>');
  const keep = (name, bytes) => { const to = resolve(opt.to ?? 'assets'), file = join(to, name.replace(/[^\w.-]+/g, '_').replace(/^\.+/, '')); mkdirSync(to, { recursive: true }); writeFileSync(file, bytes); console.log(`${file}  ${(bytes.length / 1e6).toFixed(1)} MB`); return file; };
  if (id.startsWith('ambientcg:')) {
    const asked = id.slice(10), answer = await listing(`${AMBIENT}/api/v3/assets?id=${asked}&include=downloads`), list = answer?.assets?.find(a => a.id === asked)?.downloads ?? [];
    const at = list.filter(d => String(d.attributes).toLowerCase().startsWith(res)), file = at.find(d => /jpg|hdr/i.test(d.attributes)) ?? at[0] ?? list[0];
    if (!file || !/^https:\/\/|^http:\/\/127\.0\.0\.1/.test(file.url)) stop(`ambientCG did not give ${asked}`);
    const saved = keep(`${asked}_${file.attributes}.${file.extension ?? 'zip'}`, await load(file.url));
    if (saved.endsWith('.zip')) { const into = join(resolve(opt.to ?? 'assets'), asked); mkdirSync(into, { recursive: true });
      try { if (process.platform === 'linux') execFileSync('unzip', ['-o', '-q', saved, '-d', into]); else execFileSync(process.platform === 'win32' ? `${process.env.SystemRoot}\\System32\\tar.exe` : 'tar', ['-xf', saved, '-C', into]); console.log(`opened into ${into}: ${readdirSync(into).slice(0, 20).join(', ')}`); }
      catch { console.log('Saved as a zip; open it into a folder of its own.'); } }
    console.log('Free for any use (CC0), from ambientCG.');
  } else if (id.startsWith('site:')) {
    const asked = encodeURIComponent(id.slice(5)), answer = await listing(`${SITES}/v1/assets/${asked}/files${opt.format ? `?format=${opt.format}` : ''}`);
    const files = (answer?.files ?? []).filter(f => /^https:\/\/|^http:\/\/127\.0\.0\.1/.test(f.url ?? '')), file = files.find(f => f.format === 'glb') ?? files[0];
    if (!file) stop(`no direct download for ${id.slice(5)}: take it from the page named in find, or choose another result`);
    keep(`${id.slice(5).replace(/^[\w.-]+:/, '').slice(-40)}_${file.filename ?? `model.${file.format}`}`, await load(file.url));
    console.log(`Licence: ${answer.license?.name ?? 'not named'}${answer.license?.attributionRequired ? ' (credit the author)' : ''}.`);
  } else if (id.startsWith('grab3d:')) {
    const slug = id.slice(7), model = await listing(`${GRAB}/api/v1/models/${slug}.json`), format = opt.format === undefined || opt.format === true ? 'glb' : opt.format, variant = opt.light ? 'light' : 'full';
    // A model that can move is listed a second time with its skeleton and clips; that one is taken unless the still one is asked for.
    const rig = opt.still ? undefined : model?.rigged, bones = rig?.files?.find(f => f.format === format);
    const file = bones ?? model?.files?.find(f => f.format === format && f.variant === variant) ?? model?.files?.find(f => f.format === format);
    if (!file) stop(model ? `${slug} has no ${format}; it has ${[...new Set(model.files.map(f => f.format))].join(', ')}` : `Grab3D did not give ${slug}`);
    if (!/^[\w-]+(\.[\w-]+)+$/.test(file.file) || new URL(file.url).origin !== new URL(GRAB).origin) stop(`${slug} names a file or address that is not Grab3D's own`);
    const bytes = await load(file.url), to = resolve(opt.to ?? 'assets'); if (file.bytes && bytes.length !== file.bytes) stop(`${file.url} arrived damaged`);
    mkdirSync(to, { recursive: true }); writeFileSync(join(to, file.file), bytes); console.log(`${join(to, file.file)}  ${(bytes.length / 1e6).toFixed(1)} MB`);
    if (bones) console.log(`It has a skeleton and moves: ${(rig.animations ?? []).join(', ')}. Play the clips with THREE.AnimationMixer; --still gives the unrigged model.`);
    console.log(`Free for any use (CC0), from Grab3D.${model.origin?.aiContent ? ' Grab3D says AI tools helped make it.' : ''}`);
  } else {
  const files = JSON.parse(await load(`${HAVEN}/files/${id}`)), to = resolve(opt.to ?? 'assets'); mkdirSync(to, { recursive: true });
  const take = async f => { if (!f?.url) stop(`${id} has no ${res}`); const bytes = await load(f.url); if (f.md5 && createHash('md5').update(bytes).digest('hex') !== f.md5) stop(`${f.url} arrived damaged`); return bytes; }, save = (name, bytes) => { writeFileSync(join(to, name), bytes); console.log(`${join(to, name)}  ${(bytes.length / 1e6).toFixed(1)} MB`); };
  if (files.hdri) save(`${id}.hdr`, await take(files.hdri[res]?.hdr));
  else if (files.gltf) { const g = files.gltf[res]?.gltf, had = new Map(); const [main, ...more] = await Promise.all([take(g), ...Object.entries(g?.include ?? {}).map(async ([name, f]) => had.set(name, await take(f)))]); save(`${id}.glb`, pack(JSON.parse(main), uri => had.get(decodeURIComponent(uri)) ?? stop(`${id} lacks ${uri}`))); }
  else await Promise.all(Object.entries({ diff: files.Diffuse, nor: files.nor_gl, arm: files.arm }).filter(([, f]) => f).map(async ([name, f]) => save(`${id}_${name}.jpg`, await take(f[res]?.jpg))));
  console.log('Free for any use (CC0), from Poly Haven: name it in the credits.');
  }
} else if (what === 'build') {
  const { build } = own('esbuild'), out = resolve(opt.out ?? 'game.html'), bytes = Object.fromEntries(['.glb', '.hdr'].map(e => [e, 'binary'])), data = Object.fromEntries(['.jpg', '.jpeg', '.png', '.webp', '.mp3', '.ogg', '.wav', '.woff2'].map(e => [e, 'dataurl']));
  const r = await build({ entryPoints: [opt.in ?? 'main.js'], bundle: true, minify: true, format: 'esm', target: 'es2022', write: false, loader: { ...bytes, ...data }, logLevel: 'error' }).catch(() => stop('build: see the lines above')), js = r.outputFiles[0].text;
  const page = existsSync('index.html') ? readFileSync('index.html', 'utf8').replace(/<script[^>]*src=[^>]*>\s*<\/script>/gi, '') : `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${String(opt.title ?? 'Game').replace(/[<&]/g, '')}</title></head><body></body></html>`;
  const script = `<script type="module">${js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')}</script>`, end = page.lastIndexOf('</body>'), html = end < 0 ? page + script : page.slice(0, end) + script + page.slice(end);
  writeFileSync(out, html); console.log(`GAME BUILT ${out}  ${(html.length / 1e6).toFixed(1)} MB, starts with a double click, needs no internet`);
} else if (what === 'play') {
  const file = resolve(words[0] ?? 'game.html'); if (!existsSync(file)) stop(`${file} is not there: build first`);
  const { chromium } = own('playwright-core'), [width, height] = String(opt.size ?? '1280x720').split('x').map(Number), wrong = new Set();
  let browser; for (const channel of ['msedge', 'chrome', 'chromium']) { browser = await chromium.launch({ channel, headless: true }).catch(() => null); if (browser) break; }
  if (!browser) stop('no Edge, Chrome or Chromium found');
  const page = await browser.newPage({ viewport: { width, height } }); page.on('pageerror', e => wrong.add(e.stack?.split('\n').slice(0, 2).join(' ').slice(0, 300) ?? e.message)); page.on('console', m => { if (m.type() === 'error') wrong.add(m.text().slice(0, 300)); });
  const began = Date.now(); await page.goto(pathToFileURL(file).href + (opt.webgl ? '?webgl' : '')); const alive = await page.waitForFunction(() => window.game?.quality?.frames > 5, null, { timeout: 45000 }).then(() => true, () => false);
  console.log(alive ? `started after ${((Date.now() - began) / 1000).toFixed(1)} s` : 'did not start: window.game drew nothing in 45 s'); mkdirSync('shots', { recursive: true });
  const shot = async name => { const f = resolve('shots', `${name.replace(/[^\w-]/g, '')}.png`); await page.screenshot({ path: f }); console.log(`picture ${f}`); }, state = () => page.evaluate(() => JSON.stringify(window.game?.state?.() ?? null));
  if (alive) for (const line of String(opt.do ?? 'shot start; hold KeyW 1200; shot play; state').split(';').map(s => s.trim()).filter(Boolean)) { const [act, a, b] = line.split(/\s+/);
    if (act === 'hold') { await page.keyboard.down(a); await page.waitForTimeout(+b || 500); await page.keyboard.up(a); } else if (act === 'down') await page.keyboard.down(a); else if (act === 'up') await page.keyboard.up(a); else if (act === 'press') { await page.keyboard.down(a); await page.waitForTimeout(60); await page.keyboard.up(a); } else if (act === 'click') await page.mouse.click(+a, +b); else if (act === 'wait') await page.waitForTimeout(+a || 500); else if (act === 'step') await page.evaluate(n => window.game.step(n), +a || 60); else if (act === 'shot') await shot(a ?? 'shot'); else if (act === 'state') console.log(`state ${await state()}`); else wrong.add(`do: "${act}" is not known`); }
  if (alive) { await page.waitForTimeout(1200); const q = await page.evaluate(() => window.game.quality); console.log(`quality ${JSON.stringify(q)}`); if (q.fps < 30) wrong.add(`only ${q.fps} frames a second`); }
  await browser.close(); for (const w of wrong) console.log(`WRONG ${w}`); console.log(alive && !wrong.size ? 'GAME PLAYS' : 'GAME NOT RIGHT YET'); process.exit(alive && !wrong.size ? 0 : 1);
} else stop('write: new, find, get, build or play');
