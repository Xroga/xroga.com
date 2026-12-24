/**
 * An attached 3D model as modules of the app that is built with it. The model's bytes are never sent to the server or
 * written by the AI model: the browser puts them in when the code asks for them.
 */
import type { BuildFiles } from '../browserBuilder/loop';
import type { ModelInfo } from './modelFile';
import { RESTORE, type Range } from './squeeze';

export interface HeldModel { name: string; info: ModelInfo; packed?: string[]; plain: boolean; /** How its numbers were put in order, to be undone on loading. */ ranges?: Range[] }
/** Models read in this page. Nothing is stored: a build keeps its own copy, and before that the file is attached again. */
const held = new Map<string, HeldModel>();

export function holdModel(model: HeldModel): void {
  held.set(model.name, model);
  if (held.size > 6) held.delete(held.keys().next().value!);
}

const text = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

function modelFiles(model: HeldModel, path: string): BuildFiles {
  const { info, packed: pieces = [], plain } = model, folder = path.slice(0, path.length - `${model.name}.js`.length);
  const names = info.parts.map((part) => part.loaded);
  const more = pieces.slice(1).map((piece, index) => [`${folder}${model.name}-${index + 2}.js`, `// 3D model ${text(info.file)}, piece ${index + 2}. Written by Xroga and kept whole: never rewrite it.\nexport default "${piece}";\n`] as const);
  const head = `// 3D model ${text(info.file)}: parts ${text(names.slice(0, 60))}, materials ${text(info.materials.slice(0, 40).map((item) => item.name))}. Written by Xroga and kept whole: import { loadModel, modelUrl, parts, materials, animations } from it, and never rewrite it.\n`;
  return Object.fromEntries([[path, `${head}${more.map((_, index) => `import piece${index + 2} from './${model.name}-${index + 2}.js';\n`).join('')}const parts = ${text(names)};\nconst names = ${text(info.names)};\nconst materials = ${text(info.materials.map((item) => item.name))};\nconst animations = ${text(info.animations.map((item) => item.name))};\nconst packed = "${pieces[0]}"${more.map((_, index) => ` + piece${index + 2}`).join('')};
${model.ranges?.length ? `const order = ${text(model.ranges)};\n/** Puts the numbers back as they were in the file. */\n${RESTORE}\n` : ''}let held, address;
/** The file's bytes, unpacked once. */
function loadModel() {
  return (held = held || (async () => {
    const bytes = Uint8Array.from(atob(packed), (c) => c.charCodeAt(0));
    ${model.ranges?.length ? 'const file =' : 'return'} ${plain ? 'bytes.buffer' : "await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()"};${model.ranges?.length ? '\n    return restore(new Uint8Array(file), order).buffer;' : ''}
  })());
}
/** An address for loaders that want one. */
function modelUrl() {
  return (address = address || loadModel().then((bytes) => URL.createObjectURL(new Blob([bytes], { type: 'model/gltf-binary' }))));
}
export { loadModel, modelUrl, parts, materials, animations };
`], ...more]);
}

/** The build with each attached model its files ask for, placed where they look for it. */
export function withModels(files: BuildFiles): BuildFiles {
  if (!held.size) return files;
  let out = files;
  for (const [from, body] of Object.entries(files)) {
    if (!/\.(?:[cm]?[jt]sx?|html?|vue|svelte|astro)$/i.test(from) || !body.includes('xroga-model-')) continue;
    for (const [, spec, name] of body.matchAll(/["']((?:\.{1,2}\/|@\/|\/)?(?:[^"'\s]*\/)?(xroga-model-[a-z0-9-]+))(?:\.js)?["']/g)) {
      const model = held.get(name!);
      if (!model?.packed) continue;
      const parts = spec!.startsWith('@/') ? ['src'] : spec!.startsWith('/') ? [] : from.split('/').slice(0, -1);
      for (const step of spec!.replace(/^@\/|^\//, '').split('/')) { if (step === '..') parts.pop(); else if (step !== '.') parts.push(step); }
      const path = `${parts.join('/')}.js`;
      if (out[path] === undefined) out = { ...out, ...modelFiles(model, path) };
    }
  }
  return out;
}

/**
 * Names the code asks a model for that the model does not have: nothing fails when the page opens, and the option, part
 * or movement simply never works.
 */
export function wrongModelNames(files: BuildFiles, base: BuildFiles = {}): string[] {
  const modules = Object.entries(files).filter(([path]) => /(?:^|\/)xroga-model-[a-z0-9-]*[a-z-]\w*\.js$/.test(path) && /^const parts = /m.test(files[path]!));
  if (!modules.length) return [];
  const listed = (kind: string) => new Set(modules.flatMap(([, body]) => { try { return JSON.parse(new RegExp(`^const ${kind} = (\\[.*\\]);$`, 'm').exec(body)![1]!) as string[]; } catch { return []; } }));
  const known = { nodes: listed('names'), materials: listed('materials'), actions: listed('animations') };
  const code = Object.entries(files).filter(([path]) => /\.[cm]?[jt]sx?$/i.test(path) && !/(?:^|\/)xroga-/.test(path));
  const all = code.map(([, body]) => body).join('\n'), problems: string[] = [];
  for (const [path, body] of code) {
    if (body === base[path] || !/xroga-model-|useGLTF|GLTFLoader/.test(all)) continue;
    const asked = [
      ...Array.from(body.matchAll(/getObjectByName\(\s*(["'`])([^"'`$]+)\1\s*\)/g), (match) => ['nodes', match[2]!] as const),
      ...(/\{[^}]*\b(?:nodes|materials)\b[^}]*\}\s*=\s*useGLTF/.test(body) ? Array.from(body.matchAll(/(?<![\w.])(nodes|materials)(?:\.([A-Za-z_$][\w$]*)|\[\s*["']([^"']+)["']\s*\])/g), (match) => [match[1] as 'nodes' | 'materials', (match[2] ?? match[3])!] as const) : []),
      ...(/\{[^}]*\bactions\b[^}]*\}\s*=\s*useAnimations/.test(body) ? Array.from(body.matchAll(/(?<![\w.])(actions)(?:\.([A-Za-z_$][\w$]*)|\[\s*["']([^"']+)["']\s*\])/g), (match) => ['actions', (match[2] ?? match[3])!] as const) : []),
    ];
    for (const [kind, name] of asked) {
      // A shape with several materials is loaded as numbered copies of its name.
      if (known[kind].has(name) || (kind === 'nodes' && known.nodes.has(name.replace(/_\d+$/, ''))) || (kind === 'nodes' && (name === 'Scene' || new RegExp(`name\\s*[=:]\\s*\\{?\\s*["'\`]${name.replace(/[^\w ]/g, '\\$&')}["'\`]`).test(all)))) continue;
      const word = kind === 'nodes' ? 'part' : kind === 'materials' ? 'material' : 'animation', has = [...(kind === 'nodes' ? listed('parts') : known[kind])];
      const text = `${path} asks the model for the ${word} “${name}”, which it does not have. ${has.length ? `Its ${word}s are: ${has.slice(0, 40).join(', ')}.` : `It has no ${word}s.`}`;
      if (!problems.includes(text)) problems.push(text);
    }
  }
  return problems;
}
