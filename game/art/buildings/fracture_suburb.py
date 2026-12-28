"""
Breaks the buildings of the suburb into pieces: game/public/buildings/<name>/collapse.glb and metadata.json.

One at a time, in a Blender without a window:

    blender -b --factory-startup -P art/buildings/fracture_suburb.py -- House01

fracture_city.py cuts solid blocks out of a building, which suits a tower. These houses are hollow: they come apart as
plates of wall and slab, each cut by a 2D Voronoi pattern of its own, so every piece is flat and convex and its collider
fits it. The walls, their windows and doors are taken from suburb_houses.py. As for every building only walls, slabs and
flat windows stay; the smoke hides the change. The middle of the walls is at the origin, where the game wants it: the whole
models have their front there, and have to be moved back by half their depth when they are exported. Colours are vertex colours: one material, one draw call for a ruin.
"""

import json
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

GAME = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SOURCE = os.path.join(GAME, 'art/buildings/suburb_houses.py')
H = {'__name__': 'suburb_houses'}
exec(compile(open(SOURCE).read(), SOURCE, 'exec'), H)

THICK = 0.3    # m, of walls and slabs. More than the real ones: thin plates would pass through each other
JITTER = 0.24  # share of its cell a seed moves
CONCRETE, GLASS, DOOR, INSIDE = (0.30, 0.29, 0.27), (0.02, 0.024, 0.032), (0.12, 0.055, 0.026), (0.27, 0.25, 0.22)
RED, BRICK, CAR = (0.20, 0.055, 0.035), (0.30, 0.125, 0.065), (0.42, 0.35, 0.25)
STONE, MARBLE, POOL = (0.03, 0.029, 0.032), (0.55, 0.53, 0.50), (0.08, 0.32, 0.38)

# piece: m, about how wide its pieces are. Larger ones for a larger building: with a hundred of them the physics is slow
BUILDINGS = {
    'House01': {'id': 'house_01', 'title': 'House 01', 'piece': 2.6, 'seed': 20270110},
    'House02': {'id': 'house_02', 'title': 'House 02', 'piece': 3.4, 'seed': 20270111},
    'House03': {'id': 'house_03', 'title': 'House 03', 'piece': 3.9, 'seed': 20270112},
    'Market01': {'id': 'market_01', 'title': 'Market 01', 'piece': 3.1, 'seed': 20270113},
    'Workshop01': {'id': 'workshop_01', 'title': 'Workshop 01', 'piece': 3.1, 'seed': 20270114},
    'Mansion01': {'id': 'mansion_01', 'title': 'Mansion 01', 'piece': 7.0, 'seed': 20270119},
}


# ---- polygons in the plane of a plate, counterclockwise ----
def clip(poly, p, n):
    """The part of a convex polygon where (q - p) . n <= 0."""
    out = []
    for i, a in enumerate(poly):
        b = poly[(i + 1) % len(poly)]
        da, db = ((q[0] - p[0]) * n[0] + (q[1] - p[1]) * n[1] for q in (a, b))
        if da <= 0:
            out.append(a)
        if (da < 0 < db) or (db < 0 < da):
            t = da / (da - db)
            out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    clean = [q for i, q in enumerate(out) if math.dist(q, out[i - 1]) > 1e-4]
    return clean if len(clean) > 2 else []


def rect(u0, u1, v0, v1):
    return [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]


def area(poly):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(poly, poly[1:] + poly[:1])) / 2


def cells(w, h, piece, rng):
    """Voronoi cells of a rectangle, from seeds on a grid that are moved about. At least two rows, or whole walls would stay up."""
    nu, nv = max(2 if w > 3.8 else 1, round(w / piece)), max(2 if h > 2 else 1, round(h / piece))
    seeds = [((i + 0.5 + rng.uniform(-JITTER, JITTER)) * w / nu, (j + 0.5 + rng.uniform(-JITTER, JITTER)) * h / nv) for i in range(nu) for j in range(nv)]
    for s in seeds:
        poly = rect(0, w, 0, h)
        for o in seeds:
            if o is not s and poly:
                poly = clip(poly, ((s[0] + o[0]) / 2, (s[1] + o[1]) / 2), (o[0] - s[0], o[1] - s[1]))
        yield poly


# ---- plates ----
class Plate:
    """at: a corner of its face; u, v: along the face; out: away from it. holes: (colour, u0, u1, v0, v1)"""

    def __init__(self, at, u, v, w, h, face, back, holes=()):
        self.at, self.u, self.v, self.w, self.h = Vector(at), Vector(u), Vector(v), w, h
        self.out = self.u.cross(self.v)
        self.face, self.back, self.holes = face, back, holes


def slab(x0, x1, y0, y1, top, face=CONCRETE):
    return Plate((x0, y0, top), (1, 0, 0), (0, 1, 0), x1 - x0, y1 - y0, face, CONCRETE)


def box(x0, x1, y0, y1, z0, z1, color, dark=None):
    c = [Vector((x, y, z)) for z in (z0, z1) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
    return [([c[i] for i in f], color) for f in ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))]


def record(name):
    """The walls of the model, as suburb_houses.py builds them: (origin, u, length, holes, z0, z1, is it of brick)."""
    walls = []
    original = H['kit']

    def kit(n):
        k = original(n)
        build = k.wall

        def wall(origin, u, length, holes, z0=0.0, z1=H['CEIL'], bm=None):
            walls.append((origin, u, length, holes, z0, z1, bm is not None))
            return build(origin, u, length, holes, z0, z1, bm)
        k.wall = wall
        return k
    H['kit'] = kit
    H['build'](name)
    H['kit'] = original
    return walls


def mansion(walls, paint):
    """The same for the big one. Both floors of a wall are one plate, or there would be too many pieces."""
    CEIL, ROOF, STOREY, T = H['CEIL'], H['ROOF'], H['STOREY'], THICK
    TOP, W, D, FORE, WING = ROOF + STOREY, H['GW'], H['GD'], H['FORE'], H['WING']
    (p0, p1, q0, q1), PTOP, rim = H['PENT'], TOP + STOREY, H['PARAPET'] + 0.05
    a, b = -W / 2, W / 2

    def color(kind, z):  # the big doors are holes of the model that something else fills
        return DOOR if kind == 'door' else STONE if kind == 'open' and z < 0.1 else GLASS
    # around: the main house, the third floor; the wings have no back wall
    plates = []
    for origin, u, length, holes, z0, z1, _ in walls:
        if z0 == ROOF:
            continue
        up = [w for w in walls if w[4] == ROOF and w[:3] == (origin, u, length)]
        top = (PTOP if z0 == TOP else TOP if up else ROOF) + rim
        flat = [(color(k, c), i, j, c, d) for w in [holes, *(w[3] for w in up)] for k, i, j, c, d in w]
        # the walls along y end where they meet one along x
        ends = [any(o[1][0] and o[4] == z0 and abs(o[0][1] - y) < 0.01 and min(o[0][0], o[0][0] + o[1][0] * o[2]) - 0.01 < origin[0] < max(o[0][0], o[0][0] + o[1][0] * o[2]) + 0.01 for o in walls) for y in (origin[1], origin[1] + u[1] * length)]
        meets_front = [abs(y - FORE) < 0.01 and z0 == 0 and length == FORE for y in (origin[1], origin[1] + u[1] * length)]  # a wing ends at the face of the main house
        start, end = (T if u[1] and hit and not wing else 0 for hit, wing in zip(ends, meets_front))
        plates.append(Plate((origin[0] + u[0] * start, origin[1] + u[1] * start, z0), (*u, 0), (0, 0, 1), length - start - end, top - z0, paint, INSIDE, [(c, i - start, j - start, k - z0, m - z0) for c, i, j, k, m in flat]))
    plates += [slab(a + T, b - T, FORE + T, D - T, z) for z in (ROOF, TOP)] + [slab(p0 + T, p1 - T, q0 + T, q1 - T, PTOP)]
    plates += [slab(x0 + T, x1 - T, T, FORE, ROOF) for x0, x1 in ((a, -WING), (WING, b))] + [slab(-4.2, 4.2, FORE - 2.6, FORE, ROOF, MARBLE)]
    whole = [box(x - 0.18, x + 0.18, FORE - 2.43, FORE - 2.07, 0, ROOF - T, MARBLE) for x in (-3.8, -2.1, 2.1, 3.8)]
    for s in (-1, 1):
        x0, x1 = sorted((s * 3.4, s * 4.2))
        whole.append(box(x0, x1, -0.28, 0.52, 0, 2.6, STONE))
        x0, x1 = sorted((s * 4.2, s * WING))
        whole.append(box(x0, x1, 0, THICK, 0, 2.4, paint))
    whole.append(box(-12.7, -5.5, 22.5, 25.7, TOP, TOP + 0.5, POOL))
    return plates, whole, None, D


def describe(name):
    """Everything the building is broken into: plates to cut, and whole pieces as lists of (corners, colour)."""
    spec = H['HOUSES'][name]
    shape, floors = spec.get('shape', 'wide'), spec['floors']
    paint = tuple(0.82 * p + 0.1 * d for p, d in zip(spec['paint'], spec['dirt']))  # dirty all over
    CEIL, ROOF, STOREY = H['CEIL'], H['ROOF'], H['STOREY']
    TOP = ROOF + (floors - 1) * STOREY
    EDGE = TOP + H['PARAPET'] + 0.05
    walls = record(name)
    if shape == 'mansion':
        return mansion(walls, paint)
    T = THICK

    def inner(w):  # the walls behind a porch end under its ceiling; the others go up to the next floor, or are the parapet too
        return shape == 'wide' and (w[0][1] == H['PORCH'] and w[1] == (1, 0) or w[0][0] == H['XP'] and w[1] == (0, 1))

    def solid(w):  # the ground a wall stands on
        (ox, oy), (ux, uy), length = w[:3]
        a, b = (ox, oy), (ox + ux * length - uy * T, oy + uy * length + ux * T)
        return min(a[0], b[0]), max(a[0], b[0]), min(a[1], b[1]), max(a[1], b[1])

    plates, whole = [], []
    for w in walls:
        (ox, oy), (ux, uy), length, holes, z0, z1, brick = w
        top = z1 if inner(w) else EDGE if z1 > TOP - 1 else z1 + ROOF - CEIL
        start = end = 0.0
        if uy:  # the walls along y end where they meet one along x
            for o in walls:
                if o[1][0] and o[4] == z0:
                    x0, x1, y0, y1 = solid(o)
                    for where in ('start', 'end'):
                        s = 0.0 if where == 'start' else length
                        inside = s + 0.05 if where == 'start' else s - 0.05
                        px, py = ox - uy * T / 2, oy + uy * inside
                        if x0 < px < x1 and y0 < py < y1:
                            if where == 'start': start = T
                            else: end = T
        flat = [({'door': DOOR}.get(k, GLASS), a - start, b - start, c - z0, d - z0) for k, a, b, c, d in holes]
        plates.append(Plate((ox + ux * start, oy + uy * start, z0), (ux, uy, 0), (0, 0, 1), length - start - end, top - z0, BRICK if brick else paint, INSIDE, flat))

    levels = [ROOF + k * STOREY for k in range(floors)]
    D = {'wide': H['D'], 'narrow': H['ND']}.get(shape, H['MD'])
    if shape == 'wide':
        X0, X1, XP, P = H['X0'], H['X1'], H['XP'], H['PORCH']
        for z in levels:
            plates += [slab(X0 + T, XP, T, D - T, z), slab(XP, X1, 0, P + T, z), slab(XP, X1 - T, P + T, D - T, z)]
        plates += [Plate((XP, 0, TOP), (1, 0, 0), (0, 0, 1), X1 - XP, EDGE - TOP, paint, paint),
                   Plate((X1, T, TOP), (0, 1, 0), (0, 0, 1), P, EDGE - TOP, paint, paint)]
        for k in range(floors):
            for x in (X1 - 0.3, X1 - 3.75):
                whole.append(box(x, x + 0.3, 0, 0.3, k and levels[k - 1], CEIL + k * STOREY, paint))
    elif shape == 'narrow':
        a, b = -H['NW'] / 2, H['NW'] / 2
        plates += [slab(a + T, b - T, T, D - T, levels[0]), slab(a + T, b - T, T, D - T, levels[1]), slab(a + T, b + 0.2 - T, T - 0.4, D - T, levels[2]), slab(a, b, -0.95, 0, levels[0], RED)]
    else:
        a, b = -H['MW'] / 2, H['MW'] / 2
        plates += [slab(a + T, b - T, T, D - T, z) for z in levels] + [slab(a, b, -1.2, 0, levels[0], RED)]
        if shape == 'workshop':  # its car: too far out on the sidewalk to be gone all at once
            x = a + 1.7
            lower, upper = box(x - 0.78, x + 0.78, -2.0, 1.8, 0.24, 0.92, CAR), box(x - 0.66, x + 0.66, -0.45, 1.55, 0.92, 1.4, GLASS)
            whole.append(lower + upper[1:])
    bend = H['lean'] if shape == 'narrow' else None
    return plates, whole, bend, D


def cut(plate, piece, rng):
    """Its pieces, as lists of (corners, colour)."""
    def put(q, deep):
        return plate.at + plate.u * q[0] + plate.v * q[1] - plate.out * deep

    total, pieces = 0.0, []
    for poly in cells(plate.w, plate.h, piece, rng):
        total += area(poly)
        faces = [([put(q, 0) for q in poly], plate.face), ([put(q, THICK) for q in reversed(poly)], plate.back)]
        for i, p in enumerate(poly):
            q = poly[(i + 1) % len(poly)]
            faces.append(([put(p, 0), put(p, THICK), put(q, THICK), put(q, 0)], plate.back))
        for color, u0, u1, v0, v1 in plate.holes:
            part = poly
            for p, n in (((u0, 0), (-1, 0)), ((u1, 0), (1, 0)), ((0, v0), (0, -1)), ((0, v1), (0, 1))):
                part = part and clip(part, p, n)
            if part and area(part) > 0.01:
                faces.append(([put(q, -0.02) for q in part], color))
        pieces.append(faces)
    assert abs(total - plate.w * plate.h) < 0.01, ('the pieces do not fill the plate', total, plate.w * plate.h)
    return pieces


def run(name):
    b = BUILDINGS[name]
    out = os.path.join(globals().get('OUT', os.path.join(GAME, 'public/buildings')), b['id'])
    os.makedirs(out, exist_ok=True)
    plates, whole, bend, depth = describe(name)
    rng = random.Random(b['seed'])
    pieces = [p for plate in plates for p in cut(plate, b['piece'], rng)] + whole

    scene = bpy.data.scenes.new('Collapse')
    bpy.context.window.scene = scene
    mat = bpy.data.materials.new('Rubble')
    mat.use_nodes = True
    tree = mat.node_tree
    p = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Roughness'].default_value = 0.9
    node = tree.nodes.new('ShaderNodeVertexColor')
    node.layer_name = 'Col'
    tree.links.new(node.outputs[0], p.inputs['Base Color'])
    root = bpy.data.objects.new('Building_Collapse', None)
    scene.collection.objects.link(root)

    def centre(faces):
        pts = [q for f, _ in faces for q in f]
        return [(min(q[i] for q in pts) + max(q[i] for q in pts)) / 2 for i in range(3)], [max(q[i] for q in pts) - min(q[i] for q in pts) for i in range(3)]

    def moved(q):
        x, z = bend(q.x, q.z) if bend else (q.x, q.z)
        return Vector((x, q.y - depth / 2, z))
    pieces = [[([moved(q) for q in f], c) for f, c in faces] for faces in pieces]
    pieces.sort(key=lambda f: [round(centre(f)[0][i], 3) for i in (2, 0, 1)])  # from the ground up
    meta, colliders = [], []
    for i, faces in enumerate(pieces, 1):
        mid, size = centre(faces)
        verts = [q - Vector(mid) for f, _ in faces for q in f]
        index, n = [], 0
        for f, _ in faces:
            index.append(tuple(range(n, n + len(f))))
            n += len(f)
        me = bpy.data.meshes.new(f'Block_V{i:02d}_mesh')
        me.from_pydata(verts, [], index)
        col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        colors = [c for f, c in faces for _ in f]
        for d, c in zip(col.data, colors):
            d.color = (*c, 1)
        me.materials.append(mat)
        o = bpy.data.objects.new(f'Block_V{i:02d}', me)
        scene.collection.objects.link(o)
        o.location, o.parent = mid, root
        yup = lambda v, s=1: [round(v[0], 3), round(v[2], 3), round(s * v[1], 3)]
        meta.append({
            'id': o.name, 'role': 'structure', 'dimensions': [round(s, 3) for s in size], 'dimensions_gltf_yup': yup(size),
            'center': [round(c, 3) for c in mid], 'center_gltf_yup': yup(mid, -1), 'bbox_volume_m3': round(math.prod(size), 1),
            'materials': ['Rubble'], 'has_solid_core': False, 'vertices': len(verts), 'faces': len(faces),
        })
        half = [s / 2 for s in size]
        colliders.append({
            'block': o.name, 'shape': 'convex_hull', 'fallback_box_half_extents': [round(h, 3) for h in half], 'fallback_box_half_extents_gltf_yup': yup(half),
            'local_offset': [0.0, 0.0, 0.0], 'local_rotation_quat_wxyz': [1.0, 0.0, 0.0, 0.0],
        })
    bpy.context.view_layer.update()
    target = os.path.join(out, 'collapse.glb')
    bpy.ops.export_scene.gltf(filepath=target, export_format='GLB', use_active_scene=True, export_animations=False, export_cameras=False,
                              export_lights=False, export_yup=True, export_texcoords=False, export_vertex_color='ACTIVE')
    every, size = centre([f for faces in pieces for f in faces])
    with open(os.path.join(out, 'metadata.json'), 'w') as f:
        json.dump({
            'id': b['id'], 'name': b['title'], 'units': 'meters', 'up_axis': 'Y (glTF)', 'source_reference': f'game/art/buildings/suburb_houses.py {name}',
            'files': {'intact': None, 'collapse': 'collapse.glb'}, 'intact_root': 'Building_Intact', 'collapse_root': root.name,
            'approx_dimensions': [round(s, 2) for s in size],
            'metadata_axes': {'dimensions_and_center': 'Blender Z-up (x=width, y=depth, z=height)', 'fields_suffixed_gltf_yup': 'glTF/Three.js Y-up local axes (x, y=height, z)'},
            'animation': None,
            'fragmentation': {
                'type': 'pre-fractured static plates (2D Voronoi in every wall and slab)', 'block_count': len(pieces), 'has_animation': False, 'ready_for_runtime_physics': True,
                'description': 'Hollow building: every piece is a flat convex plate of a wall or a slab. No animation tracks; simulate in real time.',
            },
            'large_blocks_count': len(pieces), 'blocks': meta,
            'colliders': {'count': len(colliders), 'mode_runtime': 'Each block is an independent rigid body. Convex hull collider is recommended; box half-extents provided as cheap fallback.', 'items': colliders},
            'materials': ['Rubble'],
            'notes': 'Made by art/buildings/fracture_suburb.py. Colours are vertex colours.',
        }, f, indent=2)
    print('FRACTURE_OK', name, 'pieces', len(pieces), 'triangles', sum(len(f) - 2 for faces in pieces for f, _ in faces), 'size', [round(s, 2) for s in size], 'bytes', os.path.getsize(target))


run(globals().get('NAME') or sys.argv[-1])
