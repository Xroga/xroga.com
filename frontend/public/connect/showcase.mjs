// Takes the finished set from a page that calls xrogaShow (showcase.js):
//
//   node showcase.mjs <page.html> [folder] [--size 1400x1750] [--seconds 6] [--only stills|video|glb]
//
// Saves hero, front, side, back, clay and one picture of each named part, turntable.mp4, closeup.mp4, model.glb and report.json, and
// prints what is wrong. Videos need FFmpeg (winget install Gyan.FFmpeg, brew install ffmpeg or apt install ffmpeg).
// Needs snap.mjs beside it.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { openPage } from './snap.mjs';

const args = process.argv.slice(2);
const option = (name, otherwise) => {
  const at = args.indexOf(`--${name}`);
  return at < 0 ? otherwise : args.splice(at, 2)[1];
};
const [width, height] = String(option('size', '1400x1750')).split('x').map(Number);
const seconds = Number(option('seconds', '6')), only = option('only', ''), fps = 30;
const [page, folder = 'showcase'] = args;
if (!page) { console.log(JSON.stringify({ error: 'usage: node showcase.mjs <page.html> [folder]' })); process.exit(1); }
const out = resolve(folder);
mkdirSync(out, { recursive: true });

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
const all = [...(report.problems ?? []), ...problems];
writeFileSync(join(out, 'report.json'), JSON.stringify({ ...report, problems: all, files: made }, null, 1));
console.log(JSON.stringify({ folder: out, files: made, triangles: report.triangles, parts: report.parts?.map((part) => part.name), problems: all }));
await view.close();
process.exit(made.length ? 0 : 1);
