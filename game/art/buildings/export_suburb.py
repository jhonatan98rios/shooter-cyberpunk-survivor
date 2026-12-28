"""
Exports the whole buildings of the suburb, and its garbage, for the game: game/public/3D/suburb/<id>.glb.

One at a time, in a Blender without a window, and then its textures become WebP:

    blender -b --factory-startup -P art/buildings/export_suburb.py -- House01
    python3 art/textures_to_webp.py public/3D/suburb/house_01.glb

The look of suburb_houses.py is procedural, so it is baked. A model is two meshes, two draw calls for all the houses of a kind:

  Body      walls, slabs, windows, signs. One material: colour with soft shadows in the corners, roughness and metal, and
            glow: its lamps, and the light they throw on the walls around them
  Details   grilles, frames, pipes, cables: vertex colours and no texture. The game leaves the short ones out from afar
            (app/city/world/model-optimize.ts), which is the light version of a house

The middle of the walls is at the origin, as in the broken versions (fracture_suburb.py), and the ground is y = 0. The walls
reach SKIRT below it: the houses stand as high as the sidewalk, on ground that is lower.

The garbage (props/suburb_trash.py: Skip01, Pile01) is made the same way, but with smaller textures, its origin in its own
middle and no skirt. It has no lamps: its glow is black, and there only because the light tiers of the game keep the
textures of what glows and paint everything else in one colour.

The old cars (props/suburb_cars.py: OldCar01, OldTruck01) are made like the garbage and go to public/3D/cars. What has no wear is a detail,
but for the glass. Each wheel is a mesh of its own with its origin in its middle (Wheel_FL ...), painted like the details.
What only some of them carry is one more mesh, Load. Their other colours (SKINS) are only another colour texture for the Body,
<id>_<colour>.webp next to the model. Their wrecks come from cars/build_wreck.py.
"""

import json
import os
import sys
import tempfile

import bpy
import numpy as np

GAME = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
PROPS = {'Skip01': 'skip_01', 'Pile01': 'pile_01'}
CARS = {'OldCar01': 'old_car_01', 'OldTruck01': 'old_truck_01'}
CAR = sys.argv[-1] in CARS
PROP = CAR or sys.argv[-1] in PROPS
SOURCE = os.path.join(GAME, 'art/props/suburb_cars.py' if CAR else 'art/props/suburb_trash.py' if PROP else 'art/buildings/suburb_houses.py')
H = {'__name__': 'suburb', '__file__': SOURCE}
exec(compile(open(SOURCE).read(), SOURCE, 'exec'), H)

SKIRT = 0.2                                  # m
SIZE = {'colour': 1024, 'glow': 16, 'surface': 256} if PROP else {'colour': 2048, 'glow': 1024, 'surface': 512}  # px
AO = {'distance': 0.9, 'least': 0.45}        # m; light left in the deepest corner
GLOW_MAX = 2.5                               # the strongest lamp; the studio has much stronger ones
LUMINANCE = 1.2                              # of any lamp at most, as RENDER.emissiveMaxLuminance in the game: more would bloom over the signs
LIGHT_MAX = 0.9                              # of what the lamps throw on the walls: next to them it levels off, or a sign under its LED would be white
THIN = {'frame', 'iron', 'pvc', 'cable', 'metal', 'rust'}  # materials of the details ...
KEEP = {'Shelves', 'Shutter_frames', 'Freezer_lid', 'Car_engine', 'Car_hubs', 'Rack', 'Till', 'Tools', 'Compressor_motor'}  # ... but for these
if PROP:  # words and small things, sharper without a texture
    THIN, KEEP = {'ink', 'brush', 'red', 'white', 'seam', 'tape', 'can', 'bottle', 'green', 'crate', 'paper', 'steel', 'iron', 'metal'}, set()
GROUNDED = {'Walls', 'Porch_floor', 'Back_step', 'Step', 'Shop_step', 'Props', 'Stone', 'Garage_doors', 'Street_wall', 'Street_wall_stone', 'Portal_floor', 'Pots', 'Yard_floor'}  # what reaches the ground of the lot
IDS = {'House01': 'house_01', 'House02': 'house_02', 'House03': 'house_03', 'Market01': 'market_01', 'Workshop01': 'workshop_01', 'Mansion01': 'mansion_01', **PROPS, **CARS}


def principled(m):
    return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def output(m):
    return next(n for n in m.node_tree.nodes if n.type == 'OUTPUT_MATERIAL')


def join(objects, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = name
    return o


def bake(body, size, wire, kind='EMIT', samples=16, **options):
    """Pixels of one bake, linear, (size, size, 3). wire(material): sets what it gives out."""
    image = bpy.data.images.new('bake', size, size, float_buffer=True, is_data=True)
    for m in body.data.materials:
        tree = m.node_tree
        if wire:
            wire(m)
        node = next((n for n in tree.nodes if n.name == 'Bake'), None) or tree.nodes.new('ShaderNodeTexImage')
        node.name, node.image = 'Bake', image
        tree.nodes.active = node
    bpy.context.scene.cycles.samples = samples
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.bake(type=kind, margin=max(3, size // 256), use_clear=True, **options)
    px = np.empty(size * size * 4, np.float32)
    image.pixels.foreach_get(px)
    return px.reshape(size, size, 4)[..., :3].copy()


def emission(m):
    """The node that gives out light in the bakes that only look something up."""
    tree = m.node_tree
    node = tree.nodes.get('Out')
    if not node:
        node = tree.nodes.new('ShaderNodeEmission')
        node.name = 'Out'
    tree.links.new(node.outputs[0], output(m).inputs['Surface'])
    for l in list(node.inputs[0].links):
        tree.links.remove(l)
    return node


def colour(m):
    tree, node, base = m.node_tree, emission(m), principled(m).inputs['Base Color']
    ao = tree.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples, ao.inputs['Distance'].default_value = 2, AO['distance']
    ramp = tree.nodes.new('ShaderNodeMapRange')
    ramp.inputs['To Min'].default_value = AO['least']
    tree.links.new(ao.outputs['AO'], ramp.inputs['Value'])
    mix = tree.nodes.new('ShaderNodeVectorMath')
    mix.operation = 'SCALE'
    if base.links:
        tree.links.new(base.links[0].from_socket, mix.inputs[0])
    else:
        mix.inputs[0].default_value = base.default_value[:3]
    tree.links.new(ramp.outputs[0], mix.inputs['Scale'])
    tree.links.new(mix.outputs[0], node.inputs[0])


def repaint(m, old, new, shift):
    """Another colour for a worn paint, with its rust in other places."""
    for node in m.node_tree.nodes:
        for i in node.inputs:
            v = getattr(i, 'default_value', None)
            if not hasattr(v, '__len__') or isinstance(v, str) or len(v) < 3:
                continue
            for k in (1, 0.84):
                if all(abs(a - b * k) < 1e-4 for a, b in zip(v, old['paint'])):
                    v[0], v[1], v[2] = (c * k for c in new)
                    break
            if node.type == 'VECT_MATH' and tuple(v) == (old['shift'], 0, 0):
                v[0] = shift


def surface(m):
    p = principled(m)
    emission(m).inputs[0].default_value = (0, p.inputs['Roughness'].default_value, p.inputs['Metallic'].default_value, 1)


def lamps(m):
    p = principled(m)
    r, g, b = p.inputs['Emission Color'].default_value[:3]
    bright = 0.2126 * r + 0.7152 * g + 0.0722 * b
    k = min(GLOW_MAX, LUMINANCE / max(bright, 1e-3), p.inputs['Emission Strength'].default_value) / GLOW_MAX
    emission(m).inputs[0].default_value = (*(c * k for c in p.inputs['Emission Color'].default_value[:3]), 1)


def studio(m):
    m.node_tree.links.new(principled(m).outputs[0], output(m).inputs['Surface'])


def smooth(px):
    """Takes the grain out of a bake: the middle one of 3 x 3 pixels, and then a small blur."""
    around = lambda p: np.stack([np.roll(p, (i, j), (0, 1)) for i in (-1, 0, 1) for j in (-1, 0, 1)])
    px = np.median(around(px), 0)
    for _ in range(2):
        px = around(px).mean(0)
    return px


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def picture(name, px, data=False):
    size = px.shape[0]
    image = bpy.data.images.new(name, size, size, is_data=data)
    image.pixels.foreach_set(np.dstack([px if data else srgb(px), np.ones((size, size), np.float32)]).astype(np.float32).ravel())
    image.filepath_raw, image.file_format = os.path.join(tempfile.mkdtemp(), name + '.png'), 'PNG'
    image.save()
    return image


def save_webp(file, px):
    image = picture('skin', px)
    settings = bpy.context.scene.render.image_settings
    settings.file_format, settings.color_mode, settings.quality = 'WEBP', 'RGB', 90
    bpy.context.scene.view_settings.view_transform = 'Standard'
    image.save_render(os.path.join(GAME, 'public/3D/cars', file))


def run(name):
    own = H['build'](name)
    scene = bpy.context.scene
    depth = 0 if PROP else {'wide': H['D'], 'narrow': H['ND'], 'mansion': H['GD']}.get(H['HOUSES'][name].get('shape', 'wide'), H['MD'])
    scene.render.engine = 'CYCLES'
    scene.cycles.device, scene.cycles.use_denoising = 'CPU', False
    scene.world = bpy.data.worlds.new('Night')
    scene.world.use_nodes = True
    next(n for n in scene.world.node_tree.nodes if n.type == 'BACKGROUND').inputs[1].default_value = 0

    kind = lambda o: o.data.materials[0].name.split('_', 1)[1]
    thin = [o for o in own if kind(o) in THIN and o.name not in KEEP]
    wheels = {}
    if CAR:
        for o in own:
            if o.name[:8] in ('Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'):
                wheels.setdefault(o.name[:8], []).append(o)
        rolling = [o for parts in wheels.values() for o in parts]
        cargo = [o for o in own if o.name.startswith(H['LOADS'][name])]
        rolling += cargo
        thin = [o for o in own if o not in rolling and not principled(o.data.materials[0]).inputs['Base Color'].links and kind(o) not in ('glass', 'headlamp')]
    else:
        rolling = []
    for o in own:
        if o.name in GROUNDED:
            for v in o.data.vertices:
                if v.co.z < 0.02:
                    v.co.z = -SKIRT
        if PROP:  # a bag that leans reaches into the ground, and the game puts the lowest point of a model on it
            for v in o.data.vertices:
                v.co.z = max(v.co.z, 0)
    for o in thin + rolling:
        base = principled(o.data.materials[0]).inputs['Base Color'].default_value
        col = o.data.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
        for d in col.data:
            d.color = base
    details = join(thin, 'Details')
    wheels = [join(parts, name) for name, parts in wheels.items()]
    loads = [join(cargo, 'Load')] if CAR else []
    for o in loads:
        o.hide_render = True  # no shadow of it on a car without
    for o in wheels:
        middle = [(min(v.co[i] for v in o.data.vertices) + max(v.co[i] for v in o.data.vertices)) / 2 for i in range(3)]
        for v in o.data.vertices:
            v.co = [a - b for a, b in zip(v.co, middle)]
        o.location = middle
    body = join([o for o in scene.collection.objects if o.type == 'MESH' and o is not details and o not in wheels + loads], 'Body')

    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.0015, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')

    base = bake(body, SIZE['colour'], colour)
    if CAR:
        paint = next(m for m in body.data.materials if m.name.endswith('_paint'))
        now = dict(H['H']['HOUSES'][name])
        for skin, (new, shift) in H['SKINS'][name].items():
            repaint(paint, now, new, shift)
            now = {'paint': new, 'shift': shift}
            save_webp(f'{IDS[name]}_{skin}.webp', bake(body, SIZE['colour'], colour))
    rough = bake(body, SIZE['surface'], surface, samples=1)
    if PROP:
        glow = np.zeros((SIZE['glow'], SIZE['glow'], 3), np.float32)
    else:
        glow = bake(body, SIZE['glow'], lamps, samples=4)
        light = smooth(bake(body, SIZE['glow'], studio, 'DIFFUSE', 64, pass_filter={'DIRECT', 'INDIRECT'}))
        n = SIZE['colour'] // SIZE['glow']
        paint = base.reshape(SIZE['glow'], n, SIZE['glow'], n, 3).mean((1, 3))
        glow = np.clip(glow + paint * light / (1 + light / LIGHT_MAX) / GLOW_MAX, 0, 1)

    m = bpy.data.materials.new('Suburb_Body')
    m.use_nodes = True
    tree, p = m.node_tree, principled(m)

    def texture(image):
        node = tree.nodes.new('ShaderNodeTexImage')
        node.image = image
        return node.outputs[0]
    tree.links.new(texture(picture('colour', base)), p.inputs['Base Color'])
    tree.links.new(texture(picture('glow', glow)), p.inputs['Emission Color'])
    p.inputs['Emission Strength'].default_value = GLOW_MAX
    split = tree.nodes.new('ShaderNodeSeparateColor')
    tree.links.new(texture(picture('surface', rough, True)), split.inputs[0])
    tree.links.new(split.outputs[1], p.inputs['Roughness'])
    tree.links.new(split.outputs[2], p.inputs['Metallic'])
    d = bpy.data.materials.new('Suburb_Details')
    d.use_nodes = True
    q = principled(d)
    q.inputs['Roughness'].default_value, q.inputs['Metallic'].default_value = 0.55, 0.2
    node = d.node_tree.nodes.new('ShaderNodeVertexColor')
    node.layer_name = 'Col'
    d.node_tree.links.new(node.outputs[0], q.inputs['Base Color'])

    for o, mat in ((body, m), (details, d), *((o, d) for o in wheels + loads)):
        o.data.materials.clear()
        o.data.materials.append(mat)
        for f in o.data.polygons:
            f.material_index = 0
        mat.use_backface_culling = False
        for v in o.data.vertices:
            v.co.y -= depth / 2
    for o in (details, *wheels, *loads):
        while o.data.uv_layers:
            o.data.uv_layers.remove(o.data.uv_layers[0])
    target = os.path.join(GAME, 'public/3D/cars' if CAR else 'public/3D/suburb', IDS[name] + '.glb')
    os.makedirs(os.path.dirname(target), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=target, export_format='GLB', use_active_scene=True, export_animations=False, export_cameras=False,
                              export_lights=False, export_yup=True, export_vertex_color='MATERIAL', export_tangents=False)
    box = [[f([v.co[i] for o in (body, details, *loads) for v in o.data.vertices]) for i in range(3)] for f in (min, max)]
    tris = {o.name: sum(len(f.vertices) - 2 for f in o.data.polygons) for o in (body, details, *wheels, *loads)}
    print('EXPORT_OK', name, json.dumps({'min': [round(x, 2) for x in box[0]], 'max': [round(x, 2) for x in box[1]], 'triangles': tris, 'KB': os.path.getsize(target) // 1024}))


run(sys.argv[-1])
