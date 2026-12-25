/** The 3D files that are read here. Kept apart so that asking costs the chat page nothing. */
export const MODEL_FILE = /\.(?:glb|gltf|stl|obj|ply|3mf)$/i;
/** 3D files only their own programs can open, and how to get a file out of them that can be read here. */
const OTHER: ReadonlyArray<[RegExp, string]> = [
  [/\.blend$/i, 'Blender: File, Export, glTF 2.0 (.glb)'],
  [/\.fbx$/i, 'open it in Blender (free) with File, Import, FBX, then File, Export, glTF 2.0 (.glb)'],
  [/\.(?:dae|3ds|x3d|abc)$/i, 'open it in Blender (free) with File, Import, then File, Export, glTF 2.0 (.glb)'],
  [/\.(?:usd[acz]?)$/i, 'open it in Blender (free) with File, Import, Universal Scene Description, then File, Export, glTF 2.0 (.glb)'],
  [/\.(?:step|stp|iges|igs|brep|sldprt|sldasm|ipt|iam|f3d|3dm|prt|x_t)$/i, 'export it from the CAD program as 3MF or STL, or as GLB where it offers that'],
  [/\.(?:skp)$/i, 'SketchUp: File, Export, 3D Model, GLB'],
  [/\.(?:max|ma|mb|c4d|ztl|zpr)$/i, 'export it from its own program as GLB, or as OBJ'],
];
export const OTHER_MODEL = /\.(?:blend|fbx|dae|3ds|x3d|abc|usd[acz]?|step|stp|iges|igs|brep|sldprt|sldasm|ipt|iam|f3d|3dm|prt|x_t|skp|max|ma|mb|c4d|ztl|zpr)$/i;
export const otherModelNote = (file: string) => `[The 3D file ${file} was not read: only the program that made it, or a converter, can open this kind. Say so plainly, do not guess what it shows, and tell the person how to get a file that is read here: ${OTHER.find(([kind]) => kind.test(file))?.[1]}. Then they attach that file.]`;
