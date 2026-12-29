/** The little of WebGL that the textures and the studio share. */
import { canvasOf } from '@/lib/video/decoder';

export const VERTEX = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;
export function openGl(width: number, height: number): { gl: WebGL2RenderingContext; canvas: HTMLCanvasElement } {
  const canvas = canvasOf(width, height), gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: false, antialias: false, depth: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  if (!gl) throw new Error('This browser gives no access to the graphics chip (WebGL 2), which this needs.');
  gl.bindVertexArray(gl.createVertexArray());
  return { gl, canvas };
}
/** The chip's own compiler can take seconds for a large program; the page stays usable meanwhile where the browser allows it. */
export async function program(gl: WebGL2RenderingContext, fragment: string) {
  const one = gl.createProgram()!, aside = gl.getExtension('KHR_parallel_shader_compile');
  for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) { const shader = gl.createShader(kind)!; gl.shaderSource(shader, text); gl.compileShader(shader); gl.attachShader(one, shader); }
  gl.linkProgram(one);
  if (aside) while (!gl.getProgramParameter(one, aside.COMPLETION_STATUS_KHR) && !gl.isContextLost()) await new Promise(done => { setTimeout(done, 8); });
  if (!gl.getProgramParameter(one, gl.LINK_STATUS)) throw new Error(`The drawing program did not start on this graphics chip. ${(gl.getAttachedShaders(one) ?? []).map(shader => gl.getShaderInfoLog(shader)).join(' ').slice(0, 300)}`);
  const places = new Map<string, WebGLUniformLocation | null>();
  return { use: () => gl.useProgram(one), at(name: string) { if (!places.has(name)) places.set(name, gl.getUniformLocation(one, name)); return places.get(name)!; } };
}
/** Waits until the chip has finished what it was given, leaving the page free meanwhile. */
export function finished(gl: WebGL2RenderingContext): Promise<void> {
  const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  if (!mark) return Promise.resolve();
  return new Promise((done, fail) => {
    const channel = new MessageChannel(), look = () => {
      const state = gl.clientWaitSync(mark, 0, 0);
      if (state === gl.TIMEOUT_EXPIRED) { setTimeout(look, 1); return; }
      gl.deleteSync(mark); channel.port1.close();
      if (state === gl.WAIT_FAILED || gl.isContextLost()) fail(new Error('The graphics chip stopped during the work. Try a smaller size.')); else done();
    };
    channel.port1.onmessage = look; channel.port2.postMessage(0);
  });
}
export const closeGl = (gl: WebGL2RenderingContext) => gl.getExtension('WEBGL_lose_context')?.loseContext();
export function rgb(colour: string): [number, number, number] {
  const probe = canvasOf(1, 1).getContext('2d', { willReadFrequently: true })!;
  probe.fillStyle = colour; probe.fillRect(0, 0, 1, 1);
  const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
  return [r! / 255, g! / 255, b! / 255];
}
