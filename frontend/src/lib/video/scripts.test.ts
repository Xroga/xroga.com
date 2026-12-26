import assert from 'node:assert/strict';
import test from 'node:test';
import { assColour, assMoment, drawn, parseAss } from './ass';
import { findMarkers, markerDots, measured, MARKER_KINDS, markerKind, through, viewOf, type Spot } from './markers';

/** A picture of markers lying on a plane, seen from the side; the plane is measured in units. */
function photo(width: number, height: number, view: number[], markers: Array<{ kind: string; id: number; x: number; y: number; side: number; quarter?: number }>, noise = 0) {
  const grey = new Uint8Array(width * height), [a, b, c, d, e, f, g, h, i] = view as [number, number, number, number, number, number, number, number, number];
  const back = [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d];
  let seed = 5; const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const dots = markers.map(one => ({ ...one, ...markerDots(one.kind, one.id) }));
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    let sum = 0;
    for (const [dx, dy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]] as const) {
      const [u, v] = through(back, x + dx, y + dy); let light = 200 + 30 * Math.sin(u * 3);
      for (const one of dots) { let p = (u - one.x) / one.side, q = (v - one.y) / one.side; if (p >= 0 && q >= 0 && p < 1 && q < 1) { for (let k = 0; k < (one.quarter ?? 0); k += 1) [p, q] = [q, 1 - p]; light = one.dots[Math.floor(q * one.height) * one.width + Math.floor(p * one.width)] ? 35 : 205; } }
      sum += light;
    }
    grey[y * width + x] = Math.max(0, Math.min(255, sum / 4 + (random() - 0.5) * noise));
  }
  return grey;
}

test('markers of every family are read at an angle, turned and in noise, with their own corners', () => {
  const view = viewOf([[80, 60], [720, 20], [760, 560], [30, 500]] as Spot[]), kinds = MARKER_KINDS.map((kind, i) => ({ kind, id: [7, 942, 311, 998, 1000, 586, 34][i]!, x: 0.06 + (i % 4) * 0.24, y: 0.1 + Math.floor(i / 4) * 0.45, side: 0.16, quarter: i % 4 }));
  const found = findMarkers(photo(800, 600, view, kinds, 40), 800, 600);
  for (const one of kinds) {
    const read = found.find(other => other.kind === one.kind && other.id === one.id);
    assert.ok(read, `${one.kind} ${one.id} was not read`);
    // The marker's own top left, after its turn.
    const q = one.quarter, [cx, cy] = ([[0, 0], [1, 0], [1, 1], [0, 1]] as const)[q]!, [x, y] = through(view, one.x + cx * one.side, one.y + cy * one.side);
    assert.ok(Math.hypot(read.corners[0][0] - x, read.corners[0][1] - y) < 1.5, `${one.kind}: corner ${read.corners[0]} instead of ${x},${y}`);
  }
  assert.equal(found.length, kinds.length);
});

test('a marker of known size measures what lies beside it, and nothing is found where there is none', () => {
  const view = viewOf([[100, 80], [700, 30], [780, 570], [20, 520]] as Spot[]), grey = photo(800, 600, view, [{ kind: 'ArUco4x4', id: 3, x: 0.1, y: 0.1, side: 0.2 }], 20), found = findMarkers(grey, 800, 600);
  // One plane unit is 25 cm, so the marker is 5 cm and the line from 0.4 to 0.9 is 12.5 cm.
  const [line] = measured(found, 5, [[through(view, 0.4, 0.8), through(view, 0.9, 0.8)]]);
  assert.ok(Math.abs(line!.length - 12.5) < 0.25, String(line!.length));
  assert.deepEqual(findMarkers(photo(640, 480, view, [], 60), 640, 480), []);
  assert.deepEqual([markerKind('aruco 4x4'), markerKind('April-Tag'), markerKind('QR')], ['ArUco4x4', 'AprilTag36h11', undefined]);
  assert.throws(() => markerDots('AprilTag25h9', 35), /0 to 34/);
});

const SCRIPT = `[Script Info]
PlayResX: 1280
PlayResY: 720

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Georgia,40,&H00FFFFFF,&H000000FF,&H00202020,&H80000000,-1,0,0,0,100,100,0,0,1,3,1,2,30,30,25,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:01.00,0:00:03.00,Default,,0,0,0,,{\\an5\\move(100,200,300,400)\\fad(500,0)\\t(0,1000,\\fs80\\1c&H0000FF&)}Hello, {\\k50}wor{\\kf50}ld{\\i1\\r}!
Dialogue: 1,0:00:02.00,0:00:04.00,Default,,0,0,0,,{\\p1\\pos(10,20)\\clip(0,0,50,60)}m 0 0 l 100 0 100 50 b 100 80 0 80 0 50{\\p0}
`;
test('an ASS line moves, fades, grows, changes colour and is sung as it says', () => {
  const script = parseAss(SCRIPT), line = script.lines[0]!, { runs, place } = assMoment(script, line, 0.25), half = assMoment(script, line, 0.5);
  assert.deepEqual([script.width, script.styles.get('Default')!.bold, script.styles.get('Default')!.edge], [1280, true, '#202020ff']);
  assert.deepEqual([place.align, place.at, place.shown], [5, [125, 225], 0.5]);
  assert.deepEqual([half.runs[0]!.size, half.runs[0]!.fill], [60, '#ff8080ff']);
  assert.deepEqual(runs.map(run => [run.text, run.sung?.way, run.sung?.from, run.sung?.to]), [['Hello, ', undefined, undefined, undefined], ['wor', 'k', 0, 0.5], ['ld', 'kf', 0.5, 1], ['!', 'kf', 0.5, 1]]);
  assert.equal(half.runs[3]!.size, 40);
  const drawing = assMoment(script, script.lines[1]!, 0);
  assert.equal(drawn(drawing.runs[0]!.text), 'M0 0L100 0L100 50C100 80 0 80 0 50Z');
  assert.deepEqual(drawing.place.clip!.box, [0, 0, 50, 60]);
  assert.deepEqual([assColour('&H80FF0000'), assColour('&H0000FF&', '#ffffff40')], ['#0000ff7f', '#ff000040']);
});
