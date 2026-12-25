/**
 * Depth for a still picture: near things move more than far ones while the camera glides, so one photo becomes a shot.
 * Each point looks along its own ray into the distance map, so nothing tears and no layer has to be cut out.
 */
import type { Move } from './edits';
import { canvasOf } from './decoder';

/** Where the camera is at a share of the way, 0 to 1: to the side, up, and forwards. */
export function cameraAt(move: Move | 'orbit' | undefined, part: number): { x: number; y: number; z: number } {
  const soft = part * part * (3 - 2 * part), across = 2 * soft - 1;
  if (move === 'in') return { x: 0, y: 0, z: soft };
  if (move === 'out') return { x: 0, y: 0, z: 1 - soft };
  if (move === 'left' || move === 'right') return { x: move === 'right' ? across : -across, y: 0, z: 0.35 };
  if (move === 'up' || move === 'down') return { x: 0, y: move === 'down' ? across : -across, z: 0.35 };
  return { x: Math.sin(part * Math.PI * 2) * 0.8, y: Math.cos(part * Math.PI * 2) * 0.35, z: 0.35 + 0.35 * Math.sin(part * Math.PI) };
}
const PAINT = `precision highp float;varying vec2 at;uniform sampler2D photo,far;uniform vec3 eye;
float near(vec2 p){return texture2D(far,clamp(p,0.002,0.998)).r;}
void main(){
  // The frame is a little tighter than the photo, so its edge never shows.
  float room=1.0-0.07-eye.z*0.10;vec2 p=(at-0.5)*room+0.5,way=vec2(eye.x,eye.y)*0.055+(at-0.5)*eye.z*0.16;
  float step=1.0/40.0,level=1.0;vec2 q=p-way*(level-0.45);
  for(int i=0;i<40;i++){if(near(q)>=level)break;level-=step;q=p-way*(level-0.45);}
  // Halfway points make the surface smooth.
  float low=level,high=min(1.0,level+step);
  for(int i=0;i<5;i++){float mid=(low+high)*0.5;if(near(p-way*(mid-0.45))>=mid)low=mid;else high=mid;}
  gl_FragColor=vec4(texture2D(photo,clamp(p-way*(low-0.45),0.001,0.999)).rgb,1.0);
}`;
export interface Deep { at(move: Move | 'orbit' | undefined, part: number): HTMLCanvasElement; close(): void }
/** `distance` is light for near and dark for far, in the shape of the picture. */
export function deepPicture(picture: HTMLCanvasElement, distance: HTMLCanvasElement): Deep {
  const most = 4096, scale = Math.min(1, most / Math.max(picture.width, picture.height)), canvas = canvasOf(picture.width * scale, picture.height * scale), gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, antialias: false });
  if (!gl) throw new Error('This browser offers no 3D drawing, so the picture cannot be given depth. A plain camera move works.');
  const program = gl.createProgram()!;
  for (const [kind, text] of [[gl.VERTEX_SHADER, 'attribute vec2 p;varying vec2 at;void main(){at=vec2(p.x*0.5+0.5,0.5-p.y*0.5);gl_Position=vec4(p,0,1);}'], [gl.FRAGMENT_SHADER, PAINT]] as const) { const shader = gl.createShader(kind)!; gl.shaderSource(shader, text); gl.compileShader(shader); if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error('The depth of this picture could not be drawn on this device.'); gl.attachShader(program, shader); }
  gl.linkProgram(program); gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(gl.getAttribLocation(program, 'p')); gl.vertexAttribPointer(gl.getAttribLocation(program, 'p'), 2, gl.FLOAT, false, 0, 0);
  // Edges of the distance map a little wider than the thing itself, so its rim moves with it.
  const calm = canvasOf(Math.min(1024, distance.width), Math.min(1024, distance.width) * distance.height / distance.width), pen = calm.getContext('2d')!;
  pen.drawImage(distance, 0, 0, calm.width, calm.height); pen.globalCompositeOperation = 'lighten';
  for (const [dx, dy] of [[-3, 0], [3, 0], [0, -3], [0, 3]] as const) pen.drawImage(distance, dx, dy, calm.width, calm.height);
  pen.globalCompositeOperation = 'source-over'; if ('filter' in pen) { pen.filter = 'blur(2.5px)'; pen.drawImage(calm, 0, 0); }
  [picture, calm].forEach((one, i) => {
    gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [key, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]] as const) gl.texParameteri(gl.TEXTURE_2D, key, value);
    let given = one; if (!i && scale < 1) { given = canvasOf(canvas.width, canvas.height); given.getContext('2d')!.drawImage(one, 0, 0, given.width, given.height); }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, given);
  });
  gl.uniform1i(gl.getUniformLocation(program, 'photo'), 0); gl.uniform1i(gl.getUniformLocation(program, 'far'), 1);
  const eye = gl.getUniformLocation(program, 'eye');
  return {
    at(move, part) { const { x, y, z } = cameraAt(move, part); gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform3f(eye, x, y, z); gl.drawArrays(gl.TRIANGLES, 0, 3); return canvas; },
    close() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
