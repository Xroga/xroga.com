/** The work on a 3D file that takes time. It runs in a worker beside the page, and in the page only where there are no workers. */
import { read3mf, readPly, toGlb } from './convert';
import { openModel, saveModel } from './glb';
import { lighter, type Lighter, type Lightness } from './lighter';
import { ModelFileError, readModel, readObj, readStl, type ModelInfo } from './modelFile';
import { compressed, unpack, type LoadDraco } from './unpack';

export type Ask = { do: 'read'; bytes: Uint8Array; file: string; /** Only its shapes are wanted, so nothing is measured. */ look?: boolean } | { do: 'lighter'; bytes: Uint8Array; how: Lightness } | { do: 'glb'; bytes: Uint8Array; file: string };
export interface Told { info?: ModelInfo; /** The model as a plain GLB, when the file itself is not one. */ plain?: Uint8Array; light?: Lighter }

export async function work(ask: Ask, loadDraco: LoadDraco): Promise<Told> {
  if (ask.do === 'lighter') return { light: lighter(ask.bytes, ask.how) };
  const kind = /\.(\w+)$/.exec(ask.file)?.[1]?.toLowerCase();
  const measure = (bytes: Uint8Array, file: string): ModelInfo => readModel(bytes, file, ask.do === 'read' && ask.look ? 0 : undefined);
  if (ask.do === 'glb') { const shapes = kind === 'stl' ? readStl(ask.bytes) : readObj(new TextDecoder().decode(ask.bytes)); return { plain: toGlb(shapes) }; }
  if (kind === 'ply' || kind === '3mf') {
    const plain = kind === 'ply' ? toGlb(readPly(ask.bytes)) : await read3mf(ask.bytes), info = measure(plain, 'model.glb');
    // A PLY does not say what it counts in.
    return { plain, info: { ...info, file: ask.file, kind, problems: info.problems.filter((item) => kind !== 'ply' || !/^glTF counts/.test(item)) } };
  }
  if (kind === 'fbx' || kind === 'dae' || kind === 'vox' || kind === 'usdz' || kind === 'usda' || kind === 'usd') {
    // These readers come only when such a file does.
    const { plain, left } = kind === 'fbx' ? await (await import('./fbx')).readFbx(ask.bytes) : kind === 'dae' ? (await import('./dae')).readDae(ask.bytes) : (await import('./voxUsd'))[kind === 'vox' ? 'readVox' : 'readUsd'](ask.bytes), info = measure(plain, 'model.glb');
    // A voxel model does not say what it counts in.
    return { plain, info: { ...info, file: ask.file, kind: kind === 'usd' || kind === 'usda' ? 'usdz' : kind, problems: [...info.problems.filter((item) => kind !== 'vox' || !/^glTF counts/.test(item)), ...left] } };
  }
  if (kind !== 'glb' && kind !== 'gltf') return { info: measure(ask.bytes, ask.file) };
  const open = (() => { try { return openModel(ask.bytes); } catch { return undefined; } })(), packed = open && compressed(open.json);
  if (packed) {
    let plain: Uint8Array | undefined, why = '';
    try { plain = await unpack(ask.bytes, loadDraco); } catch (error) { why = error instanceof Error ? error.message : ''; }
    if (plain) { const info = measure(plain, 'model.glb'); return { plain, info: { ...info, file: ask.file, kind, unpacked: packed } }; }
    const info = measure(ask.bytes, ask.file);
    if (/damaged/.test(why)) throw new ModelFileError(why);
    return { info };
  }
  return { info: measure(ask.bytes, ask.file), ...(kind === 'gltf' && open ? { plain: saveModel(open) } : {}) };
}
