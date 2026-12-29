/**
 * xroga-effects, written into a build that imports it: moving backgrounds and picture effects on the graphics card, from
 * the shader steps of ComfyUI. The code is Xroga's. Needs WebGL; without it the canvas gets a still gradient.
 */
export const EFFECTS = String.raw`
/**
 * const fx = effect(canvas, 'aurora', { colours: ['#0b1026', '#5b2cff', '#21d4a8'], speed: 1, strength: 1 });
 * names: aurora, waves, clouds, stars, grid, plasma, grain, glow. With { picture: img } the names ripple, glitch, dissolve,
 * duotone, pixelate and vignette work on that picture; fx.set({ amount: 0.5 }) drives them (scroll, hover).
 * shader() takes your own main(): it has uv (0..1), p (centred, square), time, amount, mouse, c1, c2, c3, noise(v), fbm(v)
 * and picture(uv). It stops while off screen or hidden, shows one still frame for reduced motion, and fx.stop() frees it.
 */
var EFFECT_HEAD = 'precision mediump float;uniform float time,amount,strength;uniform vec2 size,mouse;uniform vec3 c1,c2,c3;uniform sampler2D tex;'
  + 'float hash(vec2 v){return fract(sin(dot(v,vec2(127.1,311.7)))*43758.5453);}'
  + 'float noise(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}'
  + 'float fbm(vec2 v){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*noise(v);v*=2.02;a*=.5;}return s;}'
  + 'vec4 picture(vec2 v){return texture2D(tex,clamp(v,0.,1.));}';
var EFFECTS = {
  aurora: 'float n=fbm(vec2(p.x*1.5+time*.15,p.y*.8));float band=exp(-6.*abs(p.y-.25*sin(p.x*2.+time*.3)-n+.5));vec3 col=c1+mix(c2,c3,n)*band*strength;gl_FragColor=vec4(col,1);',
  waves: 'vec3 col=c1;for(int i=0;i<4;i++){float k=float(i);float y=.18*k+.2+.05*sin(uv.x*6.+time*(.6+k*.2)+k);col=mix(col,mix(c2,c3,k/3.),(1.-smoothstep(y-.004,y+.004,uv.y))*.35*strength);}gl_FragColor=vec4(col,1);',
  clouds: 'float n=fbm(p*2.+vec2(time*.05,0)+fbm(p*3.-time*.03));gl_FragColor=vec4(mix(c1,mix(c2,c3,n),smoothstep(.35,.85,n)*strength),1);',
  stars: 'vec3 col=c1;for(int i=1;i<4;i++){float k=float(i);vec2 g=(p+vec2(time*.01*k,0)+mouse*.02*k)*18.*k;vec2 id=floor(g);float h=hash(id);float d=length(fract(g)-.5-.3*(vec2(hash(id+1.),hash(id+2.))-.5));col+=c3*step(.92,h)*smoothstep(.12,0.,d)*(.6+.4*sin(time*2.+h*40.))*strength;}gl_FragColor=vec4(col+c2*fbm(p*1.5)*.25,1);',
  grid: 'float h=.55;vec3 col=mix(c1,c2,smoothstep(0.,h,uv.y)*.4);if(uv.y<h){float z=.25/(h-uv.y);vec2 g=vec2((uv.x-.5)*z*4.,z*2.+time);vec2 l=abs(fract(g)-.5);float line=max(smoothstep(.46,.5,l.x),smoothstep(.46,.5,l.y));col=mix(c1,c3,line*clamp((h-uv.y)*4.,0.,1.)*strength);}gl_FragColor=vec4(col,1);',
  plasma: 'float v=sin(p.x*5.+time)+sin(p.y*4.-time*.7)+sin((p.x+p.y)*3.+time*.5)+sin(length(p)*8.-time);gl_FragColor=vec4(mix(mix(c1,c2,.5+.5*sin(v*1.6)),c3,.5+.5*cos(v*1.1)),1);',
  grain: 'gl_FragColor=vec4(mix(c1,c2,uv.y)+(hash(uv*size+fract(time))-.5)*.14*strength,1);',
  glow: 'float d=length(p-mouse*vec2(size.x/size.y,1)*.5);gl_FragColor=vec4(c1+c2*exp(-3.*d)*strength+c3*exp(-9.*d)*strength,1);',
  ripple: 'float d=length(p);vec2 o=(p/(d+1e-3))*sin(d*28.-time*4.)*.012*strength*amount;gl_FragColor=picture(uv+o);',
  glitch: 'float row=floor(uv.y*24.);float jump=step(1.-.35*amount,hash(vec2(row,floor(time*14.))))*(hash(vec2(row,1.))-.5)*.14*strength;vec2 v=uv+vec2(jump,0);gl_FragColor=vec4(picture(v+vec2(.008*amount,0)).r,picture(v).g,picture(v-vec2(.008*amount,0)).b,1);',
  dissolve: 'float n=fbm(uv*6.);vec4 col=picture(uv);float edge=smoothstep(amount-.08,amount,n)-smoothstep(amount,amount+.02,n);float keep=step(amount,n);gl_FragColor=vec4((col.rgb+c3*edge*strength)*keep,col.a*keep);',
  duotone: 'vec4 col=picture(uv);float g=dot(col.rgb,vec3(.299,.587,.114));gl_FragColor=vec4(mix(col.rgb,mix(c1,c3,g),amount),col.a);',
  pixelate: 'float n=mix(size.x,24.,amount);vec2 cell=vec2(n,n*size.y/size.x);gl_FragColor=picture((floor(uv*cell)+.5)/cell);',
  vignette: 'vec4 col=picture(uv);gl_FragColor=vec4(col.rgb*mix(1.,smoothstep(1.3,.35,length(uv-.5)*1.8),amount*strength),col.a);',
};
function effectColour(hex) {
  var h = String(hex).replace('#', '');
  if (h.length === 3) h = h.replace(/./g, '$&$&');
  if (!/^[0-9a-f]{6}$/i.test(h)) throw new Error('A colour is written like #1a2b3c');
  return [0, 2, 4].map(function (i) { return parseInt(h.slice(i, i + 2), 16) / 255; });
}
function shader(canvas, main, options) {
  var o = Object.assign({ colours: ['#0b1026', '#5b2cff', '#21d4a8'], speed: 1, strength: 1, amount: 1, picture: null }, options);
  var gl = canvas.getContext('webgl', { premultipliedAlpha: false });
  if (!gl) {
    canvas.style.background = 'linear-gradient(135deg,' + o.colours.join(',') + ')';
    return { working: false, set: function () {}, draw: function () {}, stop: function () {} };
  }
  var build = function (type, source) {
    var s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('The effect does not compile: ' + gl.getShaderInfoLog(s));
    return s;
  };
  var program = gl.createProgram();
  gl.attachShader(program, build(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0,1);}'));
  gl.attachShader(program, build(gl.FRAGMENT_SHADER, EFFECT_HEAD + 'void main(){vec2 uv=gl_FragCoord.xy/size;vec2 p=(gl_FragCoord.xy-.5*size)/size.y;' + main + '}'));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('The effect does not link.');
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  var at = gl.getAttribLocation(program, 'a'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  var where = function (n) { return gl.getUniformLocation(program, n); }, mouse = [0, 0], time = 0, last = 0, frame = 0, seen = true;
  var upload = function (picture) {
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); });
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  };
  if (o.picture) upload(o.picture);
  var draw = function (seconds) {
    if (seconds !== undefined) time = seconds;
    var k = Math.min(2, window.devicePixelRatio || 1), w = Math.max(1, Math.round((canvas.clientWidth || canvas.width) * k)), h = Math.max(1, Math.round((canvas.clientHeight || canvas.height) * k));
    if (canvas.clientWidth && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform1f(where('time'), time); gl.uniform1f(where('amount'), o.amount); gl.uniform1f(where('strength'), o.strength);
    gl.uniform2f(where('size'), canvas.width, canvas.height); gl.uniform2f(where('mouse'), mouse[0], mouse[1]);
    o.colours.concat(o.colours, o.colours).slice(0, 3).forEach(function (c, i) { gl.uniform3fv(where('c' + (i + 1)), effectColour(c)); });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var tick = function (now) {
    frame = 0;
    if (!seen || document.hidden) return;
    time += last ? Math.min(0.1, (now - last) / 1000) * o.speed : 0; last = now;
    draw(); frame = requestAnimationFrame(tick);
  };
  var wake = function () { if (!still && !frame && seen && !document.hidden) { last = 0; frame = requestAnimationFrame(tick); } };
  var move = function (e) { var r = canvas.getBoundingClientRect(); mouse = [(e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2]; if (still) draw(); };
  var watch = window.IntersectionObserver ? new IntersectionObserver(function (list) { seen = list[list.length - 1].isIntersecting; wake(); }) : null;
  if (watch) watch.observe(canvas);
  window.addEventListener('pointermove', move); document.addEventListener('visibilitychange', wake);
  draw(still ? 4 : 0); wake();
  return {
    working: true, draw: draw,
    set: function (changes) { Object.assign(o, changes); if (changes.picture) upload(changes.picture); if (!frame) draw(); },
    stop: function () { cancelAnimationFrame(frame); seen = false; if (watch) watch.disconnect(); window.removeEventListener('pointermove', move); document.removeEventListener('visibilitychange', wake); },
  };
}
function effect(canvas, name, options) {
  if (!Object.prototype.hasOwnProperty.call(EFFECTS, name)) throw new Error('No effect ' + name + '. There are: ' + Object.keys(EFFECTS).join(', '));
  return shader(canvas, EFFECTS[name], options);
}
function effectNames() { return Object.keys(EFFECTS); }
`;
export const EFFECT_NAMES = ['effect', 'shader', 'effectNames'] as const;
