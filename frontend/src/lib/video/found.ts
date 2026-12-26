/** Finds faces, people or everyday things all through a video with a model on the device, so they can be covered without being pointed at. */
import { askLocal, type Area, type LocalTasks } from '@/lib/local/ai';
import { drawing, throwIfStopped } from './decoder';

export interface Found { time: number; areas: Area[] }
type Body = LocalTasks['pose']['output'][number];
/** The face of a body, from its nose, eyes and ears; `shape` is the picture's width over its height. */
export function faceOf(body: Body, shape: number): Area | undefined {
  const at = (names: string[]) => names.flatMap(name => body.joints.find(joint => joint.name === name && joint.sure > 0.3) ?? []), face = at(['nose', 'left eye', 'right eye', 'left ear', 'right ear']);
  // Turned away or unclear: the top of the body is covered, since a face there may still be known.
  if (!face.length) { const [x, y, w, h] = body.region, tall = Math.min(h, w * shape) * 0.45; return [x + w * 0.2, y, w * 0.6, tall]; }
  const wide = (points: Array<{ x: number; y: number }>) => points.length === 2 ? Math.hypot(points[0]!.x - points[1]!.x, (points[0]!.y - points[1]!.y) / shape) : 0;
  // Seen from the side the ears or eyes lie close together, so the shoulders and the body are asked as well.
  const size = Math.max(wide(at(['left ear', 'right ear'])) * 1.35, wide(at(['left eye', 'right eye'])) * 2.9, wide(at(['left shoulder', 'right shoulder'])) * 0.55, body.region[3] / shape * 0.09, 0.012);
  const x = face.reduce((sum, joint) => sum + joint.x, 0) / face.length, y = face.reduce((sum, joint) => sum + joint.y, 0) / face.length, tall = size * shape * 1.4;
  return [x - size / 2, y - tall * 0.52, size, tall];
}
/** What words such as "faces" or "cars" ask for, as one of the kinds the models know. */
export function kindOf(what: string, known: readonly string[]): string | undefined {
  if (/^(?:faces?|heads?)$/.test(what)) return 'face';
  if (/^(?:people|persons?|humans?|bodies|body)$/.test(what)) return 'person';
  return known.find(name => name === what || `${name}s` === what || `${name}es` === what || name.replace(/y$/, 'ies') === what || name.replace(/f$|fe$/, 'ves') === what);
}
const across = (a: Area, b: Area) => { const w = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]), h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]); return w > 0 && h > 0 ? w * h / Math.min(a[2] * a[3], b[2] * b[3]) : 0; };

const KINDS = 'person bicycle car motorcycle airplane bus train truck boat,traffic light,fire hydrant,stop sign,parking meter,bench bird cat dog horse sheep cow elephant bear zebra giraffe backpack umbrella handbag tie suitcase frisbee skis snowboard,sports ball,kite,baseball bat,baseball glove,skateboard surfboard,tennis racket,bottle,wine glass,cup fork knife spoon bowl banana apple sandwich orange broccoli carrot,hot dog,pizza donut cake chair couch,potted plant,bed,dining table,toilet tv laptop mouse remote keyboard,cell phone,microwave oven toaster sink refrigerator book clock vase scissors,teddy bear,hair drier,toothbrush'
  .split(',').flatMap(group => /^(?:traffic|fire|stop|parking|sports|baseball|tennis|wine|hot|potted|dining|cell|teddy|hair) /.test(group) ? [group] : group.split(' '));
/** Some versions of the model use older names. */
const OLD: Record<string, string> = { motorbike: 'motorcycle', aeroplane: 'airplane', sofa: 'couch', pottedplant: 'potted plant', diningtable: 'dining table', tvmonitor: 'tv', phone: 'cell phone', bike: 'bicycle', plane: 'airplane' };
const same = (name: string) => OLD[name] ?? name;
export const coverable = (what: string) => kindOf(what, [...KINDS, ...Object.keys(OLD)]);

export async function find(kind: string, pictures: AsyncIterable<{ time: number; canvas: HTMLCanvasElement }>, signal?: AbortSignal, onProgress?: (text: string, part?: number) => void): Promise<Found[]> {
  const out: Found[] = [];
  for await (const { time, canvas } of pictures) {
    throwIfStopped(signal);
    const wanted = same(kind), image = drawing(canvas, true).getImageData(0, 0, canvas.width, canvas.height), shape = canvas.width / canvas.height;
    let areas = (await askLocal('objects', { image, sure: 0.3 }, { signal, onProgress })).filter(one => same(one.name) === (kind === 'face' ? 'person' : wanted)).map(one => one.region);
    if (kind === 'face') { const bodies = areas; areas = []; for (let i = 0; i < bodies.length; i += 12) areas.push(...(await askLocal('pose', { image, boxes: bodies.slice(i, i + 12) }, { signal, onProgress })).flatMap(body => { const face = faceOf(body, shape); return face ? [face] : []; })); }
    out.push({ time, areas });
  }
  return out;
}
/** What to cover at a moment. A thing seen shortly before or after stays covered, moved along between the two, so one missed look uncovers nobody. */
export function areasAt(found: readonly Found[], time: number, stay = 0.8): Area[] {
  const next = found.findIndex(one => one.time > time), before = next < 0 ? found : found.slice(0, next), after = next < 0 ? [] : found.slice(next), out: Area[] = [];
  const late = [...before].reverse().filter(one => time - one.time <= stay), soon = after.filter(one => one.time - time <= stay), used = new Set<Area>();
  const first = late[0], then = soon[0];
  for (const area of first?.areas ?? []) {
    const mate = then?.areas.filter(one => !used.has(one)).sort((a, b) => across(b, area) - across(a, area))[0];
    if (!then || !mate || !across(mate, area)) { out.push(area); continue; }
    used.add(mate);
    const part = (time - first!.time) / (then.time - first!.time), mixed = area.map((value, i) => value + (mate[i]! - value) * part) as Area;
    out.push(mixed);
  }
  for (const look of [...late.slice(1), ...soon]) for (const area of look.areas) if (!used.has(area) && !out.some(one => across(one, area) > 0.3)) out.push(area);
  return out;
}
