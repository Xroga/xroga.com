# Xroga sculpt.py - living and soft shapes in Blender without a window: creatures, people, plants, rocks, cloth-like and melted forms.
# Free to use and change (MIT). It sets no style: every shape, size and colour is yours. Needs only Blender 4.4 or newer.
#
#   import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
#   from sculpt import *
#   b = Body(detail=0.02)                                        # metres between two points of the skin; smaller = finer and slower
#   b.limb('spine', [(0,2,1),(0,0,1.3),(0,-1.5,1.6)], [.1,(.5,.6),.2])  # a smooth line; radius, or (side, up) for a flat or tall section
#   b.limb('arm', [...], [...], mirror=True, blend=.1)           # mirror: also at -x. blend: how softly it grows out of the rest
#   b.ball((0,-2,1.7), (.2,.3,.2)); b.cut([...], [...])          # a lump (muscle, brow, cheek); a groove or hollow (mouth, nostril, eye socket)
#   skin = b.skin('Body', material)                              # one closed surface, whatever crosses
#   scales(skin, size=.05, where=lambda s: s.up > -.3)           # real overlapping plates that follow the body from head to tail
# Front is -Y, up is Z, sizes in metres.
import bpy, bmesh, math, random, sys, time
import numpy as np
from mathutils import Vector, Matrix
from mathutils.kdtree import KDTree

_V = lambda p: np.array(p, dtype=np.float32)
def _unit(a): return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)

def smooth_line(points, values=None, steps=8):
    """A soft line through the points (and values beside them). Returns places, values and directions."""
    p = _V(points); n = len(p)
    v = None if values is None else _V([list(r) if hasattr(r, '__len__') else [r, r] for r in values])
    if v is not None and len(v) != n:
        v = np.stack([np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(v)), v[:, i]) for i in range(v.shape[1])], 1)
    if n < 2: raise ValueError('a line needs two points or more')
    both = p if v is None else np.concatenate([p, v], 1)
    pad = np.concatenate([[2 * both[0] - both[1]], both, [2 * both[-1] - both[-2]]])
    out = []
    for i in range(n - 1):
        a, b, c, d = pad[i:i + 4]
        for t in np.linspace(0, 1, steps, endpoint=False):
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out = _V(out + [both[-1]])
    q = out[:, :3]
    r = None if v is None else np.maximum(out[:, 3:], 1e-4)
    return q, r, _unit(np.gradient(q, axis=0))

def _flip(points): return [(-p[0], p[1], p[2]) for p in points]

def noise(p, size=1.0, seed=0, octaves=4):
    """Soft irregularity between -1 and 1 for many places at once; the same seed gives the same."""
    p = np.asarray(p, dtype=np.float64) / size; total = np.zeros(len(p)); weight = 1.0; all_ = 0.0
    for o in range(octaves):
        q = p * 2 ** o + seed * 17.3; i = np.floor(q).astype(np.int64); f = q - i; f = f * f * (3 - 2 * f); s = 0
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1):
                    h = (i[:, 0] + dx) * 374761393 + (i[:, 1] + dy) * 668265263 + (i[:, 2] + dz) * 2147483647 + seed * 1274126177 + o * 971
                    h = (h ^ (h >> 13)) * 1274126177; h = ((h ^ (h >> 16)) & 0xFFFFFF) / 0xFFFFFF
                    s = s + h * (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
        total += (s * 2 - 1) * weight; all_ += weight; weight *= .5
    return total / all_

class Surface:
    """What is known of every point: co (place), normal, up (how much it faces up, -1..1), limb (name), along (0 start .. 1 end of
    its limb, or along the longest side of another part), dir (towards the end), radius (how thick it is there). All are numpy arrays, for where= and paint."""
    pass

class Body:
    def __init__(self, detail=0.02): self.detail = detail; self.parts = []; self.lines = {}
    def _line(self, name, points, radii, frame=None):
        q, r, t = smooth_line(points, radii); self.lines[name] = (q, r, t)
        return q, r, t
    def limb(self, name, points, radii, blend=0.08, mirror=False):
        for side in ((0, 1) if mirror else (0,)):
            full = name + ('.R' if side else '.L') if mirror else name
            q, r, t = self._line(full, _flip(points) if side else points, radii)
            self.parts.append(('add', q, r, t, blend))
        return self
    def ball(self, center, radii, blend=0.08, turn=(0, 0, 0), mirror=False):
        radii = radii if hasattr(radii, '__len__') else (radii,) * 3
        for side in ((0, 1) if mirror else (0,)):
            c = _flip([center])[0] if side else center; e = (turn[0], -turn[1], -turn[2]) if side else turn
            self.parts.append(('ball', _V(c), _V(radii), np.array(Matrix.Rotation(e[2], 3, 'Z') @ Matrix.Rotation(e[1], 3, 'Y') @ Matrix.Rotation(e[0], 3, 'X'), dtype=np.float32), blend))
        return self
    def cut(self, points, radii, blend=0.03, mirror=False):
        for side in ((0, 1) if mirror else (0,)):
            q, r, t = smooth_line(_flip(points) if side else points, radii)
            self.parts.append(('cut', q, r, t, blend))
        return self
    def _tube(self, q, r, t, low, h, shape, reach):
        """Distance to a line of changing thickness on the part of the grid it can reach."""
        lo = np.maximum(((q - r.max(1, keepdims=True) - reach).min(0) - low) // h, 0).astype(int)
        hi = np.minimum(((q + r.max(1, keepdims=True) + reach).max(0) - low) // h + 2, shape).astype(int)
        if (hi <= lo).any(): return None
        field = np.full(hi - lo, 1e3, dtype=np.float32)
        for a, b, ra, rb, ta in zip(q[:-1], q[1:], r[:-1], r[1:], t[:-1]):
            big = max(ra.max(), rb.max()) + reach
            l = np.maximum((np.minimum(a, b) - big - low) // h, lo).astype(int); m = np.minimum((np.maximum(a, b) + big - low) // h + 2, hi).astype(int)
            if (m <= l).any(): continue
            g = np.stack(np.meshgrid(*[low[i] + h * np.arange(l[i], m[i], dtype=np.float32) for i in range(3)], indexing='ij'), -1)
            ab = b - a; k = np.clip(((g - a) @ ab) / max(float(ab @ ab), 1e-9), 0, 1)
            off = g - (a + k[..., None] * ab); rad = ra + k[..., None] * (rb - ra)
            if abs(float(ra[0] - ra[1])) + abs(float(rb[0] - rb[1])) < 1e-5: d = np.sqrt((off * off).sum(-1)) - rad[..., 0]
            else:
                side = np.cross(ta, [0, 0, 1]); side = side / np.linalg.norm(side) if np.linalg.norm(side) > .15 else _V([1, 0, 0])
                up = np.cross(side, ta); s = off @ side.astype(np.float32); u = off @ up.astype(np.float32); w = off @ ta
                least = rad.min(-1); d = (np.sqrt((s / rad[..., 0]) ** 2 + (u / rad[..., 1]) ** 2 + (w / least) ** 2) - 1) * least
            where = tuple(slice(l[i] - lo[i], m[i] - lo[i]) for i in range(3)); field[where] = np.minimum(field[where], d)
        return lo, hi, field
    def skin(self, name, material=None, smooth=1):
        """The one closed surface of everything added so far."""
        import openvdb
        h = self.detail; ends = []
        for part in self.parts:
            if part[0] == 'ball': ends += [part[1] - part[2].max(), part[1] + part[2].max()]
            elif part[0] == 'add': ends += [(part[1] - part[2].max(1, keepdims=True)).min(0), (part[1] + part[2].max(1, keepdims=True)).max(0)]
        low = np.min(ends, 0) - 5 * h; high = np.max(ends, 0) + 5 * h; shape = np.ceil((high - low) / h).astype(int)
        if shape.prod() > 9e7: raise ValueError('detail is too fine for this size: %d million cells; use about %.3f' % (shape.prod() / 1e6, h * (shape.prod() / 5e7) ** (1 / 3)))
        field = np.full(shape, 1e3, dtype=np.float32)
        for part in self.parts:
            blend = max(part[4], 1e-4); reach = blend + 4 * h
            if part[0] == 'ball':
                _, c, r, turn, _ = part; big = r.max() + reach
                lo = np.maximum((c - big - low) // h, 0).astype(int); hi = np.minimum((c + big - low) // h + 2, shape).astype(int)
                g = np.stack(np.meshgrid(*[low[i] + h * np.arange(lo[i], hi[i], dtype=np.float32) for i in range(3)], indexing='ij'), -1)
                d = (np.sqrt((((g - c) @ turn / r) ** 2).sum(-1)) - 1) * r.min()
            else:
                got = self._tube(part[1], part[2], part[3], low, h, shape, reach)
                if got is None: continue
                lo, hi, d = got
            w = tuple(slice(lo[i], hi[i]) for i in range(3)); old = field[w]
            if part[0] == 'cut': k = np.clip(.5 - .5 * (d + old) / blend, 0, 1); field[w] = old * (1 - k) - d * k + blend * k * (1 - k)
            else: k = np.clip(.5 + .5 * (d - old) / blend, 0, 1); field[w] = d * (1 - k) + old * k - blend * k * (1 - k)
        grid = openvdb.FloatGrid(); grid.background = 4 * h; grid.copyFromArray(np.clip(field, -4 * h, 4 * h).astype(np.float64))
        points, quads = grid.convertToQuads(isovalue=0.0)
        me = bpy.data.meshes.new(name); me.from_pydata((np.asarray(points) * h + low).tolist(), [], np.asarray(quads)[:, ::-1].tolist())
        ob = _object(name, me, material)
        me.update()
        if np.sum([(f.normal.dot(f.center) * f.area) for f in list(me.polygons)[::max(1, len(me.polygons) // 4000)]]) < 0: me.flip_normals()
        if smooth: m = ob.modifiers.new('Soft', 'SMOOTH'); m.factor = .5; m.iterations = smooth; apply(ob)
        self.object = ob; ob['xroga_lines'] = len(_LINES) + 1; _LINES[len(_LINES) + 1] = self.lines
        return ob

_LINES = {}; _PAINTED = []
def _object(name, me, material=None):
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    if material: me.materials.append(material)
    if len(me.polygons): me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if _PAINTED and len(me.vertices) and name not in _LINES:     # a part added to a painted skin starts in the colour of the place it grows from
        tree, colors = _PAINTED[-1]; c = colors[tree.find(me.vertices[0].co)[1]]
        me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.tile(np.append(c, 1), len(me.vertices)).astype(np.float32))
    return ob

def apply(ob):
    """Makes the modifiers of an object real."""
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg)); old = ob.data
    ob.modifiers.clear(); ob.data = me; me.name = old.name; bpy.data.meshes.remove(old)
    return ob

def surface(ob):
    s = Surface(); me = ob.data; n = len(me.vertices)
    s.co = np.empty(n * 3, dtype=np.float32); me.vertices.foreach_get('co', s.co); s.co = s.co.reshape(-1, 3)
    s.normal = np.empty(n * 3, dtype=np.float32); me.vertices.foreach_get('normal', s.normal); s.normal = s.normal.reshape(-1, 3)
    lines = _LINES.get(ob.get('xroga_lines', 0))
    if lines is None:                                             # a part that is not a skin of limbs: a horn, a membrane, anything made another way
        size = np.ptp(s.co, axis=0); axis = int(np.argmax(size)); s.limb = np.full(n, ob.name); s.along = (s.co[:, axis] - s.co[:, axis].min()) / max(float(size[axis]), 1e-6)
        s.dir = np.tile(np.eye(3, dtype=np.float32)[axis], (n, 1)); s.radius = np.full(n, float(np.sort(size)[1]) / 2, dtype=np.float32); s.up = s.normal[:, 2]
        return s
    names, q, r, t, k = [], [], [], [], []
    for name, (a, b, c) in lines.items(): names += [name] * len(a); q.append(a); r.append(b); t.append(c); k.append(np.linspace(0, 1, len(a)))
    q, r, t, k = np.concatenate(q), np.concatenate(r).mean(1), np.concatenate(t), np.concatenate(k); near = np.empty(n, dtype=int); best = np.full(n, 1e9)
    for i in range(len(q)):
        d = np.sqrt(((s.co - q[i]) ** 2).sum(1)) - r[i]; closer = d < best; best[closer] = d[closer]; near[closer] = i
    s.limb = np.array(names)[near]; s.along = k[near]; s.dir = t[near]; s.radius = r[near]; s.up = s.normal[:, 2]
    return s

def paint(ob, color, name='Color'):
    """Colours every point: color is one (r,g,b), or a function of the Surface that returns one row for each point."""
    if isinstance(ob, (list, tuple)): return [paint(o, color, name) for o in ob]
    s = surface(ob); n = len(ob.data.vertices)
    c = np.asarray(color(s) if callable(color) else color, dtype=np.float32); c = np.broadcast_to(c, (n, 3))
    a = ob.data.color_attributes.get(name) or ob.data.color_attributes.new(name, 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', np.concatenate([np.clip(c, 0, 1), np.ones((n, 1), dtype=np.float32)], 1).ravel())
    if ob.get('xroga_lines'):
        tree = KDTree(n)
        for i, p in enumerate(s.co): tree.insert(p, i)
        tree.balance(); _PAINTED.append((tree, np.array(c)))
    return ob

def mix(a, b, k):
    k = np.clip(np.asarray(k), 0, 1)[:, None]; return _V(a) * (1 - k) + _V(b) * k

def displace(ob, height):
    """Moves every point along its normal by height(surface) metres: wrinkles, veins, pores, bark, folds, bumps."""
    if isinstance(ob, (list, tuple)): return [displace(o, height) for o in ob]
    s = surface(ob); co = s.co + s.normal * np.asarray(height(s), dtype=np.float32)[:, None]
    ob.data.vertices.foreach_set('co', co.ravel()); ob.data.update(); return ob

def spread(ob, gap, where=None, seed=1):
    """Even places on a skin, about gap metres apart (a number, or a function of the Surface). Returns the numbers of the points."""
    s = surface(ob); n = len(s.co); gaps = np.broadcast_to(np.asarray(gap(s) if callable(gap) else gap, dtype=np.float32), (n,))
    ok = np.ones(n, dtype=bool) if where is None else np.asarray(where(s), dtype=bool)
    tree = KDTree(n)
    for i, p in enumerate(s.co): tree.insert(p, i)
    tree.balance(); free = ok.copy(); order = np.flatnonzero(ok); np.random.default_rng(seed).shuffle(order); order = order.tolist(); chosen = []
    for i in order:
        if free[i]:
            chosen.append(i)
            for _, j, _ in tree.find_range(s.co[i], float(gaps[i])): free[j] = False
    return s, np.array(chosen, dtype=int), gaps

def scales(ob, size=0.05, where=None, material=None, length=1.5, lift=0.22, thick=0.18, keel=0.25, point=0.6, color=None, vary=0.18, seed=1, name='Scales'):
    """Overlapping plates over a skin, each a real piece. size: a number or a function of the Surface (small on the face, large on the back).
    length: longer than wide. lift: how far the free end stands off. keel: the ridge along the middle. point: 0 round end, 1 pointed end. The same
    call makes feathers, leaves, shingles or bark with other numbers."""
    s, at, sizes = spread(ob, (lambda q: np.asarray(size(q)) * .8) if callable(size) else size * .8, where, seed); rng = np.random.default_rng(seed)
    if not len(at): return None
    rows, cols = 5, 5; v = np.linspace(-.25, 1, rows); u = np.linspace(-1, 1, cols); U, W = np.meshgrid(u, v); U, W = U.ravel(), W.ravel()
    wide = np.where(W < .35, 1 - .25 * np.clip(-W, 0, 1), np.sqrt(np.clip(1 - ((W - .35) / .65) ** 2, 0, 1)) * (1 - point) + (1 - (W - .35) / .65) * point)
    w = (sizes[at] / .8)[:, None] * (1 + vary * .5 * rng.uniform(-1, 1, (len(at), 1)))
    nrm = s.normal[at]; d = s.dir[at] - (s.dir[at] * nrm).sum(1, keepdims=True) * nrm; bad = np.linalg.norm(d, axis=1) < .2
    d[bad] = np.cross(nrm[bad], [1, 0, 0]); d = _unit(d); side = np.cross(d, nrm)
    turn = rng.normal(0, .06, (len(at), 1)); d, side = _unit(d + side * turn), _unit(side - d * turn)
    x = U * wide * .62 * w; y = W * length * .62 * w; z = (lift * np.clip(W, 0, 1) + thick * .5 * (1 - U * U) + keel * .5 * np.exp(-(U * 3.2) ** 2) * np.clip(1.1 - W, 0, 1) - .12) * w
    top = s.co[at][:, None] + side[:, None] * x[..., None] + d[:, None] * y[..., None] + nrm[:, None] * z[..., None]
    q = [(r * cols + c, r * cols + c + 1, (r + 1) * cols + c + 1, (r + 1) * cols + c) for r in range(rows - 1) for c in range(cols - 1)]
    faces = (np.array(q)[None] + (np.arange(len(at)) * rows * cols)[:, None, None]).reshape(-1, 4)
    me = bpy.data.meshes.new(name); me.from_pydata(top.reshape(-1, 3).tolist(), [], faces.tolist()); me.validate(); plates = _object(name, me, material or (ob.data.materials[0] if ob.data.materials else None))
    base = ob.data.color_attributes.get('Color')
    if color is not None: c = np.broadcast_to(_V(color(s) if callable(color) else color), (len(s.co), 3))[at]
    elif base: c = np.empty(len(s.co) * 4, dtype=np.float32); base.data.foreach_get('color', c); c = c.reshape(-1, 4)[at, :3]
    else: c = np.ones((len(at), 3)) * .5
    c = c * (1 + vary * rng.uniform(-1, 1, (len(at), 1))); shade = (.55 + .45 * np.clip(W + .25, 0, 1)) * (1 + .25 * np.exp(-(U * 3.2) ** 2))
    a = me.color_attributes.get('Color') or me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); c = np.clip(c[:, None] * shade[None, :, None], 0, 1).reshape(-1, 3)
    a.data.foreach_set('color', np.concatenate([c, np.ones((len(c), 1))], 1).astype(np.float32).ravel()); plates.parent = ob
    return plates

def horn(base, direction, length, radius, curl=(0, 0, 0), rings=0, material=None, mirror=False, flat=1.0, name='Horn', sides=20, steps=28):
    """A horn, spike, claw, tooth, thorn or tusk: starts at base, goes along direction, bends towards curl (metres at the tip), ends in a point."""
    made = []
    for m in ((0, 1) if mirror else (0,)):
        f = lambda p: _V((-p[0], p[1], p[2])) if m else _V(p)
        a, dr, cu = f(base), _unit(f(direction)), f(curl); t = np.linspace(0, 1, steps); q = a + dr * (t * length)[:, None] + cu * (t ** 2)[:, None]
        tan = _unit(np.gradient(q, axis=0)); ref = _V([0, 0, 1]) if abs(tan[0][2]) < .9 else _V([1, 0, 0]); s = _unit(np.cross(tan, ref)); u = np.cross(s, tan)
        r = radius * (1 - t ** 1.6) ** .9 + 1e-4
        if rings: r = r * (1 + .09 * np.abs(np.sin(t * rings * math.pi)) * (1 - t))
        ang = np.linspace(0, 2 * math.pi, sides, endpoint=False)
        v = (q[:, None] + (s[:, None] * np.cos(ang)[None, :, None] + u[:, None] * np.sin(ang)[None, :, None] * flat) * r[:, None, None]).reshape(-1, 3)
        fc = [(i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j) for i in range(steps - 1) for j in range(sides)]
        me = bpy.data.meshes.new(name); me.from_pydata(v.tolist(), [], fc + [tuple(range(sides))[::-1]]); made.append(_object(name, me, material))
    return made if mirror else made[0]

def spikes(ob, line, count, length, radius, material=None, start=0.0, end=1.0, lean=0.6, side=(0, 0, 1), flat=1.0, rings=0, name='Spike'):
    """A row of spikes, fins or plates on a skin along one of its limbs. length and radius: numbers or functions of 0..1 along the row."""
    from mathutils.bvhtree import BVHTree
    q, r, t = _LINES[ob['xroga_lines']][line]; bvh = BVHTree.FromPolygons([v.co for v in ob.data.vertices], [p.vertices for p in ob.data.polygons]); made = []
    for i in range(count):
        k = i / max(count - 1, 1); j = (start + (end - start) * k) * (len(q) - 1); a = int(j); f = j - a; b = min(a + 1, len(q) - 1)
        c = q[a] * (1 - f) + q[b] * f; d = t[a]; up = _V(side) - d * float(_V(side) @ d); up = up / max(np.linalg.norm(up), 1e-6)
        out = Vector(c) + Vector(up) * float(r.max() * 6 + 1); hit = bvh.ray_cast(out, -Vector(up))[0] or Vector(c)
        L = length(k) if callable(length) else length; R = radius(k) if callable(radius) else radius
        made.append(horn(hit - Vector(up) * R * .6, Vector(up) + Vector(d) * lean, L, R, curl=Vector(d) * L * .35, material=material, flat=flat, rings=rings, name=name))
    return join(made, name)

def membrane(fingers, material=None, sag=0.08, scallop=0.22, thick=0.006, billow=0.0, name='Membrane', mirror=False, along=36, across=14):
    """Skin stretched between lines that start near each other: a wing, a fin, a web, a sail, a frill. fingers: lists of points, in order.
    scallop: how deep the free edge curves in between two tips. sag: how far it hangs. billow: how far it is blown out (metres)."""
    made = []
    for m in ((0, 1) if mirror else (0,)):
        v, fc = [], []; t = np.linspace(.012, 1, along)     # each panel stays a piece of its own under its bones: welded seams fold at the joint
        def line(points):
            q, _, _ = smooth_line(_flip(points) if m else points, None, 12); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]); k = np.linspace(0, L[-1], along)
            return np.stack([np.interp(k, L, q[:, i]) for i in range(3)], 1)
        for one, two in zip(fingers[:-1], fingers[1:]):
            together = 0                                        # where two fingers run together there is bone and no skin
            while together < min(len(one), len(two)) - 2 and np.allclose(one[together + 1], two[together + 1], atol=1e-4) and np.allclose(one[0], two[0], atol=1e-4): together += 1
            a, b = line(one[together:]), line(two[together:]); start = len(v)
            for i, w in enumerate(np.linspace(0, 1, across)):
                bow = 4 * w * (1 - w); back = 1 - scallop * bow; ka = t * back
                pa = np.stack([np.interp(ka, t, a[:, j]) for j in range(3)], 1); pb = np.stack([np.interp(ka, t, b[:, j]) for j in range(3)], 1)
                p = pa * (1 - w) + pb * w; nrm = _unit(np.cross(a[-1] - a[0], b[-1] - b[0])[None])[0]; nrm = nrm * (-1 if nrm[2] < 0 else 1)
                p = p + nrm * (bow * np.sin(t * math.pi * .85) * (billow - sag))[:, None] + nrm * (np.sin(t * 26 + w * 5) * .004 * bow)[:, None]
                v += p.tolist()
            fc += [(start + i * along + j, start + (i + 1) * along + j, start + (i + 1) * along + j + 1, start + i * along + j + 1) for i in range(across - 1) for j in range(along - 1)]
        me = bpy.data.meshes.new(name); me.from_pydata(v, [], fc); ob = _object(name, me, material)
        k = ob.modifiers.new('Thick', 'SOLIDIFY'); k.thickness = thick; k.offset = 0; made.append(apply(ob))
    return made if mirror else made[0]

def tube(points, radii, material=None, mirror=False, sides=14, name='Tube'):
    """A smooth line with thickness as an object of its own: a finger bone, tendon, vein, whisker, rope or stem."""
    made = []
    for m in ((0, 1) if mirror else (0,)):
        q, r, t = smooth_line(_flip(points) if m else points, radii); r = r.mean(1); ang = np.linspace(0, 2 * math.pi, sides, endpoint=False)
        ref = _V([0, 0, 1]) if abs(t[:, 2]).mean() < .8 else _V([1, 0, 0]); s = _unit(np.cross(t, ref)); u = np.cross(s, t)
        v = (q[:, None] + (s[:, None] * np.cos(ang)[None, :, None] + u[:, None] * np.sin(ang)[None, :, None]) * r[:, None, None]).reshape(-1, 3); n = len(q)
        fc = [(i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j) for i in range(n - 1) for j in range(sides)]
        me = bpy.data.meshes.new(name); me.from_pydata(v.tolist(), [], fc + [tuple(range(sides))[::-1], tuple(range((n - 1) * sides, n * sides))]); made.append(_object(name, me, material))
    return made if mirror else made[0]

def eye(center, radius, look=(0, -1, 0), iris=(0.9, 0.45, 0.03), pupil='round', white=(0.8, 0.75, 0.65), iris_size=0.8, mirror=False, glow=0.0, name='Eye'):
    """A wet eye with a real iris: pupil 'round', 'slit' (upright) or 'bar' (lying). iris_size: about .5 for a person, .8 or more for an animal. It has to sit in a socket (Body.cut) with lids (Body.limb)."""
    made = []
    for m in ((0, 1) if mirror else (0,)):
        c = Vector((-center[0], center[1], center[2])) if m else Vector(center); d = Vector((-look[0], look[1], look[2])) if m else Vector(look)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=radius, location=c); ob = bpy.context.object; ob.name = name; bpy.ops.object.shade_smooth()
        ob.rotation_euler = d.to_track_quat('Z', 'Y').to_euler(); mat = bpy.data.materials.new(name); mat.use_nodes = True; N = mat.node_tree; b = N.nodes['Principled BSDF']; ln = N.links.new
        n = lambda kind, **kw: (lambda x: ([setattr(x, k, v) for k, v in kw.items()], x)[1])(N.nodes.new('ShaderNode' + kind))
        pos = n('TexCoord'); sep = n('SeparateXYZ'); ln(pos.outputs['Object'], sep.inputs[0])
        def calc(op, a, bb): x = n('Math', operation=op); [ln(v, x.inputs[i]) if hasattr(v, 'links') else setattr(x.inputs[i], 'default_value', v) for i, v in enumerate((a, bb))]; return x.outputs[0]
        X, Y = calc('DIVIDE', sep.outputs[0], radius), calc('DIVIDE', sep.outputs[1], radius); far = calc('SQRT', calc('ADD', calc('MULTIPLY', X, X), calc('MULTIPLY', Y, Y)), 0)
        sx, sy = {'slit': (4.2, .62), 'bar': (.62, 4.2)}.get(pupil, (1.7, 1.7)); hole = calc('SQRT', calc('ADD', calc('MULTIPLY', calc('MULTIPLY', X, sx), calc('MULTIPLY', X, sx)), calc('MULTIPLY', calc('MULTIPLY', Y, sy), calc('MULTIPLY', Y, sy))), 0)
        rays = n('TexNoise'); rays.inputs['Scale'].default_value = 9; rays.noise_dimensions = '2D'; polar = n('CombineXYZ'); ln(calc('MULTIPLY', calc('ARCTAN2', Y, X), 3.0), polar.inputs[0]); ln(calc('MULTIPLY', far, .7), polar.inputs[1]); ln(polar.outputs[0], rays.inputs['Vector'])
        def ramp(v, stops): x = n('ValToRGB'); e = x.color_ramp.elements; e[0].position, e[0].color = stops[0][0], (*stops[0][1], 1); e[1].position, e[1].color = stops[-1][0], (*stops[-1][1], 1); [setattr(e.new(p), 'color', (*cc, 1)) for p, cc in stops[1:-1]]; ln(v, x.inputs[0]); return x.outputs[0]
        def blend(f, a, bb, kind='MIX'): x = n('MixRGB', blend_type=kind); [ln(v, x.inputs[i]) if hasattr(v, 'links') else setattr(x.inputs[i], 'default_value', v) for i, v in enumerate((f, a, bb))]; return x.outputs[0]
        dark = tuple(v * .18 for v in iris); bright = tuple(min(1, v * 1.5 + .08) for v in iris)
        col = ramp(far, [(0, bright), (.55 * iris_size, iris), (.9 * iris_size, dark), (min(.97, iris_size), tuple(v * .2 for v in white)), (min(.99, iris_size + .15), white)]); col = blend(.75, col, ramp(rays.outputs[0], [(.3, (.35, .35, .35)), (.7, (1.3, 1.3, 1.3))]), 'MULTIPLY')
        col = blend(ramp(hole, [(.42, (1, 1, 1)), (.5, (0, 0, 0))]), col, (.003, .003, .003, 1)); ln(col, b.inputs['Base Color']); b.inputs['Roughness'].default_value = .04; b.inputs['Coat Weight'].default_value = 1; b.inputs['Coat Roughness'].default_value = .02
        if glow: ln(col, b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = glow
        ob.data.materials.append(mat); made.append(ob)
    return made if mirror else made[0]

def painted(name, rough=0.45, bump=0.25, grain=0.02, soft=0.0, soft_color=(0.6, 0.15, 0.08), sheen=0.0, coat=0.0, metal=0.0):
    """A material that shows what paint() wrote, with fine grain. soft: light goes a little into it, as in skin or wax. coat: wet or varnished."""
    m = bpy.data.materials.new(name); m.use_nodes = True; N = m.node_tree; b = N.nodes['Principled BSDF']; ln = N.links.new
    c = N.nodes.new('ShaderNodeVertexColor'); c.layer_name = 'Color'; t = N.nodes.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 1 / max(grain, 1e-4); t.inputs['Detail'].default_value = 8
    p = N.nodes.new('ShaderNodeTexCoord'); ln(p.outputs['Object'], t.inputs['Vector']); x = N.nodes.new('ShaderNodeMixRGB'); x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = .45; ln(c.outputs[0], x.inputs[1]); ln(t.outputs['Fac'], x.inputs[2])
    g = N.nodes.new('ShaderNodeHueSaturation'); g.inputs['Saturation'].default_value = 1.05; g.inputs['Value'].default_value = 1.25; ln(x.outputs[0], g.inputs['Color']); ln(g.outputs[0], b.inputs['Base Color'])
    r = N.nodes.new('ShaderNodeMapRange'); r.inputs['To Min'].default_value = max(0, rough - .14); r.inputs['To Max'].default_value = min(1, rough + .14); ln(t.outputs[0], r.inputs[0]); ln(r.outputs[0], b.inputs['Roughness'])
    k = N.nodes.new('ShaderNodeBump'); k.inputs['Strength'].default_value = bump; k.inputs['Distance'].default_value = grain * .3; ln(t.outputs[0], k.inputs['Height']); ln(k.outputs[0], b.inputs['Normal'])
    b.inputs['Metallic'].default_value = metal; b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = .12; b.inputs['Sheen Weight'].default_value = sheen
    if soft: b.inputs['Subsurface Weight'].default_value = soft; b.inputs['Subsurface Radius'].default_value = soft_color; b.inputs['Subsurface Scale'].default_value = .05
    return m

def plain(name, color, rough=0.4, tip=None, streak=0.0, soft=0.0, through=0.0, coat=0.0, metal=0.0, scale=12.0):
    """One colour with natural irregularity. tip: the colour at the far end of a horn or claw is reached through noise. through: light shines through, as in a wing, leaf or ear."""
    m = bpy.data.materials.new(name); m.use_nodes = True; N = m.node_tree; b = N.nodes['Principled BSDF']; ln = N.links.new
    t = N.nodes.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = scale; t.inputs['Detail'].default_value = 7; p = N.nodes.new('ShaderNodeTexCoord'); ln(p.outputs['Object'], t.inputs['Vector'])
    if streak: t.inputs['Distortion'].default_value = streak
    x = N.nodes.new('ShaderNodeValToRGB'); e = x.color_ramp.elements; e[0].position, e[1].position = .32, .7; e[0].color = (*(tip or tuple(v * .45 for v in color)), 1); e[1].color = (*color, 1); ln(t.outputs[0], x.inputs[0]); ln(x.outputs[0], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough; b.inputs['Coat Weight'].default_value = coat; b.inputs['Metallic'].default_value = metal
    k = N.nodes.new('ShaderNodeBump'); k.inputs['Strength'].default_value = .3; k.inputs['Distance'].default_value = .01; ln(t.outputs[0], k.inputs['Height']); ln(k.outputs[0], b.inputs['Normal'])
    if soft: b.inputs['Subsurface Weight'].default_value = soft; b.inputs['Subsurface Radius'].default_value = (.8, .3, .15); b.inputs['Subsurface Scale'].default_value = .03
    if through:
        o = N.nodes['Material Output']; tr = N.nodes.new('ShaderNodeBsdfTranslucent'); ln(x.outputs[0], tr.inputs[0]); s = N.nodes.new('ShaderNodeMixShader'); s.inputs[0].default_value = through; ln(b.outputs[0], s.inputs[1]); ln(tr.outputs[0], s.inputs[2]); ln(s.outputs[0], o.inputs[0])
    return m

def join(objects, name):
    objects = [o for o in objects if o]
    with bpy.context.temp_override(active_object=objects[0], selected_editable_objects=objects): bpy.ops.object.join()
    objects[0].name = name; return objects[0]

def views(path, objects=None, angles=('front34', 'side', 'back34'), size=(560, 420), samples=8, close=None):
    """One picture with the work from several sides, in seconds, in the light and world that are there. close: (place, distance) adds a near look,
    for a head or a hand. It leaves your own camera as it was. Look at it before the full render: one side hides what is wrong."""
    sc = bpy.context.scene; keep = (sc.camera, sc.render.resolution_x, sc.render.resolution_y, sc.render.filepath, sc.cycles.samples, sc.render.engine)
    bounces = sc.cycles.max_bounces; sc.cycles.max_bounces = 4     # a look, not the final picture
    bpy.context.view_layer.update(); obs = objects or [o for o in sc.objects if o.type == 'MESH' and max(o.dimensions) < 60 and not o.hide_render and min(o.dimensions) > 1e-4]
    pts = np.array([o.matrix_world @ Vector(c) for o in obs for c in o.bound_box]); lo, hi = pts.min(0), pts.max(0); mid = Vector((lo + hi) / 2); cam = bpy.data.objects.new('xroga_view', bpy.data.cameras.new('xroga_view')); sc.collection.objects.link(cam); cam.data.lens = 50
    sc.camera = cam; sc.render.engine = 'CYCLES'; sc.render.resolution_x, sc.render.resolution_y = size; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.render.use_persistent_data = True
    way = {'front34': (-.75, -1, .32), 'side': (-1, -.02, .12), 'back34': (.8, 1, .45), 'front': (0, -1, .12), 'top': (0, -.05, 1), 'back': (0, 1, .15), 'other34': (.75, -1, .32)}; shots = []
    for i, a in enumerate(list(angles) + (['close'] if close else [])):
        if a == 'close': target, far, d = Vector(close[0]), close[1], Vector((-.7, -1, .12)).normalized()
        else:
            target, d = mid, Vector(way.get(a, a) if isinstance(a, str) else a).normalized(); q = (-d).to_track_quat('-Z', 'Y').inverted(); p = np.array([q @ (Vector(v) - mid) for v in pts]); half = math.tan(cam.data.angle / 2); far = float((np.maximum(np.abs(p[:, 0]) / half, np.abs(p[:, 1]) / (half * size[1] / size[0])) + p[:, 2]).max()) * 1.06
        cam.location = target + d * far; cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); f = bpy.path.abspath(path) + '.%d.png' % i; sc.render.filepath = f; bpy.ops.render.render(write_still=True); shots.append(f)
    import os; cols = 2 if len(shots) > 1 else 1; rows = -(-len(shots) // cols); sheet = np.zeros((rows * size[1], cols * size[0], 4), dtype=np.float32); sheet[..., 3] = 1
    for i, f in enumerate(shots):
        im = bpy.data.images.load(f); px = np.empty(size[0] * size[1] * 4, dtype=np.float32); im.pixels.foreach_get(px); y = (rows - 1 - i // cols) * size[1]; x = (i % cols) * size[0]; sheet[y:y + size[1], x:x + size[0]] = px.reshape(size[1], size[0], 4); bpy.data.images.remove(im); os.remove(f)
    im = bpy.data.images.new('xroga_sheet', cols * size[0], rows * size[1]); im.pixels.foreach_set(sheet.ravel()); im.filepath_raw = bpy.path.abspath(path); im.file_format = 'PNG'; im.save(); bpy.data.images.remove(im); bpy.data.objects.remove(cam)
    sc.cycles.max_bounces = bounces
    sc.camera, sc.render.resolution_x, sc.render.resolution_y, sc.render.filepath, sc.cycles.samples, sc.render.engine = keep; print('Saved:', path); return path

def skeleton(ob, others=None, name='Rig'):
    """Bones along every limb (named limb.000, limb.001, ... from its start), the skin and every part of the work bound to them (others: the parts, when the scene
    holds more than this one figure; by default all meshes not much bigger than the skin, so the ground stays). Pose or key
    rig.pose.bones['neck.002'].rotation_euler (mode XYZ is set) and the skin, plates, horns and wings follow. Each limb hangs on the nearest bone of the first one."""
    bpy.context.view_layer.update()
    if others is None: others = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o is not ob and max(o.dimensions) < 1.5 * max(ob.dimensions)]
    lines = _LINES[ob['xroga_lines']]; arm = bpy.data.armatures.new(name); rig = bpy.data.objects.new(name, arm); bpy.context.scene.collection.objects.link(rig); bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode='EDIT')
    first = next(iter(lines)); heads, bones = [], []
    for limb, (q, r, t) in lines.items():
        n = max(2, min(12, (len(q) - 1) // 6)); at = np.linspace(0, len(q) - 1, n + 1).round().astype(int); last = None
        for i in range(n):
            e = arm.edit_bones.new('%s.%03d' % (limb, i)); e.head, e.tail = q[at[i]].tolist(), q[at[i + 1]].tolist(); e.parent = last; e.use_connect = last is not None; last = e; bones.append((e.name, q[at[i]], q[at[i + 1]], float(r[at[i]:at[i + 1] + 1].mean())))
    for limb in lines:
        if limb == first: continue
        e = arm.edit_bones['%s.000' % limb]; spine = [b for b in bones if b[0].rsplit('.', 1)[0] == first]; e.parent = arm.edit_bones[min(spine, key=lambda b: np.linalg.norm((b[1] + b[2]) / 2 - np.array(e.head)))[0]]
    bpy.ops.object.mode_set(mode='OBJECT')
    for b in rig.pose.bones: b.rotation_mode = 'XYZ'
    for o in [ob, *[x for y in others for x in (y if isinstance(y, (list, tuple)) else [y]) if x]]:
        bpy.context.view_layer.update(); mw = np.array(o.matrix_world); me = o.data; n = len(me.vertices); co = np.empty(n * 3, dtype=np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3]
        d = np.empty((len(bones), n), dtype=np.float32)
        for i, (_, a, b, r) in enumerate(bones): ab = b - a; k = np.clip((co - a) @ ab / max(float(ab @ ab), 1e-9), 0, 1); d[i] = np.maximum(np.linalg.norm(co - a - k[:, None] * ab, axis=1) - r * .7, 1e-3)
        stiff = n < 4000 and o is not ob and max(o.dimensions) < .6 * max(ob.dimensions)
        if stiff: d = np.repeat(d.mean(1, keepdims=True), n, 1)
        near = np.argsort(d, 0)[:1 if stiff else 4]; w = 1 / np.take_along_axis(d, near, 0) ** 4; w /= w.sum(0); w = np.round(w, 2)
        for i, bone in enumerate(bones):
            g = o.vertex_groups.new(name=bone[0])
            for row in range(len(near)):
                hit = np.flatnonzero(near[row] == i)
                for value in np.unique(w[row][hit]):
                    if value > .01: g.add(hit[w[row][hit] == value].tolist(), float(value), 'REPLACE')
        m = o.modifiers.new('Rig', 'ARMATURE'); m.object = rig
        if o is ob or o.parent != ob: keep = o.matrix_world.copy(); o.parent = rig; o.matrix_world = keep
    return rig
