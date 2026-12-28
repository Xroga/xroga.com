"""Checks a model in Blender, exports it, opens the export again and compares. Xroga's own code; NOT YET RUN IN BLENDER.

    blender --background --factory-startup model.blend --python-exit-code 1 --python check_model.py -- \
        --out model.glb --joint Leg_1,Seat --joint Back,Seat --size 0.5,0.5,0.9 --tolerance 0.001

Sizes are in Blender's units and axes (width, depth, height).
"""
import argparse
import json
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def surface(obj, depsgraph):
    """Corners in the space of the scene and triangles, with every modifier applied."""
    evaluated = obj.evaluated_get(depsgraph)
    mesh = evaluated.to_mesh()
    try:
        mesh.calc_loop_triangles()
        corners = [evaluated.matrix_world @ v.co for v in mesh.vertices]
        triangles = [tuple(t.vertices) for t in mesh.loop_triangles]
        uses = {}
        for polygon in mesh.polygons:
            for key in polygon.edge_keys:
                uses[key] = uses.get(key, 0) + 1
        return corners, triangles, sum(1 for n in uses.values() if n != 2)
    finally:
        evaluated.to_mesh_clear()


def read_parts():
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    parts = {}
    for obj in list(bpy.context.scene.objects):
        if obj.type in {'MESH', 'CURVE', 'SURFACE', 'FONT', 'META'} and not obj.hide_render:
            parts[obj.name] = surface(obj, depsgraph)
    return parts


def gap(a, b):
    """The shortest distance found between two surfaces, and the move of the first that closes it.

    Surfaces that cut each other give 0. Otherwise the corners of each are measured to the other, so a gap between two
    crossing edges is given slightly too large; touching.mjs is exact there.
    """
    tree_a, tree_b = (BVHTree.FromPolygons(p[0], p[1], all_triangles=True) for p in (a, b))
    if tree_a.overlap(tree_b):
        return 0.0, Vector()
    best, move = float('inf'), Vector()
    for corners, tree, sign in ((a[0], tree_b, 1), (b[0], tree_a, -1)):
        for corner in corners:
            place, _normal, _index, distance = tree.find_nearest(corner, best)
            if place is not None and distance < best:
                best, move = distance, (place - corner) * sign
    return best, move


def size_of(parts):
    corners = [c for part in parts.values() for c in part[0]]
    if not corners:
        return [0, 0, 0]
    return [max(c[k] for c in corners) - min(c[k] for c in corners) for k in range(3)]


def groups(parts, tolerance):
    names, left, found = list(parts), set(parts), []
    while left:
        start = next(name for name in names if name in left)
        left.discard(start)
        group, waiting = [start], [start]
        while waiting:
            here = waiting.pop()
            for other in [name for name in names if name in left]:
                if gap(parts[here], parts[other])[0] <= tolerance:
                    left.discard(other)
                    group.append(other)
                    waiting.append(other)
        found.append(group)
    return found


def main():
    args = argparse.ArgumentParser()
    args.add_argument('--out', required=True)
    args.add_argument('--joint', action='append', default=[])
    args.add_argument('--size')
    args.add_argument('--tolerance', type=float, default=0.001)
    args.add_argument('--groups', type=int, default=1, help='how many separate objects are meant')
    args.add_argument('--closed', action='store_true', help='every part must be closed, for printing')
    o = args.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])

    faults = []
    for mesh in list(bpy.data.meshes):
        if mesh.validate(verbose=True):
            faults.append(f'{mesh.name} had broken faces or edges')
    parts = read_parts()
    for name, (_corners, triangles, loose) in parts.items():
        if not triangles:
            faults.append(f'{name} has no faces and would be left out of the export')
        if o.closed and loose:
            faults.append(f'{name} is not closed: {loose} edges do not have two faces')
    whole = {name: part for name, part in parts.items() if part[1]}
    for joint in o.joint:
        a, b = joint.split(',')
        missing = [name for name in (a, b) if name not in whole]
        if missing:
            faults.append(f'{", ".join(missing)} is missing')
            continue
        distance, move = gap(whole[a], whole[b])
        if distance > o.tolerance:
            faults.append(f'{a} does not touch {b}: the gap is {distance:.4f}; move it by {", ".join(f"{v:.4f}" for v in move)}')
    found = groups(whole, o.tolerance)
    if len(found) != o.groups:
        faults.append(f'{len(found)} separate groups instead of {o.groups}: ' + ' | '.join(', '.join(g[:4]) for g in found[:6]))
    size = size_of(whole)
    if o.size:
        for word, is_now, wanted in zip(('width', 'depth', 'height'), size, map(float, o.size.split(','))):
            if abs(is_now - wanted) > max(o.tolerance, wanted * 0.02):
                faults.append(f'the {word} is {is_now:.4f} and should be {wanted}')

    bpy.ops.export_scene.gltf(filepath=o.out, export_format='GLB', export_apply=True)
    before = {name: len(part[1]) for name, part in whole.items()}
    materials = {m.name for m in bpy.data.materials if m.users}
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=o.out)
    again = read_parts()
    lost = sorted(set(before) - set(again))
    if lost:
        faults.append('missing in the exported file: ' + ', '.join(lost))
    for name in set(before) & set(again):
        if len(again[name][1]) != before[name]:
            faults.append(f'{name} has {len(again[name][1])} triangles in the exported file and {before[name]} here')
    if any(abs(a - b) > max(o.tolerance, a * 0.001) for a, b in zip(size, size_of(again))):
        faults.append(f'the exported size is {[round(v, 4) for v in size_of(again)]} and should be {[round(v, 4) for v in size]}')
    print('XROGA_MODEL ' + json.dumps({
        'ok': not faults, 'faults': faults, 'file': o.out, 'parts': before, 'size': [round(v, 4) for v in size],
        'materials_lost': sorted(materials - {m.name for m in bpy.data.materials}),
    }))
    if faults:
        raise SystemExit(1)


main()
