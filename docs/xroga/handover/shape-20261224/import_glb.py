"""Puts a .glb into an empty Blender file and saves it: blender --background --python import_glb.py -- in.glb out.blend
Not run by its writer: Blender was not installed there."""
import sys
import bpy

source, target = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=source)
meshes = [item for item in bpy.context.scene.objects if item.type == "MESH"]
if not meshes:
    sys.exit("The file holds no meshes")
bpy.context.view_layer.update()
for item in meshes:
    print(item.name, [round(value * 1000, 1) for value in item.dimensions], "mm")
bpy.ops.wm.save_as_mainfile(filepath=target)
