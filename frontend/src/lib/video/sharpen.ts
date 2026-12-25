/**
 * Detail brought out on the graphics chip, with the same sums as `detailed` in pixels.ts. On the processor every full HD picture costs
 * several hundredths of a second, so a one minute film took minutes; here it costs about as much as drawing it.
 */
import { canvasOf } from './decoder';

const CORNERS = `#version 300 es
in vec2 at; out vec2 spot; void main() { spot = at * 0.5 + 0.5; gl_Position = vec4(at, 0.0, 1.0); }`;
/** The weights of two averages in a row over `reach` points each way: a small tent. */
const detail = (reach: number) => `#version 300 es
precision highp float; uniform sampler2D picture; uniform float amount; in vec2 spot; out vec4 seen;
float light(vec3 colour) { return dot(colour, vec3(0.299, 0.587, 0.114)); }
void main() {
  ivec2 size = textureSize(picture, 0), here = ivec2(spot * vec2(size)); vec4 own = texelFetch(picture, here, 0); float soft = 0.0, all = 0.0;
  for (int y = -${2 * reach}; y <= ${2 * reach}; y++) for (int x = -${2 * reach}; x <= ${2 * reach}; x++) {
    float weight = float((${2 * reach + 1} - abs(x)) * (${2 * reach + 1} - abs(y)));
    soft += weight * light(texelFetch(picture, clamp(here + ivec2(x, y), ivec2(0), size - 1), 0).rgb); all += weight;
  }
  vec3 colour = clamp(own.rgb + clamp((light(own.rgb) - soft / all) * amount, -0.157, 0.157), 0.0, 1.0);
  seen = vec4(colour * own.a, own.a);
}`;

export interface Sharpener { draw(source: HTMLCanvasElement): HTMLCanvasElement | undefined; close(): void }

/** Undefined where the browser gives no graphics chip; the caller then does the same sums on the processor. */
export function createSharpener(width: number, height: number, sharpen: number): Sharpener | undefined {
  const canvas = canvasOf(width, height), gl = canvas.getContext('webgl2', { antialias: false, depth: false, preserveDrawingBuffer: true });
  if (!gl || Math.max(width, height) > gl.getParameter(gl.MAX_TEXTURE_SIZE)) return undefined;
  const program = gl.createProgram()!;
  for (const [kind, text] of [[gl.VERTEX_SHADER, CORNERS], [gl.FRAGMENT_SHADER, detail(Math.max(1, Math.round(Math.max(width, height) / 1600)))]] as const) {
    const shader = gl.createShader(kind)!; gl.shaderSource(shader, text); gl.compileShader(shader); gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  const close = () => gl.getExtension('WEBGL_lose_context')?.loseContext();
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { close(); return undefined; }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'at'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  gl.uniform1f(gl.getUniformLocation(program, 'amount'), sharpen * 2.2);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
  for (const kind of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, kind, gl.NEAREST);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.viewport(0, 0, canvas.width, canvas.height);
  return {
    draw(source) {
      if (gl.isContextLost()) return undefined;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return gl.isContextLost() || gl.getError() ? undefined : canvas;
    },
    close,
  };
}
