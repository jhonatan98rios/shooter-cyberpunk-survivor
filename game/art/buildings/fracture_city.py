"""
Breaks the buildings of the city into blocks: game/public/buildings/<name>/collapse.glb for every name in MODELS.

Takes seconds in a Blender without a window:

    blender -b --factory-startup -P art/buildings/fracture_city.py -- bank

It also runs inside an open one (MCP or its text editor), but takes minutes there and empties the scene:

    exec(compile(open(P).read(), P, 'exec'), {'__file__': P, 'NAME': 'money_tower'})     # P: the path of this file

It works on a simpler copy: the power fails when a building comes down, so nothing glows, and LED strips, signs and small
things on the walls are left out. The smoke hides the change. The source model is only read. fracture.py makes the
blocks.
"""

import json
import os
import shutil
import sys
import tempfile

import bmesh
import bpy

GAME = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FRACTURE = os.path.join(GAME, 'art/buildings/fracture.py')

# Blender axes, metres: x is the width, -y the front, z the height.
#   drop       objects that are left out, by the start of their name. Ground slabs always are
#   thin       {object: size}: its flat faces and its bars thinner than this are left out
#   boxes      objects whose solids become plain boxes: columns, machines
#   materials  {start of a name: material that takes its place}: every material is a draw call for every ruin
#   plain      {material: linear RGB}: a colour in place of its texture. For all the materials of a model or for none
MODELS = {
    'money_tower': {
        'file': 'cyberpunk_money_tower_v2',
        'title': 'Money tower',
        'drop': ['SM_MoneyTower_Signs', 'SM_MoneyTower_Door'],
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
    'bank': {
        'file': 'cyberpunk_bank_v2',
        'title': 'Bank',
        'drop': ['BK2_emit', 'BK2_glow'],
        'thin': {'BK2_stone': 0.6, 'BK2_bronze': 0.6, 'BK2_marble': 1.0},
        'boxes': ['BK2_bronze', 'BK2_marble'],
        'materials': {'BK2_Bronze': 'BK2_Stone'},
        'plain': {  # about the mean of their textures; the stone lighter, to be seen at night
            'BK2_Stone': [0.08, 0.082, 0.095],
            'BK2_Marble': [0.35, 0.3, 0.24],
            'BK2_Glass': [0.006, 0.009, 0.014],
        },
        'fracture': {
            'seed_count': 60,
            'seeds_inside': True,
            'rng_seed': 20261226,
            'jitter_xyz': [1.0, 1.0, 0.9],
            'seed_domain': [-28, 28, -21, 17, 0.0, 44.0],
            'core_material_name': 'BK2_Stone',
            'safe_bounds': [  # plinth, hall, the two upper floors, the drum on the roof
                [-29.7, 29.7, -20.7, 17.7, 0.15, 2.4],
                [-25.6, 25.6, -13.7, 14.6, 2.7, 20.2],
                [-19.9, 19.9, -9.5, 11.5, 20.7, 31.2],
                [-12.7, 12.7, -6.2, 8.2, 31.7, 37.7],
                [-4.3, 4.3, -3.3, 5.3, 38.1, 41.0],
            ],
        },
    },
    'soviet': {
        'file': 'soviet_u_block_optimized',
        'title': 'Housing block',
        # Only the walls and the windows stay. AC_Units has the tanks and masts too, Shell is its sign, Grime its balconies.
        'drop': ['Bldg_AC_Units', 'Bldg_Shell', 'Bldg_Grime'],
        'materials': {'Glass_Pale': 'Glass_Dark', 'Boarded': 'Glass_Dark'},
        'fracture': {
            'seed_count': 52,
            'seeds_inside': True,
            'rng_seed': 20261227,
            'jitter_xyz': [1.0, 1.0, 0.9],
            'seed_domain': [-41.6, 41.6, -17.1, 6.1, -0.3, 33.2],  # its base reaches a little into the ground
            'core_material_name': 'Concrete_Light',
            'safe_bounds': [  # the two wings, the lower part between them
                [-41.6, -21.4, -17.1, 6.1, 0.15, 33.2],
                [21.4, 41.6, -17.1, 6.1, 0.15, 33.2],
                [-21.2, 21.2, -6.1, 6.1, 0.15, 27.7],
            ],
        },
    },
    'police': {
        'file': 'future_police_station',
        'title': 'Police station',
        'drop': ['Station_LightTowers', 'Station_Neon', 'Station_SignText', 'Station_WindowFrames'],
        'thin': {'Station_Entrance': 1.0, 'Station_Helipad': 1.3, 'Station_Roof': 1.8},
        'materials': {
            'Concrete_Dark': 'Concrete_Mid', 'Metal_Dark': 'Concrete_Mid', 'Neon_': 'Concrete_Mid', 'Pad_': 'Concrete_Mid',
            'Plaza_Stone': 'Concrete_Mid', 'Metal_Steel': 'Concrete_Light', 'Glass_': 'Glass_Dark',
        },
        'fracture': {
            'seed_count': 36,
            'seeds_inside': True,
            'rng_seed': 20261228,
            'jitter_xyz': [1.0, 1.0, 0.9],
            'seed_domain': [-21.8, 21.8, -9.9, 9.9, -0.4, 27.6],
            'core_material_name': 'Concrete_Mid',
            'safe_bounds': [  # inside the windows, the hut on the roof
                [-21.8, 21.8, -9.9, 9.9, 0.25, 23.7],
                [-19.8, -12.0, 2.9, 7.9, 24.4, 27.6],
            ],
        },
    },
    'building': {
        'file': 'cyberpunk_building_v2',
        'title': 'Building',
        'drop': ['Lobby', 'Metal_', 'Neon_', 'Sidewalk', 'Sign_'],
        'thin': {'Concrete_Dark_grp.001': 1.5, 'Concrete_Grey_grp.001': 0.35},
        'materials': {'Concrete_': 'Concrete_Grey.001', 'Glass_': 'Glass_Dark.001'},
        'plain': {'Concrete_Grey.001': [0.13, 0.13, 0.14], 'Glass_Dark.001': [0.012, 0.016, 0.024]},
        'fracture': {
            'seed_count': 24,
            'seeds_inside': True,
            'rng_seed': 20261229,
            'jitter_xyz': [0.5, 0.5, 0.45],
            'seed_domain': [-5.5, 5.5, -4.5, 4.5, -0.3, 16.6],
            'core_material_name': 'Concrete_Grey.001',
            'safe_bounds': [-5.5, 5.5, -4.5, 4.5, 0.3, 16.5],
        },
    },
    'neon_mall': {
        'file': 'neon_grocery',
        'title': 'Neon mall',
        'drop': ['Bldg_Interior', 'Bldg_LED', 'Bldg_Metal', 'Bldg_Neon', 'Bldg_Polish', 'Bldg_Trim', 'Entrance_Trim'],
        'materials': {'ConcreteDark': 'Concrete', 'Glass': 'GlassOff'},
        'plain': {'Concrete': [0.28, 0.27, 0.26], 'GlassOff': [0.02, 0.022, 0.03]},
        'fracture': {
            'seed_count': 48,
            'seeds_inside': True,
            'rng_seed': 20261230,
            'jitter_xyz': [0.8, 0.8, 0.7],
            'seed_domain': [-22.8, 23.8, -12.8, 10.8, 0.0, 21.0],
            'core_material_name': 'Concrete',
            'safe_bounds': [  # the shops, the floors above them, the tower and its front, which has a round corner
                [-22.6, 8.6, -7.0, 10.2, 0.15, 6.2],
                [-22.2, 8.6, -10.2, 10.2, 6.9, 15.6],
                [9.3, 23.6, -6.6, 9.7, 0.15, 20.0],
                [9.3, 17.0, -12.3, -6.8, 6.9, 20.0],
            ],
        },
    },
    'construction': {
        'file': 'building_under_construction',
        'title': 'Construction site',
        'drop': ['Bldg_Signs', 'Bldg_SiteProps', 'Bldg_Wood'],
        'thin': {'Bldg_Concrete': 0.35, 'Bldg_SteelFrame': 0.3},
        'materials': {
            'Concrete_Patch': 'Concrete_Rough', 'Brick': 'Concrete_Rough', 'Steel_Galv': 'Steel_Painted', 'Steel_Rust': 'Steel_Painted',
        },
        'plain': {
            'Concrete_Rough': [0.25, 0.24, 0.22],
            'Concrete_Dark': [0.045, 0.043, 0.04],  # the rooms behind the openings
            'Steel_Painted': [0.16, 0.17, 0.19],
        },
        'fracture': {
            'seed_count': 30,
            'rng_seed': 20261231,
            'jitter_xyz': [0.5, 0.5, 0.45],
            'seed_domain': [-9.8, 9.8, -5.7, 5.7, -0.3, 18.0],
            'core_material_name': 'Concrete_Rough',
            'safe_bounds': [-8.6, 8.6, -4.5, 4.5, 0.4, 8.6],  # the steel frame above is open
        },
    },
    'fastfood': {
        'file': 'future_fastfood',
        'title': 'Fast food',
        'drop': ['FF_24H_Panel', 'FF_Frames', 'FF_LightStrips', 'FF_RoofProps'],
        'thin': {'FF_Shell': 0.25, 'FF_RoofNeonSign': 0.3},
        'materials': {
            'Prefab_Brown_Dark': 'Prefab_Brown_Mid', 'Prefab_Metal': 'Prefab_Brown_Mid', 'Prefab_Red': 'Prefab_Orange',
            'Glass_': 'Glass_Dark', 'Ceiling_LED': 'Glass_Dark', 'Sign_Back': 'Glass_Dark',
        },
        'plain': {
            'Prefab_Brown_Mid': [0.2, 0.11, 0.06], 'Prefab_Orange': [0.6, 0.2, 0.04], 'Glass_Dark': [0.02, 0.025, 0.035],
        },
        'fracture': {
            'seed_count': 32,
            'seeds_inside': True,
            'rng_seed': 20270103,
            'jitter_xyz': [0.4, 0.4, 0.3],
            'seed_domain': [-8.9, 8.9, -5.9, 5.9, 0.0, 6.2],
            'z_main_max': 6.35,  # the sign on the roof is a block of its own
            'antenna_seed': [0.0, -3.1, 9.5],
            'core_material_name': 'Prefab_Brown_Mid',
            'safe_bounds': [-8.6, 8.6, -4.0, 5.6, 0.5, 5.3],
        },
    },
    'grocery': {
        'file': 'cyberpunk_grocery_v2',
        'title': 'Grocery',
        'drop': ['GV2_emit', 'GV2_floor', 'GV2_glow'],
        'thin': {'GV2_panel': 3.0},
        'materials': {'GV2_Panel': 'GV2_Wall'},
        'plain': {'GV2_Wall': [0.05, 0.05, 0.06], 'GV2_Glass': [0.012, 0.016, 0.024]},
        'fracture': {
            'seed_count': 36,
            'seeds_inside': True,
            'rng_seed': 20270102,
            'jitter_xyz': [0.4, 0.4, 0.3],
            'seed_domain': [-8.4, 8.4, -5.9, 5.9, 0.0, 5.9],
            'core_material_name': 'GV2_Wall',
            'safe_bounds': [  # its corners are round
                [-6.3, 6.3, -4.9, 5.5, 0.15, 4.1],
                [-8.0, 8.0, -3.6, 3.6, 0.15, 4.1],
            ],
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


def to_boxes(o):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    corners = [[[f(v.co[i] for v in solid) for f in (min, max)] for i in range(3)] for solid in solids(bm)]
    bm.clear()
    for x, y, z in corners:
        v = [bm.verts.new((a, b, c)) for a in x for b in y for c in z]
        for face in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)):
            bm.faces.new([v[i] for i in face])
    bm.to_mesh(o.data)
    bm.free()


def apply_transform(o):
    """Real sizes in the mesh itself: the check of the areas in fracture.py does not know the scale of an object."""
    world = o.matrix_world.copy()
    o.data.transform(world)
    if world.determinant() < 0:
        o.data.flip_normals()
    o.parent = None
    o.matrix_world.identity()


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
        apply_transform(o)
        if o.name in model.get('thin', {}):
            drop_thin(o, model['thin'][o.name])
        if o.name in model.get('boxes', []):
            to_boxes(o)
        for shade in list(o.data.color_attributes):  # painted shadows: the cores have none and would be black
            o.data.color_attributes.remove(shade)
        for uv in list(o.data.uv_layers) if 'plain' in model else []:
            o.data.uv_layers.remove(uv)
        for slot in o.material_slots:
            for start, other in model.get('materials', {}).items():
                if slot.material and slot.material.name.startswith(start):
                    slot.material = bpy.data.materials[other]
    for m, color in model.get('plain', {}).items():
        tree = bpy.data.materials[m].node_tree
        inputs = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs
        for socket, value in ((inputs['Base Color'], (*color, 1.0)), (inputs['Alpha'], 1.0)):
            for link in list(socket.links):
                tree.links.remove(link)
            socket.default_value = value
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


run(globals().get('NAME') or sys.argv[-1])
