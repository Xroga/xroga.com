"""Real exports, each with one known loss: blender -b --factory-startup --python-exit-code 1 --python scripts/computer/exportcheck-selftest.py -- <empty folder>"""
import bpy, os, runpy, sys
against = runpy.run_path(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../frontend/public/connect/scenecheck.py'))['against']
folder, failed = sys.argv[sys.argv.index('--') + 1], []


def box(name, at, size):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at)
    o = bpy.context.active_object
    o.name, o.scale = name, size
    return o


def case(what, make, *want, kind='glb', **options):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    make()
    path = os.path.join(folder, f'{len(done)}.{kind}')
    done.append(what)
    if kind == 'stl':
        bpy.ops.wm.stl_export(filepath=path, **options)
    else:
        bpy.ops.export_scene.gltf(filepath=path, **options)
    found = against(path)
    text = '\n'.join(found['lines'])
    ok = all(w in text for w in want) and bool(found['open']) == ('the same' not in ''.join(want))
    print(('PASS ' if ok else 'FAIL ') + what)
    if not ok:
        failed.append(what)


done = []


def chair():
    box('Seat', (0, 0, .45), (.45, .45, .04))
    for i, (x, y) in enumerate([(-.2, -.2), (.2, -.2), (-.2, .2), (.2, .2)]):
        box(f'Leg {i}', (x, y, .22), (.04, .04, .44))


def mirrored():
    o = box('Half', (1, 0, 0), (1, 1, 1))
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=True)
    o.modifiers.new('m', 'MIRROR')


def empty_part():
    chair()
    bpy.context.scene.collection.objects.link(bpy.data.objects.new('Handle', bpy.data.meshes.new('Handle')))


def rigged():
    arm = bpy.data.objects.new('Rig', bpy.data.armatures.new('Rig'))
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    for i in range(3):
        b = arm.data.edit_bones.new(f'B{i}')
        b.head, b.tail = (0, 0, i), (0, 0, i + 1)
        if i:
            b.parent = arm.data.edit_bones[f'B{i - 1}']
    bpy.ops.object.mode_set(mode='OBJECT')
    body = box('Body', (0, 0, 1.5), (.3, .3, 3))
    for i in range(3):
        body.vertex_groups.new(name=f'B{i}').add(range(8), 1 / 3, 'REPLACE')
    body.parent = arm
    body.modifiers.new('a', 'ARMATURE').object = arm
    arm.pose.bones['B1'].rotation_mode = 'XYZ'
    for frame, turn in ((1, 0), (49, .8)):
        arm.pose.bones['B1'].rotation_euler = (turn, 0, 0)
        arm.pose.bones['B1'].keyframe_insert('rotation_euler', frame=frame)


def hinge():
    box('Frame', (0, 0, 0), (1, .1, 2))
    door = box('Door', (.5, 0, 0), (1, .05, 2))
    for frame, turn in ((1, 0), (25, 1.5)):
        door.rotation_euler = (0, 0, turn)
        door.keyframe_insert('rotation_euler', frame=frame)


def face():
    o = box('Face', (0, 0, 0), (1, 1, 1))
    o.shape_key_add(name='Basis')
    o.shape_key_add(name='Smile').data[0].co.z = 2


def bevelled_face():
    face()
    bpy.context.active_object.modifiers.new('b', 'SUBSURF')


case('a chair arrives whole', chair, 'the same 5 parts', export_apply=True)
case('a chair for printing arrives whole', chair, 'the same 5 parts', kind='stl', apply_modifiers=True)
case('a mirrored half without its modifier', mirrored, 'Half has 12 triangles there and 24', 'export_apply=True', 'the size is')
case('the same with its modifier', mirrored, 'the same 1 parts', export_apply=True)
case('a part without faces', empty_part, 'Handle has no faces', export_apply=True)
case('a rigged figure keeps bones and motion', rigged, 'the same 1 parts')
case('a rigged figure exported without its motion', rigged, 'the motion lasts 0.00 s there and 2.00 s', export_animations=False)
case('a hinge keeps its motion', hinge, 'the same 2 parts', export_apply=True)
case('a face keeps its expressions', face, 'the same 1 parts', export_apply=True)
case('a face with a modifier loses them', bevelled_face, '1 of 1 shape keys', export_apply=True)
print('SELFTEST ' + ('FAILED: ' + '; '.join(failed) if failed else 'all passed'))
if failed:
    raise SystemExit(1)
