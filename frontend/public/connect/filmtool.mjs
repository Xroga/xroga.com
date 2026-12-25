#!/usr/bin/env node
/*
 * Xroga film tool: a film made from nothing on this computer. node filmtool.mjs <what>:
 *   new <folder>                       folder with a small film to change (film.html, script.txt) and its package
 *   voices                             the voices this computer has
 *   voice [script.txt] [--voice Zira] [--rate 0]     speaks it, one line a sentence: voice.wav, and voice.json with the time of every line and word
 *   stills [film.html] --at 0.5,3,8    pictures of those seconds in shots/, to look at before the film is made
 *   make [film.html] [--out film.mp4] [--fps 30] [--size 1920x1080] [--sound other.wav]
 * film.html is an ordinary page. It sets window.film = { seconds, frame(t), sound(audio) }, everything but seconds is optional:
 *   frame(t)      draws the moment t in seconds, on a canvas, in WebGL or in the page; it may be async and has to give the same picture for the same t
 *   sound(audio)  builds music and effects in an OfflineAudioContext as long as the film; it goes quiet by itself while the voice speaks
 * CSS and web animations and <video> elements are set to the moment t without any code. window.voice holds voice.json.
 */
import { execFileSync, execSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { cpus, freemem, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [what, ...rest] = process.argv.slice(2), words = [], opt = {};
for (let i = 0; i < rest.length; i++) if (rest[i].startsWith('--')) opt[rest[i].slice(2)] = rest[i + 1] === undefined || rest[i + 1].startsWith('--') ? true : rest[++i]; else words.push(rest[i]);
const stop = text => { console.error(`FILM FAILED ${text}`); process.exit(1); };
for (const kind of ['uncaughtException', 'unhandledRejection']) process.on(kind, e => stop(String(e?.stderr || e?.message || e).split('\n').filter(l => l.trim() && !/UtilityScript|^\s*at .*eval at/.test(l)).slice(0, 3).join(' ').slice(0, 500)));
const windows = process.platform === 'win32', mac = process.platform === 'darwin';
const has = (name, args) => { try { execFileSync(name, args, { stdio: 'ignore' }); return true; } catch { return false; } };
/** ffmpeg just installed is not on the path of a shell that was open before. */
function tool(name) {
  if (has(name, ['-version'])) return name;
  const packages = join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WinGet', 'Packages');
  if (windows && existsSync(packages)) for (const p of readdirSync(packages).filter(n => /ffmpeg/i.test(n))) for (const v of readdirSync(join(packages, p))) { const exe = join(packages, p, v, 'bin', `${name}.exe`); if (existsSync(exe)) return exe; }
  return stop(`${name} is not installed: ${windows ? 'winget install --id Gyan.FFmpeg --exact --accept-package-agreements --accept-source-agreements' : mac ? 'brew install ffmpeg' : 'install it with apt or dnf'}`);
}
const powershell = (text, env) => execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(`$ProgressPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.Encoding]::UTF8;Add-Type -AssemblyName System.Speech;$s=New-Object System.Speech.Synthesis.SpeechSynthesizer;${text}`, 'utf16le').toString('base64')], { env: { ...process.env, ...env }, encoding: 'utf8', maxBuffer: 1e8 });

const START = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Film</title>
<style>
  html,body{margin:0;height:100%;background:#05070d;overflow:hidden;font-family:"Segoe UI",system-ui,sans-serif;color:#fff}
  canvas{position:fixed;inset:0;width:100vw;height:100vh}
  h1{position:fixed;left:7vw;top:34vh;margin:0;font-size:9vh;font-weight:650;letter-spacing:-.02em;line-height:1.02;max-width:60vw;animation:rise 1.4s cubic-bezier(.2,.8,.2,1) .2s both}
  @keyframes rise{from{opacity:0;transform:translateY(5vh);filter:blur(12px)}}
  p{position:fixed;left:0;right:0;bottom:8vh;margin:0;text-align:center;font-size:4.4vh;font-weight:600;text-shadow:0 2px 14px #000c}
  p b{color:#ffc860;font-weight:700}
</style>
<canvas></canvas><h1>Light finds the sea</h1><p></p>
<script>
  // A small film: a sun over water, words that light up as they are spoken, music written here. Replace all of it with yours.
  const voice = window.voice, c = document.querySelector('canvas'), g = c.getContext('2d'), W = c.width = innerWidth, H = c.height = innerHeight, line = document.querySelector('p');
  const ease = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  window.film = {
    seconds: voice.seconds + 1.5,
    frame(t) {
      const k = ease(t / this.seconds), sun = H * (.62 - .3 * k), sky = g.createLinearGradient(0, 0, 0, H * .62);
      sky.addColorStop(0, 'hsl(' + (228 - 20 * k) + ',60%,' + (7 + 22 * k) + '%)'); sky.addColorStop(1, 'hsl(' + (12 + 20 * k) + ',85%,' + (30 + 32 * k) + '%)');
      g.fillStyle = sky; g.fillRect(0, 0, W, H);
      const glow = g.createRadialGradient(W * .68, sun, 0, W * .68, sun, H * .8); glow.addColorStop(0, '#fff3cf'); glow.addColorStop(.09, '#ffd27acc'); glow.addColorStop(1, '#ff7a3000'); g.fillStyle = glow; g.fillRect(0, 0, W, H);
      const sea = g.createLinearGradient(0, H * .62, 0, H); sea.addColorStop(0, '#5a3f56'); sea.addColorStop(1, '#070d1d'); g.fillStyle = sea; g.fillRect(0, H * .62, W, H * .38);
      for (let i = 0; i < 260; i++) { const d = (i / 260) ** 2, y = H * (.622 + .378 * d), w = (6 + 190 * d) * (1 + .5 * Math.sin(i * 7.3 + t * 1.7)), r = Math.sin(i * 127.1) * 43758.5 % 1, x = W * .68 + (r + .25 * Math.sin(i * 3.1 + t * (.8 + d))) * W * (.02 + .13 * d); g.fillStyle = 'rgba(255,' + (190 + 40 * k | 0) + ',130,' + (.5 * (1 - d) + .06) + ')'; g.fillRect(x - w / 2, y, w, 1 + 3.4 * d); }
      const now = voice.lines.find(l => t >= l.at && t < l.end + .25);
      line.innerHTML = now ? voice.words.filter(w => w.line === now.line).map(w => t >= w.at ? '<b>' + w.text + '</b>' : w.text).join(' ') : '';
    },
    sound(audio) {
      const out = audio.createGain(); out.gain.value = .22; out.connect(audio.destination);
      [[110, 164.8, 220, 277.2], [98, 146.8, 246.9, 293.7], [82.4, 164.8, 207.7, 246.9]].forEach((chord, i, all) => { const from = i * this.seconds / all.length, long = this.seconds / all.length + 1; for (const f of chord) for (const off of [-3, 3]) { const o = audio.createOscillator(), a = audio.createGain(), l = audio.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = off; l.frequency.setValueAtTime(300, from); l.frequency.linearRampToValueAtTime(1400, from + long / 2); a.gain.setValueAtTime(0, from); a.gain.linearRampToValueAtTime(.12, from + long * .3); a.gain.linearRampToValueAtTime(0, from + long); o.connect(l).connect(a).connect(out); o.start(from); o.stop(from + long); } });
    },
  };
</script></html>
`;

async function browser() {
  const { chromium } = createRequire(pathToFileURL(resolve('package.json')))('playwright-core');
  for (const channel of ['msedge', 'chrome', 'chromium']) { const b = await chromium.launch({ channel, headless: true, args: ['--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required'] }).catch(() => null); if (b) return b; }
  return stop('no Edge, Chrome or Chromium found');
}
const wrong = new Set();
async function open(b, file, size) {
  const [width, height] = size.split('x').map(Number), page = await b.newPage({ viewport: { width, height } });
  page.on('pageerror', e => wrong.add(e.message.slice(0, 300))); page.on('console', m => { if (m.type() === 'error') wrong.add(m.text().slice(0, 300)); });
  await page.addInitScript(v => { window.voice = v; }, existsSync('voice.json') ? JSON.parse(readFileSync('voice.json', 'utf8')) : { seconds: 0, lines: [], words: [] });
  await page.goto(pathToFileURL(file).href); await page.waitForFunction(() => window.film?.seconds > 0, null, { timeout: 30000 }).catch(() => stop(`${file} never set window.film.seconds${wrong.size ? `: ${[...wrong].join(' | ')}` : ''}`));
  await page.evaluate(async () => { await document.fonts.ready; for (const a of document.getAnimations()) a.pause(); });
  const direct = await page.context().newCDPSession(page);
  const picture = async t => {
    await page.evaluate(async at => {
      for (const v of document.querySelectorAll('video')) { const to = Math.min(at - (+v.dataset.at || 0), v.duration || 1e9); if (to >= 0 && Math.abs(v.currentTime - to) > 1e-4) await new Promise(done => { v.onseeked = done; v.onerror = done; v.currentTime = to; }); }
      await window.film.frame?.(at);
      for (const a of document.getAnimations()) { a.pause(); a.currentTime = at * 1000; }
      await new Promise(done => requestAnimationFrame(() => done()));
    }, t);
    return Buffer.from((await direct.send('Page.captureScreenshot', { format: 'jpeg', quality: 96, optimizeForSpeed: true })).data, 'base64');
  };
  return { page, picture, seconds: await page.evaluate(() => window.film.seconds) };
}

if (what === 'new') {
  const to = resolve(words[0] ?? '.'); mkdirSync(to, { recursive: true });
  writeFileSync(join(to, 'filmtool.mjs'), readFileSync(new URL(import.meta.url)));
  for (const [name, text] of [['film.html', START], ['script.txt', 'Before the first boats leave, the water holds its breath.\nThen light finds the sea, and everything begins again.\n'], ['package.json', JSON.stringify({ name: 'film', private: true, type: 'module', dependencies: { 'playwright-core': '^1.61.0' } }, null, 1)]]) if (!existsSync(join(to, name))) writeFileSync(join(to, name), text);
  if (!existsSync(join(to, 'node_modules', 'playwright-core'))) execSync('npm install --no-audit --no-fund --prefer-offline --loglevel=error', { cwd: to, stdio: 'inherit' });
  console.log(`FILM READY ${to}: write script.txt and film.html, then node filmtool.mjs voice, stills --at 1,4, make`);
} else if (what === 'voices') {
  console.log(windows ? powershell('$s.GetInstalledVoices()|%{$_.VoiceInfo.Name+"  "+$_.VoiceInfo.Culture+"  "+$_.VoiceInfo.Gender}').trim() : execFileSync(mac ? 'say' : 'espeak-ng', mac ? ['-v', '?'] : ['--voices'], { encoding: 'utf8' }));
} else if (what === 'voice') {
  const lines = readFileSync(words[0] ?? 'script.txt', 'utf8').split(/\r?\n/).map(l => l.trim()).filter(Boolean), ffmpeg = tool('ffmpeg'), rate = +(opt.rate ?? 0), gap = 0.35, lead = 0.4;
  if (!lines.length) stop('the script is empty');
  const folder = join(tmpdir(), `xroga-film-${process.pid}`), said = { seconds: 0, lines: [], words: [] }, files = lines.map((_, i) => join(folder, `${i}.wav`)); mkdirSync(folder, { recursive: true });
  try {
    let marks = [];
    if (windows) {
      writeFileSync(join(folder, 'lines.json'), JSON.stringify(lines));
      marks = powershell(`if($env:XV){$v=@($s.GetInstalledVoices()|?{$_.VoiceInfo.Name -like "*$($env:XV)*"});if(-not $v){[Console]::WriteLine("NOVOICE");exit};$s.SelectVoice($v[0].VoiceInfo.Name)};$s.Rate=[int]$env:XR;$global:n=0;$null=Register-ObjectEvent $s SpeakProgress -Action {$e=$Event.SourceEventArgs;[Console]::WriteLine("$($e.UserState)|"+$global:n+"|"+$e.AudioPosition.TotalSeconds.ToString([Globalization.CultureInfo]::InvariantCulture)+"|"+$e.CharacterPosition+"|"+$e.CharacterCount)};foreach($l in (Get-Content -Raw -Encoding UTF8 "$env:XF\\lines.json"|ConvertFrom-Json)){$s.SetOutputToWaveFile("$env:XF\\$($global:n).wav");$s.Speak($l);$s.SetOutputToNull();Start-Sleep -Milliseconds 60;$global:n++}`, { XV: opt.voice ?? '', XR: String(rate), XF: folder }).split(/\r?\n/).map(l => l === 'NOVOICE' ? stop(`no voice named ${opt.voice}: node filmtool.mjs voices lists them`) : l).map(l => l.split('|')).filter(l => l.length === 5).map(([, line, at, from, count]) => ({ line: +line, at: +at, from: +from, count: +count }));
    } else lines.forEach((l, i) => { const aiff = join(folder, `${i}.aiff`); execFileSync(mac ? 'say' : 'espeak-ng', mac ? [...(opt.voice ? ['-v', opt.voice] : []), '-r', String(175 + rate * 15), '-o', aiff, l] : [...(opt.voice ? ['-v', opt.voice] : []), '-s', String(165 + rate * 15), '-w', aiff, l]); execFileSync(ffmpeg, ['-v', 'error', '-y', '-i', aiff, files[i]]); });
    const ffprobe = tool('ffprobe'); let at = lead;
    lines.forEach((text, line) => {
      const long = +execFileSync(ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', files[line]], { encoding: 'utf8' }), all = [...text.matchAll(/\S+/g)], own = marks.filter(m => m.line === line);
      said.lines.push({ line, at: +at.toFixed(3), end: +(at + long).toFixed(3), text });
      // Where the system gives no time for a word, its place among the letters is close.
      for (const w of all) { const m = own.find(o => o.from < w.index + w[0].length && o.from + o.count > w.index); said.words.push({ line, text: w[0], at: +(at + (m ? m.at : long * w.index / text.length)).toFixed(3) }); }
      at += long + gap;
    });
    said.seconds = +(at - gap).toFixed(3);
    execFileSync(ffmpeg, ['-v', 'error', '-y', ...files.flatMap(f => ['-i', f]), '-filter_complex', files.map((_, i) => `[${i}]aresample=48000,aformat=channel_layouts=mono,adelay=${Math.round(said.lines[i].at * 1000)}[a${i}]`).join(';') + ';' + files.map((_, i) => `[a${i}]`).join('') + `amix=inputs=${files.length}:duration=longest:normalize=0,highpass=f=70,loudnorm=I=-16:TP=-1.5,aresample=48000`, 'voice.wav']);
  } finally { rmSync(folder, { recursive: true, force: true }); }
  writeFileSync('voice.json', JSON.stringify(said, null, 1)); console.log(`VOICE MADE voice.wav, ${said.seconds.toFixed(1)} s, ${said.lines.length} lines, ${said.words.length} words with their time in voice.json`);
} else if (what === 'stills' || what === 'make') {
  const file = resolve(words[0] ?? 'film.html'), size = String(opt.size ?? '1920x1080'); if (!existsSync(file)) stop(`${file} is not there`); if (!/^\d+x\d+$/.test(size)) stop('--size is like 1920x1080');
  if (what === 'stills') {
    const b = await browser(), film = await open(b, file, size); mkdirSync('shots', { recursive: true });
    for (const t of String(opt.at ?? [.1, .5, .9].map(k => (film.seconds * k).toFixed(1)).join(',')).split(',').map(Number)) { const to = resolve('shots', `${t}s.jpg`); writeFileSync(to, await film.picture(t)); console.log(`picture ${to}`); }
    await b.close(); for (const w of wrong) console.log(`WRONG ${w}`); console.log(`the film lasts ${film.seconds.toFixed(1)} s`); process.exit(wrong.size ? 1 : 0);
  }
  const ffmpeg = tool('ffmpeg'), ffprobe = tool('ffprobe'), fps = +(opt.fps ?? 30), out = resolve(opt.out ?? 'film.mp4'), began = Date.now(), b = await browser(), first = await open(b, file, size), seconds = first.seconds, count = Math.round(seconds * fps);
  const music = join(tmpdir(), `xroga-film-${process.pid}.pcm`), voice = existsSync('voice.wav') ? 'voice.wav' : null, extra = opt.sound ? resolve(opt.sound) : null;
  const pcm = await first.page.evaluate(async () => {
    if (!window.film.sound) return null;
    const audio = new OfflineAudioContext(2, Math.ceil(window.film.seconds * 48000), 48000); await window.film.sound(audio);
    const made = await audio.startRendering(), l = made.getChannelData(0), r = made.getChannelData(1), both = new Float32Array(l.length * 2); for (let i = 0; i < l.length; i++) { both[i * 2] = l[i]; both[i * 2 + 1] = r[i]; }
    return new Promise(done => { const f = new FileReader(); f.onload = () => done(f.result.split(',')[1]); f.readAsDataURL(new Blob([both.buffer])); });
  });
  if (pcm) writeFileSync(music, Buffer.from(pcm, 'base64'));
  const inputs = [], beds = []; let voiceAt = 0, n = 1;
  if (voice) { inputs.push('-i', voice); voiceAt = n++; }
  if (pcm) { inputs.push('-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', music); beds.push(n++); }
  if (extra) { inputs.push('-i', extra); beds.push(n++); }
  const sound = !voice && !beds.length ? [] : [
    ...(beds.length ? [beds.map(i => `[${i}:a]aresample=48000,aformat=channel_layouts=stereo[b${i}]`).join(';'), beds.map(i => `[b${i}]`).join('') + `amix=inputs=${beds.length}:normalize=0[bed]`] : []),
    ...(voice ? [`[${voiceAt}:a]aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur=${seconds}${beds.length ? ',asplit[v][key]' : '[mix]'}`] : ['[bed]anull[mix]']),
    ...(voice && beds.length ? ['[bed][key]sidechaincompress=threshold=0.03:ratio=6:attack=80:release=500[low]', '[low][v]amix=inputs=2:normalize=0[mix]'] : []),
    `[mix]loudnorm=I=-14:TP=-1.5,aresample=48000,atrim=0:${seconds},afade=t=out:st=${Math.max(0, seconds - 0.8).toFixed(3)}:d=0.8[out]`];
  const encode = spawn(ffmpeg, ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', 'pipe:0', ...inputs, ...(sound.length ? ['-filter_complex', sound.join(';'), '-map', '0:v', '-map', '[out]', '-c:a', 'aac', '-b:a', '192k'] : []),
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-crf', '18', '-preset', 'fast', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const ended = new Promise(done => encode.on('close', done)); encode.stdin.on('error', () => {});
  // Several pages draw at once; the pictures go to the encoder in their order and never pile up in memory.
  const pages = [first, ...await Promise.all(Array.from({ length: Math.max(0, Math.min(3, Math.floor(cpus().length / 3), Math.floor(freemem() / 7e8)) - 1) }, () => open(b, file, size)))];
  const waiting = new Map(); let next = 0, sent = 0, told = began, wake = () => {}, turn = new Promise(r => { wake = r; });
  const moved = () => { wake(); turn = new Promise(r => { wake = r; }); };
  await Promise.all([...pages.map(async p => { while (next < count) { if (next - sent > 24) { await turn; continue; } const i = next++; waiting.set(i, await p.picture(i / fps)); moved(); } }), (async () => {
    while (sent < count) { const picture = waiting.get(sent); if (!picture) { await turn; continue; } waiting.delete(sent++); moved(); if (encode.exitCode !== null) stop('the encoder ended early'); if (!encode.stdin.write(picture)) await Promise.race([new Promise(r => encode.stdin.once('drain', r)), ended]); if (Date.now() - told > 10000) { told = Date.now(); console.log(`${sent} of ${count} pictures, about ${Math.round((Date.now() - began) / sent * (count - sent) / 1000)} s left`); } }
    encode.stdin.end();
  })()]);
  const code = await ended; await b.close(); rmSync(music, { force: true }); if (code) stop(`the encoder ended with ${code}`);
  const made = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-show_entries', 'format=duration,size:stream=codec_type,width,height,nb_frames', '-of', 'json', out], { encoding: 'utf8' })), video = made.streams.find(s => s.codec_type === 'video');
  if (+video?.nb_frames !== count) wrong.add(`${video?.nb_frames} pictures in the file and not ${count}`); if (Math.abs(made.format.duration - seconds) > .1) wrong.add(`${made.format.duration} s long and not ${seconds}`);
  for (const w of wrong) console.log(`WRONG ${w}`); console.log(`${wrong.size ? 'FILM NOT RIGHT YET' : 'FILM MADE'} ${out}  ${video.width}x${video.height}, ${(+made.format.duration).toFixed(1)} s, ${made.streams.length > 1 ? 'with sound' : 'silent'}, ${(made.format.size / 1e6).toFixed(1)} MB, made in ${((Date.now() - began) / 1000).toFixed(0)} s by ${pages.length} pages`); process.exit(wrong.size ? 1 : 0);
} else stop('write: new, voices, voice, stills or make');
