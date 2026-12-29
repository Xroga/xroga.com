/**
 * Shows a model on the graphics chip: studio light, a soft shadow, its materials and its movement. Written for Xroga; it
 * draws only when asked, so a model at rest costs nothing.
 */
import type { ShownModel, ShownPart } from './seen';
import { lengthOf, placeOf } from './shapeFiles';

export interface Camera { /** Degrees round the model. */ turn: number; /** Degrees above the ground. */ height: number; /** 1 shows all of it. */ zoom: number; /** What it looks at, in shares of the model's size from its middle. */ aim: [number, number, number] }
export interface Scene { time?: number; /** 0 together, 1 parts well apart. */ apart?: number; hidden?: ReadonlySet<string>; marked?: string; background?: string; /** Only this piece of a larger picture, in its points; after the first piece the shadow is ready. */ piece?: { left: number; top: number; width: number; height: number; again?: boolean } }
export interface ModelView { size(width: number, height: number): void; /** Whether the graphics chip was taken away. */ lost(): boolean; /** The points just drawn, the lowest row first. */ read(into: Uint8Array): void; draw(camera: Camera, scene?: Scene): void; /** The part at a place of the picture, 0 to 1 from the top left. */ partAt(x: number, y: number, camera: Camera, scene?: Scene): string | undefined; /** Gives the graphics memory back; with `keep` the same canvas can show a model again. */ free(keep?: boolean): void }
export const FRONT: Camera = { turn: -32, height: 22, zoom: 1, aim: [0, 0, 0] };

type M4 = Float32Array;
const mult = (a: ArrayLike<number>, b: ArrayLike<number>): M4 => Float32Array.from({ length: 16 }, (_, i) => { const c = i >> 2, r = i & 3; return a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]! + a[12 + r]! * b[c * 4 + 3]!; });
const unit = (v: number[]) => { const l = Math.hypot(v[0]!, v[1]!, v[2]!) || 1; return v.map((x) => x / l); };
const crossed = (a: number[], b: number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
function lookFrom(eye: number[], at: number[], up = [0, 0, 1]): M4 {
  const z = unit(eye.map((v, k) => v - at[k]!)), x = unit(crossed(up, z)), y = crossed(z, x), dot = (a: number[]) => -(a[0]! * eye[0]! + a[1]! * eye[1]! + a[2]! * eye[2]!);
  return Float32Array.of(x[0]!, y[0]!, z[0]!, 0, x[1]!, y[1]!, z[1]!, 0, x[2]!, y[2]!, z[2]!, 0, dot(x), dot(y), dot(z), 1);
}
const KEY = unit([-0.45, -0.62, 1.05]);

const VERTEX = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec4 c; layout(location=3) in vec2 u;
uniform mat4 cam, sun, own; out vec3 wp, wn; out vec4 vc; out vec2 vu; out vec4 sp;
void main(){ vec4 w = own * vec4(p, 1.); wp = w.xyz; wn = mat3(own) * n; vc = c; vu = u; sp = sun * w; gl_Position = cam * w; }`;
// Light from drawn soft boxes instead of a picture: nothing to download, and a mirror still shows a studio.
const FRAGMENT = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 wp, wn; in vec4 vc; in vec2 vu; in vec4 sp; out vec4 o;
uniform vec3 eye, key, base; uniform float metal, rough, cover, glow, mark, texel, radius; uniform int kind; uniform vec3 ground; uniform sampler2DShadow shade; uniform sampler2D skin; uniform bool skinned, tinted;
float shadow(float slack){ vec3 q = sp.xyz / sp.w * .5 + .5; if (q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1. || q.z > 1.) return 1.; float s = 0., a = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.283; for (int i = 0; i < 16; i++) { float r = sqrt((float(i) + .5) / 16.) * texel * 5.5, t = a + float(i) * 2.39996; s += texture(shade, vec3(q.xy + r * vec2(cos(t), sin(t)), q.z - slack)); } return s / 16.; }
float soft(vec3 d, vec3 at, vec2 half2, float r){ vec3 z = normalize(at), x = normalize(cross(vec3(0,0,1), z)), y = cross(z, x); float f = dot(d, z); if (f <= 0.) return 0.; vec2 q = vec2(dot(d, x), dot(d, y)) / f, e = vec2(.03 + r * .9); vec2 v = smoothstep(half2 + e, half2 - e, abs(q)); return v.x * v.y * mix(1., .55, r); }
vec3 studio(vec3 d, float r){ float h = d.z; vec3 c = mix(vec3(.20,.21,.23), vec3(.62,.66,.72), smoothstep(-.35 - r, .55 + r, h)); c += vec3(3.4,3.3,3.1) * soft(d, vec3(-.55,-.6,.75), vec2(.5,.34), r); c += vec3(1.5,1.7,2.) * soft(d, vec3(.95,-.1,.35), vec2(.16,.8), r); c += vec3(1.7) * soft(d, vec3(.1,1.,.45), vec2(.9,.12), r); return c; }
vec3 film(vec3 c){ c *= .6; c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
void main(){
  if (kind == 1) { float far = length(wp.xy - ground.xy) / radius, s = 1. - shadow(.0015), under = 1. - smoothstep(0., 1.1, far); o = vec4(0., 0., 0., s * .30 * (1. - smoothstep(1.4, 2.6, far)) + under * .05); o.rgb *= o.a; return; }
  vec3 v = normalize(eye - wp), n = normalize(wn); if (dot(n, v) < 0. && cover < 1.) n = -n;
  vec4 paint = vec4(base, 1.); if (tinted) paint.rgb *= pow(vc.rgb, vec3(2.2)); if (skinned) { vec4 t = texture(skin, vu); paint.rgb *= pow(t.rgb, vec3(2.2)); if (t.a < .35) discard; }
  float nl = max(dot(n, key), 0.), nv = max(dot(n, v), .001), s = shadow(.0012 + .004 * (1. - nl));
  vec3 f0 = mix(vec3(.04), paint.rgb, metal), F = f0 + (max(vec3(1. - rough), f0) - f0) * pow(1. - nv, 5.);
  vec3 sky = mix(vec3(.30,.30,.32), vec3(.74,.77,.82), n.z * .5 + .5) + vec3(.16,.18,.21) * max(dot(n, normalize(vec3(.95,-.1,.35))), 0.) + .12 * max(dot(n, normalize(vec3(.1,1.,.45))), 0.);
  float low = smoothstep(0., radius * .22, wp.z - ground.z) * .35 + .65;
  vec3 c = paint.rgb * (1. - metal) * (1. - F) * (sky * low + vec3(1.55,1.5,1.42) * nl * s) + studio(reflect(-v, n), rough) * F * mix(1., s * .5 + .5, .5) * low * mix(mix(.75, .35, rough), 1., max(metal, 1. - cover));
  vec3 h = normalize(key + v); float a = max(rough * rough, .02), d = max(dot(n, h), 0.); d = a * a / (3.1416 * pow(d * d * (a * a - 1.) + 1., 2.)); c += min(d, 40.) * F * nl * s * .22;
  if (glow > 0.) c = paint.rgb * 2.2; c += mark * vec3(.03,.12,.32) * (1. + 1.5 * pow(1. - nv, 2.));
  float alpha = cover < 1. ? clamp(cover + dot(F, vec3(.5)) * 1.2 + .25 * pow(1. - nv, 3.), 0., 1.) : 1.;
  c = film(c); o = vec4(c * alpha, alpha);
}`;

/** Opens the model on a canvas. Gives nothing where the device has no graphics for it. */
export function openView(canvas: HTMLCanvasElement | OffscreenCanvas, model: ShownModel, onReady?: () => void): ModelView | undefined {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' }) as WebGL2RenderingContext | null;
  if (!gl) return undefined;
  const shader = (kind: number, text: string) => { const s = gl.createShader(kind)!; gl.shaderSource(s, text); gl.compileShader(s); return s; };
  const program = gl.createProgram()!; gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX)); gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT)); gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return undefined;
  const depthOnly = gl.createProgram()!; gl.attachShader(depthOnly, shader(gl.VERTEX_SHADER, VERTEX)); gl.attachShader(depthOnly, shader(gl.FRAGMENT_SHADER, '#version 300 es\nprecision mediump float; void main(){}')); gl.linkProgram(depthOnly);
  const spots = new Map<string, WebGLUniformLocation | null>(), at = (name: string, p = program) => { const key = `${p === program ? '' : 'd'}${name}`; if (!spots.has(key)) spots.set(key, gl.getUniformLocation(p, name)); return spots.get(key)!; };
  let freed = false; const held: WebGLBuffer[] = [];
  const buffer = (kind: number, data: ArrayBufferView) => { const b = gl.createBuffer()!; held.push(b); gl.bindBuffer(kind, b); gl.bufferData(kind, data as unknown as ArrayBuffer, gl.STATIC_DRAW); };
  const drawn = model.parts.map((part: ShownPart) => {
    const list = gl.createVertexArray(); gl.bindVertexArray(list);
    buffer(gl.ARRAY_BUFFER, part.positions); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    buffer(gl.ARRAY_BUFFER, part.normals); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    if (part.colors) { buffer(gl.ARRAY_BUFFER, part.colors); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 0, 0); }
    if (part.uv) { buffer(gl.ARRAY_BUFFER, part.uv); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 0, 0); }
    buffer(gl.ELEMENT_ARRAY_BUFFER, part.index); gl.bindVertexArray(null);
    const one = { part, list, base: [1, 3, 5].map((i) => (parseInt(part.color.slice(i, i + 2), 16) / 255) ** 2.2) as [number, number, number], skin: undefined as WebGLTexture | undefined };
    if (part.picture && part.uv) void createImageBitmap(new Blob([part.picture.bytes as BlobPart], { type: part.picture.mime }), { resizeQuality: 'high' }).then((image) => {
      if (freed) return; one.skin = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, one.skin); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); image.close(); onReady?.();
    }).catch(() => undefined);
    return one;
  });
  const SHADE = 2048, shadeMap = gl.createTexture(), shadeFrame = gl.createFramebuffer();
  // A canvas shown before still points at the second picture place, which the shadow must not take.
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shadeMap); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADE, SHADE);
  for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]] as const) gl.texParameteri(gl.TEXTURE_2D, name, value);
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadeFrame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadeMap, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const floor = gl.createVertexArray(); gl.bindVertexArray(floor); buffer(gl.ARRAY_BUFFER, Float32Array.of(-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);

  // What moves away from the model still has to be in the picture and in the shadow.
  const long = lengthOf(model), reachOf = (): [number[], number] => {
    const lo = [-model.size[0] / 2, -model.size[1] / 2, 0], hi = [model.size[0] / 2, model.size[1] / 2, model.size[2]];
    if (long) for (const part of model.parts) if (model.moves.some((move) => move.parts.includes(part.id))) for (let s = 0; s <= 12; s += 1) { const m = placeOf(model, part.id, (long * s) / 12.01); for (let c = 0; c < 8; c += 1) { const q = [c & 1 ? part.hi[0] : part.lo[0], c & 2 ? part.hi[1] : part.lo[1], c & 4 ? part.hi[2] : part.lo[2]]; for (let k = 0; k < 3; k += 1) { const v = m[k * 3]! * q[0]! + m[k * 3 + 1]! * q[1]! + m[k * 3 + 2]! * q[2]! + m[9 + k]!; lo[k] = Math.min(lo[k]!, v); hi[k] = Math.max(hi[k]!, v); } } }
    return [lo.map((v, k) => (v + hi[k]!) / 2), Math.hypot(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!) / 2 || 1];
  };
  const [middle, whole] = reachOf(), ground = Math.min(0, middle[2]! - whole);
  const placeFor = (part: ShownPart, { time = 0, apart = 0 }: Scene): M4 => {
    const m = model.moves.length ? placeOf(model, part.id, time) : [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], out = [0, 1, 2].map((k) => ((part.lo[k]! + part.hi[k]!) / 2 - [0, 0, model.size[2] / 2][k]!) * apart * 1.1);
    return Float32Array.of(m[0]!, m[3]!, m[6]!, 0, m[1]!, m[4]!, m[7]!, 0, m[2]!, m[5]!, m[8]!, 0, m[9]! + out[0]!, m[10]! + out[1]!, m[11]! + out[2]!, 1);
  };
  const eyeOf = (camera: Camera, apart: number, piece?: Scene['piece']) => {
    const t = (camera.turn * Math.PI) / 180, h = (Math.min(89.5, Math.max(-20, camera.height)) * Math.PI) / 180, aspect = (piece ? piece.width / piece.height : canvas.width / canvas.height) || 1, radius = whole * (1 + apart * 1.1), way = [Math.sin(t) * Math.cos(h), -Math.cos(t) * Math.cos(h), Math.sin(h)], slope = Math.tan((30 * Math.PI) / 360), dist = (radius * 0.98) / Math.sin(Math.atan(slope * Math.min(1, aspect))) / Math.max(0.05, camera.zoom), aim = middle.map((v, k) => v + camera.aim[k]! * whole * 2);
    const eye = aim.map((v, k) => v + way[k]! * dist), near = Math.max(dist * 0.01, dist - radius * 4), far = dist + radius * 8;
    // A piece is the same view, enlarged until the piece fills the canvas.
    const wide = piece ? canvas.width / piece.width : 1, tall = piece ? canvas.height / piece.height : 1, cut = piece ? Float32Array.of(1 / wide, 0, 0, 0, 0, 1 / tall, 0, 0, 0, 0, 1, 0, -((2 * piece.left) / piece.width + wide - 1) / wide, -(1 - (2 * piece.top) / piece.height - tall) / tall, 0, 1) : undefined;
    const cam = mult(Float32Array.of(1 / (slope * aspect), 0, 0, 0, 0, 1 / slope, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0), lookFrom(eye, aim));
    return { eye, dist, cam: cut ? mult(cut, cam) : cam };
  };
  const draw = (camera: Camera, scene: Scene = {}) => {
    if (freed || gl.isContextLost()) return;
    const apart = scene.apart ?? 0, radius = whole * (1 + apart * 1.1), { eye, cam } = eyeOf(camera, apart, scene.piece), seen = drawn.filter(({ part }) => !scene.hidden?.has(part.id)).map((one) => ({ ...one, own: placeFor(one.part, scene) }));
    const far = radius * 1.15, sun = mult(Float32Array.of(1 / far, 0, 0, 0, 0, 1 / far, 0, 0, 0, 0, -1 / (radius * 3), 0, 0, 0, -1, 1), lookFrom(middle.map((v, k) => v + KEY[k]! * radius * 3), middle, [0, 1, 0]));
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    if (!scene.piece?.again) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadeFrame); gl.viewport(0, 0, SHADE, SHADE); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(depthOnly); gl.uniformMatrix4fv(at('cam', depthOnly), false, sun); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    for (const one of seen) if (one.part.cover > 0.5) { gl.uniformMatrix4fv(at('own', depthOnly), false, one.own); gl.bindVertexArray(one.list); gl.drawElements(gl.TRIANGLES, one.part.index.length, gl.UNSIGNED_INT, 0); }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
    const back = scene.background ? [1, 3, 5].map((i) => parseInt(scene.background!.slice(i, i + 2), 16) / 255) : undefined; gl.clearColor(back?.[0] ?? 0, back?.[1] ?? 0, back?.[2] ?? 0, back ? 1 : 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(program); gl.uniformMatrix4fv(at('cam'), false, cam); gl.uniformMatrix4fv(at('sun'), false, sun); gl.uniform3fv(at('eye'), eye); gl.uniform3fv(at('key'), KEY); gl.uniform1f(at('texel'), 1 / SHADE); gl.uniform1f(at('radius'), radius); gl.uniform3f(at('ground'), middle[0]!, middle[1]!, ground); gl.uniform1i(at('shade'), 0); gl.uniform1i(at('skin'), 1);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shadeMap); gl.activeTexture(gl.TEXTURE1); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const show = (one: typeof seen[number]) => { const { part } = one; gl.uniformMatrix4fv(at('own'), false, one.own); gl.uniform3fv(at('base'), part.colors ? [1, 1, 1] : one.base); gl.uniform1f(at('metal'), part.metal); gl.uniform1f(at('rough'), part.rough); gl.uniform1f(at('cover'), part.cover); gl.uniform1f(at('glow'), part.glow); gl.uniform1f(at('mark'), scene.marked === part.id ? 1 : 0); gl.uniform1i(at('kind'), 0); gl.uniform1i(at('tinted'), part.colors ? 1 : 0); gl.uniform1i(at('skinned'), one.skin ? 1 : 0); if (one.skin) gl.bindTexture(gl.TEXTURE_2D, one.skin); gl.bindVertexArray(one.list); gl.drawElements(gl.TRIANGLES, part.index.length, gl.UNSIGNED_INT, 0); };
    for (const one of seen) if (one.part.cover >= 1) show(one);
    // The shadow lies on the ground, seen only from above.
    if (camera.height > 0 && !apart) { gl.depthMask(false); gl.uniform1i(at('kind'), 1); gl.uniformMatrix4fv(at('own'), false, Float32Array.of(radius * 3, 0, 0, 0, 0, radius * 3, 0, 0, 0, 0, 1, 0, middle[0]!, middle[1]!, ground - whole * 0.001, 1)); gl.bindVertexArray(floor); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.depthMask(true); }
    // See-through parts last, their far side before the near one.
    const clear = seen.filter((one) => one.part.cover < 1).sort((a, b) => { const d = (o: typeof a) => Math.hypot(...eye.map((v, k) => v - (o.part.lo[k]! + o.part.hi[k]!) / 2)); return d(b) - d(a); });
    if (clear.length) { gl.depthMask(false); gl.enable(gl.CULL_FACE); for (const one of clear) { gl.cullFace(gl.FRONT); show(one); gl.cullFace(gl.BACK); show(one); } gl.disable(gl.CULL_FACE); gl.depthMask(true); }
    gl.bindVertexArray(null);
  };
  return {
    size(width, height) { const w = Math.max(2, Math.round(width)), h = Math.max(2, Math.round(height)); if (canvas.width !== w) canvas.width = w; if (canvas.height !== h) canvas.height = h; },
    draw,
    lost: () => gl.isContextLost(),
    read(into) { gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, into); },
    partAt(x, y, camera, scene = {}) {
      const { eye, cam } = eyeOf(camera, scene.apart ?? 0), [a, b, c, d] = [0, 1, 2, 3].map((r) => [cam[r]!, cam[4 + r]!, cam[8 + r]!, cam[12 + r]!]), u = 2 * x - 1, v = 1 - 2 * y;
      // Along the line of sight both screen measures stay the same, so it lies in two planes.
      const p = [0, 1, 2].map((k) => a![k]! - u * d![k]!), q = [0, 1, 2].map((k) => b![k]! - v * d![k]!), way = unit(crossed(p, q)), sign = d![0]! * way[0]! + d![1]! * way[1]! + d![2]! * way[2]! < 0 ? -1 : 1, dir = way.map((n) => n * sign); void c;
      let best = Infinity, name: string | undefined;
      for (const { part } of drawn) {
        if (scene.hidden?.has(part.id)) continue;
        const m = placeFor(part, scene), away = eye.map((e, k) => e - m[12 + k]!), turn = (s: number[]) => [0, 1, 2].map((k) => m[k * 4]! * s[0]! + m[k * 4 + 1]! * s[1]! + m[k * 4 + 2]! * s[2]!), o = turn(away), r = turn(dir);
        let t0 = 0, t1 = best; for (let k = 0; k < 3; k += 1) { const s = (part.lo[k]! - o[k]!) / r[k]!, e = (part.hi[k]! - o[k]!) / r[k]!; t0 = Math.max(t0, Math.min(s, e)); t1 = Math.min(t1, Math.max(s, e)); } if (t0 > t1 * (1 + 1e-6)) continue;
        const P = part.positions, I = part.index;
        for (let t = 0; t < I.length; t += 3) {
          const i = I[t]! * 3, j = I[t + 1]! * 3, l = I[t + 2]! * 3, ux = P[j]! - P[i]!, uy = P[j + 1]! - P[i + 1]!, uz = P[j + 2]! - P[i + 2]!, vx = P[l]! - P[i]!, vy = P[l + 1]! - P[i + 1]!, vz = P[l + 2]! - P[i + 2]!, hx = r[1]! * vz - r[2]! * vy, hy = r[2]! * vx - r[0]! * vz, hz = r[0]! * vy - r[1]! * vx, det = ux * hx + uy * hy + uz * hz;
          if (Math.abs(det) < 1e-12) continue; const sx = o[0]! - P[i]!, sy = o[1]! - P[i + 1]!, sz = o[2]! - P[i + 2]!, f = (sx * hx + sy * hy + sz * hz) / det; if (f < 0 || f > 1) continue;
          const kx = sy * uz - sz * uy, ky = sz * ux - sx * uz, kz = sx * uy - sy * ux, g = (r[0]! * kx + r[1]! * ky + r[2]! * kz) / det; if (g < 0 || f + g > 1) continue; const far = (vx * kx + vy * ky + vz * kz) / det; if (far > 0 && far < best) { best = far; name = part.id; }
        }
      }
      return name;
    },
    free(keep) {
      if (freed) return; freed = true;
      for (const b of held) gl.deleteBuffer(b); for (const one of drawn) { gl.deleteVertexArray(one.list); if (one.skin) gl.deleteTexture(one.skin); }
      gl.deleteVertexArray(floor); gl.deleteTexture(shadeMap); gl.deleteFramebuffer(shadeFrame); gl.deleteProgram(program); gl.deleteProgram(depthOnly);
      if (!keep) { gl.getExtension('WEBGL_lose_context')?.loseContext(); canvas.width = canvas.height = 1; }
    },
  };
}
