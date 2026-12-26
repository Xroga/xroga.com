import assert from 'node:assert/strict';
import { test } from 'node:test';
import { distinctFrames, evenSample, formatTime, motionSpans, parseTime, scanBudget, sceneStarts, selectKeyframes, shotPacing, spreadTimes, SIGNATURE_SIDE, type FrameSample } from './analysis';
import { continueInspection } from './continuation';
import { describeVideo, mentionsVideo, sheetPlan, speechAnswer } from './evidence';
import { videoLimits } from './limits';
import { readVideoRequests } from './requests';
import { createVideoSession, videoKey, type VideoEntry } from './session';
import { isSilent, searchSpeech, transcribeSamples, wavBytes } from './speech';

const SIDE = SIGNATURE_SIDE;
function picture(shade: number, box?: { x: number; y: number; size: number; shade: number }): Uint8Array {
  const rgb = new Uint8Array(SIDE * SIDE * 3).fill(shade);
  if (box) for (let y = box.y; y < box.y + box.size; y += 1) for (let x = box.x; x < box.x + box.size; x += 1) {
    for (let c = 0; c < 3; c += 1) rgb[(y * SIDE + x) * 3 + c] = box.shade;
  }
  return rgb;
}
const frame = (time: number, rgb: Uint8Array): FrameSample => ({ time, rgb });

test('times are read and written the same way', () => {
  assert.equal(formatTime(0), '0:00.0');
  assert.equal(formatTime(75.25), '1:15.3');
  assert.equal(formatTime(3725), '1:02:05.0');
  assert.deepEqual(['12', '1:15.5', '1:02:05', 3, '12s'].map(parseTime), [12, 75.5, 3725, 3, 12]);
  for (const bad of ['', 'abc', '1:75', -1, Number.NaN, '1:2:3:4', null]) assert.equal(parseTime(bad), undefined, String(bad));
});

test('sampling is bounded, spread across the video and keeps both ends', () => {
  assert.equal(scanBudget(5, 180), 24);
  assert.equal(scanBudget(60, 180), 120);
  assert.equal(scanBudget(10_000, 180), 180);
  assert.deepEqual(spreadTimes(0, 120, 4), [15, 45, 75, 105]);
  for (const end of [0, Number.NaN, Number.POSITIVE_INFINITY]) assert.deepEqual(spreadTimes(0, end, 12), [0]);
  assert.deepEqual(evenSample([1, 2, 3, 4, 5], 3), [1, 3, 5]);
});

test('cuts are found, repeats are dropped and a small change is still kept', () => {
  const samples = [frame(0, picture(20)), frame(1, picture(20)), frame(2, picture(220)), frame(3, picture(220)),
    frame(4, picture(20)), frame(5, picture(20, { x: 10, y: 10, size: 6, shade: 255 }))];
  assert.deepEqual(sceneStarts(samples), [0, 2, 4]);
  // The return to the first picture is not new; the small bright square is.
  assert.deepEqual(distinctFrames(samples).map(sample => sample.time), [0, 2, 5]);
  const chosen = selectKeyframes(samples, sceneStarts(samples), 4).map(sample => sample.time);
  assert.ok([0, 2, 4].every(time => chosen.includes(time)));
  const still = [frame(0, picture(50)), frame(1, picture(50)), frame(2, picture(50))];
  assert.deepEqual(selectKeyframes(still, sceneStarts(still), 9).map(sample => sample.time), [0, 2]);
  assert.deepEqual(shotPacing([0, 2, 4], 6), { shots: 3, cutsPerMinute: 30, meanShotSeconds: 2, medianShotSeconds: 2 });
});

test('motion timing, area and easing are estimated from dense samples', () => {
  // A square that moves quickly and then settles, between 0.3 s and 1.0 s.
  const positions = [4, 4, 4, 4, 22, 34, 41, 45, 47, 48, 49, 49, 49, 49];
  const spans = motionSpans(positions.map((x, i) => frame(i / 10, picture(10, { x, y: 20, size: 12, shade: 240 }))));
  assert.equal(spans.length, 1);
  assert.equal(spans[0]!.start, 0.3);
  assert.ok(spans[0]!.end >= 0.8 && spans[0]!.end <= 1.1, String(spans[0]!.end));
  assert.equal(spans[0]!.profile, 'starts fast, settles slowly');
  assert.ok(spans[0]!.region[1] > 0.25 && spans[0]!.region[3] < 0.3);
  assert.deepEqual(motionSpans([0, 1, 2, 3].map(i => frame(i, picture(90)))), []);
});

test('only bounded, well formed requests are accepted and the block is removed from the answer', () => {
  const answer = 'Let me look.\n\n```xroga-video\n{"requests":[{"tool":"window","video":"v1","start":"0:10","end":"5:00","fps":500,"region":[0.5,0,0.9,1]},'
    + '{"tool":"zoom","video":"V1","at":3,"region":[0,0,0.5,0.5]},{"tool":"frames","video":"V2","at":["1","2","3","4","5","6","7","8"]},'
    + '{"tool":"frames","video":"../etc","at":1},{"tool":"shell","video":"V1","command":"rm -rf"},{"tool":"zoom","video":"V1","at":1,"region":[2,2,1,1]}]}\n```';
  const read = readVideoRequests(answer);
  assert.equal(read.text, 'Let me look.');
  assert.deepEqual(read.requests.map(request => request.tool), ['window', 'zoom', 'frames']);
  const window = read.requests[0]!;
  assert.ok(window.tool === 'window' && window.end === 10 + videoLimits.windowSeconds && window.fps === videoLimits.windowFps && window.region![2] === 0.5);
  assert.ok(read.requests[2]!.tool === 'frames' && read.requests[2]!.at.length === videoLimits.framesPerRequest);
  const many = '```xroga-video\n' + JSON.stringify({ requests: Array.from({ length: 20 }, () => ({ tool: 'transcript', video: 'V1' })) }) + '\n```';
  assert.equal(readVideoRequests(many).requests.length, videoLimits.requestsPerRound);
  assert.deepEqual(readVideoRequests('```xroga-video\n{"requests":[{"tool"').requests, []);
  assert.deepEqual(readVideoRequests('```json\n{"requests":[]}\n```').text, '```json\n{"requests":[]}\n```');
});

test('an answer goes back to the video a limited number of times and then answers', async () => {
  const wants = { response: '```xroga-video\n{"requests":[{"tool":"frames","video":"V1","at":1}]}\n```' };
  let asked = 0;
  const done = await continueInspection(wants, {
    look: async () => ({ attachments: ['picture'], notes: ['looked'] }),
    ask: async ({ attachments, note }) => { asked += 1; assert.equal(attachments.length, asked); assert.match(note, new RegExp(`round \\d of ${videoLimits.rounds}`)); return asked < 2 ? wants : { response: 'At 0:01.0 the menu is open.' }; },
  });
  assert.equal(done.response, 'At 0:01.0 the menu is open.');
  assert.equal(asked, 2);
  let rounds = 0;
  const endless = await continueInspection(wants, { look: async () => ({ attachments: [], notes: [] }), ask: async () => { rounds += 1; return wants; } });
  assert.equal(rounds, videoLimits.rounds);
  assert.match(String(endless.response), /could not finish/);
  assert.doesNotMatch(String(endless.response), /xroga-video/);
});

const clip = (name: string, size = 10) => new File([new Uint8Array(size).fill(name.length)], name, { type: 'video/mp4' });
const idle = () => new Promise(resolve => setTimeout(resolve, 5));

test('twenty five videos are read a few at a time, and one failure stops nothing else', async () => {
  let active = 0, most = 0, calls = 0;
  const session = createVideoSession(async file => {
    calls += 1; active += 1; most = Math.max(most, active);
    await idle(); active -= 1;
    if (file.name === 'clip-7.mp4') throw new Error('Damaged file.');
    return { duration: 1 } as never;
  });
  const files = Array.from({ length: 25 }, (_unused, i) => clip(`clip-${i}.mp4`, 10 + i));
  await session.add(files);
  while (session.entries().some(entry => entry.status === 'queued' || entry.status === 'reading')) await idle();
  assert.equal(most, videoLimits.concurrency);
  assert.equal(session.entries().filter(entry => entry.status === 'ready').length, 24);
  assert.equal(session.entries().find(entry => entry.status === 'failed')?.error, 'Damaged file.');
  // The same files again are reused; only the failed one is tried again.
  const again = await session.add(files);
  while (session.entries().some(entry => entry.status === 'queued' || entry.status === 'reading')) await idle();
  assert.equal(calls, 26);
  assert.deepEqual(again.map(entry => entry.id).slice(0, 3), ['V1', 'V2', 'V3']);
  assert.equal(await videoKey(files[0]!), await videoKey(clip('clip-0.mp4', 10)));
  assert.notEqual(await videoKey(files[0]!), await videoKey(files[1]!));
});

test('a video can be stopped and tried again', async () => {
  const session = createVideoSession((_file, { signal }) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve({ duration: 1 } as never), 20);
    signal.addEventListener('abort', () => { clearTimeout(timer); reject(new Error('stopped')); });
  }), 1);
  const [first, second] = await session.add([clip('a.mp4', 11), clip('b.mp4', 12)]);
  session.stop(first!.id);
  assert.equal(session.find(first!.id)?.status, 'stopped');
  while (session.find(second!.id)?.status !== 'ready') await idle();
  session.retry(first!.id);
  while (session.find(first!.id)?.status !== 'ready') await idle();
});

test('picture slots are shared so every video stays visible', () => {
  assert.deepEqual(sheetPlan(1, 24), { perVideo: [3], shared: 0 });
  assert.deepEqual(sheetPlan(8, 24).perVideo, Array(8).fill(3));
  assert.deepEqual(sheetPlan(20, 24).perVideo, Array(20).fill(1));
  assert.equal(sheetPlan(25, 24).shared, 7);
  assert.equal(sheetPlan(10, 4).shared, 3);
});

test('follow-ups about a video are recognised and unrelated ones are not', () => {
  for (const message of ['what happens at 0:42?', 'zoom into the sidebar', 'compare V1 and V2', 'इस वीडियो में क्या है']) assert.equal(mentionsVideo(message), true, message);
  for (const message of ['what is the price of bitcoin', 'write an email to my team']) assert.equal(mentionsVideo(message), false, message);
});

test('a video that failed is described as unread, never guessed at', () => {
  const failed = { id: 'V2', file: clip('x.mp4'), status: 'failed', error: 'Damaged file.' } as VideoEntry;
  assert.match(describeVideo(failed), /could not be read \(Damaged file\.\)\. Say so; do not describe it\./);
});

test('speech is read in pieces with times, quiet pieces are skipped and a failure keeps what was heard', async () => {
  const rate = 22_050, seconds = videoLimits.speechChunkSeconds;
  const samples = new Float32Array(rate * seconds * 4);
  // The speaker pauses around the end of the first minute, as people do.
  samples.fill(0.4, 0, rate * (seconds - 1));
  samples.fill(0.4, rate * seconds * 2);
  let calls = 0;
  const result = await transcribeSamples(samples, async wav => {
    assert.ok(wav.size <= 8 * 1024 * 1024);
    calls += 1;
    if (calls === 3) throw new Error('Free speech allowance reached.');
    return calls === 1 ? 'The price is ten dollars.' : 'Thanks for watching.';
  });
  // Pieces end at a quiet moment near the minute, never beyond it.
  assert.deepEqual(result.segments.map(segment => [Math.round(segment.start), Math.round(segment.end)]), [[0, 60], [120, 180]]);
  assert.match(result.note!, /Free speech allowance reached/);
  assert.deepEqual(searchSpeech(result.segments, 'price dollars').map(segment => segment.start), [0]);
  assert.deepEqual(searchSpeech(result.segments, 'elephant'), []);
  assert.equal(isSilent(new Float32Array(100)), true);
  const header = new TextDecoder().decode(wavBytes(new Float32Array(4)).slice(0, 4));
  assert.equal(header, 'RIFF');
  assert.match(speechAnswer({ id: 'V1', speech: result } as VideoEntry, 'price'), /\[0:00\.0-0:59\.9\] The price/);
});
