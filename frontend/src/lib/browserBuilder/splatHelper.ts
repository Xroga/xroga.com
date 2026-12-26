/**
 * xroga-splat, written into a build that imports it: showing 3D scenes captured as Gaussian splats (.splat and .ply),
 * as ComfyUI does. The code is Xroga's and needs WebGL2.
 */
export const SPLAT = String.raw`
/**
 * const scene = readSplats(await (await fetch('room.splat')).arrayBuffer());
 * const view = splatViewer(canvas, scene);   // drag to turn, wheel to come closer; view.set({ yaw, pitch, distance })
 * A scene is { count, positions, scales, colours, rotations }. view.stop() frees it.
 */
function readSplats(buffer) {
  var bytes = buffer instanceof ArrayBuffer ? new Uint8Array(buffer) : buffer;
  return String.fromCharCode(bytes[0], bytes[1], bytes[2]) === 'ply' ? splatsFromPly(bytes) : splatsFromSplat(bytes);
}
function splatRoom(n) { return { count: n, positions: new Float32Array(n * 3), scales: new Float32Array(n * 3), colours: new Uint8Array(n * 4), rotations: new Float32Array(n * 4) }; }
/** 32 bytes a splat: position, scale, colour, rotation (w first). */
function splatsFromSplat(bytes) {
  if (!bytes.length || bytes.length % 32) throw new Error('This is not a splat file.');
  var n = bytes.length / 32, out = splatRoom(n), view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (var i = 0; i < n; i++) {
    for (var c = 0; c < 3; c++) { out.positions[i * 3 + c] = view.getFloat32(i * 32 + c * 4, true); out.scales[i * 3 + c] = view.getFloat32(i * 32 + 12 + c * 4, true); }
    for (var k = 0; k < 4; k++) { out.colours[i * 4 + k] = bytes[i * 32 + 24 + k]; out.rotations[i * 4 + k] = (bytes[i * 32 + 28 + k] - 128) / 128; }
  }
  return out;
}
/** The binary PLY that training tools write: sizes are stored as logarithms, colour as the first spherical harmonic. */
function splatsFromPly(bytes) {
  var head = new TextDecoder().decode(bytes.subarray(0, 8192)), end = head.indexOf('end_header\n');
  var vertices = /element vertex (\d+)/.exec(head);
  if (end < 0 || !vertices || head.indexOf('format binary_little_endian') < 0) throw new Error('This PLY file cannot be read.');
  var names = [], sizes = { float: 4, float32: 4, double: 8, uchar: 1, uint8: 1, int: 4, uint: 4, short: 2, ushort: 2, char: 1 }, step = 0, at = {};
  head.slice(0, end).replace(/property (\w+) (\w+)/g, function (_, type, name) { if (!sizes[type]) throw new Error('This PLY file cannot be read.'); at[name] = { offset: step, type: type }; step += sizes[type]; names.push(name); return ''; });
  ['x', 'y', 'z', 'scale_0', 'rot_0', 'opacity', 'f_dc_0'].forEach(function (name) { if (!at[name]) throw new Error('This PLY file holds no splats.'); });
  var n = Number(vertices[1]), start = end + 11, out = splatRoom(n), view = new DataView(bytes.buffer, bytes.byteOffset + start);
  if (start + n * step > bytes.length) throw new Error('This PLY file is cut off.');
  var get = function (i, name) { var p = at[name]; return p.type === 'double' ? view.getFloat64(i * step + p.offset, true) : p.type === 'uchar' || p.type === 'uint8' ? view.getUint8(i * step + p.offset) : view.getFloat32(i * step + p.offset, true); };
  for (var i = 0; i < n; i++) {
    for (var c = 0; c < 3; c++) {
      out.positions[i * 3 + c] = get(i, 'xyz'[c]); out.scales[i * 3 + c] = Math.exp(get(i, 'scale_' + c));
      out.colours[i * 4 + c] = Math.max(0, Math.min(255, (0.5 + 0.28209479 * get(i, 'f_dc_' + c)) * 255));
    }
    out.colours[i * 4 + 3] = 255 / (1 + Math.exp(-get(i, 'opacity')));
    var q = [0, 1, 2, 3].map(function (k) { return get(i, 'rot_' + k); }), l = Math.hypot.apply(null, q) || 1;
    for (var k = 0; k < 4; k++) out.rotations[i * 4 + k] = q[k] / l;
  }
  return out;
}
/** The six numbers of each splat's spread: R S S' R'. */
function splatSpread(scene) {
  var out = new Float32Array(scene.count * 6);
  for (var i = 0; i < scene.count; i++) {
    var w = scene.rotations[i * 4], x = scene.rotations[i * 4 + 1], y = scene.rotations[i * 4 + 2], z = scene.rotations[i * 4 + 3];
    var m = [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)];
    for (var r = 0; r < 3; r++) for (var c = 0; c < 3; c++) m[r * 3 + c] *= scene.scales[i * 3 + c];
    var dot = function (a, b) { return m[a * 3] * m[b * 3] + m[a * 3 + 1] * m[b * 3 + 1] + m[a * 3 + 2] * m[b * 3 + 2]; };
    out.set([dot(0, 0), dot(0, 1), dot(0, 2), dot(1, 1), dot(1, 2), dot(2, 2)], i * 6);
  }
  return out;
}
function splatViewer(canvas, scene, options) {
  var gl = canvas.getContext('webgl2', { premultipliedAlpha: false });
  if (!gl) throw new Error('This browser cannot show splats (WebGL2 is needed).');
  var mid = [0, 0, 0], far = 0, n = scene.count;
  for (var i = 0; i < n; i++) for (var c = 0; c < 3; c++) mid[c] += scene.positions[i * 3 + c] / n;
  for (var j = 0; j < n; j++) far += Math.hypot(scene.positions[j * 3] - mid[0], scene.positions[j * 3 + 1] - mid[1], scene.positions[j * 3 + 2] - mid[2]) / n;
  var o = Object.assign({ yaw: 0, pitch: 0, distance: far * 3 + 1, fov: 50, flip: false, background: [0, 0, 0] }, options), spread = splatSpread(scene);
  var build = function (type, source) { var s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  var program = gl.createProgram();
  gl.attachShader(program, build(gl.VERTEX_SHADER, '#version 300 es\nin vec2 corner;in vec3 at,va,vb;in vec4 colour;uniform mat3 turn;uniform vec3 eye,mid;uniform vec2 screen;uniform float focal,up;out vec4 vc;out vec2 vp;'
    + 'void main(){vec3 flip=vec3(1,up,up);vec3 p=turn*((at-mid)*flip)+eye;if(p.z<0.05){gl_Position=vec4(2,2,2,1);return;}'
    + 'mat3 S=mat3(va.x,va.y,va.z, va.y,vb.x,vb.y, va.z,vb.y,vb.z);mat3 T=turn*mat3(1,0,0,0,up,0,0,0,up);mat3 V=T*S*transpose(T);'
    + 'vec3 jx=vec3(focal/p.z,0,-focal*p.x/(p.z*p.z)),jy=vec3(0,focal/p.z,-focal*p.y/(p.z*p.z));float a=dot(jx,V*jx)+0.3,b=dot(jx,V*jy),d=dot(jy,V*jy)+0.3;'
    + 'float m=(a+d)*0.5,r=length(vec2((a-d)*0.5,b)),l1=m+r,l2=max(m-r,0.1);vec2 e=abs(b)>1e-6?normalize(vec2(b,l1-a)):(a>=d?vec2(1,0):vec2(0,1));'
    + 'vec2 off=corner.x*min(sqrt(2.*l1),512.)*e+corner.y*min(sqrt(2.*l2),512.)*vec2(-e.y,e.x);vec2 c=vec2(p.x,p.y)*focal/p.z+off*2.;'
    + 'gl_Position=vec4(c.x*2./screen.x,-c.y*2./screen.y,0,1);vc=colour;vp=corner*2.;}'));
  gl.attachShader(program, build(gl.FRAGMENT_SHADER, '#version 300 es\nprecision mediump float;in vec4 vc;in vec2 vp;out vec4 o;void main(){float d=dot(vp,vp);if(d>4.)discard;o=vec4(vc.rgb,vc.a*exp(-d));}'));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('The splat viewer does not link.');
  gl.useProgram(program);
  var attribute = function (name, size, divisor) { var b = gl.createBuffer(), at = gl.getAttribLocation(program, name); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, name === 'colour' ? gl.UNSIGNED_BYTE : gl.FLOAT, name === 'colour', 0, 0); gl.vertexAttribDivisor(at, divisor); return function (data) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); }; };
  attribute('corner', 2, 0)(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
  var put = { at: attribute('at', 3, 1), va: attribute('va', 3, 1), vb: attribute('vb', 3, 1), colour: attribute('colour', 4, 1) };
  var data = { at: new Float32Array(n * 3), va: new Float32Array(n * 3), vb: new Float32Array(n * 3), colour: new Uint8Array(n * 4) };
  var order = new Uint32Array(n), depth = new Float32Array(n), sortedFor = '', pending = 0;
  var rotation = function () { var cy = Math.cos(o.yaw), sy = Math.sin(o.yaw), cx = Math.cos(o.pitch), sx = Math.sin(o.pitch); return [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy]; };
  var sort = function (turn) {
    var up = o.flip ? -1 : 1;
    for (var i = 0; i < n; i++) { order[i] = i; depth[i] = turn[2] * scene.positions[i * 3] + up * (turn[5] * scene.positions[i * 3 + 1] + turn[8] * scene.positions[i * 3 + 2]); }
    order.sort(function (a, b) { return depth[b] - depth[a]; });
    for (var k = 0; k < n; k++) {
      var s = order[k];
      for (var c = 0; c < 3; c++) { data.at[k * 3 + c] = scene.positions[s * 3 + c]; data.va[k * 3 + c] = spread[s * 6 + c]; data.vb[k * 3 + c] = spread[s * 6 + 3 + c]; }
      for (var q = 0; q < 4; q++) data.colour[k * 4 + q] = scene.colours[s * 4 + q];
    }
    put.at(data.at); put.va(data.va); put.vb(data.vb); put.colour(data.colour);
  };
  var where = function (name) { return gl.getUniformLocation(program, name); };
  var draw = function () {
    pending = 0;
    var k = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.clientWidth) { var w = Math.round(canvas.clientWidth * k), h = Math.round(canvas.clientHeight * k); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } }
    var turn = rotation(), key = o.yaw.toFixed(2) + ' ' + o.pitch.toFixed(2) + ' ' + o.flip;
    if (key !== sortedFor) { sortedFor = key; sort(turn); }
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(o.background[0], o.background[1], o.background[2], 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniformMatrix3fv(where('turn'), false, turn); gl.uniform3f(where('eye'), 0, 0, o.distance); gl.uniform3fv(where('mid'), mid);
    gl.uniform2f(where('screen'), canvas.width, canvas.height); gl.uniform1f(where('focal'), canvas.height / 2 / Math.tan(o.fov * Math.PI / 360)); gl.uniform1f(where('up'), o.flip ? -1 : 1);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  };
  var redraw = function () { if (!pending) pending = requestAnimationFrame(draw); };
  var from = null;
  var down = function (e) { from = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); };
  var move = function (e) { if (!from) return; o.yaw += (e.clientX - from[0]) / 200; o.pitch = Math.max(-1.5, Math.min(1.5, o.pitch + (e.clientY - from[1]) / 200)); from = [e.clientX, e.clientY]; redraw(); };
  var up = function () { from = null; };
  var wheel = function (e) { e.preventDefault(); o.distance *= Math.exp(e.deltaY / 800); redraw(); };
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up); canvas.addEventListener('wheel', wheel, { passive: false });
  draw();
  return {
    set: function (changes) { Object.assign(o, changes); redraw(); }, draw: draw,
    stop: function () { cancelAnimationFrame(pending); canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('wheel', wheel); gl.deleteProgram(program); },
  };
}
`;
export const SPLAT_NAMES = ['readSplats', 'splatViewer', 'splatSpread'] as const;
