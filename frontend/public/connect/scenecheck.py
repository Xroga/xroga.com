# Xroga scene check: measures a 3D scene or model in one Blender start, and changes nothing.
#   blender -b scene.blend --python scenecheck.py -- [--only Chair,Leg] [--tol 0.001] [--frames 24] [--json out.json]
#   blender -b --factory-startup --python scenecheck.py -- model.glb      (glb gltf obj stl fbx ply usd usda usdc usdz)
#   blender -b scene.blend --python scenecheck.py -- --against model.glb     what the exported file lost of the scene: parts, faces, size, bones, motion
# Inside a script that builds the scene, after the last object is made:
#   import runpy; runpy.run_path(r'...\scenecheck.py')['check'](only=None)     gives a dict; ['open'] counts what is to be put right
# Every line that starts with CHECK is a measurement. What was not measured is said, never passed over.
import bpy, json, math, os, re, sys, time
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

SHAPES = {'MESH', 'CURVE', 'SURFACE', 'FONT', 'META'}
MOST_POLYGONS = 1500000
# What is almost always a fault. The other lines are facts to read. A lamp may hang free on purpose: that is for the answer to say.
OPEN = tuple('CHECK ' + kind for kind in ('LEANS', 'LOOSE', 'SHORT', 'surface', 'picture file not found', 'no camera', 'no light', 'jump', 'below the ground',
                                          'comes apart', 'foot slides', 'bone changes', 'nothing moves', 'has keys', 'no visible shape', 'lost in the file'))


class Part:
    """One visible thing, in world space, as it is after its modifiers."""

    def __init__(self, name, obj):
        self.name, self.obj = name, obj
        self.verts, self.polys, self.tree = [], [], None

    def add(self, mesh, matrix):
        base = len(self.verts)
        self.verts.extend(matrix @ v.co for v in mesh.vertices)
        self.polys.extend(tuple(base + i for i in p.vertices) for p in mesh.polygons)

    def close(self):
        self.tree = BVHTree.FromPolygons(self.verts, self.polys) if self.polys else None
        self.at = np.array(self.verts, dtype=float)
        self.lo, self.hi = Vector(self.at.min(axis=0)), Vector(self.at.max(axis=0))
        self.box = (*self.lo, *self.hi)
        self.size = (self.hi - self.lo).length
        self.mid = (self.lo + self.hi) / 2


def gather(only=None, animated_only=None):
    """All visible parts. Copies made by an instancer count as one part, under the instancer's name."""
    dg = bpy.context.evaluated_depsgraph_get()
    parts, skipped, total = {}, [], 0
    for inst in dg.object_instances:
        ob = inst.object
        if ob.type not in SHAPES or not (inst.show_self or inst.is_instance):
            continue
        owner = (inst.parent.original if inst.is_instance and inst.parent else ob.original)
        if owner.hide_render or (only and not any(k.lower() in owner.name.lower() for k in only)):
            continue
        if animated_only is not None and owner.name not in animated_only:
            continue
        try:
            mesh = ob.to_mesh()
        except RuntimeError:
            continue
        if mesh is None:
            continue
        if mesh.vertices and mesh.polygons:
            total += len(mesh.polygons)
            if total > MOST_POLYGONS:
                if owner.name not in skipped:
                    skipped.append(owner.name)
                total -= len(mesh.polygons)
            else:
                parts.setdefault(owner.name, Part(owner.name, owner)).add(mesh, inst.matrix_world.copy())
        ob.to_mesh_clear()
    for p in parts.values():
        p.close()
    return parts, skipped


def box_gap(a, b):
    ax, ay, az, aX, aY, aZ = a.box
    bx, by, bz, bX, bY, bZ = b.box
    x, y, z = max(0.0, ax - bX, bx - aX), max(0.0, ay - bY, by - aY), max(0.0, az - bZ, bz - aZ)
    return math.sqrt(x * x + y * y + z * z)


def gap(a, b, limit=1e18):
    """Smallest distance between two surfaces and the two points it is between; 0 when they cross.
    Starts from the nearest corner, then steps from surface to surface, so edges that pass each other count too."""
    if a.tree is None or b.tree is None:
        return None
    if box_gap(a, b) == 0 and a.tree.overlap(b.tree):
        return 0.0, None, None
    best = (limit, None, None)
    for p, q, turned in ((a, b, False), (b, a, True)):
        step = max(1, len(p.verts) // 20000)
        spots = p.at[::step]
        # corners farther from the other's box than the best so far cannot be nearer to its surface
        off = np.linalg.norm(np.maximum(0, np.maximum(np.array(q.lo) - spots, spots - np.array(q.hi))), axis=1)
        order = np.argsort(off, kind='stable')
        for i in order:
            if off[i] >= best[0]:
                break
            v = p.verts[i * step]
            hit, _, _, d = q.tree.find_nearest(v, best[0])
            if hit is not None and d < best[0]:
                best = (d, hit.copy(), v.copy()) if turned else (d, v.copy(), hit.copy())
    if best[1] is None:
        return None
    d, on_a, on_b = best
    for _ in range(24):
        near_a = a.tree.find_nearest(on_b)
        near_b = b.tree.find_nearest(near_a[0])
        if near_b[3] >= d - 1e-9:
            break
        d, on_a, on_b = near_b[3], near_a[0].copy(), near_b[0].copy()
    return d, on_a, on_b


class Sight:
    """How wide a gap must be before anyone can see it: 1.5 percent of the smaller part, and at least 2.5 dots of the picture when
    there is a camera. A tolerance given by hand is used as it is. A coaster 1 mm above a table is not a fault."""

    def __init__(self, tol, exact):
        self.tol, self.exact, self.dot = tol, exact, None
        scene, cam = bpy.context.scene, bpy.context.scene.camera
        if cam and cam.type == 'CAMERA' and not exact:
            wide = max(scene.render.resolution_x, scene.render.resolution_y) * scene.render.resolution_percentage / 100
            self.eye = cam.matrix_world.translation.copy()
            self.flat = cam.data.ortho_scale / wide if cam.data.type == 'ORTHO' else None
            self.dot = 2 * math.tan(cam.data.angle / 2) / wide if cam.data.type == 'PERSP' else 0

    def least(self, a, b):
        if self.exact:
            return self.tol
        small = a if a.size < b.size else b
        dots = 0.0
        if self.dot is not None:
            dots = 2.5 * (self.flat or self.dot * max(0.0, (small.mid - self.eye).length - small.size / 2))
        return max(self.tol, 0.015 * small.size, dots)


def pairs(parts, reach):
    names = sorted(parts, key=lambda n: parts[n].lo.x)
    for i, n in enumerate(names):
        a = parts[n]
        for m in names[i + 1:]:
            b = parts[m]
            if b.lo.x > a.hi.x + reach:
                break
            if box_gap(a, b) <= reach:
                yield n, m


def joined(parts, sight):
    tol = max([sight.tol] + [sight.least(a, a) for a in parts.values()])
    touch = {n: set() for n in parts}
    near = {}
    for n, m in pairs(parts, tol * 3):
        enough = sight.least(parts[n], parts[m])
        if box_gap(parts[n], parts[m]) > enough * 3:
            continue
        g = gap(parts[n], parts[m], enough * 3)
        if g is None:
            continue
        if g[0] <= enough:
            touch[n].add(m)
            touch[m].add(n)
        else:
            near[(n, m)] = g
    left, groups = set(parts), []
    while left:
        todo = [left.pop()]
        group = set(todo)
        while todo:
            hit = touch[todo.pop()] & left
            left -= hit
            group |= hit
            todo += hit
        groups.append(group)
    return touch, near, sorted(groups, key=len, reverse=True)


def mm(x):
    return f'{x * 1000 * bpy.context.scene.unit_settings.scale_length:.1f} mm'


def names(items, most=8):
    items = sorted(items)
    return ', '.join(items[:most]) + (f' and {len(items) - most} more' if len(items) > most else '')


def turned_other_way(part, others, sight):
    """True angle of a tilted part that would meet more neighbours when its lean is the other way round."""
    ob = part.obj
    if ob is None or part.size == 0:
        return None
    turn = ob.matrix_world.to_euler('XYZ')
    def meets(p):
        out = set()
        for o in others:
            least = sight.least(p, o)
            if box_gap(p, o) <= least and (gap(p, o, least * 1.01) or (1e18,))[0] <= least:
                out.add(o.name)
        return out
    now = meets(part)
    best = None
    for axis in range(3):
        lean = math.degrees(turn[axis])
        if not 0.5 < abs(lean) < 89.5:
            continue
        other = turn.copy()
        other[axis] = -turn[axis]
        change = other.to_matrix().to_4x4() @ turn.to_matrix().to_4x4().inverted()
        at = ob.matrix_world.translation
        trial = Part(part.name, None)
        trial.verts = [at + change @ (v - at) for v in part.verts]
        trial.polys = part.polys
        trial.close()
        then = meets(trial)
        # it must keep everything it meets now: a stem among leaves meets some other leaf at any angle
        if (len(then) >= len(now) + 2 or (not now and then)) and now <= then and (best is None or len(then) > best[2]):
            best = ('XYZ'[axis], lean, len(then), len(now), then)
    return best


def swung(part, tol):
    world = part.obj.matrix_world
    away = max(max(part.lo[i], -part.hi[i], 0) for i in range(3))
    return world.translation.length < 1e-6 and away > tol and world.to_quaternion().angle > math.radians(.5)


def short_of(parts, touch, skip):
    """A part that ends just before something all its likes reach: one leg of four that stops under the seat, although a rail still holds it."""
    kind = {n: re.sub(r'[\W_\d]+', '', n).lower() for n in parts}
    likes = {}
    for n in parts:
        likes.setdefault(kind[n], []).append(n)
    found = []
    for kin in likes.values():
        if len(kin) < 3 or len(kin) > 60:
            continue
        for n in kin:
            others = [k for k in kin if k != n]
            for m in set.intersection(*(touch[k] for k in others)) - touch[n] - set(kin):
                most = parts[n].size * 0.1
                # a branch that misses one tuft of leaves and holds another is not short
                if n in skip or m in skip or any(kind[t] == kind[m] for t in touch[n]) or box_gap(parts[n], parts[m]) > most:
                    continue
                d = gap(parts[n], parts[m], most)
                if d and d[1] is not None:
                    found.append((d, n, m, len(others)))
    return sorted(found, key=lambda f: -f[0][0])


def structure(parts, sight, say, facts):
    tol = sight.tol
    touch, near, groups = joined(parts, sight)
    floor = min(p.lo.z for p in parts.values())
    loose = [g for g in groups if min(parts[n].lo.z for n in g) > floor + tol]
    facts['groups'] = [sorted(g) for g in groups]
    if not loose:
        say(f'CHECK joined: all {len(parts)} parts are held, directly or through others, by what stands lowest ({'within ' + mm(tol) if sight.exact else 'or by a gap too small to see'})')
    leans = {}
    every, lows, highs = list(parts), np.array([p.lo for p in parts.values()]), np.array([p.hi for p in parts.values()])
    for n, p in parts.items():
        spread = sorted(p.hi[i] - p.lo[i] for i in range(3))
        if spread[2] < 2 * spread[1]:
            continue
        away = np.linalg.norm(np.maximum(0, np.maximum(np.array(p.lo) - highs, lows - np.array(p.hi))), axis=1)
        around = [parts[every[i]] for i in np.nonzero(away <= p.size)[0] if every[i] != n]
        if len(around) > 60:
            continue
        wrong = turned_other_way(p, around, sight)
        if wrong:
            leans[n] = wrong
    # a part that is held already leans wrongly only when a part that hangs free would join it once that one is right
    leaning = {n for n, w in leans.items() if not w[3] or any(not v[3] and n in v[4] for v in leans.values())}
    for n in sorted(leaning):
        axis, lean, then, now, _ = leans[n]
        say(f'CHECK LEANS THE WRONG WAY: {n} is turned {lean:.1f} degrees about {axis} and meets {now} other parts; at {-lean:.1f} degrees it would meet {then}')
        facts.setdefault('leans', []).append({'part': n, 'axis': axis, 'degrees': round(lean, 2), 'meets': now, 'would_meet': then})
    # an origin left behind at (0, 0, 0) makes every later turn swing the part away: one cause behind many loose parts
    astray = [n for n in sorted(parts) if swung(parts[n], tol)] if loose or leaning else []
    if astray:
        say(f'CHECK LIKELY CAUSE: {names(astray)} turned around the world origin (0, 0, 0) instead of their own middle, because their origin was left there. In a script this comes from transform_apply without location=False, rotation=False before the turn. Correct that first and measure again')
        facts['swung'] = astray
    told = []
    for g in loose:
        if g <= leaning:
            facts.setdefault('loose', []).append({'parts': sorted(g), 'gap': None, 'between': None})
            continue
        rest = [n for n in parts if n not in g]
        best = None
        for n in g:
            for m in sorted(rest, key=lambda k: box_gap(parts[n], parts[k])):
                if best and box_gap(parts[n], parts[m]) >= best[0][0]:
                    break
                d = gap(parts[n], parts[m], best[0][0] if best else 1e18)
                if d and d[1] is not None and (best is None or d[0] < best[0][0]):
                    best = (d, n, m)
        text = f'CHECK LOOSE: {names(g)} touches nothing that stands on the ground'
        if best:
            (d, a, b), n, m = best
            move = b - a
            text += f'; nearest are {n} and {m}, {mm(d)} apart, closed by moving it ({move.x:+.4f}, {move.y:+.4f}, {move.z:+.4f})'
        told.append((best[0][0] if best else 0, text))
        facts.setdefault('loose', []).append({'parts': sorted(g), 'gap': best[0][0] if best else None, 'between': best[1:] if best else None})
    for _, text in sorted(told, reverse=True)[:12]:
        say(text)
    if len(told) > 12:
        say(f'CHECK and {len(told) - 12} more loose with smaller gaps')
    if loose and leaning:
        say(f'CHECK put the leaning parts right first: {names(leaning)}; then measure again, the rest may be joined by that')
    short = short_of(parts, touch, set().union(*loose, leaning))
    for (d, a, b), n, m, count in short[:10]:
        move = b - a
        say(f'CHECK SHORT: {n} ends {mm(d)} before {m}, which the other {count} like it reach; closed by ({move.x:+.4f}, {move.y:+.4f}, {move.z:+.4f}). Correct its length or place where it is worked out')
    facts['short'] = [[n, m, d[0]] for d, n, m, _ in short]
    close = [(d[0], *sorted((n, m))) for (n, m), d in near.items() if sight.exact]
    for d, n, m in sorted(close)[:10]:
        say(f'CHECK almost touching: {n} and {m}, {mm(d)} apart')
    facts['almost'] = [[n, m, d] for d, n, m in sorted(close)]
    return touch


def buried(parts, touch, say, facts):
    """A part that is nearly all inside another and shows through it in small places only: a seam drawn round on a square cushion."""
    found = []
    for n, p in parts.items():
        for m in touch[n]:
            q = parts[m]
            if q.size < p.size * 0.8 or box_gap(p, q) > 0 or q.tree is None:
                continue
            step = max(1, len(p.verts) // 200)
            spots = p.verts[::step]
            ways = (Vector((0.31, 0.17, 0.93)), Vector((-0.83, 0.41, -0.37)))
            hidden = 0
            for i, v in enumerate(spots):
                if i == 40 and hidden < 16:
                    break
                odd = 0
                for way in ways:
                    at, hits = v, 0
                    while hits < 40:
                        hit = q.tree.ray_cast(at, way)
                        if hit[0] is None:
                            break
                        hits, at = hits + 1, hit[0] + way * (q.size * 1e-6)
                    odd += hits % 2
                hidden += odd == 2
            share = hidden / len(spots)
            if 0.75 < share < 0.995 and len(spots) > 20:
                found.append((n, m, share))
    for n, m, share in found[:8]:
        say(f'CHECK mostly buried: {share * 100:.0f} percent of {n} is inside {m}, the rest shows through it in small places (right for a screw, peg or leg; a seam or trim has to follow the surface, a thing in a room or doorway needs that space cut out)')
    facts['buried'] = [[n, m, round(s, 3)] for n, m, s in found]


def surfaces(parts, say, facts):
    seen, bad = set(), {}
    for n, p in parts.items():
        ob = p.obj
        if ob.type != 'MESH' or ob.data.name in seen:
            continue
        seen.add(ob.data.name)
        me = ob.data
        count, corners = len(me.polygons), len(me.loops)
        area, start, total = np.empty(count), np.empty(count, int), np.empty(count, int)
        loop = np.empty(corners, int)
        me.polygons.foreach_get('area', area); me.polygons.foreach_get('loop_start', start); me.polygons.foreach_get('loop_total', total)
        me.loops.foreach_get('vertex_index', loop)
        flat = int((area < 1e-12).sum())
        after = np.arange(1, corners + 1)
        after[start + total - 1] = start
        to = loop[after]
        low, high = np.minimum(loop, to), np.maximum(loop, to)
        _, which, uses = np.unique(low.astype(np.int64) * (len(me.vertices) + 1) + high, return_inverse=True, return_counts=True)
        forward = np.bincount(which.ravel(), weights=loop < to, minlength=len(uses))
        open_edges, many = int((uses == 1).sum()), int((uses > 2).sum())
        turned = int(((uses == 2) & (forward != 1)).sum())
        lone = len(me.vertices) - len(np.unique(loop))
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get('co', co)
        said = []
        if not np.isfinite(co).all():
            said.append('has corners that are not numbers')
        if flat:
            said.append(f'{flat} faces without area')
        if many:
            said.append(f'{many} edges shared by more than two faces')
        if turned:
            said.append(f'{turned} edges where neighbouring faces point opposite ways')
        if lone:
            said.append(f'{lone} corners that belong to no face')
        if not open_edges and not many and not turned and me.polygons:
            co = co.reshape(-1, 3)
            first = np.repeat(start, total)
            fan = (np.arange(corners) > first) & (after != first)   # a face as triangles round its first corner
            volume = np.einsum('ij,ij->', co[loop[first[fan]]], np.cross(co[loop[fan]], co[to[fan]]))
            if volume < 0:
                said.append('is inside out')
        if ob.matrix_world.determinant() < 0:
            said.append('is mirrored by a negative scale')
        if said:
            bad[n] = said + ([f'{open_edges} open edges'] if open_edges else [])
    for n, said in list(bad.items())[:20]:
        say(f'CHECK surface: {n} ' + ', '.join(said))
    facts['surfaces'] = bad


def looks(parts, say, facts):
    bare, no_uv = [], []
    for n, p in parts.items():
        ob = p.obj
        slots = [s.material for s in getattr(ob, 'material_slots', [])]
        if not any(slots):
            bare.append(n)
        for m in filter(None, slots):
            nodes = m.node_tree.nodes if m.node_tree else []
            if ob.type == 'MESH' and not ob.data.uv_layers and any(x.type == 'TEX_IMAGE' and x.image and not x.inputs['Vector'].is_linked for x in nodes):
                no_uv.append(n)
    lost = [i.name for i in bpy.data.images if i.users and i.source in {'FILE', 'SEQUENCE', 'MOVIE'} and not i.packed_file and i.filepath
            and '<UDIM>' not in i.filepath and not os.path.exists(bpy.path.abspath(i.filepath, library=i.library))]
    if bare:
        say(f'CHECK no material: {names(bare)}')
    if lost:
        say(f'CHECK picture file not found: {names(lost)}')
    if no_uv:
        say(f'CHECK picture material but no UV map: {names(set(no_uv))}')
    facts.update(bare=bare, lost=lost, no_uv=sorted(set(no_uv)))


def framing(parts, say, facts):
    scene = bpy.context.scene
    cam = scene.camera
    if cam is None:
        # A file with neither is a model that somebody saved to use elsewhere, or a scene that is not finished yet.
        if any(o.type in {'CAMERA', 'LIGHT'} for o in scene.objects):
            say('CHECK no camera is set, so nothing can be rendered')
        else:
            say('CHECK a model without camera or lights: ready to use elsewhere, not to render')
        return
    # one tree of all faces: asking Blender goes through every object for every line of sight
    corners, faces_of, owner = [], [], []
    for n, p in parts.items():
        base = len(corners)
        corners.extend(p.verts)
        faces_of.extend(tuple(base + i for i in f) for f in p.polys)
        owner.extend([n] * len(p.polys))
    whole = BVHTree.FromPolygons(corners, faces_of)
    eye = cam.matrix_world.translation
    straight = cam.data.type == 'PERSP'
    out, cut, hidden = [], [], []
    # the same place in the picture as bpy_extras' world_to_camera_view gives, for many points at once
    inverse = np.array(cam.matrix_world.normalized().inverted())
    left, right, bottom, top = (f(getattr(v, k) for v in cam.data.view_frame(scene=scene)) for k, f in (('x', min), ('x', max), ('y', min), ('y', max)))
    ahead = -cam.data.view_frame(scene=scene)[0].z
    everything = max((p.hi - p.lo).length for p in parts.values())
    for n, p in parts.items():
        step = max(1, len(p.verts) // 400)
        seen = p.at[::step] @ inverse[:3, :3].T + inverse[:3, 3]
        depth = -seen[:, 2]
        scale = np.where(depth > 0, depth, 1) / ahead if straight else 1
        inside = (depth > 0) & (seen[:, 0] >= left * scale) & (seen[:, 0] <= right * scale) & (seen[:, 1] >= bottom * scale) & (seen[:, 1] <= top * scale)
        if not inside.any():
            # a wall or floor larger than the picture has its corners outside and still fills it
            if p.size < everything * 0.5:
                out.append(n)
            continue
        if not inside.all() and p.size < everything * 0.5:
            cut.append(n)
        if straight:
            # places on its faces, largest first: the corners of a rail are often inside what it is fixed to
            faces = p.polys if len(p.polys) <= 4000 else p.polys[::len(p.polys) // 4000]
            faces = sorted(faces, key=lambda f: -(p.verts[f[1]] - p.verts[f[0]]).cross(p.verts[f[2]] - p.verts[f[0]]).length)[:24]
            pts = [sum((p.verts[i] for i in f), Vector()) / len(f) for f in faces]
            pts += [(q + p.verts[i]) / 2 for q, f in zip(pts[:8], faces) for i in f]
            blocker = {}
            for v in pts:
                way = v - eye
                far = way.length
                near = cam.data.clip_start
                _, _, face, _ = whole.ray_cast(eye + way.normalized() * near, way.normalized(), far - near)
                if face is None or owner[face] == n:
                    blocker = None
                    break
                blocker[owner[face]] = blocker.get(owner[face], 0) + 1
            if blocker:
                hidden.append(f'{n} (behind {max(blocker, key=blocker.get)})')
    if out:
        say(f'CHECK outside the picture: {names(out)}')
    if cut:
        say(f'CHECK cut by the edge of the picture: {names(cut)}')
    if hidden:
        say(f'CHECK not seen from the camera (may be right): {names(hidden)}')
    lit = any(o.type == 'LIGHT' and not o.hide_render for o in scene.objects) or (scene.world is not None) or any(
        x.type == 'EMISSION' or (x.type == 'BSDF_PRINCIPLED' and x.inputs['Emission Strength'].default_value > 0)
        for m in bpy.data.materials if m.node_tree for x in m.node_tree.nodes)
    if not lit:
        say('CHECK no light: the render would be black')
    facts.update(outside=out, cut=cut, hidden=hidden)


def moves(ob):
    while ob:
        data = ob.animation_data
        shape = getattr(ob.data, 'shape_keys', None) if ob.data else None
        if (data and (data.action or data.nla_tracks or data.drivers)) or (shape and shape.animation_data):
            return True
        if ob.constraints or any(m.type in {'ARMATURE', 'CLOTH', 'SOFT_BODY', 'FLUID', 'MESH_CACHE', 'NODES', 'HOOK', 'WAVE', 'OCEAN'} for m in ob.modifiers):
            return True
        if ob.rigid_body and ob.rigid_body.type == 'ACTIVE':
            return True
        ob = ob.parent
    return False


def linked(a, b, touching):
    """Whether two parts still hold together through others."""
    near = {}
    for n, m in touching:
        near.setdefault(n, []).append(m)
        near.setdefault(m, []).append(n)
    seen, todo = {a}, [a]
    while todo:
        for n in near.get(todo.pop(), ()):
            if n not in seen:
                seen.add(n)
                todo.append(n)
    return b in seen


def motion(only, sight, count, still, firm, say, facts):
    """What an animation does over its whole length: parts that never move, jump, come apart or go through the floor; feet that slide."""
    scene, tol = bpy.context.scene, sight.tol
    first, last, was = scene.frame_start, scene.frame_end, scene.frame_current
    movers = {o.name for o in scene.objects if o.type in SHAPES and moves(o)}
    bones = [o for o in scene.objects if o.type == 'ARMATURE' and o.pose]
    if last <= first or not (movers or bones or (scene.camera and moves(scene.camera))):
        return
    step = max(1, round((last - first) / max(1, count)))
    frames = sorted(set(range(first, last + 1, step)) | {last})
    # physics is only right when every frame before it was worked out
    if any(o.rigid_body or any(m.type in {'CLOTH', 'SOFT_BODY', 'FLUID'} for m in o.modifiers) for o in scene.objects):
        walk = range(first, last + 1)
    else:
        walk = frames
    path, low, tips, cam, held = {}, {}, {}, [], None
    apart, fps = {}, scene.render.fps / scene.render.fps_base
    floor = min(p.lo.z for p in still.values())
    for f in walk:
        scene.frame_set(f)
        if f not in frames:
            continue
        parts, _ = gather(only)
        for n, p in parts.items():
            path.setdefault(n, []).append((f, p.mid, p.size))
            low.setdefault(n, []).append((f, p.lo.z))
        live = {n: p for n, p in parts.items() if n in movers}
        if live and len(parts) <= 400:
            touch = {}
            for n, m in pairs(parts, max(sight.least(p, p) for p in parts.values())):
                if n in live or m in live:
                    least = sight.least(parts[n], parts[m])
                    g = gap(parts[n], parts[m], least * 1.01) if box_gap(parts[n], parts[m]) <= least else None
                    if g and g[0] <= least:
                        touch[tuple(sorted((n, m)))] = True
            if held is None:
                held = set(touch)
            for pair in held & set(touch):   # a foot that steps, a ball that bounces: they meet again
                apart.pop(pair, None)
            for pair in held - set(touch):
                # a hand that leaves the hip is still held by its arm
                if pair not in apart and not linked(*pair, set(touch) | {p for p in firm if not (p[0] in live or p[1] in live)}):
                    apart[pair] = f
        for rig in bones:
            for b in rig.pose.bones:
                tips.setdefault((rig.name, b.name), []).append((f, rig.matrix_world @ b.tail, (rig.matrix_world @ b.tail - rig.matrix_world @ b.head).length, rig.matrix_world @ b.head))
        if scene.camera:
            cam.append(scene.camera.evaluated_get(bpy.context.evaluated_depsgraph_get()).matrix_world.translation.copy())
    scene.frame_set(was)
    say(f'CHECK animation: frames {first} to {last} at {fps:g} per second, {(last - first + 1) / fps:.2f} s, measured at {len(frames)} frames')
    moved = {n for n, t in path.items() if max((b[1] - t[0][1]).length + abs(b[2] - t[0][2]) for b in t) > tol / 4}
    stuck = [n for n in movers if n in path and n not in moved]
    if stuck:
        say(f'CHECK has keys, a rig or physics but its place and size never change: {names(stuck)}')
    if not moved and not any((x[1] - t[0][1]).length > tol / 4 for t in tips.values() for x in t) and not any((c - cam[0]).length > tol / 4 for c in cam):
        say('CHECK nothing moves from the first frame to the last')
    for n in moved:
        t = path[n]
        steps = [((b[1] - a[1]).length, b[0]) for a, b in zip(t, t[1:])]
        usual = sorted(s for s, _ in steps)[len(steps) // 2]
        big = max(steps)
        if len(steps) > 4 and big[0] > max(usual * 12, t[0][2] * 0.5):
            say(f'CHECK jump: {n} moves {mm(big[0])} just before frame {big[1]}, usually {mm(usual)}')
        under = min(low[n], key=lambda x: x[1])
        if under[1] < floor - tol * 4:
            say(f'CHECK below the ground: {n} reaches {mm(floor - under[1])} under it at frame {under[0]}')
    for (n, m), f in sorted(apart.items(), key=lambda x: x[1])[:12]:
        say(f'CHECK comes apart: {n} and {m} touch at frame {frames[0]} and no longer at frame {f}')
    facts['motion'] = {'frames': frames, 'stuck': stuck, 'apart': [[n, m, f] for (n, m), f in apart.items()]}
    # a foot is any bone end that rests at the lowest height its rig reaches; while it rests it should stay where it is
    for rig in bones:
        ends = {b: t for (r, b), t in tips.items() if r == rig.name and not rig.pose.bones[b].children}
        if not ends:
            continue
        heights = [v.z for (r, _), t in tips.items() if r == rig.name for x in t for v in (x[1], x[3])]
        ground, height = min(heights), max(heights) - min(heights)
        for b, t in ends.items():
            slide, worst = 0.0, None
            for a, c in zip(t, t[1:]):
                if a[1].z < ground + height * 0.015 and c[1].z < ground + height * 0.015:
                    d = math.hypot(c[1].x - a[1].x, c[1].y - a[1].y)
                    if d > slide:
                        slide, worst = d, c[0]
            if slide > height * 0.03:
                say(f'CHECK foot slides: {rig.name} {b} moves {mm(slide)} along the ground just before frame {worst} while it stands')
        for (r, b), t in tips.items():
            if r == rig.name:
                a, c = min(x[2] for x in t), max(x[2] for x in t)
                if a > 0 and c / a > 1.05 and not rig.pose.bones[b].bbone_segments > 1:
                    say(f'CHECK bone changes length: {rig.name} {b} between {mm(a)} and {mm(c)}')


def check(only=None, tol=None, frames=24, out=None, name=None):
    began = time.time()
    lines, facts = [], {}

    def say(text):
        lines.append(text)
        print(text, flush=True)
    bpy.context.view_layer.update()
    parts, skipped = gather(only)
    if not parts:
        say('CHECK no visible shape' + (f' with {", ".join(only)} in its name' if only else ' in this scene'))
        facts.update(open=1, lines=lines)
        return facts
    sizes = sorted(p.size for p in parts.values())
    exact = bool(tol)
    tol = tol or sizes[len(sizes) // 4] * 0.003
    lo = [min(p.lo[i] for p in parts.values()) for i in range(3)]
    hi = [max(p.hi[i] for p in parts.values()) for i in range(3)]
    unit = bpy.context.scene.unit_settings.scale_length
    say(f'CHECK {len(parts)} parts, {sum(len(p.polys) for p in parts.values())} faces, together ' + ' x '.join(f'{(h - l) * unit:.3f}' for l, h in zip(lo, hi)) + ' m')
    if skipped:
        say(f'CHECK not measured, too many faces: {names(skipped)}; name parts with --only to measure them')
    sight = Sight(tol, exact)
    firm = structure(parts, sight, say, facts)
    buried(parts, firm, say, facts)
    surfaces(parts, say, facts)
    looks(parts, say, facts)
    # A model file has no camera or lights of its own: those belong to the program that shows it.
    if not only and not name:
        framing(parts, say, facts)
    motion(only, sight, frames, parts, {tuple(sorted((n, m))) for n in firm for m in firm[n]}, say, facts)
    facts['open'] = sum(line.startswith(OPEN) for line in lines)
    name = name or os.path.basename(bpy.data.filepath) or 'scene'
    say(f'CHECK RESULT {name}: ' + (f"{facts['open']} open" if facts['open'] else 'nothing open') + f' ({time.time() - began:.1f} s)')
    facts['lines'] = lines
    if out:
        with open(out, 'w', encoding='utf-8') as f:
            json.dump(facts, f, indent=1)
    return facts


def load(path, apart=True):
    kind = path.rsplit('.', 1)[-1].lower()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = 'METRIC'
    how = {'glb': bpy.ops.import_scene.gltf, 'gltf': bpy.ops.import_scene.gltf, 'fbx': bpy.ops.import_scene.fbx, 'obj': bpy.ops.wm.obj_import,
           'stl': bpy.ops.wm.stl_import, 'ply': bpy.ops.wm.ply_import, 'usd': bpy.ops.wm.usd_import, 'usda': bpy.ops.wm.usd_import,
           'usdc': bpy.ops.wm.usd_import, 'usdz': bpy.ops.wm.usd_import}.get(kind)
    if how is None:
        sys.exit(f'CHECK cannot read a .{kind} file')
    try:
        how(filepath=os.path.abspath(path))
    except RuntimeError as problem:
        sys.exit(f'CHECK the file cannot be opened: {str(problem).strip()}\nCHECK RESULT {os.path.basename(path)}: 1 open')

    # Some files (STL most of all) hold everything as one mesh: its separate pieces are what can hang free.
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    if apart and len(meshes) == 1 and len(meshes[0].data.polygons) <= MOST_POLYGONS:
        bpy.ops.object.select_all(action='DESELECT')
        meshes[0].select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.mesh.separate(type='LOOSE')


def outline():
    """What an exported file has to hold of the open scene."""
    bpy.context.view_layer.update()
    parts, skipped = gather()
    rate = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
    shown = [o for o in bpy.context.scene.objects if o.type == 'MESH' and not o.hide_render]
    return dict(faces={n: sum(len(f) - 2 for f in p.polys) for n, p in parts.items()}, skipped=skipped,
                size=[max(p.hi[i] for p in parts.values()) - min(p.lo[i] for p in parts.values()) for i in range(3)] if parts else [0, 0, 0],
                empty=[o.name for o in shown if o.name not in parts and o.name not in skipped and not o.data.polygons and not o.modifiers],
                bones=sum(len(o.data.bones) for o in bpy.context.scene.objects if o.type == 'ARMATURE'),
                shapes=sum(len(o.data.shape_keys.key_blocks) - 1 for o in shown if o.data.shape_keys),
                seconds=max((a.frame_range[1] - a.frame_range[0] for a in bpy.data.actions), default=0) / rate)


def against(path):
    """Opens an exported file after the scene it came from and says what is no longer the same. The open scene is closed."""
    lines, before = [], outline()

    def say(text):
        lines.append(text)
        print(text, flush=True)
    load(path, apart=False)
    after, kind = outline(), path.rsplit('.', 1)[-1].lower()
    if before['skipped'] or after['skipped']:
        say(f"CHECK too many faces to compare all of it: {names(before['skipped'] or after['skipped'])}")
    for name in before['empty']:
        say(f'CHECK lost in the file: {name} has no faces, so no program shows it')
    # These kinds hold one nameless surface.
    if kind in ('stl', 'ply'):
        was, now = sum(before['faces'].values()), sum(after['faces'].values())
        if was != now:
            say(f'CHECK lost in the file: {now} of {was} triangles')
    else:
        plain = lambda n: re.sub(r'[^0-9a-z]', '', n.lower())
        there = {plain(n): f for n, f in after['faces'].items()}
        for n, f in before['faces'].items():
            if plain(n) not in there:
                say(f'CHECK lost in the file: {n} is not in it')
            elif there[plain(n)] != f:
                say(f'CHECK lost in the file: {n} has {there[plain(n)]} triangles there and {f} in the scene' + (' (a modifier was not applied: export_apply=True)' if there[plain(n)] < f and kind in ('glb', 'gltf') else ''))
    big = max(before['size']) or 1
    if any(abs(a - b) > max(big * .002, 1e-5) for a, b in zip(before['size'], after['size'])):
        say('CHECK lost in the file: the size is ' + ' x '.join(f'{v:.4f}' for v in after['size']) + ' there and ' + ' x '.join(f'{v:.4f}' for v in before['size']) + ' in the scene')
    if kind in ('glb', 'gltf', 'fbx', 'usd', 'usda', 'usdc', 'usdz'):
        if after['bones'] < before['bones']:
            say(f"CHECK lost in the file: {before['bones'] - after['bones']} of {before['bones']} bones")
        if after['shapes'] < before['shapes']:
            say(f"CHECK lost in the file: {before['shapes'] - after['shapes']} of {before['shapes']} shape keys")
        if abs(after['seconds'] - before['seconds']) > .05:
            say(f"CHECK lost in the file: the motion lasts {after['seconds']:.2f} s there and {before['seconds']:.2f} s in the scene")
    count = len([line for line in lines if line.startswith(OPEN)])
    say(f"CHECK RESULT {os.path.basename(path)} against the scene: " + (f'{count} open' if count else f"the same {len(before['faces'])} parts, size and motion"))
    return dict(open=count, lines=lines)


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

    def option(name, default=None):
        return args[args.index(name) + 1] if name in args else default
    model = args[0] if args and not args[0].startswith('--') else None
    if option('--against'):
        sys.exit(1 if against(option('--against'))['open'] else 0)
    if model:
        load(model)
    which = option('--only')
    check(only=[w.strip() for w in which.split(',')] if which else None, tol=float(option('--tol') or 0) or None,
          frames=int(option('--frames', 24)), out=option('--json'), name=os.path.basename(model) if model else None)
