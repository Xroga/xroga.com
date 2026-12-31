import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as tcp, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runTask, type AgentDeps, type Reply, type ToolAnswer } from './agent';
import { faultsIn, linesOf, placesOf } from './measure';

const signal = () => new AbortController().signal;
const wrong = 'CHECK LOOSE: Back touches nothing\nCHECK RESULT chair.blend: 7 open (0.2 s)';
const right = 'CHECK joined: all 9 parts\nCHECK RESULT chair.blend: nothing open (0.2 s)';

test('the folders a task works in come from the paths it names, on every system', () => {
  assert.deepEqual(placesOf(['C:\\My Work\\chair\\make.py']), ['C:\\My Work\\chair']);
  assert.deepEqual(placesOf([`& 'C:\\Program Files\\B\\blender.exe' -b --python "D:\\a b\\s.py"`]), ['C:\\Program Files\\B', 'D:\\a b']);
  assert.deepEqual(placesOf(["python 'C:\\Sam''s films\\cut.py' \"D:\\Ann's\\a.mp4\""]), ["C:\\Sam's films", "D:\\Ann's"]);
  assert.deepEqual(placesOf(['cd /home/me/film && ffmpeg -i a.mp4 /home/me/out/b.mp4', undefined, 3]), ['/home/me/film', '/home/me/out']);
  assert.deepEqual(placesOf(['curl https://example.com/a.mp4', 'npm test']), []);
});

test('only a finished measurement is used, and its closing line is never cut off', () => {
  assert.equal(linesOf(`Blender 5.3\r\n${wrong.replace('\n', '\r\n')}\r\nquit`), wrong);
  assert.equal(linesOf('CHECK cannot measure: ffmpeg is not installed'), undefined);
  assert.match(linesOf(`${'CHECK LOOSE: a\n'.repeat(900)}CHECK RESULT a.glb: 900 open`)!, /\nCHECK RESULT a\.glb: 900 open$/);
  assert.ok(faultsIn(wrong) && !faultsIn(right));
});

/** A command that saves a scene after 3 seconds and then renders until `ends`; each measurement takes a second. */
function studio(replies: Reply[], ends: number, results: string[], over: Partial<AgentDeps> = {}) {
  let at = 1_000_000, commands = 0, from = 0, saved = false, killed = false;
  const did: string[] = [], shown: string[] = [], checks = new Map<number, { text: string; at: number }>();
  const command = () => { const running = !killed && at - from < ends; return { id: commands, output: 'render', running, working: running, ...(running ? {} : { exitCode: 0 }) }; };
  const deps: AgentDeps = {
    step: async turns => { shown.push(turns.at(-1)?.result ?? ''); return replies.shift()!; },
    tool: async (name, args): Promise<ToolAnswer> => {
      if (name === 'run') { commands += 1; from = at; saved = killed = false; did.push('run'); return { ok: true, result: command() }; }
      if (name === 'kill') { killed = true; did.push('kill'); return { ok: true, result: command() }; }
      const check = checks.get(Number(args.id));
      if (check) return { ok: true, result: { id: args.id, running: at < check.at, exitCode: 0, output: check.text } };
      if (name === 'output') return { ok: true, result: command() };
      did.push(name);
      return { ok: true, result: {} };
    },
    measure: async args => {
      assert.deepEqual(args, { id: commands, folders: ['C:\\w'] });
      if (saved || at - from < 3_000 || !results.length) return { ok: true, result: { none: true } };
      saved = true; checks.set(900 + results.length, { text: results.shift()!, at: at + 1_000 });
      return { ok: true, result: { id: 900 + results.length + 1, running: true, output: '' } };
    },
    approve: async () => true, onStep: () => undefined, pause: async ms => { at += ms; }, now: () => at, ...over,
  };
  return { deps, did, shown, seconds: () => (at - 1_000_000) / 1_000 };
}
const build = { tool: 'run', args: { command: 'python "C:\\w\\make.py"' } };

test('a faulty scene is told while its render still runs, and what was to follow is decided again', async () => {
  const s = studio([
    { ...build, next: [{ tool: 'see', args: { path: 'C:\\w\\chair.png' } }] },
    { tool: 'kill', args: { id: 1 } }, build,
    { done: 'The chair is ready.', status: 'complete' },
  ], 300_000, [wrong, right]);
  assert.match((await runTask(s.deps, signal()))!, /Completed/);
  assert.match(s.shown[1]!, /^\{"measured":"CHECK LOOSE.*7 open.*"running":true.*as soon as it was saved/);
  assert.deepEqual(s.did, ['run', 'kill', 'run']);
});

test('a sound scene is rendered to its end without a word in between, and the measurement comes with the result', async () => {
  const s = studio([{ ...build, next: [{ tool: 'open', args: { target: 'C:\\w\\chair.png' } }] }, { done: 'Ready.', status: 'complete' }], 90_000, [right]);
  await runTask(s.deps, signal());
  assert.deepEqual(s.did, ['run', 'open']);
  assert.equal(s.shown.length, 2);
  assert.ok(s.seconds() < 95);
});

test('a file saved by a quick command is measured before the model hears about it, and its faults stop a hasty end', async () => {
  const s = studio([build, { done: 'Ready.', status: 'complete' }, { done: 'Ready; the lamp hangs free on purpose.', status: 'complete' }], 4_000, [wrong]);
  assert.match((await runTask(s.deps, signal()))!, /on purpose/);
  assert.match(s.shown[1]!, /7 open/);
  assert.match(s.shown[2]!, /still names places to put right in chair\.blend \(7\)/);
});

test('a connection from before this existed is asked once and the task goes on', async () => {
  let asked = 0;
  const s = studio([build, build, { done: 'Ready.', status: 'complete' }], 20_000, [], { measure: async () => { asked += 1; return { ok: false, error: 'Unknown tool: measure' }; } });
  assert.match((await runTask(s.deps, signal()))!, /Ready/);
  assert.equal(asked, 1);
});

// The real helper, the real Blender and the real checker: a scene with a part in the air, saved before a long render.
const blender = process.platform === 'win32' && existsSync('C:\\Program Files\\Blender Foundation')
  ? readdirSync('C:\\Program Files\\Blender Foundation').map(name => `C:\\Program Files\\Blender Foundation\\${name}\\blender.exe`).find(existsSync) : undefined;
test('the helper finds, measures and reports a file that a running command saved', { skip: !blender, timeout: 110_000 }, async () => {
  const served = (name: string) => readFileSync(fileURLToPath(new URL(`../../../public/connect/${name}`, import.meta.url)));
  const site = createServer((req, res) => { try { res.end(served(req.url!.split('/').pop()!)); } catch { res.statusCode = 404; res.end(); } });
  await new Promise<void>(resolve => site.listen(0, '127.0.0.1', () => resolve()));
  const free = tcp(); await new Promise<void>(resolve => free.listen(0, '127.0.0.1', () => resolve()));
  const { port } = free.address() as AddressInfo; free.close();
  const origin = `http://127.0.0.1:${(site.address() as AddressInfo).port}`, key = 'b'.repeat(64), dir = mkdtempSync(join(tmpdir(), "xroga measure's-"));
  writeFileSync(join(dir, 'helper.ps1'), served('windows.ps1'));
  writeFileSync(join(dir, 'old.stl'), 'from before');
  writeFileSync(join(dir, 'make.py'), `import bpy, time, os
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.mesh.primitive_cube_add(size=1, location=(0,0,0.5)); bpy.context.object.name='Seat'
bpy.ops.mesh.primitive_cube_add(size=0.2, location=(0,0,2)); bpy.context.object.name='Back'
d=os.path.dirname(__file__); bpy.ops.wm.save_as_mainfile(filepath=os.path.join(d,'chair.blend')); bpy.ops.wm.stl_export(filepath=os.path.join(d,'chair.stl'))
time.sleep(45)`);
  const helper = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', join(dir, 'helper.ps1')], { windowsHide: true, env: { ...process.env, XROGA_KEY: key, XROGA_PORT: String(port), XROGA_ORIGIN: origin, XROGA_REMEMBER: '' } });
  const post = async (path: string, body: unknown = {}) => (await fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { origin, authorization: `Bearer ${key}` }, body: JSON.stringify(body) })).json() as Promise<ToolAnswer>;
  const pause = (ms: number) => new Promise<void>(resolve => { setTimeout(resolve, ms); });
  try {
    for (let i = 0; ; i += 1) { try { await post('/tool', { tool: 'info', args: {} }); break; } catch (error) { if (i > 80) throw error; await pause(250); } }
    const from = Date.now();
    const replies: Reply[] = [
      { tool: 'run', args: { command: `& '${blender}' --background --python '${join(dir, 'make.py').replace(/'/g, "''")}'` } },
      { tool: 'kill', args: { id: 1 } }, { done: 'Stopped to correct it.', status: 'partial' }];
    let heard = 0; const shown: string[] = [];
    await runTask({
      step: async turns => {
        const last = turns.at(-1)?.result ?? '';
        // On a busy computer Blender may still be starting when the first answer comes: go on waiting as the model would.
        if (turns.length && turns.length < 9 && !/CHECK RESULT|"running":false/.test(last)) return { tool: 'output', args: { id: 1 } };
        if (!heard && turns.length) heard = Date.now() - from;
        shown.push(last); return replies.shift()!;
      },
      tool: (tool, args, approved) => post('/tool', { tool, args, approved }), measure: args => post('/tool', { tool: 'measure', args }),
      approve: async () => true, onStep: () => undefined, pause,
    }, signal());
    assert.match(shown[1]!, /"measured":"[^"]*Back[^"]*CHECK RESULT chair\.blend: 1 open/);
    assert.match(shown[1]!, /"running":true/);
    assert.ok(heard > 0);
    // the same model as .stl is not measured again, and a file from before the command is not its result
    assert.deepEqual((await post('/tool', { tool: 'measure', args: { id: 1, folders: [dir] } })).result, { none: true });
    // An Office file is measured without Office and without Python
    const wrote = await post('/tool', { tool: 'run', approved: true, args: { cwd: dir, command: "'not a workbook' | Set-Content report.xlsx" } });
    await pause(700);
    const book = (await post('/tool', { tool: 'measure', args: { id: (wrote.result as { id: number }).id, folders: [dir] } })).result as { id: number };
    assert.match(String(((await post('/tool', { tool: 'output', args: { id: book.id, waitMs: 20_000 } })).result as { output: string }).output), /CHECK cannot be opened[^\n]*\r?\nCHECK RESULT report\.xlsx: 1 open/);
    if (spawnSync('where', ['ffprobe']).status === 0) {
      const made = await post('/tool', { tool: 'run', approved: true, args: { cwd: dir, command: 'ffmpeg -v error -f lavfi -i sine=d=2 tone.wav' } });
      await pause(700);
      const { id } = (await post('/tool', { tool: 'measure', args: { id: (made.result as { id: number }).id, folders: [dir] } })).result as { id: number };
      assert.match(String(((await post('/tool', { tool: 'output', args: { id, waitMs: 20_000 } })).result as { output: string }).output), /CHECK RESULT tone\.wav: /);
      // a film comes with nine of its moments on one picture
      const film = await post('/tool', { tool: 'run', approved: true, args: { cwd: dir, command: 'ffmpeg -v error -f lavfi -i testsrc=d=2:s=320x180 look.mp4' } });
      await pause(1200);
      const seen = (await post('/tool', { tool: 'measure', args: { id: (film.result as { id: number }).id, folders: [dir] } })).result as { id: number };
      const sheet = /CHECK LOOK (.+\.jpg)/.exec(String(((await post('/tool', { tool: 'output', args: { id: seen.id, waitMs: 20_000 } })).result as { output: string }).output))?.[1]?.trim();
      assert.ok(sheet && existsSync(sheet));
      rmSync(sheet, { force: true });
    }
    await post('/disconnect');
  } finally { helper.kill(); site.close(); await pause(500); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); }
});

test('a measurement that fails is told as not run, tried again, and given up after three failures', async () => {
  let asked = 0;
  const s = studio([build, build, build, build, { done: 'Ready.', status: 'complete' }], 20_000, [], { measure: async () => { asked += 1; return { ok: false, error: 'The computer did not answer.' }; } });
  assert.match((await runTask(s.deps, signal()))!, /Ready/);
  assert.equal(asked, 3);
});
