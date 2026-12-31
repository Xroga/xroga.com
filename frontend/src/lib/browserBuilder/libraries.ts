/**
 * Open-source libraries an app may import by name. Each version here was imported and exercised in a real browser with
 * the three.js below; the model is told their real calls in the proven-3d-libraries skill. A plain page gets an import
 * map for the ones it uses, so `import { Tree } from '@dgreenheck/ez-tree'` runs in the preview and in the download.
 */
type BuildFiles = Record<string, string>;

import { WEB_LIBRARIES } from './webLibraries';
export const THREE_VERSION = '0.182.0';
const THREE = `https://cdn.jsdelivr.net/npm/three@${THREE_VERSION}/`;
const esm = (spec: string, external = 'three') => `https://esm.sh/${spec}${external ? `?external=${external}` : ''}`;

export const LIBRARIES: Readonly<Record<string, { version: string; url: string; licence: string }>> = {
  ...WEB_LIBRARIES,
  '@dgreenheck/ez-tree': { version: '1.1.0', licence: 'MIT', url: esm('@dgreenheck/ez-tree@1.1.0') },
  'three.terrain.js': { version: '3.1.1', licence: 'MIT', url: esm('three.terrain.js@3.1.1') },
  'manifold-3d': { version: '4.0.0', licence: 'Apache-2.0', url: 'https://cdn.jsdelivr.net/npm/manifold-3d@4.0.0/manifold.js' },
  // GSAP's own standard licence: free in a site, not in a tool that competes with its owner's animation builders.
  gsap: { version: '3.15.1', licence: 'GSAP-Standard', url: 'https://esm.sh/gsap@3.15.1' },
  'gsap/ScrollTrigger': { version: '3.15.1', licence: 'GSAP-Standard', url: 'https://esm.sh/gsap@3.15.1/ScrollTrigger' },
  lenis: { version: '1.3.32', licence: 'MIT', url: esm('lenis@1.3.32', '') },
  motion: { version: '15.0.4', licence: 'MIT', url: esm('motion@15.0.4', '') },
  '@babylonjs/core': { version: '9.40.0', licence: 'Apache-2.0', url: esm('@babylonjs/core@9.40.0', '') },
  playcanvas: { version: '2.25.0', licence: 'MIT', url: esm('playcanvas@2.25.0', '') },
  'pixi.js': { version: '8.24.0', licence: 'MIT', url: esm('pixi.js@8.24.0', '') },
  ogl: { version: '1.0.11', licence: 'Unlicense', url: esm('ogl@1.0.11', '') },
  phaser: { version: '4.3.0', licence: 'MIT', url: esm('phaser@4.3.0', '') },
  lucide: { version: '1.97.0', licence: 'ISC', url: esm('lucide@1.97.0', '') },
  postprocessing: { version: '6.39.6', licence: 'Zlib', url: esm('postprocessing@6.39.6') },
  n8ao: { version: '2.1.2', licence: 'CC0-1.0', url: esm('n8ao@2.1.2', 'three,postprocessing') },
  'three.quarks': { version: '0.18.0', licence: 'MIT', url: esm('three.quarks@0.18.0') },
  // three.quarks is built on this, and a build sometimes imports it by name.
  'quarks.core': { version: '0.18.0', licence: 'MIT', url: esm('quarks.core@0.18.0', '') },
  'three-mesh-bvh': { version: '0.10.1', licence: 'MIT', url: esm('three-mesh-bvh@0.10.1') },
  meshoptimizer: { version: '1.3.0', licence: 'MIT', url: esm('meshoptimizer@1.3.0', '') },
  '@dimforge/rapier3d-compat': { version: '0.21.0', licence: 'Apache-2.0', url: esm('@dimforge/rapier3d-compat@0.21.0', '') },
  'urdf-loader': { version: '0.13.1', licence: 'Apache-2.0', url: esm('urdf-loader@0.13.1') },
  '3d-tiles-renderer': { version: '0.5.5', licence: 'Apache-2.0', url: esm('3d-tiles-renderer@0.5.5') },
  '@gltf-transform/core': { version: '4.5.1', licence: 'MIT', url: esm('@gltf-transform/core@4.5.1', '') },
  'threejs-water-free': { version: '0.1.0', licence: 'MIT', url: 'https://cdn.jsdelivr.net/gh/baditaflorin/threejs-water-free@4a2dd82ed4391395553ca1e1c0a39ead0020ae88/src/index.js' },
  'physx-js-webidl': { version: '2.9.1', licence: 'MIT', url: 'https://cdn.jsdelivr.net/npm/physx-js-webidl@2.9.1/physx-js-webidl.mjs' },
  'three-pathfinding': { version: '1.3.0', licence: 'MIT', url: 'https://cdn.jsdelivr.net/npm/three-pathfinding@1.3.0/dist/three-pathfinding.module.js' },
  'three-bvh-csg': { version: '0.0.17', licence: 'MIT', url: 'https://cdn.jsdelivr.net/npm/three-bvh-csg@0.0.17/build/index.module.js' },
  'gltf-validator': { version: '2.0.0-dev.3.10', licence: 'Apache-2.0', url: esm('gltf-validator@2.0.0-dev.3.10', '') },
};

const BARE = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["']((?:@[\w.-]+\/)?[\w][\w.-]*(?:\/[^"']*)?)["']/g;
const OURS = /^(?:three(?:\/.*)?|xroga-[\w-]+)$/;

/** The bare names a plain app imports that an import map here can answer. */
export function importedLibraries(files: BuildFiles): string[] {
  const found = new Set<string>();
  for (const [name, text] of Object.entries(files)) {
    if (!/\.(?:m?js|html?)$/i.test(name)) continue;
    for (const [, spec] of text.matchAll(BARE)) if (spec && (LIBRARIES[spec] || (OURS.test(spec) && spec.startsWith('three')))) found.add(spec);
  }
  return [...found].sort();
}

const OUR_MAP = /<script type="importmap" data-xroga>.*?<\/script>\n/g;

/**
 * A page with no package.json and no import map of its own gets one for what it imports. The one written here is
 * marked, and written again after each change, so a library imported in a later edit resolves too.
 */
export function withImportMap(files: BuildFiles): BuildFiles {
  if (files['package.json'] !== undefined) return files;
  if (Object.values(files).some((text) => /<script[^>]+type\s*=\s*["']importmap["']/i.test(text.replace(OUR_MAP, '')))) return files;
  const used = importedLibraries(files);
  const imports: Record<string, string> = { three: `${THREE}build/three.module.js`, 'three/addons/': `${THREE}examples/jsm/`, 'three/': THREE };
  for (const spec of used) if (LIBRARIES[spec]) imports[spec] = LIBRARIES[spec]!.url;
  // A WebGPU page has one build of three for every name of it, so objects made by a library and by the page are the same kind.
  if (used.some((spec) => spec === 'three/webgpu' || spec === 'three/tsl' || spec === 'threejs-water-free')) {
    imports.three = imports['three/webgpu'] = `${THREE}build/three.webgpu.js`;
    imports['three/tsl'] = `${THREE}build/three.tsl.js`;
  }
  // n8ao draws through postprocessing, which it expects to find by name.
  if (imports.n8ao) imports.postprocessing = LIBRARIES.postprocessing!.url;
  // So does three-bvh-csg with three-mesh-bvh, at the version it was tried with.
  if (imports['three-bvh-csg']) imports['three-mesh-bvh'] ??= 'https://cdn.jsdelivr.net/npm/three-mesh-bvh@0.9.1/build/index.module.js';
  const map = used.length ? `<script type="importmap" data-xroga>${JSON.stringify({ imports })}</script>\n` : '';
  let out = files;
  for (const [name, text] of Object.entries(files)) {
    if (!/\.html?$/i.test(name)) continue;
    const bare = text.replace(OUR_MAP, '');
    const at = bare.search(/<script\b/i);
    const next = map && at >= 0 ? bare.slice(0, at) + map + bare.slice(at) : bare;
    if (next !== text) out = { ...out, [name]: next };
  }
  return out;
}
