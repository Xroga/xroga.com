// Takes the finished set from a page that calls xrogaShow (showcase.js):
//
//   node showcase.mjs <page.html> [folder] [--size 1400x1750] [--seconds 6] [--only stills|video|glb] [--blend]
//
// Saves hero, front, side, back, clay and one picture of each named part, turntable.mp4, closeup.mp4, model.glb and report.json (with --blend also a Blender project model.blend, for someone who works in Blender), and
// prints what is wrong. Videos need FFmpeg (winget install Gyan.FFmpeg, brew install ffmpeg or apt install ffmpeg).
// Needs snap.mjs beside it.
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { openPage } from './snap.mjs';

const args = process.argv.slice(2);
const option = (name, otherwise) => {
  const at = args.indexOf(`--${name}`);
  return at < 0 ? otherwise : args.splice(at, 2)[1];
};
const [width, height] = String(option('size', '1400x1750')).split('x').map(Number);
const seconds = Number(option('seconds', '6')), only = option('only', ''), fps = 30;
const blendAt = args.indexOf('--blend'), wantsBlend = blendAt >= 0;
if (wantsBlend) args.splice(blendAt, 1);
const BLEND = `
import bpy, sys, mathutils
src, target = sys.argv[sys.argv.index('--') + 1:]
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.import_scene.gltf(filepath=src)
scene = bpy.context.scene
points = [o.matrix_world @ mathutils.Vector(c) for o in scene.objects if o.type == 'MESH' for c in o.bound_box]
low = mathutils.Vector([min(p[i] for p in points) for i in range(3)])
high = mathutils.Vector([max(p[i] for p in points) for i in range(3)])
centre, size = (low + high) / 2, max(high - low)
camera = bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera'))
scene.collection.objects.link(camera)
scene.camera = camera
camera.location = centre + mathutils.Vector((size * 0.5, -size * 1.9, size * 0.25))
camera.rotation_euler = (centre - camera.location).to_track_quat('-Z', 'Y').to_euler()
for name, direction, energy in (('Key', (3, -3, 3), 4.0), ('Fill', (-3, -2, 1), 1.5), ('Rim', (0, 3, 2), 3.0)):
    lamp = bpy.data.objects.new(name, bpy.data.lights.new(name, 'SUN'))
    lamp.data.energy = energy
    lamp.rotation_euler = mathutils.Vector(direction).to_track_quat('Z', 'Y').to_euler()
    scene.collection.objects.link(lamp)
world = scene.world or bpy.data.worlds.new('World')
scene.world = world
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (0.03, 0.03, 0.045, 1.0)
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == 'VIEW_3D':
            space = area.spaces.active
            space.shading.type = 'MATERIAL'
            space.region_3d.view_perspective = 'CAMERA'
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=target)
`;
const [page, folder = 'showcase'] = args;
if (!page) { console.log(JSON.stringify({ error: 'usage: node showcase.mjs <page.html> [folder]' })); process.exit(1); }
const out = resolve(folder);
mkdirSync(out, { recursive: true });
// Each earlier look is kept with the code that made it, so a change that made things worse can be undone.
let before = '';
if ((!only || only === 'stills') && existsSync(join(out, 'hero.png'))) {
  let number = 1;
  while (existsSync(join(out, 'history', String(number)))) number++;
  before = join(out, 'history', String(number));
  mkdirSync(before, { recursive: true });
  for (const name of ['hero.png', 'clay.png']) if (existsSync(join(out, name))) copyFileSync(join(out, name), join(before, name));
  const made = existsSync(join(out, 'source')) ? join(out, 'source') : '';
  for (const name of made ? readdirSync(made) : []) copyFileSync(join(made, name), join(before, name));
}

const view = await openPage(page, { width, height });
const made = [], problems = view.problems;
let report = {};
try {
  await view.until('window.xrogaShowing !== undefined', 60000, 'The page never called xrogaShow(THREE, {...}); see the problems');
  await view.run('window.xrogaShowing.hold()');
  const save = (name, base64) => { writeFileSync(join(out, name), Buffer.from(base64, 'base64')); made.push(name); };
  const frame = async (kind, t, format) => {
    await view.run(`window.xrogaShowing.shot(${JSON.stringify({ kind, t })})`);
    return view.picture(format);
  };
  if (!only || only === 'stills') for (const kind of ['hero', 'front', 'side', 'back', 'clay', 'clay-front']) save(`${kind}.png`, await frame(kind, 0, 'png'));
  // One picture of each named part, so a plain part cannot hide inside the whole.
  if (!only || only === 'stills') for (const name of await view.run('window.xrogaShowing.parts()')) save(`part-${name.replace(/[^\w-]+/g, '_')}.png`, await frame(`part:${name}`, 0, 'png'));
  report = await view.run('window.xrogaShowing.report()');
  if (!only || only === 'glb') save('model.glb', await view.run('window.xrogaShowing.glb()'));
  if (!only || only === 'video') for (const [kind, length] of [['turntable', seconds], ['closeup', seconds + 2]]) {
    const file = join(out, `${kind}.mp4`);
    const ffmpeg = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-i', '-', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', file], { stdio: ['pipe', 'ignore', 'pipe'] });
    let said = '', gone = false;
    ffmpeg.stderr.on('data', (chunk) => (said += chunk));
    const closed = new Promise((done) => ffmpeg.on('error', () => { gone = true; done('missing'); }).on('close', done));
    ffmpeg.stdin.on('error', () => {});
    const frames = Math.round(length * fps);
    for (let i = 0; i < frames && !gone; i++) {
      const data = Buffer.from(await frame(kind, i / frames, 'jpeg'), 'base64');
      if (!ffmpeg.stdin.write(data)) await Promise.race([new Promise((done) => ffmpeg.stdin.once('drain', done)), closed]);
    }
    ffmpeg.stdin.end();
    const code = await closed;
    if (code === 0) made.push(`${kind}.mp4`); else { problems.push(code === 'missing' ? 'FFmpeg is not installed, so no videos: install it and run again with --only video' : `ffmpeg failed: ${said.slice(-200)}`); break; }
  }
} catch (error) {
  problems.push(error.message);
}
// The same model as a Blender project that opens lit and in colour: a plain import shows it grey until the view is changed.
if (wantsBlend && made.includes('model.glb')) {
  const blender = findBlender();
  if (!blender) problems.push('Blender is not installed, so no model.blend: model.glb opens in Blender with File, Import, glTF');
  else {
    // A folder of its own with an unguessable name: nothing else can put another script where Blender reads this one.
    const own = mkdtempSync(join(tmpdir(), 'xroga-blend-')), script = join(own, 'blend.py');
    writeFileSync(script, BLEND, { flag: 'wx', mode: 0o600 });
    const run = spawnSync(blender, ['-b', '--factory-startup', '--python-exit-code', '1', '-P', script, '--', join(out, 'model.glb'), join(out, 'model.blend')], { encoding: 'utf8', timeout: 240000 });
    rmSync(own, { recursive: true, force: true });
    if (run.status === 0 && existsSync(join(out, 'model.blend'))) made.push('model.blend'); else problems.push(`Blender could not make model.blend: ${String(run.stderr || run.stdout || run.error).slice(-200)}`);
  }
}
// The code of this look, kept so the next run can file it with this run's pictures.
if (made.includes('hero.png')) {
  mkdirSync(join(out, 'source'), { recursive: true });
  const home = dirname(resolve(page));
  for (const entry of readdirSync(home, { withFileTypes: true })) if (entry.isFile() && /\.(js|mjs|html|css|json)$/i.test(entry.name) && !/^(artkit|showcase|snap)\.m?js$/.test(entry.name)) copyFileSync(join(home, entry.name), join(out, 'source', entry.name));
}
// One picture to judge the change by: the last look on the left, this one on the right.
if (before && made.includes('hero.png') && spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(before, 'hero.png'), '-i', join(out, 'hero.png'), '-filter_complex', '[0]scale=-2:1200[a];[1]scale=-2:1200[b];[a][b]hstack', '-frames:v', '1', join(out, 'compare.png')], { timeout: 60000 }).status === 0) made.push('compare.png');
const all = [...(report.problems ?? []), ...problems];
writeFileSync(join(out, 'report.json'), JSON.stringify({ ...report, problems: all, files: made, ...(before ? { before } : {}) }, null, 1));
console.log(JSON.stringify({ folder: out, files: made, triangles: report.triangles, parts: report.parts?.map((part) => part.name), problems: all, ...(before ? { before, compare: 'compare.png has the last look on the left and this one on the right: where this one is weaker, take that part back from the before folder' } : {}) }));
await view.close();
process.exit(made.length ? 0 : 1);

function findBlender() {
  const roots = [process.env.ProgramFiles && join(process.env.ProgramFiles, 'Blender Foundation')].filter(Boolean);
  for (const root of roots) if (existsSync(root)) {
    const found = readdirSync(root).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })).map((name) => join(root, name, 'blender.exe')).find(existsSync);
    if (found) return found;
  }
  return ['/Applications/Blender.app/Contents/MacOS/Blender', '/usr/bin/blender', '/usr/local/bin/blender', '/snap/bin/blender'].find(existsSync);
}
