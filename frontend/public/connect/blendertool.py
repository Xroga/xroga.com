# Xroga's own link to Blender on the person's computer. Written by Xroga; needs nothing but Blender 4.2 or newer.
#
#   blender -b --python blendertool.py -- model <script.py> <out folder>
#       runs a bpy script in an empty scene, then saves model.glb, scene.blend and views.png (four sides) and prints
#       what is in it.
#   blender [file.blend] --python blendertool.py -- serve [port]
#       keeps this Blender open for work: each command runs in the same scene, in a window or with -b. It listens on
#       this computer only (port 9877) and wants the word in ~/.xroga-blender-token, new at each start.
#   python blendertool.py send <script.py> [port]      (any Python 3, or blender -b --python blendertool.py -- send ...)
#       runs that script in the served Blender and prints what it printed.
#
# A script gets `bpy` and `xroga`: xroga.look(png), xroga.stats(), xroga.glb(path), xroga.asset(id), xroga.glow(),
# xroga.save(path).
import io
import json
import math
import os
import secrets
import socket
import sys
import traceback
from contextlib import redirect_stdout

try:
    import bpy
    import mathutils
except ImportError:  # "send" needs no Blender
    bpy = None

PORT = 9877
TOKEN_FILE = os.path.join(os.path.expanduser('~'), '.xroga-blender-token')
HAVEN = os.environ.get('XROGA_HAVEN', 'https://api.polyhaven.com')
AGENT = 'XrogaBlenderTool/1.0 (https://xroga.com; 3D assets)'


class Kit:
    """What a script can ask for beside bpy."""

    def meshes(self):
        return [o for o in bpy.context.scene.objects if o.type in ('MESH', 'CURVE', 'SURFACE', 'META', 'FONT') and not o.hide_render]

    def bounds(self):
        points = [o.matrix_world @ mathutils.Vector(c) for o in self.meshes() for c in o.bound_box]
        if not points:
            return mathutils.Vector((0, 0, 0)), 1.0
        low = mathutils.Vector([min(p[i] for p in points) for i in range(3)])
        high = mathutils.Vector([max(p[i] for p in points) for i in range(3)])
        return (low + high) / 2, max((high - low).length / 2, 0.001)

    def stats(self):
        """What is in the scene and what is likely wrong with it."""
        graph = bpy.context.evaluated_depsgraph_get()
        objects, total, wrong = [], 0, []
        for o in self.meshes():
            made = o.evaluated_get(graph)
            mesh = made.to_mesh()
            mesh.calc_loop_triangles()
            triangles = len(mesh.loop_triangles)
            made.to_mesh_clear()
            total += triangles
            materials = [s.material.name for s in o.material_slots if s.material]
            objects.append({'name': o.name, 'triangles': triangles, 'size': [round(v, 3) for v in o.dimensions], 'materials': materials})
            if not materials:
                wrong.append(f'{o.name} has no material')
            if o.type == 'MESH' and any(m.type == 'ARMATURE' for m in o.modifiers):
                loose = sum(1 for v in o.data.vertices if not v.groups)
                if loose:
                    wrong.append(f'{o.name}: {loose} points follow no bone')
        return {'triangles': total, 'objects': objects[:200], 'wrong': wrong[:50], 'armatures': [o.name for o in bpy.context.scene.objects if o.type == 'ARMATURE'],
                'actions': [a.name for a in bpy.data.actions], 'frames': [bpy.context.scene.frame_start, bpy.context.scene.frame_end]}

    def look(self, path, size=640, angles=(30, 120, 210, 300), height=20):
        """One picture of the scene from several sides, side by side, two to a row. The scene is left as it was."""
        import numpy
        scene = bpy.context.scene
        before = (scene.camera, scene.render.engine, scene.render.filepath, scene.render.resolution_x, scene.render.resolution_y,
                  scene.render.resolution_percentage, scene.render.image_settings.file_format, scene.world)
        added = []
        middle, radius = self.bounds()
        data = bpy.data.cameras.new('xroga-look')
        camera = bpy.data.objects.new('xroga-look', data)
        scene.collection.objects.link(camera)
        added.append(camera)
        data.lens = 60
        data.clip_end = radius * 100
        data.clip_start = radius / 100
        if not any(o.type == 'LIGHT' for o in scene.objects):
            for name, power, turn in (('key', 3.5, (45, 0, 35)), ('fill', 1.2, (65, 0, -100)), ('rim', 2.5, (55, 0, 170))):
                lamp = bpy.data.lights.new('xroga-' + name, 'SUN')
                lamp.energy = power
                light = bpy.data.objects.new(lamp.name, lamp)
                light.rotation_euler = [math.radians(a) for a in turn]
                scene.collection.objects.link(light)
                added.append(light)
        if scene.world is None:
            world = bpy.data.worlds.new('xroga-look')
            world.use_nodes = True
            back = world.node_tree.nodes['Background']
            back.inputs['Color'].default_value = (0.18, 0.19, 0.22, 1)
            scene.world = world
        parts = []
        try:
            scene.camera = camera
            engines = [e.identifier for e in type(scene.render).bl_rna.properties['engine'].enum_items]
            scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in engines else 'BLENDER_EEVEE_NEXT'
            scene.render.resolution_x = scene.render.resolution_y = size
            scene.render.resolution_percentage = 100
            scene.render.image_settings.file_format = 'PNG'
            away = radius / math.sin(data.angle / 2) * 1.05
            for n, angle in enumerate(angles):
                a, up = math.radians(angle), math.radians(height)
                way = mathutils.Vector((math.sin(a) * math.cos(up), -math.cos(a) * math.cos(up), math.sin(up)))
                camera.location = middle + way * away
                camera.rotation_euler = way.to_track_quat('Z', 'Y').to_euler()
                part = f'{path}.{n}.png'
                scene.render.filepath = part
                bpy.ops.render.render(write_still=True)
                image = bpy.data.images.load(part)
                pixels = numpy.empty(size * size * 4, dtype=numpy.float32)
                image.pixels.foreach_get(pixels)
                parts.append(pixels.reshape(size, size, 4))
                bpy.data.images.remove(image)
                os.remove(part)
        finally:
            (scene.camera, scene.render.engine, scene.render.filepath, scene.render.resolution_x, scene.render.resolution_y,
             scene.render.resolution_percentage, scene.render.image_settings.file_format, scene.world) = before
            for o in added:
                bpy.data.objects.remove(o, do_unlink=True)
        across = 2 if len(parts) > 1 else 1
        while len(parts) % across:
            parts.append(numpy.zeros_like(parts[0]))
        # Blender counts rows from the bottom, so the first row of pictures goes last.
        rows = [numpy.concatenate(parts[i:i + across], axis=1) for i in range(0, len(parts), across)]
        sheet = numpy.concatenate(rows[::-1], axis=0)
        image = bpy.data.images.new('xroga-sheet', sheet.shape[1], sheet.shape[0], alpha=True)
        image.pixels.foreach_set(sheet.ravel())
        image.filepath_raw = path
        image.file_format = 'PNG'
        image.save()
        bpy.data.images.remove(image)
        return path

    def glow(self, strength=0.6, threshold=1.0, size=0.6):
        """Light spilling round whatever is brighter than the threshold, in every render from here on."""
        scene = bpy.context.scene
        new = hasattr(scene, 'compositing_node_group')
        if new:
            tree = bpy.data.node_groups.new('xroga-glow', 'CompositorNodeTree')
            tree.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')
            scene.compositing_node_group = tree
            end = tree.nodes.new('NodeGroupOutput')
        else:
            scene.use_nodes = True
            tree = scene.node_tree
            tree.nodes.clear()
            end = tree.nodes.new('CompositorNodeComposite')
        layers = tree.nodes.new('CompositorNodeRLayers')
        glare = tree.nodes.new('CompositorNodeGlare')
        if new:
            for name, value in (('Type', 'Bloom'), ('Quality', 'High'), ('Strength', strength), ('Threshold', threshold), ('Size', size)):
                glare.inputs[name].default_value = value
        else:
            glare.glare_type = 'BLOOM' if 'BLOOM' in {i.identifier for i in glare.bl_rna.properties['glare_type'].enum_items} else 'FOG_GLOW'
            glare.threshold = threshold
            glare.mix = strength - 1
        tree.links.new(layers.outputs['Image'], glare.inputs['Image'])
        tree.links.new(glare.outputs['Image'], end.inputs['Image'])

    def glb(self, path):
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_animations=True, export_apply=False)
        return path

    def save(self, path=None):
        bpy.ops.wm.save_as_mainfile(filepath=path or bpy.data.filepath or os.path.abspath('scene.blend'))
        return bpy.data.filepath

    def _get(self, url, to=None):
        from urllib.request import Request, urlopen
        with urlopen(Request(url, headers={'User-Agent': AGENT}), timeout=120) as answer:
            body = answer.read()
        if to is None:
            return json.loads(body)
        os.makedirs(os.path.dirname(to), exist_ok=True)
        with open(to, 'wb') as out:
            out.write(body)
        return to

    def asset(self, asset_id, resolution='2k', folder=None):
        """A free real-world asset (CC0, Poly Haven; credit Poly Haven) put into the scene: a model, an HDRI sky or a material."""
        from urllib.parse import quote
        files = self._get(f'{HAVEN}/files/{quote(asset_id)}')
        folder = os.path.abspath(folder or os.path.join('assets', asset_id))

        def pick(entry):
            return entry.get(resolution) or entry[sorted(entry)[0]]

        def inside(name):
            to = os.path.abspath(os.path.join(folder, name))
            if not to.startswith(folder + os.sep):
                raise ValueError(f'the library named a file outside its folder: {name}')
            return to

        if 'gltf' in files:
            main = pick(files['gltf'])['gltf']
            first = self._get(main['url'], inside(f'{asset_id}.gltf'))
            for name, one in main.get('include', {}).items():
                self._get(one['url'], inside(name))
            had = set(bpy.context.scene.objects)
            bpy.ops.import_scene.gltf(filepath=first)
            return [o for o in bpy.context.scene.objects if o not in had]
        if 'hdri' in files:
            one = pick(files['hdri'])['hdr']
            path = self._get(one['url'], inside(f'{asset_id}.hdr'))
            world = bpy.data.worlds.new(asset_id)
            world.use_nodes = True
            tree = world.node_tree
            sky = tree.nodes.new('ShaderNodeTexEnvironment')
            sky.image = bpy.data.images.load(path)
            tree.links.new(sky.outputs['Color'], tree.nodes['Background'].inputs['Color'])
            bpy.context.scene.world = world
            return world
        material = bpy.data.materials.new(asset_id)
        material.use_nodes = True
        tree = material.node_tree
        shader = tree.nodes['Principled BSDF']
        for kind, socket_name, colour in (('Diffuse', 'Base Color', True), ('Rough', 'Roughness', False), ('Metal', 'Metallic', False), ('nor_gl', 'Normal', False)):
            if kind not in files:
                continue
            one = pick(files[kind])
            one = one.get('jpg') or one.get('png')
            path = self._get(one['url'], inside(os.path.basename(one['url'])))
            picture = tree.nodes.new('ShaderNodeTexImage')
            picture.image = bpy.data.images.load(path)
            if not colour:
                picture.image.colorspace_settings.name = 'Non-Color'
            out = picture.outputs['Color']
            if kind == 'nor_gl':
                bend = tree.nodes.new('ShaderNodeNormalMap')
                tree.links.new(out, bend.inputs['Color'])
                out = bend.outputs['Normal']
            tree.links.new(out, shader.inputs[socket_name])
        return material


def run(code, names):
    """One command: what it printed, or what went wrong with the line it went wrong on."""
    said = io.StringIO()
    try:
        with redirect_stdout(said):
            exec(compile(code, 'command', 'exec'), names)
        return {'status': 'success', 'result': {'executed': True, 'result': said.getvalue()}}
    except BaseException as error:  # a script's sys.exit must not close Blender
        where = [f'line {f.lineno}' for f in traceback.extract_tb(error.__traceback__) if f.filename == 'command']
        return {'status': 'error', 'message': f'{type(error).__name__}: {error} ({", ".join(where)})', 'result': {'result': said.getvalue()}}


def serve(port=PORT):
    word = secrets.token_hex(24)
    # Readable by this person only, where the system has that notion.
    with os.fdopen(os.open(TOKEN_FILE, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w', encoding='utf-8') as out:
        out.write(word)
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    listener.bind(('127.0.0.1', port))
    listener.listen(4)
    listener.setblocking(False)
    names = {'bpy': bpy, 'xroga': Kit(), '__name__': '__xroga__'}
    waiting = {}
    done = []

    def answer(client, reply):
        client.setblocking(True)
        client.settimeout(60)
        try:
            client.sendall(json.dumps(reply).encode('utf-8'))
        except OSError:
            pass
        client.close()
        waiting.pop(client, None)

    def step():
        try:
            client, _ = listener.accept()
            client.setblocking(False)
            waiting[client] = b''
        except OSError:
            pass
        for client in list(waiting):
            try:
                part = client.recv(1 << 20)
            except BlockingIOError:
                continue
            except OSError:
                part = b''
            if not part:
                client.close()
                waiting.pop(client)
                continue
            waiting[client] += part
            # A web page can reach this port too, but only as HTTP: anything that does not begin a command is dropped.
            if not waiting[client].lstrip().startswith(b'{') or len(waiting[client]) > 8 << 20:
                client.close()
                waiting.pop(client)
                continue
            try:
                command = json.loads(waiting[client].decode('utf-8'))
            except (ValueError, UnicodeDecodeError):
                continue
            if not secrets.compare_digest(str(command.get('token', '')), word):
                answer(client, {'status': 'error', 'message': 'the word in ' + TOKEN_FILE + ' is needed'})
                continue
            if command.get('type') == 'close':
                answer(client, {'status': 'success', 'result': {}})
                done.append(True)
                listener.close()
                return None
            answer(client, run(str(command.get('params', {}).get('code', '')), names))
        return 0.1

    print(f'XROGA BLENDER listening on 127.0.0.1:{port}', flush=True)
    if bpy.app.background:
        import time
        while not done:
            step()
            time.sleep(0.05)
    else:
        bpy.app.timers.register(step, persistent=True)


def send(script, port=PORT):
    with open(TOKEN_FILE, encoding='utf-8') as f:
        word = f.read().strip()
    with open(script, encoding='utf-8-sig') as f:
        code = f.read()
    with socket.create_connection(('127.0.0.1', port), timeout=900) as client:
        client.sendall(json.dumps({'type': 'execute_code', 'params': {'code': code}, 'token': word}).encode('utf-8'))
        got = b''
        while True:
            part = client.recv(1 << 20)
            if not part:
                break
            got += part
    reply = json.loads(got.decode('utf-8'))
    print(reply.get('result', {}).get('result', ''), end='')
    if reply['status'] != 'success':
        print(reply['message'])
        return 1
    return 0


def model(script, folder):
    folder = os.path.abspath(folder)
    os.makedirs(folder, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kit = Kit()
    with open(script, encoding='utf-8-sig') as f:
        reply = run(f.read(), {'bpy': bpy, 'xroga': kit, '__name__': '__main__'})
    print(reply['result']['result'], end='')
    if reply['status'] != 'success':
        print(reply['message'])
        return 1
    if not kit.meshes():
        print('the script left nothing to see in the scene')
        return 1
    kit.save(os.path.join(folder, 'scene.blend'))
    kit.glb(os.path.join(folder, 'model.glb'))
    kit.look(os.path.join(folder, 'views.png'))
    print('XROGA MODEL ' + json.dumps({**kit.stats(), 'folder': folder}))
    return 0


def main():
    # Run inside an open window with nothing after "--" (its Python console or Text Editor), it serves.
    inside = bpy is not None and not bpy.app.background
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else (['serve'] if inside else [] if bpy else sys.argv[1:])
    what = args[0] if args else ''
    if what == 'send':
        code = send(args[1], int(args[2]) if len(args) > 2 else PORT)
    elif what == 'serve' and bpy:
        serve(int(args[1]) if len(args) > 1 else PORT)
        return
    elif what == 'model' and bpy:
        code = model(args[1], args[2])
    else:
        print('write: model <script.py> <folder> | serve [port] | send <script.py> [port]')
        code = 2
    # Blender goes on to report success whatever a script did, unless it is ended here.
    if bpy and bpy.app.background:
        sys.stdout.flush()
        os._exit(code)
    sys.exit(code)


main()
