import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const tool = fileURLToPath(new URL('../../../public/connect/blendertool.py', import.meta.url));

/** Blender is not on every computer, so this runs where it is and says so where it is not. */
function findBlender(): string | null {
  if (process.env.XROGA_BLENDER) return process.env.XROGA_BLENDER;
  const home = 'C:/Program Files/Blender Foundation';
  const found = existsSync(home) ? readdirSync(home).sort().reverse().map((v) => join(home, v, 'blender.exe')).find(existsSync) : undefined;
  return found ?? ['/usr/bin/blender', '/Applications/Blender.app/Contents/MacOS/Blender'].find(existsSync) ?? null;
}
const blender = findBlender();

test('Blender is driven live: the scene stays, mistakes come back with their line, strangers are refused', { skip: !blender && 'Blender is not installed', timeout: 300000 }, async () => {
  const work = mkdtempSync(join(tmpdir(), 'xroga-blender-'));
  const port = 40000 + Math.floor(Math.random() * 2000);
  const run = (args: string[], env = process.env) => new Promise<{ code: number; out: string }>((done) =>
    execFile(blender!, args, { cwd: work, env, timeout: 200000 }, (error, out) => done({ code: typeof error?.code === 'number' ? error.code : error ? 1 : 0, out })));
  const send = async (code: string) => { writeFileSync(join(work, 'c.py'), code); return run(['-b', '--factory-startup', '--python', tool, '--', 'send', join(work, 'c.py'), String(port)]); };

  // A free asset library that answers like Poly Haven, holding one sky.
  const library = createServer((req, res) => {
    if (req.url === '/files/sky') return res.end(JSON.stringify({ hdri: { '1k': { hdr: { url: `http://127.0.0.1:${(library.address() as { port: number }).port}/sky.hdr` } } } }));
    res.end(Buffer.concat([Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 2 +X 4\n'), Buffer.alloc(32, 128)]));
  });
  await new Promise<void>((r) => library.listen(0, '127.0.0.1', r));
  const haven = `http://127.0.0.1:${(library.address() as { port: number }).port}`;

  const served = spawn(blender!, ['-b', '--factory-startup', '--python', tool, '--', 'serve', String(port)], { cwd: work, env: { ...process.env, XROGA_HAVEN: haven } });
  try {
    await new Promise<void>((done, fail) => {
      served.stdout.on('data', (d) => String(d).includes('XROGA BLENDER listening') && done());
      served.on('exit', (code) => fail(new Error(`Blender ended with ${code}`)));
    });
    assert.match((await send("bpy.ops.mesh.primitive_monkey_add()\nbpy.context.object.name = 'kept'\nprint('made')")).out, /made/);
    const second = await send("print('has', 'kept' in bpy.data.objects, xroga.stats()['triangles'])");
    assert.match(second.out, /has True 980/, "the monkey beside the cube a new scene starts with");
    assert.equal(second.code, 0);

    const broken = await send('x = 1\nraise ValueError("no such part")');
    assert.equal(broken.code, 1);
    assert.match(broken.out, /ValueError: no such part \(line 2\)/);

    const seen = await send(`xroga.asset('sky', '1k')\nxroga.glow()\nxroga.look(r'${join(work, 'seen.png')}', size=96)\nprint(bpy.context.scene.world.name, len(bpy.data.cameras), bpy.context.scene.render.resolution_x)`);
    assert.match(seen.out, /sky \d+ 1920/, 'the sky is in, and the look left the render size as it was');
    assert.ok(statSync(join(work, 'seen.png')).size > 2000);

    // A request a web page could make, and a command without the word, both do nothing.
    const say = (text: string) => new Promise<string>((done) => {
      let got = '';
      const s = connect(port, '127.0.0.1', () => s.write(text));
      s.on('data', (d) => { got += d; }); s.on('close', () => done(got)); s.on('error', () => done(got));
    });
    assert.equal(await say("POST / HTTP/1.1\r\nHost: x\r\n\r\n{\"type\":\"execute_code\"}"), '');
    const refused = await say(JSON.stringify({ type: 'execute_code', params: { code: "bpy.data.objects.remove(bpy.data.objects['kept'])" }, token: 'guess' }));
    assert.match(refused, /is needed/);
    assert.match((await send("print('kept' in bpy.data.objects)")).out, /True/);

    const ended = new Promise((r) => served.on('exit', r));
    await say(JSON.stringify({ type: 'close', token: readFileSync(join(homedir(), '.xroga-blender-token'), 'utf8') }));
    await ended;

    writeFileSync(join(work, 'm.py'), "bpy.ops.mesh.primitive_uv_sphere_add()");
    const made = await run(['-b', '--factory-startup', '--python', tool, '--', 'model', join(work, 'm.py'), join(work, 'out')]);
    assert.equal(made.code, 0);
    assert.match(made.out, /XROGA MODEL \{"triangles": 960/);
    assert.match(made.out, /Sphere has no material/);
    assert.equal(readFileSync(join(work, 'out', 'model.glb')).toString('latin1', 0, 4), 'glTF');
    assert.ok(existsSync(join(work, 'out', 'views.png')));

    writeFileSync(join(work, 'm.py'), 'nonsense(');
    assert.equal((await run(['-b', '--factory-startup', '--python', tool, '--', 'model', join(work, 'm.py'), join(work, 'out')])).code, 1, 'a failed script is not reported as success');
  } finally {
    // Windows keeps the folder while Blender still runs in it.
    if (served.exitCode === null) { const gone = new Promise((r) => served.on('exit', r)); served.kill(); await gone; }
    library.close();
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
