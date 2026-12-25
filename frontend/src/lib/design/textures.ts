/** Surfaces and skies worked out from a formula, sharp at any size. */
import type { TextureLayer } from './design';
import { closeGl, finished, openGl, program, rgb } from './gl';

const USUAL: Record<TextureLayer['texture'], string[]> = {
  clouds: ['#3b7dd8', '#ffffff'], marble: ['#f4f1ec', '#8d8a86'], paper: ['#f3ecdc', '#d9cfb8'], wood: ['#8a5a34', '#4d2f19'], metal: ['#b9bdc4', '#6c7079'], water: ['#0b3f66', '#7fd3ee'],
  grain: ['#808080'], stars: ['#050716', '#ffffff'], bokeh: ['#1a1020', '#ffb35c', '#ff5c8a'], aurora: ['#071126', '#23d5ab', '#7a5cff'], rays: ['#ffcf5c', '#ff8a3c'],
};
const SHADER = `#version 300 es
precision highp float;out vec4 o;uniform vec2 uSize;uniform float uSeed,uScale;uniform int uKind;uniform vec3 uA,uB,uC;
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031+uSeed*.0137);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<7;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p+17.3;a*=.5;}return s;}
void main(){vec2 g=gl_FragCoord.xy;g.y=uSize.y-g.y;float m=min(uSize.x,uSize.y);vec2 u=g/m,p=u*uScale;vec3 c;float a=1.;
if(uKind==0){float f=fb(p*3.+fb(p*2.)*1.2);c=mix(uA,uB,smoothstep(.38,.78,f));c*=.94+.12*fb(p*6.);}
else if(uKind==1){vec2 q=p*2.;float w=fb(q+vec2(fb(q*1.3),fb(q*1.7+5.))*2.4),v=pow(1.-abs(2.*w-1.),9.),v2=pow(1.-abs(2.*fb(q*2.3+w*3.)-1.),16.);c=mix(uA,uB,clamp(v*.75+v2*.45,0.,1.));c*=.96+.08*fb(p*5.);}
else if(uKind==2){float f=fb(p*vec2(40.,38.)),l=n(vec2(p.x*260.,p.y*18.))*.5+n(vec2(p.x*18.,p.y*260.))*.5;c=mix(uB,uA,.55+.35*f+.15*l);}
else if(uKind==3){vec2 q=vec2(p.x*1.2,p.y*9.);float r=fb(vec2(p.x*.7,p.y*3.))*9.+q.y*.8,k=.5+.5*sin(r*3.);float f=fb(vec2(p.x*5.,p.y*160.));c=mix(uA,uB,k*.45+f*.45);}
else if(uKind==4){float f=fb(vec2(p.x*3.,p.y*420.)),s=fb(p*1.3+3.);c=mix(uB,uA,.35+.4*f+.45*smoothstep(.3,.7,s));}
else if(uKind==5){vec2 q=p*5.;float s=0.;for(int i=0;i<5;i++){float t=float(i)*2.1+uSeed;q+=vec2(sin(q.y+t),cos(q.x+t*1.3))*.6;s+=.012/(.008+abs(sin(q.x+t)*cos(q.y-t))*.35);}c=mix(uA,uB,clamp(s*.42,0.,1.));}
else if(uKind==6){float f=h(g+uSeed);c=vec3(f);a=.5;}
else if(uKind==7){c=uA+uA*fb(p*2.)*1.2;for(int k=0;k<3;k++){vec2 q=p*(14.+float(k)*16.),i=floor(q),f=fract(q)-.5;float r=h(i+float(k)*31.);vec2 d=f-(vec2(h(i+7.),h(i+13.))-.5)*.7;float b=smoothstep(.80,1.,r);c+=uB*b*(.0016/(dot(d,d)+.0009))*(.35+.65*h(i+3.))*smoothstep(.5,.1,length(d));}}
else if(uKind==8){c=uA*(1.1-.5*length(u-.5*uSize/m));for(int k=0;k<4;k++){vec2 q=p*(1.6+float(k)*1.1),i=floor(q);for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 j=i+vec2(x,y);float r=h(j+float(k)*19.);if(r<.45)continue;vec2 d=q-j-vec2(h(j+3.),h(j+9.));float s=.18+.3*h(j+5.),l=length(d)/s;c+=mix(uB,uC,h(j+11.))*(smoothstep(1.,.94,l)*.12+smoothstep(.1,.0,abs(l-.95))*.06)*(r-.2);}}}
else if(uKind==9){vec2 q=p*1.4;float f=fb(q+vec2(fb(q*1.2),fb(q*.9+4.))*2.),e=fb(q*1.3+9.+f*2.);c=mix(uA,uB,smoothstep(.35,.75,f));c=mix(c,uC,smoothstep(.45,.8,e)*.8);}
else{vec2 q=(g-.5*uSize)/m;float t=atan(q.y,q.x)/6.2831853*floor(24.*uScale+.5)+uSeed*.1,w=abs(fract(t)-.5)*2.,e=fwidth(t)*2.;c=mix(uA,uB,smoothstep(.5-e,.5+e,w));}
c+=(h(g*1.7+3.)-.5)/200.;o=vec4(clamp(c,0.,1.),a);}`;
const KINDS = Object.keys(USUAL) as TextureLayer['texture'][];
export async function texture(layer: TextureLayer, width: number, height: number): Promise<HTMLCanvasElement> {
  const part = Math.min(1, 4096 / Math.max(width, height)), { gl, canvas } = openGl(Math.max(1, Math.round(width * part)), Math.max(1, Math.round(height * part))), one = await program(gl, SHADER), usual = USUAL[layer.texture], paint = [0, 1, 2].map(i => rgb(layer.colors[i] ?? usual[i] ?? layer.colors[1] ?? usual[1] ?? usual[0]!));
  one.use(); gl.uniform2f(one.at('uSize'), canvas.width, canvas.height); gl.uniform1f(one.at('uSeed'), layer.seed % 977); gl.uniform1f(one.at('uScale'), layer.scale); gl.uniform1i(one.at('uKind'), KINDS.indexOf(layer.texture));
  ['uA', 'uB', 'uC'].forEach((name, i) => gl.uniform3fv(one.at(name), paint[i]!));
  gl.enable(gl.SCISSOR_TEST);
  for (let y = 0; y < canvas.height; y += 512) { gl.scissor(0, y, canvas.width, 512); gl.drawArrays(gl.TRIANGLES, 0, 3); await finished(gl); }
  const out = document.createElement('canvas'); out.width = canvas.width; out.height = canvas.height; out.getContext('2d')!.drawImage(canvas, 0, 0);
  closeGl(gl);
  return out;
}
