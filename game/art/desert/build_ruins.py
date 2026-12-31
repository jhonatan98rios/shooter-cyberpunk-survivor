"""
The ruins of the desert: game/public/3D/desert/<id>.glb, each with the solids for config/assets.ts printed as JSON.

    blender -b --factory-startup -P art/desert/build_ruins.py -- ruin_tower [folder for a picture]

They are copies of the broken buildings of the city (public/buildings/<name>/collapse.glb), which are only read: some of
the blocks they are cut into are taken away from the top, a few of those lie around the foot, the rest leans and sinks
into the sand. The windows are black holes. No glass, no light: one material with vertex colours, sand on whatever faces
up. The sand line is z = 0 here; how deep a ruin reaches below it is printed as `buried`.
"""

import json
import math
import os
import random
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.noise import noise

GAME = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))

# cut: m, up to where it still stands, left and right end. rough: m the cut goes up and down. sink: m. lean: degrees, sideways and
# forwards. fallen: blocks at its foot, and their scale. keep: which part of the building, by the height of the middle of a block
RUINS = {
    'ruin_tower': {'of': 'tower', 'cut': (34, 58), 'rough': 7, 'sink': 9, 'lean': (7, -3), 'fallen': (5, 0.55), 'seed': 3},
    'ruin_tower_top': {'of': 'tower', 'from': 48, 'cut': (90, 90), 'rough': 0, 'sink': 7, 'lean': (82, 9), 'fallen': (3, 0.4), 'seed': 5},
    'ruin_block': {'of': 'soviet', 'cut': (31, 7), 'rough': 5, 'sink': 5, 'lean': (-2, 3), 'fallen': (7, 0.5), 'seed': 11},
    'ruin_bank': {'of': 'bank', 'cut': (44, 25), 'rough': 5, 'sink': 11, 'lean': (4, 4), 'fallen': (4, 0.5), 'seed': 4},
    'ruin_station': {'of': 'police', 'cut': (13, 27), 'rough': 4, 'sink': 6, 'lean': (-4, -5), 'fallen': (5, 0.5), 'seed': 8},
    'ruin_mall': {'of': 'neon_mall', 'cut': (12, 24), 'rough': 3, 'sink': 5, 'lean': (3, 5), 'fallen': (5, 0.5), 'seed': 9},
    'ruin_offices': {'of': 'building', 'cut': (16, 11), 'rough': 2, 'sink': 3, 'lean': (-13, 6), 'fallen': (4, 0.6), 'seed': 2},
    'ruin_site': {'of': 'construction', 'cut': (30, 12), 'rough': 2, 'sink': 3, 'lean': (4, -3), 'fallen': (4, 0.5), 'seed': 6},
    'ruin_house': {'of': 'house_02', 'cut': (7, 3.4), 'rough': 1.2, 'sink': 1.4, 'lean': (5, -4), 'fallen': (9, 0.9), 'seed': 7},
}
SOLID = {'bank': 36, 'police': 22, 'tower': 82, 'neon_mall': 20}  # m: from here up small loose parts go
CONCRETE, DARK, STONE, HOLE, SAND, STEEL = (0.47, 0.41, 0.35), (0.22, 0.195, 0.185), (0.56, 0.47, 0.36), (0.012, 0.01, 0.014), (0.42, 0.29, 0.17), (0.14, 0.075, 0.05)
DEEP = 4     # m under the sand nothing is left: nobody sees it
RUBBLE = 0.7  # m the loose blocks sink deeper than they need: the sand around a ruin is not level
CELL = 2     # m, of the grid the solids are measured on
LOW, HIGH = 0.6, 2.2  # m: what is in the way of a person
CLIMB = 4.5  # m: lower ones can be stood on


def color_of(name):
    n = name.lower()
    if 'glass' in n or 'window' in n or 'mirror' in n:
        return None  # a window
    if 'steel' in n or 'mullion' in n:
        return STEEL
    if 'marble' in n:
        return STONE
    if 'dark' in n or 'dk' in n or 'bk2_stone' in n:
        return DARK
    return CONCRETE


def load(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(GAME, 'public/buildings', name, 'collapse.glb'))
    blocks = []
    for o in [o for o in bpy.data.objects if o.type == 'MESH']:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bm.transform(o.matrix_world)
        if name in SOLID:
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.002)
            drop_bits(bm, SOLID[name])
            if not bm.verts:
                continue
        blocks.append((bm, [m.name for m in o.data.materials], 'color' in ' '.join(a.name.lower() for a in o.data.color_attributes)))
    return blocks


def drop_bits(bm, above):
    """Small loose parts high up (machines, aerials, signs): what carried them may be gone."""
    left = set(bm.verts)
    while left:
        todo = [left.pop()]
        part = set(todo)
        while todo:
            for e in todo.pop().link_edges:
                for v in e.verts:
                    if v in left:
                        left.discard(v)
                        part.add(v)
                        todo.append(v)
        lo, hi = (Vector([f(v.co[i] for v in part) for i in range(3)]) for f in (min, max))
        if lo.z > above and (hi - lo).length < 9 and min(hi - lo) < 3:
            bmesh.ops.delete(bm, geom=list(part), context='VERTS')


def middle(bm):
    n = len(bm.verts)
    return sum((v.co for v in bm.verts), Vector()) / n


def build(name, spec):
    rng = random.Random(spec['seed'])
    blocks = load(spec['of'])
    xs = [v.co.x for bm, *_ in blocks for v in bm.verts]
    x0, x1 = min(xs), max(xs)
    y0, y1 = min(v.co.y for bm, *_ in blocks for v in bm.verts), max(v.co.y for bm, *_ in blocks for v in bm.verts)
    stands, loose = [], []
    for b in blocks:
        c = middle(b[0])
        if c.z < spec.get('from', -99):
            continue
        k = (c.x - x0) / (x1 - x0)
        top = spec['cut'][0] + (spec['cut'][1] - spec['cut'][0]) * k + noise(c * 0.13 + Vector((spec['seed'], 0, 0))) * 2 * spec['rough']
        (stands if c.z < top else loose).append((b, top - c.z))
    size = max(x1 - x0, y1 - y0)
    # the ones next to the cut have moved
    for (bm, *_), below in stands:
        if below < size * 0.12 and spec['rough']:
            c = middle(bm)
            turn = Matrix.Rotation(math.radians(rng.uniform(-6, 6)), 4, Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), 0.2)).normalized())
            bm.transform(Matrix.Translation(c + Vector((rng.uniform(-.3, .3), rng.uniform(-.3, .3), -.1))) @ turn @ Matrix.Translation(-c))
    foot = spec.get('from', 0)
    lean = Matrix.Rotation(math.radians(spec['lean'][0]), 4, 'Y') @ Matrix.Rotation(math.radians(spec['lean'][1]), 4, 'X')
    pose = lean @ Matrix.Translation((-(x0 + x1) / 2, -(y0 + y1) / 2, -foot))
    for (bm, *_), _ in stands:
        bm.transform(pose)
    if foot:  # it lies: on its lower side
        low = min(v.co.z for (bm, *_), _ in stands for v in bm.verts)
        for (bm, *_), _ in stands:
            bm.transform(Matrix.Translation((0, 0, -low)))
    for (bm, *_), _ in stands:
        bm.transform(Matrix.Translation((0, 0, -spec['sink'])))
    here = [v.co for (bm, *_), _ in stands for v in bm.verts if -1 < v.co.z < 3] or [Vector((x0, y0, 0)), Vector((x1, y1, 0))]
    fx0, fx1, fy0, fy1 = min(p.x for p in here), max(p.x for p in here), min(p.y for p in here), max(p.y for p in here)
    count, scale = spec['fallen']
    pool = sorted(loose or [(b, 0) for b, _ in stands], key=lambda b: -len(b[0][0].verts))
    rubble = []
    for i in range(count):
        src = pool[rng.randrange(len(pool))][0]
        bm = src[0].copy()
        c = middle(bm)
        s = scale * rng.uniform(0.5, 1)
        spin = Matrix.Rotation(rng.uniform(0, 6.3), 4, 'Z') @ Matrix.Rotation(rng.uniform(-1.2, 1.2), 4, 'X') @ Matrix.Rotation(rng.uniform(-.8, .8), 4, 'Y')
        bm.transform(spin @ Matrix.Scale(s, 4) @ Matrix.Translation(-c))
        reach = max(v.co.length for v in bm.verts)
        a = rng.uniform(0, 6.3)
        at = Vector(((fx0 + fx1) / 2 + math.cos(a) * ((fx1 - fx0) / 2 + reach * .7), (fy0 + fy1) / 2 + math.sin(a) * ((fy1 - fy0) / 2 + reach * .7), 0))
        low = min(v.co.z for v in bm.verts)
        bm.transform(Matrix.Translation(at + Vector((0, 0, -low * rng.uniform(.2, .7) - RUBBLE))))
        rubble.append((bm, *src[1:]))
    return [b for b, _ in stands] + rubble, rng


def drop_floating(bm):
    """Whatever hangs in the air, because the blocks that carried it are gone. Pieces hold together where they touch (0.4 m)."""
    size = 0.4
    faces = list(bm.faces)
    parent = list(range(len(faces)))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    cells = {}
    for i, f in enumerate(faces):
        a, b, c = (np.array(v.co) for v in f.verts)
        n = max(1, math.ceil(max(np.linalg.norm(b - a), np.linalg.norm(c - a), np.linalg.norm(c - b)) / (size * 0.8)))
        u, v = np.meshgrid(np.arange(n + 1) / n, np.arange(n + 1) / n)
        inside = u + v <= 1 + 1e-9
        points = a + u[inside][:, None] * (b - a) + v[inside][:, None] * (c - a)
        for cell in set(map(tuple, np.floor(points / size).astype(int).tolist())):
            other = cells.setdefault(cell, i)
            if other != i:
                parent[find(i)] = find(other)
    for (x, y, z), i in cells.items():
        for near in ((x + 1, y, z), (x, y + 1, z), (x, y, z + 1)):
            if near in cells:
                parent[find(i)] = find(cells[near])
    low = {}
    for i, f in enumerate(faces):
        k = find(i)
        low[k] = min(low.get(k, 1e9), *(v.co.z for v in f.verts))
    gone = [f for i, f in enumerate(faces) if low[find(i)] > -0.3]
    print('floating:', len({find(i) for i in range(len(faces)) if low[find(i)] > -0.3}), 'pieces,', len(gone), 'triangles')
    bmesh.ops.delete(bm, geom=gone, context='FACES')


def finish(name, blocks, rng):
    """One mesh of all blocks, with its colours."""
    out = bmesh.new()
    paint = out.loops.layers.float_color.new('Color')
    for bm, mats, coloured in blocks:
        own = bm.loops.layers.float_color.active or bm.loops.layers.color.active
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.002)
        bm.normal_update()
        shade = rng.uniform(0.82, 1.12)
        is_window = lambda f: color_of(mats[f.material_index]) is None if mats else False
        dark = {f for f in bm.faces if is_window(f)}
        for f in list(bm.faces):
            base = HOLE if f in dark else (color_of(mats[f.material_index]) or DARK) if mats else CONCRETE
            for l in f.loops:
                c = base
                if own and coloured and f not in dark:
                    o = l[own]
                    c = tuple(0.15 * a + 0.75 * b for a, b in zip(o[:3], CONCRETE))
                l_color.setdefault(l, c)
        slot = {}
        for f in bm.faces:
            try:
                g = out.faces.new([slot.setdefault(v, None) or slot.__setitem__(v, out.verts.new(v.co)) or slot[v] for v in f.verts])
            except ValueError:
                continue
            for a, b in zip(g.loops, f.loops):
                c = Vector(l_color[b]) * shade
                up = max(0, min(1, (f.normal.z - 0.35) / 0.4))
                dust = max(up * 0.85, 0.75 * max(0, min(1, 1 - (b.vert.co.z - 0.2) / 3.5)))  # what faces up, and the foot
                c = c.lerp(Vector(SAND), dust if f not in dark else dust * 0.35)
                c *= 1 + 0.12 * noise(b.vert.co * 0.35)
                a[paint] = (*c, 1)
        l_color.clear()
    # nothing deep under the sand
    bmesh.ops.bisect_plane(out, geom=out.verts[:] + out.edges[:] + out.faces[:], plane_co=(0, 0, -DEEP), plane_no=(0, 0, -1), clear_outer=True)
    bmesh.ops.triangulate(out, faces=out.faces[:])
    drop_floating(out)
    me = bpy.data.meshes.new(name)
    out.to_mesh(me)
    me.color_attributes.active_color_index = me.color_attributes.render_color_index = 0
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    m = bpy.data.materials.new('Ruin')
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Roughness'].default_value = 1
    v = m.node_tree.nodes.new('ShaderNodeVertexColor')
    v.layer_name = 'Color'
    m.node_tree.links.new(v.outputs['Color'], b.inputs['Base Color'])
    me.materials.append(m)
    return o, out


l_color = {}


def solids(bm):
    """What is in people's way, on a grid of CELL: [x0, x1, y0, y1, top or None]."""
    tree = BVHTree.FromBMesh(bm)
    P = [v.co for v in bm.verts]
    x0, y0 = min(p.x for p in P), min(p.y for p in P)
    nx, ny = math.ceil((max(p.x for p in P) - x0) / CELL), math.ceil((max(p.y for p in P) - y0) / CELL)

    def at(x, y):
        z, inside, top, touch = 200.0, 0, None, False
        for _ in range(200):
            hit, normal, _i, _d = tree.ray_cast(Vector((x, y, z)), Vector((0, 0, -1)))
            if hit is None or hit.z < LOW:
                break
            if normal.z > 0:
                inside += 1
            else:
                inside -= 1
            if normal.z > 0 and top is None:
                top = hit.z
            touch = touch or hit.z < HIGH
            z = hit.z - 1e-3
        return top if (inside > 0 or touch) and top else None

    cells = {}
    for i in range(nx):
        for j in range(ny):
            tops = [at(x0 + (i + a) * CELL, y0 + (j + b) * CELL) for a in (.2, .5, .8) for b in (.2, .5, .8)]
            tops = [t for t in tops if t is not None]
            if len(tops) >= 3:
                cells[i, j] = math.ceil(max(tops)) if max(tops) <= CLIMB else None
    # holes nobody can get into are walls too
    open_, todo = set(), [(-1, -1)]
    while todo:
        i, j = todo.pop()
        if (i, j) in open_ or (i, j) in cells and cells[i, j] is None or not (-1 <= i <= nx and -1 <= j <= ny):
            continue
        open_.add((i, j))
        todo += [(i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)]
    for i in range(nx):
        for j in range(ny):
            if (i, j) not in open_:
                cells[i, j] = None
    rects = []
    left = dict(cells)
    while left:
        best = None
        for (i, j), top in left.items():
            wide = 0
            while (i + wide, j) in left and left[i + wide, j] == top:
                wide += 1
            w, h = wide, 0
            while w and best is None or w and w * (ny - j) > best[0]:
                n = 0
                while n < w and (i + n, j + h) in left and left[i + n, j + h] == top:
                    n += 1
                w = min(w, n)
                h += 1
                if w and (best is None or w * h > best[0]):
                    best = (w * h, i, j, w, h, top)
                if not w:
                    break
        _, i, j, w, h, top = best
        for a in range(w):
            for b in range(h):
                del left[i + a, j + b]
        if w * h > 1 or top is None:
            rects.append([x0 + i * CELL, x0 + (i + w) * CELL, y0 + j * CELL, y0 + (j + h) * CELL, top])
    return rects


def picture(o, path):
    sc = bpy.context.scene
    P = [Vector(c) for c in o.bound_box]
    size = max(max(p.x for p in P) - min(p.x for p in P), max(p.z for p in P))
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND').inputs[0].default_value = (.25, .25, .33, 1)
    l = bpy.data.objects.new('l', bpy.data.lights.new('l', 'SUN'))
    l.data.energy = 4
    l.rotation_euler = (1.0, 0, -.8)
    sc.collection.objects.link(l)
    bpy.ops.mesh.primitive_plane_add(size=2000)
    m = bpy.data.materials.new('s')
    m.use_nodes = True
    next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color'].default_value = (*SAND, 1)
    bpy.context.object.data.materials.append(m)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    v = Vector((-.5, -1, .28)).normalized()
    c = Vector(((P[0].x + P[6].x) / 2, 0, max(p.z for p in P) * .4))
    cam.location = c + v * size * 1.9
    cam.data.clip_end = 3000
    cam.rotation_euler = (-v).to_track_quat('-Z', 'Y').to_euler()
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 8
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = 3
    sc.render.resolution_x, sc.render.resolution_y = 640, 480
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


args = sys.argv[sys.argv.index('--') + 1:]
name = args[0]
blocks, rng = build(name, RUINS[name])
o, bm = finish(name, blocks, rng)
P = [v.co for v in bm.verts]
x0, x1, y0, y1, z0, z1 = min(p.x for p in P), max(p.x for p in P), min(p.y for p in P), max(p.y for p in P), min(p.z for p in P), max(p.z for p in P)
# as config/assets.ts wants them: x from the middle, d from the front edge, which is -Y here and +Z in the game
found = [{'x': [round(a - (x0 + x1) / 2, 1), round(b - (x0 + x1) / 2, 1)], 'd': [round(c - y0, 1), round(d - y0, 1)], **({'top': t} if t else {})} for a, b, c, d, t in solids(bm)]
print('RUIN', json.dumps({'id': name, 'w': round(x1 - x0, 2), 'd': round(y1 - y0, 2), 'h': round(z1 - z0, 2), 'buried': round(-z0, 2), 'tris': len(bm.faces), 'solids': found}))
bpy.ops.object.select_all(action='DESELECT')
o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(GAME, 'public/3D/desert', name + '.glb'), use_selection=True, export_apply=True, export_vertex_color='MATERIAL', export_draco_mesh_compression_enable=True, export_animations=False)
if len(args) > 1:
    picture(o, os.path.join(args[1], name + '.png'))
