"""
3D Voronoi fracture of a GLB building, run by the fracture_*.py scripts of this folder.

Started as the script of the skill voronoi-fracture. On top of it: a core for every block that reaches inside the
building, however flat its piece of facade; several boxes for the cores; a plain material for them (`core_color`).

Run INSIDE Blender (via blender_execute_blender_code):

    exec(open('/path/to/fracture.py').read())

Configuration is read from:
    /tmp/voronoi_fracture_config.json   (or VORONOI_FRACTURE_CONFIG env var)
Optional in-memory override:
    VORONOI_CONFIG_OVERRIDES = {...}    (defined before exec())

The script:
  1. Cleans the Blender scene without read_factory_settings (keeps MCP alive).
  2. Imports the intact GLB.
  3. Generates Lloyd-relaxed 3D Voronoi seeds and partitions the source meshes
     with bmesh bisector-plane clipping (every plane, exact partition).
  4. Adds an inset solid concrete core (convex hull) to substantial chunks.
  5. Exports a static, Y-up, animation-free collapse GLB and writes metadata.json.
"""

import bpy
import bmesh
import json
import os
import random
from mathutils import Vector

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------
DEFAULT_CONFIG = {
    # Required: input intact GLB. Output defaults next to the input.
    'input_glb': '',
    'output_glb': '',              # default: <input dir>/collapse.glb
    'metadata_json': '',           # default: <input dir>/metadata.json
    'asset_id': 'commercial_01',
    'asset_name': 'Commercial tower (brutalist cyberpunk)',
    'source_reference': '',
    'intact_root': 'Building_Intact',
    'collapse_root': 'Building_Collapse',

    # Voronoi seeds
    'seed_count': 36,
    'rng_seed': 20261208,
    'lloyd_iterations': 2,
    'lloyd_samples': 7000,
    'jitter_xyz': [0.55, 0.55, 0.45],
    # Optional explicit seed sampling box: [xmin, xmax, ymin, ymax, zmin, zmax].
    # If omitted, derived from source bounds and z_main_max.
    'seed_domain': None,

    # Separate everything above z_main_max as one antenna/spire fragment.
    # If None, computed from source max Z (no roof/antenna split).
    'z_main_max': None,
    'antenna_seed': None,          # default: centroid above z_main_max
    'antenna_name': 'Block_Antenna',

    # Solid core inside each substantial chunk
    # Core material: try material by name, then material on source object name,
    # then fallback to first material found.
    'core_material_name': None,
    # Linear RGB. With it, core_material_name is created when the model has no such material: for models
    # whose materials are all texture atlases, which would show a random texel on a core without UVs.
    'core_color': None,
    'core_object_name': 'Intact_Concrete',
    'core_margin': 0.22,
    'core_min_dim': 1.2,
    # Global safe interior box for cores: [xmin, xmax, ymin, ymax, zmin, zmax]
    # None -> auto from source bounds (inset) and main Z range.
    # A list of such boxes for a building with a narrower top: a block gets a core in every box it reaches.
    'safe_bounds': None,
    # Seeds only inside safe_bounds: for a building with steps, where seeds in the air next to it chip off slivers.
    'seeds_inside': False,
}

CONFIG_PATH = os.environ.get('VORONOI_FRACTURE_CONFIG', '/tmp/voronoi_fracture_config.json')
cfg = dict(DEFAULT_CONFIG)
if os.path.exists(CONFIG_PATH):
    with open(CONFIG_PATH) as f:
        cfg.update(json.load(f))
try:
    cfg.update(VORONOI_CONFIG_OVERRIDES)
except NameError:
    pass

if not cfg.get('input_glb'):
    raise ValueError('VORONOI_CONFIG input_glb is required')
GLB_IN = os.path.abspath(cfg['input_glb'])
BASE = os.path.dirname(GLB_IN)
GLB_OUT = os.path.abspath(cfg.get('output_glb') or os.path.join(BASE, 'collapse.glb'))
META_OUT = os.path.abspath(cfg.get('metadata_json') or os.path.join(BASE, 'metadata.json'))
os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)
os.makedirs(os.path.dirname(META_OUT), exist_ok=True)

# ---------------------------------------------------------------------------
# Clean scene/data manually (never bpy.ops.wm.read_factory_settings via MCP)
# ---------------------------------------------------------------------------
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.actions,
             bpy.data.cameras, bpy.data.lights, bpy.data.images):
    for block in list(coll):
        try:
            coll.remove(block)
        except Exception:
            pass

bpy.ops.import_scene.gltf(filepath=GLB_IN)

src_objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
if not src_objs:
    raise RuntimeError('No mesh objects imported from ' + GLB_IN)

src_data = []
all_source_points = []
for o in src_objs:
    src_data.append({
        'obj': o,
        'mesh': o.data,
        'matrix': o.matrix_world.copy(),
        'mats': list(o.data.materials),
        'name': o.name,
    })
    all_source_points.extend([o.matrix_world @ v.co for v in o.data.vertices])

# Source bounds (Blender Z-up world)
src_lo = [min(p[i] for p in all_source_points) for i in range(3)]
src_hi = [max(p[i] for p in all_source_points) for i in range(3)]
src_center = [(src_lo[i] + src_hi[i]) / 2 for i in range(3)]
src_dims = [src_hi[i] - src_lo[i] for i in range(3)]

Z_MAIN_MAX = cfg.get('z_main_max')
if Z_MAIN_MAX is None:
    Z_MAIN_MAX = src_hi[2]

# Seed sampling domain
seed_domain = cfg.get('seed_domain')
if seed_domain:
    DOM_X = (float(seed_domain[0]), float(seed_domain[1]))
    DOM_Y = (float(seed_domain[2]), float(seed_domain[3]))
    DOM_Z = (float(seed_domain[4]), float(seed_domain[5]))
else:
    DOM_X = (src_lo[0], src_hi[0])
    DOM_Y = (src_lo[1], src_hi[1])
    DOM_Z = (0.0, Z_MAIN_MAX)

# Core material resolution
mats_by_name = {m.name: m for m in bpy.data.materials if m}
objs_by_name = {o.name: o for o in bpy.context.scene.objects}
concrete_mat = None
if cfg.get('core_material_name'):
    concrete_mat = mats_by_name.get(cfg['core_material_name'])
if concrete_mat is None and cfg.get('core_color'):
    concrete_mat = bpy.data.materials.new(cfg.get('core_material_name') or 'Concrete_Core')
    concrete_mat.use_nodes = True
    bsdf = next(n for n in concrete_mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = (*cfg['core_color'], 1.0)
    bsdf.inputs['Roughness'].default_value = 0.95
    bsdf.inputs['Metallic'].default_value = 0.0
if concrete_mat is None and cfg.get('core_object_name') in objs_by_name:
    src_o = objs_by_name[cfg['core_object_name']]
    if src_o.type == 'MESH' and len(src_o.data.materials):
        concrete_mat = src_o.data.materials[0]
if concrete_mat is None and cfg.get('core_material_name'):
    wanted = cfg['core_material_name']
    for m in bpy.data.materials:
        if m and (m.name == wanted or m.name.startswith(wanted)):
            concrete_mat = m
            break
if concrete_mat is None:
    concrete_mat = next((m for m in bpy.data.materials if m), None)

# Safe interior envelope for cores
safe = cfg.get('safe_bounds')
if safe:
    SAFE = [tuple(float(v) for v in box) for box in (safe if isinstance(safe[0], (list, tuple)) else [safe])]
else:
    SAFE = [(
        src_lo[0] + (src_dims[0] * 0.04),
        src_hi[0] - (src_dims[0] * 0.04),
        src_lo[1] + (src_dims[1] * 0.04),
        src_hi[1] - (src_dims[1] * 0.04),
        src_lo[2] + 0.15,
        min(Z_MAIN_MAX, src_hi[2]) - 0.15,
    )]
CORE_MARGIN = float(cfg['core_margin'])
CORE_MIN_DIM = float(cfg['core_min_dim'])

# ---------------------------------------------------------------------------
# 3D Voronoi seed generation (Lloyd-relaxed + jitter)
# ---------------------------------------------------------------------------
N_SEEDS = int(cfg['seed_count'])
rng = random.Random(int(cfg['rng_seed']))


def rpoint():
    while True:
        p = [rng.uniform(DOM_X[0], DOM_X[1]),
             rng.uniform(DOM_Y[0], DOM_Y[1]),
             rng.uniform(DOM_Z[0], DOM_Z[1])]
        if not cfg.get('seeds_inside') or any(
                b[0] <= p[0] <= b[1] and b[2] <= p[1] <= b[3] and b[4] <= p[2] <= b[5] for b in SAFE):
            return p


seeds = [rpoint() for _ in range(N_SEEDS)]
samples = [rpoint() for _ in range(int(cfg['lloyd_samples']))]
for _ in range(int(cfg['lloyd_iterations'])):
    sums = [[0.0, 0.0, 0.0] for _ in range(N_SEEDS)]
    counts = [0] * N_SEEDS
    for p in samples:
        best_i = 0
        best_d = 1e30
        for i, s in enumerate(seeds):
            dx = p[0] - s[0]
            dy = p[1] - s[1]
            dz = p[2] - s[2]
            d = dx * dx + dy * dy + dz * dz
            if d < best_d:
                best_d = d
                best_i = i
        sums[best_i][0] += p[0]
        sums[best_i][1] += p[1]
        sums[best_i][2] += p[2]
        counts[best_i] += 1
    for i in range(N_SEEDS):
        if counts[i]:
            seeds[i] = [sums[i][k] / counts[i] for k in range(3)]

jx, jy, jz = cfg['jitter_xyz']
for s in seeds:
    s[0] += rng.uniform(-jx, jx)
    s[1] += rng.uniform(-jy, jy)
    s[2] += rng.uniform(-jz, jz)
    s[0] = min(max(s[0], DOM_X[0]), DOM_X[1])
    s[1] = min(max(s[1], DOM_Y[0]), DOM_Y[1])
    s[2] = min(max(s[2], DOM_Z[0]), DOM_Z[1])

seeds.sort(key=lambda s: (round(s[2], 2), round(s[0], 2), round(s[1], 2)))

# ---------------------------------------------------------------------------
# BMesh helpers
# ---------------------------------------------------------------------------
def clip_bm_negative(bm, co, no):
    """Keep half-space dot(p - co, no) <= 0."""
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-5, plane_co=co, plane_no=no,
                           clear_inner=False, clear_outer=True)


def cleanup_bm(bm):
    loose_v = [v for v in bm.verts if not v.link_faces]
    if loose_v:
        bmesh.ops.delete(bm, geom=loose_v, context='VERTS')
    loose_e = [e for e in bm.edges if not e.link_faces]
    if loose_e:
        bmesh.ops.delete(bm, geom=loose_e, context='EDGES')


def make_piece_obj(bm, name, mats):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        if m is not None:
            me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def dedupe_material_slots(ob):
    """Deduplicate slots while preserving each polygon's material_index."""
    mats = []
    remap = {}
    idx_by_mat = {}
    for i, slot in enumerate(ob.material_slots):
        m = slot.material
        key = m.name if m else None
        if key not in idx_by_mat:
            idx_by_mat[key] = len(mats)
            mats.append(m)
        remap[i] = idx_by_mat[key]
    old_indices = [p.material_index for p in ob.data.polygons]
    ob.data.materials.clear()
    for m in mats:
        ob.data.materials.append(m)
    for p, old_i in zip(ob.data.polygons, old_indices):
        p.material_index = remap.get(old_i, 0)


def convex_hull_bm(points):
    bm = bmesh.new()
    seen = set()
    vrts = []
    for p in points:
        key = (round(p.x, 5), round(p.y, 5), round(p.z, 5))
        if key in seen:
            continue
        seen.add(key)
        vrts.append(bm.verts.new(p))
    if len(vrts) < 4:
        bm.free()
        return None
    # NOTE: Blender 5.x convex_hull has no use_existing_verts keyword.
    bmesh.ops.convex_hull(bm, input=vrts[:])
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
    loose_e = [e for e in bm.edges if not e.link_faces]
    if loose_e:
        bmesh.ops.delete(bm, geom=loose_e, context='EDGES')
    if not bm.faces:
        bm.free()
        return None
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


Z_PLANES = [
    ((0.0, 0.0, DOM_Z[0]), (0.0, 0.0, -1.0)),       # z >= domain bottom
    ((0.0, 0.0, Z_MAIN_MAX), (0.0, 0.0, 1.0)),       # z <= Z_MAIN_MAX
]

# Partition validation accumulators
orig_areas = {}
clipped_areas = {}
for sd in src_data:
    bm0 = bmesh.new()
    bm0.from_mesh(sd['mesh'])
    orig_areas[sd['name']] = sum(f.calc_area() for f in bm0.faces)
    clipped_areas[sd['name']] = 0.0
    bm0.free()


def build_block(name, active_planes, seed, role='structure'):
    pieces = []
    for sd in src_data:
        bm = bmesh.new()
        bm.from_mesh(sd['mesh'])
        bmesh.ops.transform(bm, matrix=sd['matrix'], verts=bm.verts)
        for co, no in active_planes:
            clip_bm_negative(bm, co, no)
            if not bm.faces:
                break
        if not bm.faces:
            bm.free()
            continue
        cleanup_bm(bm)
        if not bm.faces:
            bm.free()
            continue
        clipped_areas[sd['name']] += sum(f.calc_area() for f in bm.faces)
        pieces.append(make_piece_obj(bm, f'{name}__{sd["name"]}', sd['mats']))
    if not pieces:
        return None

    # The core is measured, not the facade: a block with only a flat piece of wall can reach deep inside.
    has_core = False
    for x0, x1, y0, y1, z0, z1 in SAFE if role != 'antenna' and concrete_mat is not None else []:
        cbm = bmesh.new()
        bmesh.ops.create_cube(cbm, size=1.0)
        bmesh.ops.scale(cbm, vec=(x1 - x0, y1 - y0, z1 - z0), verts=cbm.verts)
        bmesh.ops.translate(cbm, vec=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), verts=cbm.verts)
        # A corner of the box may be the only part inside the cell, so every cut is closed before the next one.
        for co, no in active_planes:
            shifted = Vector(co) - Vector(no) * CORE_MARGIN
            clip_bm_negative(cbm, shifted, no)
            if not cbm.faces:
                break
            bmesh.ops.holes_fill(cbm, edges=[e for e in cbm.edges if e.is_boundary], sides=0)
        pts = [v.co.copy() for v in cbm.verts] if cbm.faces else []
        cbm.free()
        if len(pts) < 4 or min(max(p[i] for p in pts) - min(p[i] for p in pts) for i in range(3)) < CORE_MIN_DIM:
            continue
        hull = convex_hull_bm(pts)
        if hull is not None and hull.faces:
            pieces.append(make_piece_obj(hull, f'{name}__core', [concrete_mat]))
            has_core = True

    bpy.ops.object.select_all(action='DESELECT')
    for p in pieces:
        p.select_set(True)
    bpy.context.view_layer.objects.active = pieces[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name + '_mesh'
    dedupe_material_slots(ob)
    bpy.ops.object.origin_set(type='ORIGIN_GEOMETRY', center='BOUNDS')
    ob.select_set(False)
    return {'obj': ob, 'has_core': has_core, 'seed': seed}


# ---------------------------------------------------------------------------
# Partition into Voronoi chunks
# ---------------------------------------------------------------------------
blocks = []
for idx, seed in enumerate(seeds, 1):
    si = Vector(seed)
    seed_planes = []
    for j, other in enumerate(seeds):
        if j == idx - 1:
            continue
        sj = Vector(other)
        n = sj - si
        if n.length < 1e-6:
            continue
        n.normalize()
        mid = (si + sj) * 0.5
        # Keep points closer to si: dot(p - mid, n) <= 0
        seed_planes.append((mid, n))
    # IMPORTANT: use ALL bisector planes. Do not prune planes by trying to
    # extract cell face planes from a capped-less bisect result; pruning
    # caused overlapping chunks (~2x duplicated surface area).
    active = seed_planes + Z_PLANES
    name = f'Block_V{idx:02d}'
    res = build_block(name, active, seed, role='structure')
    if res is not None:
        res['name'] = name
        blocks.append(res)

# Separate everything above Z_MAIN_MAX as antenna/spire
above_pts = [p for p in all_source_points if p.z > Z_MAIN_MAX + 1e-4]
if above_pts:
    if cfg.get('antenna_seed'):
        ant_seed = tuple(cfg['antenna_seed'])
    else:
        ant_seed = (
            sum(p.x for p in above_pts) / len(above_pts),
            sum(p.y for p in above_pts) / len(above_pts),
            sum(p.z for p in above_pts) / len(above_pts),
        )
    antenna_planes = [((0.0, 0.0, Z_MAIN_MAX), (0.0, 0.0, -1.0))]  # z >= Z_MAIN_MAX
    ant_name = cfg.get('antenna_name') or 'Block_Antenna'
    res = build_block(ant_name, antenna_planes, ant_seed, role='antenna')
    if res is not None:
        res['name'] = ant_name
        blocks.append(res)

if not blocks:
    raise RuntimeError('Voronoi partition produced no blocks')

# Rename structure blocks contiguously, bottom-up
ant_name = cfg.get('antenna_name') or 'Block_Antenna'
structures = [b for b in blocks if b['name'] != ant_name]
structures.sort(key=lambda b: (round(b['obj'].matrix_world.translation.z, 3),
                               round(b['obj'].matrix_world.translation.x, 3),
                               round(b['obj'].matrix_world.translation.y, 3)))
for i, b in enumerate(structures, 1):
    b['name'] = f'Block_V{i:02d}'
    b['obj'].name = 'TMP_RENAME_' + b['name']
for b in structures:
    b['obj'].name = b['name']
    b['obj'].data.name = b['name'] + '_mesh'
for b in blocks:
    if b['name'] == ant_name:
        b['obj'].name = ant_name
        b['obj'].data.name = ant_name + '_mesh'

# ---------------------------------------------------------------------------
# Build collapse hierarchy, remove source
# ---------------------------------------------------------------------------
for o in list(src_objs):
    if o.name in bpy.data.objects:
        bpy.data.objects.remove(o, do_unlink=True)
for o in list(bpy.context.scene.objects):
    if o.type == 'EMPTY' and not o.children:
        bpy.data.objects.remove(o, do_unlink=True)

root = bpy.data.objects.new(cfg.get('collapse_root') or 'Building_Collapse', None)
bpy.context.collection.objects.link(root)
root.location = (0, 0, 0)

block_meta = []
collider_items = []
for b in blocks:
    ob = b['obj']
    ob.parent = root
    ob.matrix_parent_inverse = root.matrix_world.inverted()
    mw = ob.matrix_world
    vs = [mw @ v.co for v in ob.data.vertices]
    lo = [min(v[i] for v in vs) for i in range(3)]
    hi = [max(v[i] for v in vs) for i in range(3)]
    dims = [hi[i] - lo[i] for i in range(3)]
    center = [(lo[i] + hi[i]) / 2 for i in range(3)]
    mats = [m.name for m in ob.data.materials if m]
    role = 'antenna' if ob.name == ant_name else 'structure'
    block_meta.append({
        'id': ob.name,
        'role': role,
        'dimensions': [round(d, 3) for d in dims],                 # Blender Z-up: x, y, z(height)
        'dimensions_gltf_yup': [round(dims[0], 3), round(dims[2], 3), round(dims[1], 3)],
        'center': [round(c, 3) for c in center],                   # Blender Z-up
        'center_gltf_yup': [round(center[0], 3), round(center[2], 3), round(-center[1], 3)],
        'bbox_volume_m3': round(dims[0] * dims[1] * dims[2], 1),
        'materials': mats,
        'has_solid_core': bool(b['has_core']),
        'vertices': len(ob.data.vertices),
        'faces': len(ob.data.polygons),
    })
    collider_items.append({
        'block': ob.name,
        'shape': 'convex_hull',
        'fallback_box_half_extents': [round(d / 2, 3) for d in dims],
        'fallback_box_half_extents_gltf_yup': [round(dims[0] / 2, 3), round(dims[2] / 2, 3), round(dims[1] / 2, 3)],
        'local_offset': [0.0, 0.0, 0.0],
        'local_rotation_quat_wxyz': [1.0, 0.0, 0.0, 0.0],
    })

# ---------------------------------------------------------------------------
# Export static Y-up GLB (no animations)
# ---------------------------------------------------------------------------
bpy.ops.object.select_all(action='DESELECT')
root.select_set(True)
for b in blocks:
    b['obj'].select_set(True)
bpy.context.view_layer.objects.active = root

bpy.ops.export_scene.gltf(
    filepath=GLB_OUT,
    export_format='GLB',
    use_selection=True,
    export_animations=False,
    export_cameras=False,
    export_lights=False,
    export_apply=False,
    export_yup=True,
)

# ---------------------------------------------------------------------------
# Partition verification
# ---------------------------------------------------------------------------
area_check = {}
for k in orig_areas:
    orig = orig_areas[k]
    got = clipped_areas[k]
    ratio = round(got / orig, 5) if orig else None
    area_check[k] = {'orig': round(orig, 3), 'sum_blocks': round(got, 3), 'ratio': ratio}
bad = [k for k, v in area_check.items() if v['ratio'] is not None and not (0.98 <= v['ratio'] <= 1.03)]
if bad:
    raise RuntimeError('Partition area check failed for materials: %s | %s' % (bad, area_check))

# ---------------------------------------------------------------------------
# Metadata
# ---------------------------------------------------------------------------
approx_dims = [round(src_dims[0], 2), round(src_dims[1], 2), round(src_dims[2], 2)]
meta = {
    'id': cfg.get('asset_id'),
    'name': cfg.get('asset_name'),
    'units': 'meters',
    'up_axis': 'Y (glTF)',
    'source_reference': cfg.get('source_reference') or '',
    'files': {
        'intact': os.path.basename(GLB_IN),
        'collapse': os.path.basename(GLB_OUT),
    },
    'intact_root': cfg.get('intact_root') or 'Building_Intact',
    'collapse_root': root.name,
    'approx_dimensions': approx_dims,
    'metadata_axes': {
        'dimensions_and_center': 'Blender Z-up (x=width, y=depth, z=height)',
        'fields_suffixed_gltf_yup': 'glTF/Three.js Y-up local axes (x, y=height, z)',
    },
    'animation': None,
    'fragmentation': {
        'type': 'pre-fractured static blocks (3D Voronoi partition)',
        'block_count': len(blocks),
        'has_animation': False,
        'ready_for_runtime_physics': True,
        'seed_count': N_SEEDS,
        'seeds': [[round(v, 3) for v in s] for s in seeds],
        'description': 'Building split into irregular convex Voronoi chunks. Each large chunk has an inset solid concrete core (convex hull) so broken faces look solid. No animation tracks; simulate blocks in real-time physics in Three.js.',
    },
    'large_blocks_count': len(blocks),
    'blocks': block_meta,
    'colliders': {
        'count': len(collider_items),
        'mode_runtime': 'Each block is an independent rigid body (dynamic/kinematic during collapse). Convex hull collider is recommended; box half-extents provided as cheap fallback.',
        'items': collider_items,
    },
    'materials': [m.name for m in bpy.data.materials if m],
    'partition_area_check': area_check,
    'notes': 'Static Voronoi-fractured version generated from intact GLB. No animation tracks; intended for real-time physics in Three.js.',
}
with open(META_OUT, 'w') as f:
    json.dump(meta, f, indent=2)

print('VORONOI_FRAGMENTATION_OK', json.dumps({
    'input': GLB_IN,
    'output': GLB_OUT,
    'metadata': META_OUT,
    'blocks': len(blocks),
    'total_verts': sum(len(b['obj'].data.vertices) for b in blocks),
    'total_faces': sum(len(b['obj'].data.polygons) for b in blocks),
    'glb_bytes': os.path.getsize(GLB_OUT),
    'min_dims': [round(min(b['dimensions'][i] for b in block_meta), 2) for i in range(3)],
    'max_dims': [round(max(b['dimensions'][i] for b in block_meta), 2) for i in range(3)],
    'core_count': sum(1 for b in block_meta if b['has_solid_core']),
    'area_ratios': {k: v['ratio'] for k, v in area_check.items()},
}))
