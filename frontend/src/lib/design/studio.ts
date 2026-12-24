/**
 * A small photo studio: products described by simple forms are lit and photographed by following light through glass,
 * liquid and metal on the graphics chip. Written for Xroga; it has no model and nothing to download.
 */
import { canvasOf, drawing } from '@/lib/video/decoder';
import type { Scene, SceneObject } from './design';
import { closeGl, finished, openGl, program, rgb } from './gl';

type Vec = [number, number, number];
/** Forms the light meets. Size is half the extent; a field is a drawn outline, turned round (5) or given depth (6). */
interface Form { kind: 1 | 2 | 3 | 4 | 5 | 6; at: Vec; size: Vec; round: number; turn: number; tilt: number; material: SceneObject['material'] | 'liquid'; color: string; field?: number; wall: number; liquid?: { color: string; level: number }; drops: number; decal?: number; decalSize?: [number, number] }
const FIELD = 384, REACH = 1.3, MOST = 14;

/** Distance to an outline of [radius, height] points, both in shares of half the height. */
function lathe(corners: Array<[number, number]>): Float32Array {
  // Corners are cut twice, so shoulders and necks run smoothly like blown glass.
  let points = corners;
  if (corners.length > 2) for (let i = 0; i < 2; i += 1) points = points.flatMap((point, k): Array<[number, number]> => { const next = points[k + 1]; if (!next) return [point]; const mix = (t: number): [number, number] => [point[0] + (next[0] - point[0]) * t, point[1] + (next[1] - point[1]) * t]; return k === 0 ? [point, mix(0.75)] : k === points.length - 2 ? [mix(0.25)] : [mix(0.25), mix(0.75)]; });
  const out = new Float32Array(FIELD * FIELD), line: Array<[number, number]> = [[0, points[0]![1]], ...points, [0, points.at(-1)![1]]];
  for (let j = 0; j < FIELD; j += 1) for (let i = 0; i < FIELD; i += 1) {
    const px = (i + 0.5) / FIELD * REACH, py = (j + 0.5) / FIELD * 2 * REACH - REACH; let best = 99, inside = false;
    for (let k = 0; k < line.length - 1; k += 1) {
      const [ax, ay] = line[k]!, [bx, by] = line[k + 1]!, dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
      // The middle axis is not a surface.
      if (ax > 0 || bx > 0) best = Math.min(best, Math.hypot(px - ax - t * dx, py - ay - t * dy));
      if (ay > py !== by > py && px < (bx - ax) * (py - ay) / (by - ay) + ax) inside = !inside;
    }
    out[j * FIELD + i] = inside ? -best : best;
  }
  return out;
}
/** Exact distances of a drawn shape, one direction after the other. */
function distances(inside: (i: number) => boolean, n: number): Float32Array {
  const run = (want: boolean) => {
    const grid = new Float64Array(n * n), f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    for (let i = 0; i < n * n; i += 1) grid[i] = inside(i) === want ? 0 : 1e12;
    const pass = (start: number, step: number) => {
      for (let q = 0; q < n; q += 1) f[q] = grid[start + q * step]!;
      let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
      for (let q = 1; q < n; q += 1) { let s: number; do { const p = v[k]!; s = (f[q]! + q * q - f[p]! - p * p) / (2 * q - 2 * p); } while (s <= z[k]! && --k > -1); k += 1; v[k] = q; z[k] = s; z[k + 1] = Infinity; }
      k = 0;
      for (let q = 0; q < n; q += 1) { while (z[k + 1]! < q) k += 1; grid[start + q * step] = (q - v[k]!) ** 2 + f[v[k]!]!; }
    };
    for (let i = 0; i < n; i += 1) pass(i, n);
    for (let i = 0; i < n; i += 1) pass(i * n, 1);
    return grid;
  };
  const to = run(true), from = run(false);
  return Float32Array.from(to, (value, i) => Math.sqrt(value) - Math.sqrt(from[i]!));
}
function letters(text: string): { field: Float32Array; ratio: number } {
  const canvas = canvasOf(FIELD, FIELD), context = drawing(canvas, true), span = FIELD / REACH;
  let size = 200; const font = () => { context.font = `800 ${size}px system-ui, "Segoe UI", "Noto Sans", sans-serif`; };
  font(); size *= span / Math.max(context.measureText(text).width, size * 1.1); font();
  context.textAlign = 'center'; context.textBaseline = 'middle'; context.fillStyle = '#fff'; context.fillText(text, FIELD / 2, FIELD / 2);
  const { data } = context.getImageData(0, 0, FIELD, FIELD), field = distances(i => data[i * 4 + 3]! > 127, FIELD), flipped = new Float32Array(field.length);
  for (let y = 0; y < FIELD; y += 1) for (let x = 0; x < FIELD; x += 1) flipped[(FIELD - 1 - y) * FIELD + x] = field[y * FIELD + x]! * 2 * REACH / FIELD;
  return { field: flipped, ratio: size * 0.75 / span };
}
const BOTTLES: Record<string, { points: Array<[number, number]>; cap: [number, number, number]; band: [number, number]; r: number }> = {
  bottle: { points: [[0.24, -1], [0.29, -0.96], [0.3, -0.9], [0.3, 0.3], [0.28, 0.45], [0.2, 0.6], [0.115, 0.68], [0.11, 0.86]], cap: [0.125, 0.84, 1], band: [-0.1, 0.32], r: 0.3 },
  wine: { points: [[0.2, -1], [0.255, -0.97], [0.26, -0.9], [0.26, 0.16], [0.24, 0.3], [0.16, 0.42], [0.1, 0.52], [0.09, 0.62], [0.088, 0.94]], cap: [0.098, 0.7, 1], band: [-0.36, 0.3], r: 0.26 },
  jar: { points: [[0.5, -1], [0.62, -0.95], [0.64, -0.85], [0.64, 0.42], [0.6, 0.55], [0.54, 0.6], [0.54, 0.78]], cap: [0.6, 0.62, 1], band: [-0.2, 0.36], r: 0.64 },
  tube: { points: [[0.3, -0.62], [0.32, -0.58], [0.33, 0.6], [0.3, 0.9], [0.24, 1]], cap: [0.24, -1, -0.6], band: [0.1, 0.36], r: 0.33 },
  can: { points: [[0.42, -1], [0.5, -0.92], [0.52, -0.86], [0.52, 0.82], [0.47, 0.94], [0.47, 1], [0.44, 1], [0.43, 0.95]], cap: [0, 0, 0], band: [-0.02, 0.8], r: 0.52 },
  mug: { points: [[0.5, -1], [0.56, -0.95], [0.6, -0.8], [0.62, 1], [0.55, 1], [0.53, -0.72], [0.48, -0.86]], cap: [0, 0, 0], band: [-0.05, 0.5], r: 0.61 },
};

function decal(label: NonNullable<SceneObject['label']>, ratio: number): HTMLCanvasElement {
  const canvas = canvasOf(1024, 1024), context = drawing(canvas), wide = 1024, tall = 1024;
  if (label.back) { context.fillStyle = label.back; context.fillRect(0, 0, wide, tall); }
  // Drawn so that it has its right proportions once it lies on the object.
  context.translate(wide / 2, tall / 2); context.scale(1, ratio);
  const room = tall / ratio; context.fillStyle = label.color; context.textAlign = 'center'; context.textBaseline = 'middle';
  let size = Math.min(room * (label.sub ? 0.42 : 0.6), 400); const font = (n: number, weight: number) => { context.font = `${weight} ${n}px Georgia, "Times New Roman", serif`; };
  font(size, 600); size = Math.min(size, size * wide * 0.84 / context.measureText(label.text).width); font(size, 600);
  context.fillText(label.text, 0, label.sub ? -size * 0.35 : 0);
  if (label.sub) { let small = size * 0.4; font(small, 400); small = Math.min(small, small * wide * 0.84 / context.measureText(label.sub).width); font(small, 400); context.fillText(label.sub, 0, size * 0.55); }
  return canvas;
}

/** The objects of a scene as forms, their outlines and their labels. Exported for its tests. */
export function formsOf(scene: Scene): { forms: Form[]; fields: Float32Array[]; decals: Array<{ label: NonNullable<SceneObject['label']>; ratio: number }>; top: number; wide: number } {
  const forms: Form[] = [], fields: Float32Array[] = [], decals: Array<{ label: NonNullable<SceneObject['label']>; ratio: number }> = [];
  let top = 0.2, wide = 0.2;
  for (const one of scene.objects) {
    const s = one.size, [sx, sy, sz] = one.stretch, [x, y, z] = one.at, glassy = one.material === 'glass' || one.material === 'frosted', base = { turn: one.turn * Math.PI / 180, tilt: one.tilt * Math.PI / 180, material: one.material, color: one.color, drops: one.drops, wall: 0 };
    const put = (form: Pick<Form, 'kind' | 'size'> & Partial<Form>, lift = 0) => {
      // Parts of a tilted object turn with it, about its foot.
      const c = Math.cos(base.tilt), n = Math.sin(base.tilt), at: Vec = [x - n * lift * Math.cos(base.turn), y + c * lift, z + n * lift * Math.sin(base.turn)];
      forms.push({ ...base, round: 0.01, at, ...form });
      top = Math.max(top, at[1] + form.size[1] * Math.abs(c) + form.size[0] * Math.abs(n)); wide = Math.max(wide, Math.abs(at[0]) + Math.max(form.size[0], form.size[1] * Math.abs(n)));
    };
    const stick = (halfWidth: number, halfHeight: number) => { if (!one.label) return {}; decals.push({ label: one.label, ratio: halfWidth / halfHeight }); return { decal: decals.length - 1 }; };
    const capOf = (form: Pick<Form, 'kind' | 'size'>, lift: number) => put({ ...form, material: one.cap?.material ?? 'gold', color: one.cap?.color ?? '#ffffff', drops: 0, round: 0.012 * s }, lift);
    const inside = glassy && one.liquid ? { liquid: one.liquid } : {};
    if (one.shape === 'perfume') {
      const size: Vec = [0.42 * s * sx, 0.5 * s * sy, 0.2 * s * sz];
      put({ kind: 1, size, round: 0.05 * s, ...(glassy ? { wall: 0.055 * s } : {}), ...inside, ...stick(size[0] * 0.72, size[1] * 0.42), decalSize: [size[0] * 0.72, size[1] * 0.42] }, size[1]);
      capOf({ kind: 3, size: [0.1 * s, 0.045 * s, 0.1 * s] }, size[1] * 2 + 0.045 * s);
      capOf({ kind: 1, size: [0.17 * s * sx, 0.15 * s, 0.15 * s * sz] }, size[1] * 2 + 0.09 * s + 0.15 * s);
    } else if (BOTTLES[one.shape]) {
      const { points, cap, band, r } = BOTTLES[one.shape]!, half = s * sy * (one.shape === 'mug' ? 0.42 : one.shape === 'jar' ? 0.5 : one.shape === 'can' ? 0.62 : 0.8), fat = sx / sy;
      fields.push(lathe(points.map(([px, py]) => [px * fat, py])));
      const arc = Math.min(1.15, r * fat > 0 ? 1.1 : 1);
      put({ kind: 5, ...(one.shape === 'mug' ? {} : { turn: base.turn + scene.camera.turn * Math.PI / 180 * 0.85 }), size: [r * fat * half, half, r * fat * half], field: fields.length - 1, ...(glassy ? { wall: 0.045 * half } : {}), ...inside, ...stick(arc * r * fat, band[1]), decalSize: [arc, band[1]] }, half);
      if (one.label) forms.at(-1)!.decalSize = [arc, band[1] * half], forms.at(-1)!.round = band[0] * half;
      if (cap[0]) capOf({ kind: 3, size: [cap[0] * fat * half, (cap[2] - cap[1]) / 2 * half, cap[0] * fat * half] }, half + (cap[1] + cap[2]) / 2 * half);
      if (one.shape === 'mug') put({ kind: 4, size: [0.3 * half, 0.42 * half, 0.085 * half], at: [x + Math.cos(base.turn) * 0.66 * half, y + half, z - Math.sin(base.turn) * 0.66 * half] }, half);
    } else if (one.shape === 'phone') {
      put({ kind: 1, size: [0.36 * s * sx, 0.75 * s * sy, 0.04 * s * sz], round: 0.035 * s, ...stick(0.33, 0.72), decalSize: [0.33 * s * sx, 0.71 * s * sy] }, 0.75 * s * sy);
    } else if (one.shape === 'box' || one.shape === 'pedestal') {
      const size: Vec = one.shape === 'box' ? [0.5 * s * sx, 0.5 * s * sy, 0.5 * s * sz] : [0.8 * s * sx, 0.16 * s * sy, 0.8 * s * sz];
      put(one.shape === 'pedestal' && one.stretch[0] === one.stretch[2] ? { kind: 3, size, round: 0.02 * s } : { kind: 1, size, round: 0.03 * s, ...stick(size[0] * 0.8, size[1] * 0.6), decalSize: [size[0] * 0.8, size[1] * 0.6] }, size[1]);
    } else if (one.shape === 'sphere') put({ kind: 2, size: [0.5 * s * sx, 0.5 * s * sy, 0.5 * s * sz] }, 0.5 * s * sy);
    else if (one.shape === 'cylinder') put({ kind: 3, size: [0.35 * s * sx, 0.5 * s * sy, 0.35 * s * sx], round: 0.03 * s }, 0.5 * s * sy);
    else if (one.shape === 'capsule') put({ kind: 3, size: [0.2 * s * sx, 0.5 * s * sy, 0.2 * s * sx], round: 0.199 * s * Math.min(sx, sy) }, 0.5 * s * sy);
    else if (one.shape === 'ring') put({ kind: 4, size: [0.42 * s, 0.42 * s, 0.075 * s * sz] }, 0.495 * s);
    else if (one.shape === 'lathe') {
      const points = one.profile!, low = Math.min(...points.map(point => point[1])), high = Math.max(...points.map(point => point[1])), half = Math.max(0.05, (high - low) / 2), widest = Math.max(...points.map(point => point[0])) / half, squeeze = Math.min(1, 1.2 / Math.max(widest, 1)), outer = half / squeeze;
      fields.push(lathe(points.map(([px, py]) => [px * sx / outer, (py - low - half) / outer])));
      put({ kind: 5, size: [widest * half * s * sx, outer * s * sy, widest * half * s * sx], field: fields.length - 1, ...(glassy ? { wall: 0.05 * half * s } : {}), ...inside }, half * s * sy);
    } else if (one.shape === 'text') {
      const { field, ratio } = letters(one.text!); fields.push(field);
      const half = 0.25 * s * Math.max(2, one.text!.length * 0.75);
      put({ kind: 6, size: [half * sx, half * sx, 0.1 * s * sz], round: 0.012 * s, field: fields.length - 1 }, half * sx * Math.min(1, ratio));
      top = Math.max(0.2, y + half * 2 * ratio);
    }
  }
  return { forms: forms.slice(0, MOST), fields: fields.slice(0, 8), decals: decals.slice(0, 4), top, wide };
}

const SHADER = `#version 300 es
precision highp float;precision highp int;precision highp sampler2DArray;precision highp sampler2D;
layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;layout(location=2) out vec4 o2;
const int N=${MOST};uniform int uN,uFrame,uShots,uFloor,uOpen;uniform vec2 uSize,uShift;uniform vec3 uEye,uX,uY,uZ,uBackA,uBackB,uMid;uniform float uLens,uFar,uShow;
uniform vec4 uA[N],uB[N],uC[N],uM[N],uL[N],uD[N];uniform vec3 uCol[N];uniform mat3 uT[N];
uniform vec4 uLd[5],uLs[5];uniform vec3 uLc[5];uniform float uAmb;
uniform sampler2DArray uField,uDecal;uniform sampler2D u0,u1,u2;
// Loops start at a number the compiler cannot know, so it does not write every form out many times over.
#define ZERO min(uFrame,0)
uint S;float R(){S=S*747796405u+2891336453u;uint w=((S>>((S>>28u)+4u))^S)*277803737u;return float((w>>22u)^w)/4294967296.;}
float H(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float Ns(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(H(i),H(i+vec3(1,0,0)),f.x),mix(H(i+vec3(0,1,0)),H(i+vec3(1,1,0)),f.x),f.y),mix(mix(H(i+vec3(0,0,1)),H(i+vec3(1,0,1)),f.x),mix(H(i+vec3(0,1,1)),H(i+vec3(1,1,1)),f.x),f.y),f.z);}
float Fb(vec3 p){float s=0.,a=.5;for(int i=ZERO;i<5;i++){s+=a*Ns(p);p=p*2.03+7.1;a*=.5;}return s;}
float dist(int i,vec3 w){vec3 q=uT[i]*(w-uA[i].xyz),s=uB[i].xyz;float r=uB[i].w;int k=int(uA[i].w);
 if(k==1){vec3 d=abs(q)-s+r;return length(max(d,0.))+min(max(d.x,max(d.y,d.z)),0.)-r;}
 if(k==2){float a=length(q/s),b=length(q/(s*s));return b<1e-4?-min(s.x,min(s.y,s.z)):a*(a-1.)/b;}
 if(k==3){vec2 d=vec2(length(q.xz)-s.x,abs(q.y)-s.y)+r;return min(max(d.x,d.y),0.)+length(max(d,0.))-r;}
 if(k==4){return length(vec2(length(q.xy)-s.x,q.z))-s.z;}
 if(k==5){vec2 c=vec2(length(q.xz),q.y)/s.y,l=clamp(c,vec2(0.,-1.29),vec2(1.29,1.29));return (textureLod(uField,vec3(l.x/1.3,(l.y+1.3)/2.6,uC[i].x),0.).r+length(c-l))*s.y;}
 vec2 c=q.xy/s.x,l=clamp(c,-1.29,1.29);float f=(textureLod(uField,vec3((l+1.3)/2.6,uC[i].x),0.).r+length(c-l))*s.x;vec2 d=vec2(f,abs(q.z)-s.z)+r;return min(max(d.x,d.y),0.)+length(max(d,0.))-r;}
bool clear(int i){return uM[i].x>5.5;}
// What fills a place: -1 air, 100+i glass of i, 200+i its liquid, i something solid.
int medium(vec3 p){int m=-1;for(int i=ZERO;i<uN;i++){float d=dist(i,p);if(d<0.){if(!clear(i))return i;float wall=uC[i].y;if(wall>0.&&d<-wall){if(uL[i].w>-50.&&p.y<uL[i].w)return 200+i;m=-1;}else m=100+i;}}return m;}
vec3 grad(int i,vec3 p){float e=uB[i].x*(uA[i].w>5.5?.007:.0025)+.0008;vec3 n=vec3(0);for(int j=ZERO;j<4;j++){vec3 k=2.*vec3(float(((j+3)>>1)&1),float((j>>1)&1),float(j&1))-1.;n+=k*dist(i,p+k*e);}return normalize(n+1e-9);}
vec3 back(vec3 d){float t=clamp(d.y*1.6+.12,0.,1.);vec3 c=mix(uBackA,uBackB,smoothstep(0.,1.,t));float g=max(0.,dot(d,normalize(uMid-uEye)));return c*(.72+.42*pow(g,14.))/uShow;}
// What a photographer puts behind glass: a soft bright field that only shows through it.
vec3 field(vec3 d){float g=max(0.,dot(d,normalize(uMid-uEye)));return (back(d)+(mix(uBackB,vec3(1),.45)*.75+.04)*pow(g,5.)/uShow);}
vec3 sky(vec3 d){vec3 c=mix(uBackA,uBackB,smoothstep(-.4,.9,d.y))*uAmb;for(int i=0;i<5;i++){vec3 a=uLd[i].xyz;float k=dot(d,a);if(k<=0.||uLs[i].x<=0.)continue;vec3 u=normalize(cross(abs(a.y)>.98?vec3(1,0,0):vec3(0,1,0),a)),v=cross(a,u),p=d/k;vec2 q=abs(vec2(dot(p,u),dot(p,v)))/uLs[i].xy;float s=uLs[i].z;c+=uLc[i]*smoothstep(1.+s,1.-s,q.x)*smoothstep(1.+s,1.-s,q.y);}return c;}
// The nearest surface along a ray, if any: how far, whose, and whether it is the top of a liquid.
bool meet(vec3 o,vec3 d,float most,out float t,out int id,out int part){vec3 c=o-uMid;float b=dot(c,d),q=b*b-dot(c,c)+uFar*uFar;if(q<0.)return false;q=sqrt(q);float end=min(most,-b+q);t=max(.0015,-b-q);if(t>end)return false;float before=1e9,m;
 for(int s=ZERO;s<130;s++){vec3 p=o+d*t;m=1e9;for(int i=ZERO;i<uN;i++){float e=dist(i,p),a=abs(e);if(a<m){m=a;id=i;part=0;}if(clear(i)&&uC[i].y>0.){float w=e+uC[i].y;a=abs(w);if(a<m){m=a;id=i;part=1;}if(uL[i].w>-50.){a=max(w,abs(p.y-uL[i].w));if(a<m){m=a;id=i;part=2;}}}}
  float near=.0006+t*.00012;if(m<near&&m<before)return true;before=m;t+=max(m*.93,near*.9);if(t>end)return false;}
 return m<.012;}
vec3 cosine(vec3 n){float a=6.2831853*R(),z=2.*R()-1.,r=sqrt(max(0.,1.-z*z));return normalize(n+vec3(r*cos(a),r*sin(a),z)*.999);}
vec3 rough(vec3 n,float r){if(r<.003)return n;float a=r*r,u=R(),f=6.2831853*R(),c=sqrt((1.-u)/(1.+(a*a-1.)*u)),s=sqrt(max(0.,1.-c*c));vec3 t=normalize(cross(abs(n.y)>.9?vec3(1,0,0):vec3(0,1,0),n)),b=cross(n,t);return normalize(t*s*cos(f)+b*s*sin(f)+n*c);}
float fres(float c,float a,float b){float s=a/b*sqrt(max(0.,1.-c*c));if(s>=1.)return 1.;float t=sqrt(1.-s*s),x=(a*c-b*t)/(a*c+b*t),y=(a*t-b*c)/(a*t+b*c);return .5*(x*x+y*y);}
// Beads of water: small round lenses scattered over a surface.
vec3 beads(vec3 p,vec3 n,float much,out float on){on=0.;for(int k=ZERO;k<2;k++){float f=k==0?11.:26.;vec3 q=p*f,i=floor(q);for(int c27=ZERO;c27<27;c27++){vec3 j=i+vec3(c27%3-1,(c27/3)%3-1,c27/9-1);float h=H(j+float(k)*41.);if(h>much*.7)continue;vec3 c=j+vec3(H(j+3.),H(j+5.),H(j+9.));vec3 d=q-c;d-=n*dot(d,n);d.y*=.8;float r=.09+.2*pow(H(j+13.),2.),l=length(d)/r;if(l<1.){on=1.;return normalize(n+d/r*1.5*l);}}}return n;}
vec3 trace(vec3 o,vec3 d,out vec3 gn,out float gd,out vec3 ga,out float cover){vec3 c=vec3(0),k=vec3(1);gn=vec3(0);gd=uFar*6.;ga=vec3(1);cover=1.;bool seen=false,direct=true,thru=false;int in0=-1;float room=0.;
 for(int b=ZERO;b<11;b++){float t,tf=1e9;int id,part;bool floorHit=false;if(uFloor>0&&d.y<-1e-4){tf=-o.y/d.y;if(tf<.002)tf=1e9;}
  bool hit=meet(o,d,min(tf,1e6),t,id,part);if(!hit&&tf<1e8){t=tf;floorHit=true;}
  if(in0>=100&&(hit||floorHit)){vec3 a=in0>=200?uL[in0-200].xyz:uCol[in0-100];float f=in0>=200?2.6:.55;k*=exp(log(clamp(a,.004,1.))*min(t,uFar)*f/max(uMid.y,.2));}
  if(!hit&&!floorHit){c+=k*(thru?field(d)+sky(d)*.35:direct?back(d):sky(d));if(b==0){cover=0.;ga=vec3(1);}break;}
  vec3 p=o+d*t,n;
  if(floorHit){float far=length(p.xz-uMid.xz)/uFar,fade=smoothstep(2.2,6.5,far);if(b==0&&uOpen==1){cover=0.;break;}
   if(thru&&direct){c+=k*field(d);break;}
   if(R()<fade){c+=k*(thru?field(d):direct?back(vec3(d.x,abs(d.y)*.1,d.z)):sky(d));if(!seen){gn=vec3(0,1,0);gd=t;}break;}
   n=vec3(0,1,0);float gl=uFloor==1?0.:fres(abs(d.y),1.,uFloor==3?1.6:1.45)*(uFloor==3?1.6:1.)+(uFloor==3?.12:.04);if(uFloor==3){vec3 w=vec3(p.x*5.,0.,p.z*5.);float e=.02,h0=Fb(w);n=normalize(vec3((h0-Fb(w+vec3(e,0,0)))*.35,1.,(h0-Fb(w+vec3(0,0,e)))*.35));}
   if(!seen){gn=n;gd=t;ga=uBackA;seen=true;}
   if(R()<gl){d=reflect(d,rough(n,uFloor==3?.08:.16));if(d.y<=0.)d.y=abs(d.y)+.001;}else{k*=uBackA*.92;d=cosine(vec3(0,1,0));}
   direct=false;o=p+vec3(0,.002,0);continue;}
  n=part==2?vec3(0,1,0):grad(id,p);vec3 side=dot(d,n)<0.?n:-n;int ways[2];for(int j=ZERO;j<2;j++)ways[j]=medium(p+d*(j==0?-.004:.004));int a=ways[0];
  int kind=int(uM[id].x);float ro=uM[id].y;vec3 col=uCol[id];
  // A label lies on the front of the outer surface.
  if(part==0&&uD[id].x>=0.&&a==-1){vec3 q=uT[id]*(p-uA[id].xyz);vec2 uv;bool on=false;if(int(uA[id].w)==5){uv=vec2(atan(q.x,q.z)/uD[id].y,(q.y-uD[id].w)/uD[id].z);on=true;}else{uv=q.xy/uD[id].yz;on=q.z>uB[id].z*.9;}
   if(on&&abs(uv.x)<1.&&abs(uv.y)<1.){vec4 l=textureLod(uDecal,vec3(uv.x*.5+.5,.5-uv.y*.5,uD[id].x),0.);if(R()<l.a){kind=0;col=pow(l.rgb/max(l.a,.001),vec3(2.2));ro=.35;}}}
  float bead=0.;vec3 m=n;if(part==0&&uM[id].w>0.&&a==-1){m=beads(p,n,uM[id].w,bead);if(dot(m,side)<=0.)m=n;}
  if(kind<6){vec3 f=dot(m,d)<0.?m:-m;
   if(kind==3)col*=.72+.6*Fb(vec3(p.x*3.,p.y*14.,p.z*3.));if(kind==4){float v=pow(1.-abs(2.*Fb(p*2.6+Fb(p*3.)*2.)-1.),8.);col=mix(col,col*.38,v);}
   if(!seen){gn=f;gd=t;ga=kind==1||kind==2?vec3(1):max(col,.03);seen=true;}
   direct=false;
   if(kind==1){vec3 h=rough(f,bead>0.?.02:ro);float x=1.-max(0.,dot(-d,h));k*=col+(1.-col)*x*x*x*x*x;d=reflect(d,h);if(dot(d,f)<=0.)d=reflect(d,f);}
   else{float g=fres(abs(dot(d,f)),1.,1.48);if(bead>0.)g=max(g,.1);if(R()<g*(kind==5?.25:1.)){d=reflect(d,rough(f,bead>0.?.02:ro));if(dot(d,f)<=0.)d=reflect(d,f);}else{k*=col;d=cosine(f);}}
   o=p+f*.002;in0=-1;
  }else{if(!seen){gn=m;gd=t;seen=true;}
   int from=ways[0],to=ways[1];float na=from<0?1.:from>=200?1.34:1.5,nb=to<0?1.:to>=200?1.34:1.5;
   if(to>=0&&to<100){o=p+d*.0025;in0=from;continue;}
   vec3 f=dot(m,d)<0.?m:-m;f=rough(f,part==2?0.:ro);if(dot(f,d)>=0.)f=dot(n,d)<0.?n:-n;
   if(from==to){o=p+d*.003;in0=to;continue;}
   float g=fres(min(1.,abs(dot(d,f))),na,nb);vec3 r=refract(d,f,na/nb);
   if(R()<g||dot(r,r)<.5){d=reflect(d,f);direct=false;in0=from;o=p+f*.0025;}else{d=normalize(r);thru=direct;in0=to;o=p+d*.0025;}
  }
  if(b>3){float q=clamp(max(k.x,max(k.y,k.z)),.05,1.);if(R()>q)break;k/=q;}
 }
 return min(c,vec3(9.));}
void main(){ivec2 at=ivec2(gl_FragCoord.xy);S=uint(at.x)*1973u+uint(at.y)*9277u+uint(uFrame)*26699u+1u;R();
 vec4 a=vec4(0),b=vec4(0),e=vec4(0);
 for(int i=0;i<uShots;i++){vec2 q=(gl_FragCoord.xy+vec2(R(),R())-.5-.5*uSize)/uSize.y*2.+uShift;vec3 d=normalize(uZ*uLens+uX*q.x+uY*q.y),n,al;float t,v;vec3 c=trace(uEye,d,n,t,al,v);float l=dot(c,vec3(.3,.6,.1));a+=vec4(c,v);b+=vec4(n,t);e+=vec4(al,l*l);}
 if(uFrame>0){a+=texelFetch(u0,at,0);b+=texelFetch(u1,at,0);e+=texelFetch(u2,at,0);}o0=a;o1=b;o2=e;}`;

const CLEAN = `#version 300 es
precision highp float;precision highp sampler2D;out vec4 o;uniform sampler2D uIn,u1,u2,u0;uniform float uCount,uFar;uniform int uStep,uLast;
vec3 al(ivec2 p){return max(texelFetch(u2,p,0).rgb/uCount,.02);}
void main(){ivec2 p=ivec2(gl_FragCoord.xy),m=textureSize(u1,0)-1;vec4 g=texelFetch(u1,p,0)/uCount;vec4 mid=texelFetch(uIn,p,0);vec3 a0=al(p);float lm=dot(mid.rgb,vec3(.3,.6,.1)),v=max(0.,mid.a);vec3 s=vec3(0);float w=0.,vs=0.;
 float ks[3]=float[](.375,.25,.0625);
 for(int y=-2;y<3;y++)for(int x=-2;x<3;x++){ivec2 q=clamp(p+ivec2(x,y)*uStep,ivec2(0),m);vec4 h=texelFetch(u1,q,0)/uCount,c=texelFetch(uIn,q,0);float l=dot(c.rgb,vec3(.3,.6,.1));vec3 da=al(q)-a0;
  float k=ks[abs(x)]*ks[abs(y)]*exp(-abs(l-lm)/(2.2*sqrt(v)+.004))*pow(max(0.,dot(h.xyz,g.xyz)/max(1e-4,length(h.xyz)*length(g.xyz))),48.)*exp(-abs(h.w-g.w)/(uFar*.02*float(uStep)+.001))*exp(-dot(da,da)*60.);
  if(length(g.xyz)<.05)k=length(h.xyz)<.05?ks[abs(x)]*ks[abs(y)]:0.;if(x==0&&y==0)k=max(k,.14);s+=c.rgb*k;vs+=c.a*k*k;w+=k;}
 o=vec4(s/w,vs/(w*w));}`;
const START = `#version 300 es
precision highp float;precision highp sampler2D;out vec4 o;uniform sampler2D u0,u2;uniform float uCount;
void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec3 c=texelFetch(u0,p,0).rgb/uCount;vec4 e=texelFetch(u2,p,0)/uCount;float l=dot(c,vec3(.3,.6,.1));o=vec4(c/max(e.rgb,.02),max(0.,e.a-l*l)/uCount/max(.0004,pow(dot(max(e.rgb,.02),vec3(.3,.6,.1)),2.)));}`;
const FINISH = `#version 300 es
precision highp float;precision highp sampler2D;out vec4 o;uniform sampler2D uIn,u0,u2;uniform float uCount,uShow;uniform int uOpen;
void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec3 c=texelFetch(uIn,p,0).rgb*max(texelFetch(u2,p,0).rgb/uCount,.02)*uShow*.92;float a=uOpen==1?clamp(texelFetch(u0,p,0).a/uCount,0.,1.):1.;
 if(uOpen==1&&a>0.)c/=a;c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);c=pow(clamp(c,0.,1.),vec3(1./2.2));c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;o=vec4(c,a);}`;

const METALS: Record<string, Vec> = { gold: [1, 0.74, 0.32], silver: [0.96, 0.95, 0.93], copper: [0.95, 0.62, 0.5], steel: [0.62, 0.63, 0.65] };
const KIND: Record<string, [number, number]> = { gold: [1, 0.16], silver: [1, 0.1], copper: [1, 0.18], steel: [1, 0.26], plastic: [0, 0.16], ceramic: [0, 0.05], matte: [5, 0.6], rubber: [5, 0.75], wood: [3, 0.35], marble: [4, 0.08], glass: [6, 0], frosted: [6, 0.32], liquid: [6, 0] };
/** Direction (turn, height in degrees), half width, half height, softness and colour of each lamp. */
const LAMPS: Record<Scene['light'], { around: number; lamps: Array<[number, number, number, number, number, Vec]> }> = {
  softbox: { around: 0.55, lamps: [[-62, 28, 0.55, 1.05, 0.12, [7, 7, 7.2]], [68, 22, 0.22, 1.1, 0.12, [6, 5.9, 5.8]], [0, 86, 1, 0.7, 0.3, [3.4, 3.4, 3.4]], [172, 34, 0.7, 0.3, 0.2, [4, 4, 4.2]]] },
  dramatic: { around: 0.1, lamps: [[-112, 24, 0.24, 1.2, 0.1, [13, 12.4, 12]], [112, 24, 0.2, 1.2, 0.1, [12, 12.2, 13]], [180, 62, 0.6, 0.25, 0.3, [6, 6, 6]], [-38, 40, 0.16, 0.5, 0.2, [3.4, 3.3, 3.2]], [14, 12, 0.9, 0.9, 0.8, [0.5, 0.48, 0.45]]] },
  golden: { around: 0.28, lamps: [[-118, 20, 0.35, 1, 0.2, [16, 9.4, 4]], [66, 30, 0.3, 1, 0.2, [5.4, 4.2, 3.2]], [0, 84, 0.8, 0.5, 0.4, [2.4, 2, 1.6]], [160, 26, 0.3, 0.5, 0.2, [9, 5.4, 2.4]]] },
  cool: { around: 0.4, lamps: [[-64, 30, 0.5, 1.1, 0.12, [4.6, 6.2, 8.4]], [74, 22, 0.24, 1.1, 0.12, [4, 5.6, 8]], [0, 84, 0.9, 0.6, 0.3, [2.4, 3, 3.8]], [176, 34, 0.6, 0.3, 0.2, [3.4, 4.6, 7]]] },
  neon: { around: 0.12, lamps: [[-84, 18, 0.3, 1.1, 0.1, [13, 1.4, 8.6]], [84, 18, 0.3, 1.1, 0.1, [1.2, 6.2, 14]], [0, 84, 0.7, 0.4, 0.4, [1.6, 1, 2.4]], [180, 40, 0.8, 0.2, 0.2, [6, 2, 9]]] },
  window: { around: 0.6, lamps: [[-70, 34, 0.3, 0.42, 0.03, [12, 11.6, 10.8]], [-42, 34, 0.24, 0.42, 0.03, [12, 11.6, 10.8]], [80, 20, 0.9, 1, 0.6, [1.4, 1.5, 1.7]], [0, 86, 1, 1, 0.6, [1.5, 1.6, 1.8]]] },
};
const linear = (colour: string): Vec => rgb(colour).map(value => Math.max(0.0001, value ** 2.2)) as Vec;
const unit = ([x, y, z]: Vec): Vec => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; }, cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export async function photograph(scene: Scene, width: number, height: number, { signal, onProgress }: { signal?: AbortSignal; onProgress?: (part: number) => void } = {}): Promise<{ canvas: HTMLCanvasElement; notes: string[] }> {
  const { forms, fields, decals, top, wide } = formsOf(scene), size = Math.min(1, 2400 / Math.max(width, height)), { gl, canvas } = openGl(Math.max(16, Math.round(width * size)), Math.max(16, Math.round(height * size)));
  let W = canvas.width, H = canvas.height;
  try {
    const deep = gl.getExtension('EXT_color_buffer_float'), half = deep ?? gl.getExtension('EXT_color_buffer_half_float');
    if (!half) throw new Error('This graphics chip cannot hold the light values a 3D picture needs.');
    gl.getExtension('OES_texture_float_linear');
    const [shoot, start, clean, finish] = await Promise.all([program(gl, SHADER), program(gl, START), program(gl, CLEAN), program(gl, FINISH)]);
    const sheet = (unitAt: number, target: number, near = false) => { const one = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unitAt); gl.bindTexture(target, one); for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, near ? gl.NEAREST : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, near ? gl.NEAREST : gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(target, key, value); return one; };
    sheet(6, gl.TEXTURE_2D_ARRAY); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.R16F, FIELD, FIELD, Math.max(1, fields.length), 0, gl.RED, gl.FLOAT, null);
    fields.forEach((field, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, FIELD, FIELD, 1, gl.RED, gl.FLOAT, field));
    sheet(7, gl.TEXTURE_2D_ARRAY); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 1024, 1024, Math.max(1, decals.length), 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    decals.forEach(({ label, ratio }, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, 1024, 1024, 1, gl.RGBA, gl.UNSIGNED_BYTE, decal(label, ratio)));
    const layer = (w: number, h: number) => { const one = sheet(5, gl.TEXTURE_2D, true); gl.texImage2D(gl.TEXTURE_2D, 0, deep ? gl.RGBA32F : gl.RGBA16F, w, h, 0, gl.RGBA, deep ? gl.FLOAT : gl.HALF_FLOAT, null); return one; };
    const room = (count: number, w = W, h = H) => { const textures = Array.from({ length: count }, () => layer(w, h)), frame = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, frame); textures.forEach((one, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, one, 0)); gl.drawBuffers(textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('This graphics chip cannot hold the light values a 3D picture needs.'); return { textures, frame }; };
    const bind = (textures: Array<WebGLTexture | null>) => textures.forEach((one, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, one); });

    shoot.use();
    const middle: Vec = [0, top / 2, 0], far = Math.hypot(wide, top / 2) * 1.12 + 0.25, turn = scene.camera.turn * Math.PI / 180, lift = scene.camera.height * Math.PI / 180, lens = 3.4, ratio = W / H, away = Math.max(top / 2 * 1.3, wide * 1.25 / ratio) * lens / scene.camera.zoom + wide * 0.4;
    const eye: Vec = [middle[0] + Math.sin(turn) * Math.cos(lift) * away, Math.max(0.06, middle[1] + Math.sin(lift) * away), middle[2] + Math.cos(turn) * Math.cos(lift) * away], ahead = unit([middle[0] - eye[0], middle[1] - eye[1], middle[2] - eye[2]]), right = unit(cross(ahead, [0, 1, 0])), up = cross(right, ahead);
    for (const [name, value] of [['uEye', eye], ['uX', right], ['uY', up], ['uZ', ahead], ['uMid', middle], ['uBackA', linear(scene.backdrop[0])], ['uBackB', linear(scene.backdrop[1])]] as const) gl.uniform3fv(shoot.at(name), value);
    gl.uniform1i(shoot.at('uN'), forms.length); gl.uniform2f(shoot.at('uSize'), W, H); gl.uniform2f(shoot.at('uShift'), (1 - 2 * scene.camera.place[0]) * ratio, 2 * scene.camera.place[1] - 1); gl.uniform1f(shoot.at('uLens'), lens); gl.uniform1f(shoot.at('uFar'), far); gl.uniform1i(shoot.at('uFloor'), { none: 0, matte: 1, glossy: 2, wet: 3 }[scene.floor]); gl.uniform1i(shoot.at('uOpen'), scene.transparent ? 1 : 0);
    for (const [name, place] of [['u0', 0], ['u1', 1], ['u2', 2], ['uField', 6], ['uDecal', 7]] as const) gl.uniform1i(shoot.at(name), place);
    forms.forEach((form, i) => {
      const c = Math.cos(form.turn), s = Math.sin(form.turn), tc = Math.cos(form.tilt), ts = Math.sin(form.tilt), [kind, rough] = KIND[form.material]!, onBottle = form.kind === 5 && form.decal !== undefined, tint = METALS[form.material] ? METALS[form.material]!.map((value, k) => value * (form.color === '#ffffff' ? 1 : linear(form.color)[k]!)) : linear(form.color);
      gl.uniform4f(shoot.at(`uA[${i}]`), ...form.at, form.kind); gl.uniform4f(shoot.at(`uB[${i}]`), ...form.size, form.round); gl.uniform4f(shoot.at(`uC[${i}]`), form.field ?? 0, form.wall, 0, 0);
      gl.uniform4f(shoot.at(`uM[${i}]`), kind, rough, 0, form.drops); gl.uniform3fv(shoot.at(`uCol[${i}]`), tint);
      gl.uniform4f(shoot.at(`uL[${i}]`), ...(form.liquid ? linear(form.liquid.color) : [1, 1, 1] as Vec), form.liquid ? form.at[1] - form.size[1] + form.wall + (form.size[1] * 2 - form.wall * 2) * form.liquid.level : -99);
      gl.uniform4f(shoot.at(`uD[${i}]`), form.decal ?? -1, form.decalSize?.[0] ?? 1, form.decalSize?.[1] ?? 1, onBottle ? form.round : 0);
      // World to object: undo the turn about the upright, then the tilt.
      gl.uniformMatrix3fv(shoot.at(`uT[${i}]`), true, [tc * c, ts, -tc * s, -ts * c, tc, ts * s, s, 0, c]);
    });
    const { around, lamps } = LAMPS[scene.light];
    gl.uniform1f(shoot.at('uAmb'), around);
    lamps.forEach(([yaw, high, halfWidth, halfHeight, soft, tint], i) => { const a = yaw * Math.PI / 180 + turn, b = high * Math.PI / 180; gl.uniform4f(shoot.at(`uLd[${i}]`), Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b), 0); gl.uniform4f(shoot.at(`uLs[${i}]`), halfWidth, halfHeight, soft, 0); gl.uniform3fv(shoot.at(`uLc[${i}]`), tint); });

    // As a light meter would: a white card standing in this light comes out just below white.
    const meter = lamps.reduce((sum, [yaw, high, hw, hh, , tint]) => { const spread = 4 * hw * hh / (1 + hw * hw / 3 + hh * hh / 3) ** 1.5, b = high * Math.PI / 180, toUp = Math.sin(b), toFront = Math.max(0, Math.cos(yaw * Math.PI / 180) * Math.cos(b)); return sum + (tint[0] + tint[1] + tint[2]) / 3 * spread * (toUp + toFront) / 2 / Math.PI; }, around * 0.6), show = Math.max(0.2, Math.min(1.5, 0.85 / meter));
    gl.uniform1f(shoot.at('uShow'), show);
    // A picture the size of a stamp tells how fast this chip is with this scene. A slow one works smaller, and detail is added after.
    const stamp = Math.sqrt(128 * 128 / (W * H)), sw = Math.max(8, Math.round(W * stamp)), sh = Math.max(8, Math.round(H * stamp)), trial = room(3, sw, sh);
    bind([null, null, null]); gl.uniform1i(shoot.at('uFrame'), 0); gl.uniform1i(shoot.at('uShots'), 1); gl.uniform2f(shoot.at('uSize'), sw, sh); gl.viewport(0, 0, sw, sh);
    gl.drawArrays(gl.TRIANGLES, 0, 3); await finished(gl);
    const tried = performance.now(); gl.uniform1i(shoot.at('uShots'), 4); gl.drawArrays(gl.TRIANGLES, 0, 3); await finished(gl);
    let speed = sw * sh * 4 / Math.max(0.001, (performance.now() - tried) / 1000);
    const least = 64, enough = Math.max(0.4, Math.min(1, Math.sqrt(speed * 40 / (W * H * least))));
    trial.textures.forEach(one => gl.deleteTexture(one)); gl.deleteFramebuffer(trial.frame);
    if (enough < 0.95) { W = canvas.width = Math.round(W * enough); H = canvas.height = Math.round(H * enough); }
    gl.uniform2f(shoot.at('uSize'), W, H);
    let here = room(3), there = room(3);
    gl.viewport(0, 0, W, H); gl.enable(gl.SCISSOR_TEST);
    let shots = 0, frame = 0, tile = speed * 0.12 > 512 * 512 ? 512 : speed * 0.12 < 160 * 160 ? 128 : 256; const began = performance.now(), wanted = 192;
    while (shots < wanted) {
      const each = Math.max(1, Math.min(8, wanted - shots, Math.floor(speed * 0.12 / (tile * tile)))), from = performance.now();
      bind(here.textures); gl.bindFramebuffer(gl.FRAMEBUFFER, there.frame); gl.uniform1i(shoot.at('uFrame'), frame); gl.uniform1i(shoot.at('uShots'), each);
      for (let y = 0; y < H; y += tile) for (let x = 0; x < W; x += tile) {
        signal?.throwIfAborted();
        gl.scissor(x, y, tile, tile); gl.drawArrays(gl.TRIANGLES, 0, 3); await finished(gl);
        onProgress?.(Math.min(0.97, (shots + each * (y * W + x * tile) / (W * H)) / wanted));
      }
      [here, there] = [there, here]; shots += each; frame += 1; speed = W * H * each / ((performance.now() - from) / 1000);
      tile = speed * 0.12 > 512 * 512 ? 512 : speed * 0.12 < 160 * 160 ? 128 : 256;
      // Enough shots for the cleaning step; a slow chip stops there instead of keeping the person waiting for little.
      if (shots >= least && performance.now() - began > 20_000) break;
    }
    gl.disable(gl.SCISSOR_TEST);
    const rooms = [room(1), room(1)], [light, , extra] = here.textures;
    const pass = (one: Awaited<ReturnType<typeof program>>, input: WebGLTexture | null, output: WebGLFramebuffer | null, set?: () => void) => { one.use(); bind([light!, here.textures[1]!, extra!, input]); gl.bindFramebuffer(gl.FRAMEBUFFER, output); for (const [name, place] of [['u0', 0], ['u1', 1], ['u2', 2], ['uIn', 3]] as const) gl.uniform1i(one.at(name), place); gl.uniform1f(one.at('uCount'), shots); set?.(); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    pass(start, null, rooms[0]!.frame);
    let now = 0;
    for (const step of [1, 2, 4, 8]) { pass(clean, rooms[now]!.textures[0]!, rooms[1 - now]!.frame, () => { gl.uniform1i(clean.at('uStep'), step); gl.uniform1f(clean.at('uFar'), far); }); now = 1 - now; await finished(gl); }
    pass(finish, rooms[now]!.textures[0]!, null, () => { gl.uniform1i(finish.at('uOpen'), scene.transparent ? 1 : 0); gl.uniform1f(finish.at('uShow'), show); });
    await finished(gl);
    const out = canvasOf(W, H); drawing(out).drawImage(canvas, 0, 0);
    onProgress?.(1);
    return { canvas: out, notes: [] };
  } finally { closeGl(gl); }
}
