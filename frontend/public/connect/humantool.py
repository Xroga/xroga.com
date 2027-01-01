"""Xroga: a whole dressed, rigged person from a short description, with MPFB2 in Blender (4.2 or newer).

  blender -b --online-mode --python humantool.py -- list
  blender -b --online-mode --python humantool.py -- make person.json out

person.json, every key optional (0 to 1 unless said):
  {"gender": 0, "age": 0.5, "muscle": 0.5, "weight": 0.5, "height": 0.5, "proportions": 0.7,
   "race": {"african": 0, "asian": 0, "caucasian": 1}, "skin": "young_caucasian_female",
   "hair": "long01", "hair_colour": [0.08, 0.04, 0.02], "eyebrows": "eyebrow001",
   "clothes": ["female_elegantsuit01", "shoes01"], "rig": "game_engine", "render": true}
gender 0 is female and 1 male; age 0.5 is about 25 and 1 about 90. rig "default" is the richest (face, fingers).
Writes out/person.glb, out/person.blend and, unless render is false, out/front.png and out/face.png.
MPFB is GPL code used as an installed tool; the people it makes and the system asset pack are CC0.
The first run fetches the add-on from extensions.blender.org and, with --fetch-assets, the asset pack (268 MB).
"""
import importlib
import json
import os
import sys
import urllib.request
import zipfile

import bpy
from mathutils import Vector

PACK = 'https://files2.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip'


def stop(text):
    print('HUMAN FAILED ' + text)
    sys.exit(1)


def module():
    return next((name for name in bpy.context.preferences.addons.keys() if name.split('.')[-1] == 'mpfb'), None)


def enable():
    """The add-on, installed from Blender's own extension site when it is not there yet."""
    if module():
        return
    for repo in bpy.context.preferences.extensions.repos:
        try:
            bpy.ops.preferences.addon_enable(module=f'bl_ext.{repo.module}.mpfb')
        except Exception:
            continue
        if module():
            return
    if not bpy.app.online_access:
        stop('MPFB is not installed: run Blender with --online-mode, or install "MPFB" from Get Extensions')
    bpy.ops.extensions.repo_sync_all(use_active_only=False)
    for index, repo in enumerate(bpy.context.preferences.extensions.repos):
        if not repo.use_remote_url:
            continue
        try:
            bpy.ops.extensions.package_install(repo_index=index, pkg_id='mpfb')
        except Exception as problem:
            print(f'install from {repo.name}: {problem}')
        if module():
            bpy.ops.wm.save_userpref()
            return
    stop('MPFB could not be installed from extensions.blender.org')


def service(name, cls):
    for loaded in list(sys.modules):
        if loaded.endswith('mpfb.services.' + name):
            return getattr(sys.modules[loaded], cls)
    return getattr(importlib.import_module(f'{module()}.services.{name}'), cls)


def data_dir():
    return service('locationservice', 'LocationService').get_user_data()


def found(name, subdir, suffix):
    return service('assetservice', 'AssetService').find_asset_absolute_path(name + suffix, asset_subdir=subdir)


def have(subdir, suffix):
    names = set()
    for asset in service('assetservice', 'AssetService').list_mhclo_assets(subdir) if suffix == '.mhclo' else []:
        names.add(os.path.basename(str(asset))[:-len(suffix)])
    for root in (data_dir(),):
        for folder, _, files in os.walk(os.path.join(root, subdir)):
            names.update(f[:-len(suffix)] for f in files if f.endswith(suffix))
    return sorted(names)


def ensure_assets(fetch):
    if have('skins', '.mhmat'):
        return
    local = os.environ.get('XROGA_HUMAN_PACK', '')
    if not os.path.isfile(local):
        if not fetch:
            stop('the free asset pack (skins, hair, clothes; 268 MB, CC0) is not here: ask the person, then add --fetch-assets')
        local = os.path.join(bpy.app.tempdir, 'makehuman_system_assets_cc0.zip')
        urllib.request.urlretrieve(PACK, local)
    with zipfile.ZipFile(local) as archive:
        archive.extractall(data_dir())
    if not have('skins', '.mhmat'):
        stop('the asset pack was opened but no skins were found in it')


def bounds(objects):
    points = [o.matrix_world @ Vector(c) for o in objects if o.type == 'MESH' for c in o.bound_box]
    return (Vector((min(p[i] for p in points) for i in range(3))), Vector((max(p[i] for p in points) for i in range(3))))


def opaque(objects):
    """Blended materials draw the teeth through the face in a browser: cut-out for hair, solid for the rest."""
    for obj in objects:
        for slot in getattr(obj, 'material_slots', []):
            material = slot.material
            if not material or not material.use_nodes:
                continue
            cut = any(w in (obj.name + material.name).lower() for w in ('hair', 'brow', 'lash'))
            shader = next((n for n in material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            # Hair and skin as shiny as plastic are the first thing that reads as made by a machine.
            if shader:
                what = (obj.name + material.name).lower()
                rough = 0.68 if 'hair' in what else 0.5 if obj.name.lower().endswith(('body', 'base', 'basemesh')) or 'skin' in what or 'young' in what or 'middleage' in what or 'old_' in what else None
                if rough:
                    shader.inputs['Roughness'].default_value = rough
                    shader.inputs['Specular IOR Level'].default_value = 0.25 if 'hair' in what else 0.4
            if shader and not cut:
                for link in list(shader.inputs['Alpha'].links):
                    material.node_tree.links.remove(link)
                shader.inputs['Alpha'].default_value = 1.0
            elif shader and shader.inputs['Alpha'].links:
                link = shader.inputs['Alpha'].links[0]
                source = link.from_socket
                material.node_tree.links.remove(link)
                step = material.node_tree.nodes.new('ShaderNodeMath')
                step.operation = 'GREATER_THAN'
                step.inputs[1].default_value = 0.4
                material.node_tree.links.new(source, step.inputs[0])
                material.node_tree.links.new(step.outputs[0], shader.inputs['Alpha'])


def tint(obj, colour):
    for slot in obj.material_slots:
        material = slot.material
        if not material or not material.use_nodes:
            continue
        shader = next((n for n in material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if not shader or not shader.inputs['Base Color'].links:
            continue
        source = shader.inputs['Base Color'].links[0].from_socket
        image = getattr(source.node, 'image', None)
        if not image:
            continue
        # A new image, so the colour is in the exported file and not only in Blender's shader.
        copy = image.copy()
        pixels = list(copy.pixels)
        for i in range(0, len(pixels), 4):
            light = 0.35 + 1.3 * (pixels[i] * 0.3 + pixels[i + 1] * 0.59 + pixels[i + 2] * 0.11)
            pixels[i], pixels[i + 1], pixels[i + 2] = (min(1.0, colour[c] * light) for c in range(3))
        copy.pixels = pixels
        copy.pack()
        source.node.image = copy


def pictures(objects, out):
    low, high = bounds(objects)
    centre, tall = (low + high) / 2, high.z - low.z
    scene = bpy.context.scene
    camera = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
    scene.collection.objects.link(camera)
    scene.camera = camera
    for place, energy, size in ((( -1.6, -2.0, 2.2), 90, 1.5), ((2.0, -1.2, 1.4), 35, 2.5), ((0.6, 1.8, 2.4), 70, 1.0)):
        light = bpy.data.objects.new('light', bpy.data.lights.new('light', 'AREA'))
        light.data.energy, light.data.size = energy, size
        light.location = Vector(place)
        light.rotation_euler = (centre - light.location).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(light)
    world = scene.world or bpy.data.worlds.new('world')
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.16, 0.17, 0.19, 1)
    scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in {e.identifier for e in type(scene.render).bl_rna.properties['engine'].enum_items} else 'BLENDER_EEVEE_NEXT'
    for name, target, span, size in (('front', centre, tall * 1.08, (800, 1200)), ('face', Vector((centre.x, centre.y, high.z - tall * 0.09)), tall * 0.24, (900, 900))):
        camera.data.lens = 85
        distance = span * 85 / 36
        camera.location = target + Vector((0, -distance, 0))
        camera.rotation_euler = (target - camera.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.resolution_x, scene.render.resolution_y = size
        scene.render.filepath = os.path.join(out, name + '.png')
        bpy.ops.render.render(write_still=True)
        print('picture ' + scene.render.filepath)


def make(spec, out, fetch):
    ensure_assets(fetch)
    Human = service('humanservice', 'HumanService')
    Target = service('targetservice', 'TargetService')
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    macro = Target.get_default_macro_info_dict()
    for key in macro:
        if key != 'race' and key in spec:
            macro[key] = float(spec[key])
    if 'gender' not in spec:
        macro['gender'] = 0.0
    if spec.get('race'):
        macro['race'] = {k: float(spec['race'].get(k, 0)) for k in ('african', 'asian', 'caucasian')}
    body = Human.create_human(macro_detail_dict=macro)
    male = macro['gender'] > 0.5
    people = max(macro['race'], key=macro['race'].get)
    age = 'old' if macro['age'] > 0.75 else 'middleage' if macro['age'] > 0.62 else 'young'
    skin = spec.get('skin') or f"{age}_{people}_{'male' if male else 'female'}"
    path = found(skin, 'skins', '.mhmat') or stop(f'no skin {skin}; skins: {", ".join(have("skins", ".mhmat"))}')
    Human.set_character_skin(path, body, skin_type='GAMEENGINE')
    rig = spec.get('rig', 'game_engine')
    if rig:
        Human.add_builtin_rig(body, rig)
    wanted = [('eyes', 'low-poly', 'Eyes'), ('eyebrows', spec.get('eyebrows', 'eyebrow001'), 'Eyebrows'), ('eyelashes', 'eyelashes01', 'Eyelashes'),
              ('teeth', 'teeth_base', 'Teeth'), ('tongue', 'tongue01', 'Tongue'), ('hair', spec.get('hair', 'short02' if male else 'long01'), 'Hair')]
    for name in spec.get('clothes', ['male_casualsuit01' if male else 'female_casualsuit01', 'shoes01']):
        wanted.append(('clothes', name, 'Clothes'))
    for subdir, name, kind in wanted:
        if not name:
            continue
        path = found(name, subdir, '.mhclo')
        if not path:
            print(f'no {subdir} called {name}; there are: {", ".join(have(subdir, ".mhclo"))}')
            continue
        before = set(bpy.data.objects)
        Human.add_mhclo_asset(path, body, asset_type=kind, material_type='GAMEENGINE')
        if kind in ('Hair', 'Eyebrows') and spec.get('hair_colour'):
            for new in set(bpy.data.objects) - before:
                tint(new, spec['hair_colour'])
    # What is hidden under clothes and the helper shapes are removed, or they show through in other programs.
    Export = service('exportservice', 'ExportService')
    Objects = service('objectservice', 'ObjectService')
    root = Export.create_character_copy(body, name_suffix='_out')
    base = Objects.find_object_of_type_amongst_nearest_relatives(root, 'Basemesh')
    Export.bake_modifiers_remove_helpers(base, bake_masks=True, bake_subdiv=False, remove_helpers=True, also_proxy=True)
    originals = {body.parent or body, *Objects.get_list_of_children(body.parent or body), body}
    for obj in originals:
        if obj.name in bpy.data.objects:
            bpy.data.objects.remove(obj)
    keep = [root, *Objects.get_list_of_children(root)]
    opaque(keep)
    os.makedirs(out, exist_ok=True)
    for image in bpy.data.images:
        if image.size[0] > 2048:
            image.scale(2048, int(2048 * image.size[1] / image.size[0]))
    glb = os.path.join(out, 'person.glb')
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', export_image_format='WEBP', export_animations=False)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, 'person.blend'))
    meshes = [o for o in keep if o.type == 'MESH']
    print(f"HUMAN READY {glb}  {os.path.getsize(glb) / 1e6:.1f} MB, {sum(len(o.data.polygons) for o in meshes)} faces, "
          f"{sum(len(o.data.bones) for o in keep if o.type == 'ARMATURE')} bones, skin {skin}")
    if spec.get('render', True):
        pictures(meshes, out)


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    fetch = '--fetch-assets' in args
    args = [a for a in args if a != '--fetch-assets']
    if not args or args[0] not in ('list', 'make') or (args[0] == 'make' and len(args) != 3):
        stop('write: -- list, or -- make person.json out [--fetch-assets]')
    enable()
    if args[0] == 'list':
        ensure_assets(fetch)
        for subdir, suffix in (('skins', '.mhmat'), ('hair', '.mhclo'), ('clothes', '.mhclo'), ('eyebrows', '.mhclo')):
            print(f'{subdir}: {", ".join(have(subdir, suffix))}')
        return
    with open(args[1], encoding='utf-8') as file:
        spec = json.load(file)
    make(spec, os.path.abspath(args[2]), fetch)


main()
