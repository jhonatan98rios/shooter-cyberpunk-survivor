"""
Breaks the buildings of the city into blocks: game/public/buildings/<name>/collapse.glb for every name in MODELS.

Run INSIDE Blender (MCP or its text editor); it empties the open scene:

    exec(compile(open(P).read(), P, 'exec'), {'__file__': P, 'NAME': 'money_tower'})     # P: the path of this file

It works on a simpler copy: the power fails when a building comes down, so nothing glows, and LED strips, signs and small
things on the walls are left out. The smoke hides the change. The source model is only read. fracture.py makes the
blocks.
"""

import json
import os
import shutil
import tempfile

import bmesh
import bpy

GAME = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FRACTURE = os.path.join(GAME, 'art/buildings/fracture.py')

# Blender axes, metres: x is the width, -y the front, z the height.
#   drop       objects that are left out, by the start of their name. Ground slabs always are
#   thin       {object: size}: its flat faces and its bars thinner than this are left out
#   materials  {start of a name: material that takes its place}: every material is a draw call for every ruin
MODELS = {
    'money_tower': {
        'file': 'cyberpunk_money_tower_v2',
        'title': 'Money tower',
        'drop': ['SM_MoneyTower_Signs'],
        'thin': {'SM_MoneyTower_Props': 0.35},
        'fracture': {
            'seed_count': 54,
            'rng_seed': 20261224,
            'jitter_xyz': [1.0, 1.0, 0.9],
            'seed_domain': [-14, 14, -9.6, 9.6, 0.0, 136.0],
            'z_main_max': 139.3,  # the mast above it is a block of its own
            'core_material_name': 'Concrete_Core',
            'core_color': [0.16, 0.155, 0.15],
            'safe_bounds': [  # inside the walls of the shaft and of the two steps on its roof
                [-13.6, 13.6, -9.2, 9.2, 0.15, 119.8],
                [-10.1, 10.1, -6.9, 6.9, 120.1, 126.8],
                [-6.6, 6.6, -2.1, 6.1, 127.3, 131.6],
            ],
        },
    },
    'tower': {
        'file': 'cyberpunk_tower',
        'title': 'Tower',
        'drop': ['Bldg_AC_Units', 'Bldg_Banners', 'Bldg_NeonSigns', 'Bldg_WindowFrames'],
        'materials': {'Glass_': 'Glass_Off', 'Metal_Rust': 'Concrete_Dk'},
        'fracture': {
            'seed_count': 48,
            'rng_seed': 20261225,
            'jitter_xyz': [1.0, 1.0, 0.9],
            'seed_domain': [-13.8, 13.8, -13.3, 13.3, 0.0, 80.0],  # what is on the roof goes with the blocks under it
            'core_material_name': 'Concrete',
            'safe_bounds': [-13.6, 13.6, -13.1, 13.1, 0.15, 79.9],
        },
    },
}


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


def drop_thin(o, thin):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.transform(o.matrix_world)
    out = []
    for solid in solids(bm):
        size = sorted(max(v.co[i] for v in solid) - min(v.co[i] for v in solid) for i in range(3))
        if size[0] < 0.001 or size[1] < thin:
            out += solid
    bmesh.ops.delete(bm, geom=out, context='VERTS')
    bm.transform(o.matrix_world.inverted())
    bm.to_mesh(o.data)
    bm.free()


def switch_off():
    for m in bpy.data.materials:
        for node in m.node_tree.nodes if m.node_tree else []:
            if node.type == 'BSDF_PRINCIPLED':
                for link in list(node.inputs['Emission Color'].links):
                    m.node_tree.links.remove(link)
                node.inputs['Emission Strength'].default_value = 0
                # Covered in dust: shiny metal has nothing to reflect at night and would be black.
                for name, value in (('Metallic', 0.0), ('Roughness', 0.9)):
                    for link in list(node.inputs[name].links):
                        m.node_tree.links.remove(link)
                    node.inputs[name].default_value = value


def run(name):
    model = MODELS[name]
    out = os.path.join(globals().get('OUT', os.path.join(GAME, 'public/buildings')), name)
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for data in (bpy.data.meshes, bpy.data.materials, bpy.data.images):  # or the new ones get names with a number
        for block in list(data):
            data.remove(block)
    bpy.ops.import_scene.gltf(filepath=os.path.join(GAME, 'public/3D', model['file'] + '.glb'))
    drop = ('Ground_Plane', 'Asphalt', *model.get('drop', []))
    for o in [o for o in bpy.context.scene.objects if o.type == 'MESH']:
        if o.name.startswith(drop) or o.data.name.startswith(drop):
            bpy.data.objects.remove(o, do_unlink=True)
            continue
        if o.name in model.get('thin', {}):
            drop_thin(o, model['thin'][o.name])
        for slot in o.material_slots:
            for start, other in model.get('materials', {}).items():
                if slot.material and slot.material.name.startswith(start):
                    slot.material = bpy.data.materials[other]
    switch_off()

    copy = os.path.join(tempfile.mkdtemp(), 'intact.glb')
    bpy.ops.export_scene.gltf(filepath=copy, export_format='GLB', export_animations=False)
    exec(compile(open(FRACTURE).read(), FRACTURE, 'exec'), {'__name__': 'fracture', 'VORONOI_CONFIG_OVERRIDES': {
        'input_glb': copy,
        'output_glb': os.path.join(out, 'collapse.glb'),
        'metadata_json': os.path.join(out, 'metadata.json'),
        'asset_id': name,
        'asset_name': model['title'],
        'source_reference': f"game/public/3D/{model['file']}.glb",
        'lloyd_iterations': 2,
        'lloyd_samples': 7000,
        'core_object_name': None,
        'core_margin': 0.3,
        **model['fracture'],
    }})
    shutil.rmtree(os.path.dirname(copy))

    metadata = os.path.join(out, 'metadata.json')
    with open(metadata) as f:
        data = json.load(f)
    data['files']['intact'] = None  # the city shows the source model until the fall
    with open(metadata, 'w') as f:
        json.dump(data, f, indent=2)


run(globals()['NAME'])
