"""
Makes game/public/buildings/money_tower/collapse.glb: the money tower broken into blocks, for the city.

Run INSIDE Blender (MCP or its text editor); it empties the open scene:

    exec(compile(open(P).read(), P, 'exec'), {'__file__': P})     # P: the path of this file

It works on a copy without what the city cuts off at load (`trimBelow` and `dropRods` in app/city/plan.ts), so the
broken tower looks like the one it takes the place of. The source model is only read. fracture.py makes the blocks.
"""

import json
import os
import shutil
import tempfile

import bmesh
import bpy

GAME = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SOURCE = os.path.join(GAME, 'public/3D/cyberpunk_money_tower_v2.glb')
OUT = os.path.join(GAME, 'public/buildings/money_tower')
FRACTURE = os.path.join(GAME, 'art/buildings/fracture.py')

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.import_scene.gltf(filepath=SOURCE)


def solids(bm):
    """The separate solids of a mesh, as lists of vertices. Vertices at the same place belong together."""
    at = {}
    for v in bm.verts:
        at.setdefault(tuple(round(c, 3) for c in v.co), []).append(v)
    seen = set()
    for start in bm.verts:
        if start in seen:
            continue
        seen.add(start)
        todo, solid = [start], []
        while todo:
            v = todo.pop()
            solid.append(v)
            near = [e.other_vert(v) for e in v.link_edges] + at[tuple(round(c, 3) for c in v.co)]
            for w in near:
                if w not in seen:
                    seen.add(w)
                    todo.append(w)
        yield solid


for o in [o for o in bpy.context.scene.objects if o.type == 'MESH']:
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.transform(o.matrix_world)
    slab = [f for f in bm.faces if all(v.co.z < -0.1 for v in f.verts)]
    bmesh.ops.delete(bm, geom=slab, context='FACES')
    rods = []
    if o.name.startswith('SM_MoneyTower_Props'):
        for solid in solids(bm):
            size = [max(v.co[i] for v in solid) - min(v.co[i] for v in solid) for i in range(3)]
            if size[0] < 0.3 and size[1] < 0.3 and 4 < size[2] < 40:
                rods += solid
    bmesh.ops.delete(bm, geom=rods, context='VERTS')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.transform(o.matrix_world.inverted())
    bm.to_mesh(o.data)
    bm.free()
    print(o.name, 'slab faces', len(slab), 'rod vertices', len(rods))

copy = os.path.join(tempfile.mkdtemp(), 'intact.glb')
bpy.ops.export_scene.gltf(filepath=copy, export_format='GLB', export_animations=False)

exec(compile(open(FRACTURE).read(), FRACTURE, 'exec'), {'__name__': 'fracture', 'VORONOI_CONFIG_OVERRIDES': {
    'input_glb': copy,
    'output_glb': os.path.join(OUT, 'collapse.glb'),
    'metadata_json': os.path.join(OUT, 'metadata.json'),
    'asset_id': 'money_tower',
    'asset_name': 'Money tower',
    'source_reference': 'game/public/3D/cyberpunk_money_tower_v2.glb',
    'seed_count': 54,
    'rng_seed': 20261224,
    'lloyd_iterations': 2,
    'lloyd_samples': 7000,
    'jitter_xyz': [1.0, 1.0, 0.9],
    'seed_domain': [-14, 14, -9.6, 9.6, 0.0, 136.0],
    'z_main_max': 139.3,  # the mast above it is a block of its own
    'core_object_name': None,
    'core_material_name': 'Concrete_Core',
    'core_color': [0.16, 0.155, 0.15],
    'core_margin': 0.3,
    'safe_bounds': [  # inside the walls of the shaft and of the two steps on its roof
        [-13.6, 13.6, -9.2, 9.2, 0.15, 119.8],
        [-10.1, 10.1, -6.9, 6.9, 120.1, 126.8],
        [-6.6, 6.6, -2.1, 6.1, 127.3, 131.6],
    ],
}})

shutil.rmtree(os.path.dirname(copy))
metadata = os.path.join(OUT, 'metadata.json')
with open(metadata) as f:
    data = json.load(f)
data['files']['intact'] = None  # the city shows the source model until the fall
with open(metadata, 'w') as f:
    json.dump(data, f, indent=2)
