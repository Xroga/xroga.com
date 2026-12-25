/**
 * 3D models of the person's computer, measured, turned into GLB and made lighter in this page. No 3D program is needed, and the original stays.
 */
import type { ToolAnswer } from './agent';
import { placeFor, readBytes, writeBlob, type Call } from './fileBytes';
import { MODEL_FILE } from '@/lib/model3d/kinds';
import type { Ask, Told } from '@/lib/model3d/aside';

export interface ModelWork { aside(ask: Ask): Promise<Told>; describe(info: NonNullable<Told['info']>): string }
const share = (value: unknown) => typeof value === 'number' && value > 0 && value < 1 ? value : undefined;

export async function modelTool(args: Record<string, unknown>, call: Call, work?: ModelWork): Promise<ToolAnswer> {
  const path = typeof args.path === 'string' ? args.path.trim() : '';
  if (!MODEL_FILE.test(path)) return { ok: false, error: 'model needs path: a glb, gltf, fbx, dae, stl, obj, ply or 3mf file. Another kind is opened and exported by the program that made it, or by Blender.' };
  if (args.keep !== undefined && !share(args.keep)) return { ok: false, error: 'keep is the share of the triangles that stays, between 0 and 1, such as 0.5.' };
  try {
    const tools: ModelWork = work ?? { aside: (await import('@/lib/model3d/attached')).aside, describe: (await import('@/lib/model3d/modelFile')).describeModel };
    const file = path.split(/[\\/]/).pop()!, bytes = await readBytes(path, call), told = await tools.aside({ do: 'read', bytes, file });
    if (!told.info) throw new Error(`${file} could not be read as a 3D model.`);
    const about = tools.describe(told.info), whole = typeof args.to === 'string' && /\.glb$/i.test(args.to.trim()) ? args.to.trim().split(/[\\/]/).pop()! : '', wanted = typeof args.name === 'string' && args.name.trim() ? args.name.trim() : whole;
    if (!wanted && !share(args.keep)) return { ok: true, result: { about } };
    if (wanted && (!/^[^\\/:*?"<>|]+\.glb$/i.test(wanted))) return { ok: false, error: 'name is the new file without a folder and ends in .glb. To write another kind use Blender.' };
    let model = told.plain ?? (told.info.kind === 'glb' ? bytes : (await tools.aside({ do: 'glb', bytes, file })).plain);
    if (!model) throw new Error(`${file} could not be turned into GLB.`);
    let less: Record<string, unknown> = {};
    if (share(args.keep)) {
      // The share asked for decides; how far the surface moved for it is said, so the look can be judged.
      const light = (await tools.aside({ do: 'lighter', bytes: model, how: { keep: share(args.keep), limit: 1 } })).light;
      if (light && light.triangles < light.before) { model = light.bytes; less = { triangles: `${light.before} before, ${light.triangles} now`, moved: `the surface moved by at most ${(light.moved * 100).toFixed(2)}% of the model's size, by estimate` }; }
      else less = { note: 'No triangle could go without tearing the surface (often every face is hard-edged), so its shapes stayed as they were. Blender can remesh it or smooth it first.' };
    }
    // What was written is read again, so a damaged file is never handed over.
    const after = (await tools.aside({ do: 'read', bytes: model, file: 'model.glb' })).info;
    if (!after) throw new Error('The new model could not be read back, so it was not written.');
    const to = placeFor([path], args.to)(wanted || `${file.replace(/\.\w+$/, '')} light.glb`), blob = new Blob([model as BlobPart]), problem = await writeBlob(to, blob, call);
    return problem ? { ok: false, error: problem } : { ok: true, result: { made: [{ path: to, bytes: blob.size }], before: { bytes: bytes.length }, ...less, about: tools.describe(after) } };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'The 3D model could not be worked on.' };
  }
}
