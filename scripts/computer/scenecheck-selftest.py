"""Real Blender scenes with one known fault each: blender -b --factory-startup --python-exit-code 1 --python scripts/computer/scenecheck-selftest.py"""
import bpy, math, os, runpy, sys
from mathutils import Vector
check = runpy.run_path(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../frontend/public/connect/scenecheck.py'))['check']
failed = []


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
    bpy.context.scene.collection.objects.link(cam)
    cam.location = (0, -6, 1)
    cam.rotation_euler = (math.radians(85), 0, 0)
    bpy.context.scene.camera = cam
    sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN'))
    bpy.context.scene.collection.objects.link(sun)


def box(name, at, size, turn=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at, rotation=turn)
    o = bpy.context.active_object
    o.name, o.scale = name, size
    o.data.materials.append(bpy.data.materials.get('M') or bpy.data.materials.new('M'))
    return o


def table(short=0.0):
    box('Floor', (0, 0, -0.05), (8, 8, 0.1))
    box('Top', (0, 0, 0.72), (1.2, 0.7, 0.04))
    for i, (x, y) in enumerate([(-.5, -.3), (.5, -.3), (-.5, .3), (.5, .3)]):
        cut = short if i == 3 else 0
        box(f'Leg{i}', (x, y, 0.35 - cut / 2), (.05, .05, 0.7 - cut))


def expect(what, facts, *want, never=()):
    text = '\n'.join(facts['lines'])
    ok = all(w in text for w in want) and not any(n in text for n in never)
    print(('PASS ' if ok else 'FAIL ') + what)
    if not ok:
        failed.append(what)


faults = ('LOOSE', 'SHORT', 'LEANS', 'surface', 'jump', 'comes apart', 'foot slides', 'below the ground', 'almost', 'no material', 'outside', 'nothing moves')
fresh(); table()
expect('a right table has no fault', check(), 'all 6 parts are held', 'nothing open', never=faults)
fresh(); table(); box('Lamp', (0, 0, 1.24), (.1, .1, .4))
expect('a lamp 300 mm above the table', check(), 'LOOSE: Lamp', '300.0 mm apart', '-0.3000')
fresh(); table(short=0.002)
expect('a leg 2 mm short', check(tol=0.001), 'almost touching: Leg3 and Top, 2.0 mm')
fresh(); table(short=0.014); box('Rail', (0, .3, .3), (1, .03, .03))
expect('a leg 14 mm short that a rail still holds', check(), 'SHORT: Leg3 ends 14.0 mm before Top, which the other 3 like it reach', '+0.0140', '1 open', never=('LOOSE',))
fresh(); table(short=0.2); box('Rail', (0, .3, .3), (1, .03, .03))
expect('a leg that is short on purpose', check(), 'nothing open', never=('SHORT',))
fresh(); table(short=0.014); box('Top2', (.5, .3, .3), (.2, .2, .03))
expect('a part that holds another of the same kind is not short', check(), never=('SHORT',))
fresh(); box('Floor', (0, 0, -.05), (8, 8, .1)); box('BarA', (0, 0, .5), (1, .02, .02), (math.radians(45), 0, 0)); box('BarB', (0, 0, .5 + .02 * math.sqrt(2) + .01), (.02, 1, .02), (0, math.radians(45), 0))
expect('two bars that pass edge over edge, 10 mm', check(), '10.0 mm apart')
fresh(); box('Floor', (0, 0, -.05), (8, 8, .1)); box('Seat', (0, 0, .45), (.5, .5, .04))
for x in (-.2, .2):
    for y in (-.2, .2):
        box(f'L{x}{y}', (x, y, .215), (.04, .04, .43))
a = math.radians(14); mid = Vector((0, .23 + math.sin(a) * .25, .47 + math.cos(a) * .25))
box('PostL', mid + Vector((-.2, 0, 0)), (.04, .04, .5), (a, 0, 0)); box('PostR', mid + Vector((.2, 0, 0)), (.04, .04, .5), (-a, 0, 0))
expect('one back post leans the wrong way', check(), 'LEANS THE WRONG WAY: PostL is turned 14.0', never=('WRONG WAY: PostR', 'WRONG WAY: L'))
fresh(); table()
for i in range(4):
    o = bpy.data.objects[f'Leg{i}']; bpy.context.view_layer.objects.active = o
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.ops.object.transform_apply(); o.rotation_euler = (math.radians(20), 0, 0)
expect('parts turned around the world origin', check(), 'LIKELY CAUSE: Leg0')
fresh(); o = box('Broken', (0, 0, .5), (1, 1, 1)); o.data.flip_normals(); box('Floor', (0, 0, -.05), (8, 8, .1)); m = box('Mirror', (2, 0, .5), (-1, 1, 1))
expect('inside out and mirrored', check(), 'Broken is inside out', 'Mirror is mirrored')
fresh(); table(); far = box('Far', (3, -20, .05), (.1, .1, .1)); far.data.materials.clear()
bpy.data.objects['Floor'].scale = (60, 60, .1)
expect('outside the picture and without material', check(), 'outside the picture: Far', 'no material: Far')
fresh(); table(); c = box('Cup', (0, 0, .79), (.1, .1, .1))
for f, x in ((1, 0), (24, .4), (25, 3), (48, 3.1)):
    c.location.x = x; c.keyframe_insert('location', frame=f)
bpy.context.scene.frame_end = 48
expect('a cup that jumps off the table', check(frames=47), 'jump: Cup', 'before frame 25', 'comes apart: Cup and Top')
fresh(); box('Floor', (0, 0, -.05), (8, 8, .1)); box('Body', (0, 0, .5), (.5, .4, 1)); box('Arm', (.3, 0, .8), (.2, .15, .1))
h = box('Hand', (.3, 0, .72), (.12, .12, .12)); b = box('Ball', (0, -1, .1), (.2, .2, .2))
for f, x in ((1, .3), (20, .42), (40, .25)):
    h.location.x = x; h.keyframe_insert('location', frame=f)
for f, z in ((1, .1), (20, .6), (40, .1)):
    b.location.z = z; b.keyframe_insert('location', frame=f)
bpy.context.scene.frame_end = 40
expect('a hand that swings past its arm and a ball that bounces hold together', check(), never=('comes apart',))
fresh(); table(); c = box('Cup', (0, 0, .79), (.1, .1, .1)); c.keyframe_insert('location', frame=1); c.keyframe_insert('location', frame=40); bpy.context.scene.frame_end = 40
expect('keys that change nothing', check(), 'never change: Cup', 'nothing moves')


def walker(slide):
    fresh(); box('Floor', (0, 0, -.05), (20, 20, .1))
    arm = bpy.data.armatures.new('Rig'); rig = bpy.data.objects.new('Rig', arm); bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode='EDIT')
    for n, x in (('FootA', -.1), ('FootB', .1)):
        b = arm.edit_bones.new(n); b.head = (x, 0, .5); b.tail = (x, 0, 0)
    bpy.ops.object.mode_set(mode='OBJECT')
    for i, n in enumerate(('FootA', 'FootB')):
        pb = rig.pose.bones[n]
        for k in range(5):
            step = (k + i) // 2 * .4 if not slide else k * .2
            lift = .15 if (k + i) % 2 else 0
            pb.location = pb.bone.matrix_local.inverted().to_3x3() @ Vector((0, step, lift if not slide else 0)); pb.keyframe_insert('location', frame=1 + k * 10)
    bpy.context.scene.frame_end = 41


walker(True)
expect('feet that slide', check(frames=40), 'foot slides: Rig FootA', never=('nothing moves',))
walker(False)
expect('feet that step', check(frames=40), never=('foot slides', 'nothing moves', 'changes length'))
fresh(); table(); bpy.data.objects['Top'].hide_render = True
expect('a hidden part is not counted', check(), 'CHECK 5 parts', 'CHECK RESULT scene:')
fresh()
box('Seat', (0, 0, 0.5), (1, 1, 1))
bpy.data.objects.remove(bpy.context.scene.camera)
expect('lights without a camera cannot be rendered', check(), 'CHECK no camera is set')
bpy.data.objects.remove(bpy.data.objects['Sun'])
expect('a model alone is not faulty for having no camera', check(), 'CHECK a model without camera', never=('CHECK no camera',))
fresh(); g = box('Ground', (0, 0, 0), (4, 4, .1)); t = box('Tuft', (0, 0, 5), (.1, .1, .1)); t.parent = g; g.instance_type = 'VERTS'
expect('copies made by an instancer', check(), 'parts')
fresh(); box('Cushion', (0, 0, .5), (.44, .44, .1)); box('Floor', (0, 0, .4), (4, 4, .12))
bpy.ops.mesh.primitive_torus_add(major_radius=.5, minor_radius=.012, location=(0, 0, .5)); t = bpy.context.object; t.name = 'Piping'; t.scale = (.44, .44, .5)
expect('a seam that vanishes in what it runs around', check(), 'percent of Piping is inside Cushion', never=('of Cushion is inside',))
fresh(); box('Floor', (0, 0, -.05), (4, 4, .1)); box('Seat', (0, 0, .5), (.5, .5, .1)); box('Leg', (0, 0, .24), (.05, .05, .5))
expect('a leg let into a seat', check(), never=('mostly buried',))
print('SELFTEST ' + ('FAILED: ' + '; '.join(failed) if failed else 'all passed'))
if failed:
    raise SystemExit(1)
