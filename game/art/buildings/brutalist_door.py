"""
Carves an entrance into the ground floor of the brutalist tower: writes public/3D/cyberpunk_brutalist_tower.glb over
itself.

    blender -b --factory-startup -P art/buildings/brutalist_door.py

The first time it takes away the plain block of glass that stood there and cuts a recess into the concrete. After that
it only replaces the door, an object of its own: for a recess of another size start from the model in git before it.
Nothing stands out from the wall, or the game would move the whole building back from the sidewalk to make room. Only
materials the building has, so no draw call more.
"""

import os

import bmesh
import bpy

GAME = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FILE = os.path.join(GAME, 'public/3D/cyberpunk_brutalist_tower.glb')
NAME = 'Tower_Door'

# Metres. The wall is 6.5 from the middle of the building.
WALL = 6.5
BACK = 5.9  # of the recess
HALF = 3.0  # half its width
TOP = 3.6
FLOOR = 0.1
DOOR = 1.25  # half the width of the opening
DOOR_TOP = 2.7

GLASS, METAL, NEON, CONCRETE = 'Windows_Dark', 'Mullion_Metal', 'Neon_Magenta', 'Concrete_Raw'

# material, x from and to, height from and to, how far out from the middle of the building
BOXES = [
    (CONCRETE, -HALF, HALF, 0, FLOOR, WALL - 0.02),
    (GLASS, -HALF, HALF, FLOOR, TOP, BACK + 0.08),
    # the two leaves, with a line of glass between them, and a handle on each
    (METAL, -DOOR, -0.03, FLOOR, DOOR_TOP, BACK + 0.14),
    (METAL, 0.03, DOOR, FLOOR, DOOR_TOP, BACK + 0.14),
    (CONCRETE, -0.27, -0.2, FLOOR + 0.75, FLOOR + 1.85, BACK + 0.24),
    (CONCRETE, 0.2, 0.27, FLOOR + 0.75, FLOOR + 1.85, BACK + 0.24),
    # the light around the door
    (NEON, -DOOR - 0.06, -DOOR, FLOOR, DOOR_TOP + 0.06, BACK + 0.2),
    (NEON, DOOR, DOOR + 0.06, FLOOR, DOOR_TOP + 0.06, BACK + 0.2),
    (NEON, -DOOR, DOOR, DOOR_TOP, DOOR_TOP + 0.06, BACK + 0.2),
    # bars between the panes
    (METAL, -DOOR - 0.24, -DOOR - 0.06, FLOOR, TOP, BACK + 0.28),
    (METAL, DOOR + 0.06, DOOR + 0.24, FLOOR, TOP, BACK + 0.28),
    (METAL, -DOOR - 0.06, DOOR + 0.06, DOOR_TOP + 0.06, DOOR_TOP + 0.2, BACK + 0.24),
    (METAL, -HALF, -DOOR - 0.24, DOOR_TOP + 0.06, DOOR_TOP + 0.2, BACK + 0.24),
    (METAL, DOOR + 0.24, HALF, DOOR_TOP + 0.06, DOOR_TOP + 0.2, BACK + 0.24),
    (METAL, -HALF, -DOOR - 0.24, FLOOR, FLOOR + 0.3, BACK + 0.24),
    (METAL, DOOR + 0.24, HALF, FLOOR, FLOOR + 0.3, BACK + 0.24),
]


def boxes(name, items):
    """One object of boxes. Blender axes: -y is the front, z the height."""
    names = list(dict.fromkeys(i[0] for i in items))
    verts, faces, slots = [], [], []
    for material, x0, x1, low, high, out in items:
        n = len(verts)
        verts += [(x, -d, z) for z in (low, high) for x, d in ((x0, out), (x1, out), (x1, BACK - 0.02), (x0, BACK - 0.02))]
        faces += [[n + i for i in f] for f in ((0, 1, 5, 4), (1, 2, 6, 5), (3, 0, 4, 7), (4, 5, 6, 7), (3, 2, 1, 0))]
        slots += [names.index(material)] * 5
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    for m in names:
        mesh.materials.append(bpy.data.materials[m])
    mesh.polygons.foreach_set('material_index', slots)
    mesh.validate()
    o = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(o)
    return o


def islands(bm):
    todo = set(bm.verts)
    while todo:
        found, stack = set(), [todo.pop()]
        while stack:
            v = stack.pop()
            found.add(v)
            stack += [w for e in v.link_edges if (w := e.other_vert(v)) in todo]
            todo -= set(stack)
        yield found


def take(o, wanted):
    """Removes the only solid of the object whose corners (low, high) in the world pass `wanted`; returns its mesh."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.transform(o.matrix_world)
    welded = bmesh.new()  # to tell solids apart: in the file every flat side has corners of its own
    welded.from_mesh(o.data)
    welded.transform(o.matrix_world)
    bmesh.ops.remove_doubles(welded, verts=welded.verts, dist=1e-4)
    hits = []
    for found in islands(welded):
        low, high = ([f(v.co[i] for v in found) for i in range(3)] for f in (min, max))
        if wanted(low, high):
            hits.append((low, high, found))
    assert len(hits) == 1, [h[:2] for h in hits]
    low, high, found = hits[0]
    spots = {tuple(round(c, 3) for c in v.co) for v in found}
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if tuple(round(c, 3) for c in v.co) in spots], context='VERTS')
    bm.transform(o.matrix_world.inverted())
    bm.to_mesh(o.data)
    bmesh.ops.delete(welded, geom=[v for v in welded.verts if v not in found], context='VERTS')
    mesh = bpy.data.meshes.new('solid')
    welded.to_mesh(mesh)
    return mesh


def carve():
    take(bpy.data.objects['Tower_Windows'], lambda low, high: high[2] < 5)
    concrete = bpy.data.objects['Tower_Concrete']
    base = bpy.data.objects.new('base', take(concrete, lambda low, high: low[2] < 1))
    base.data.materials.clear()
    base.data.materials.append(concrete.data.materials[0])
    bpy.context.scene.collection.objects.link(base)
    # a box that sticks out of the wall and below the ground
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -(BACK + 1), (TOP - 1) / 2), scale=(HALF * 2, 2, TOP + 1))
    cutter = bpy.context.object
    cut = base.modifiers.new('cut', 'BOOLEAN')
    cut.operation, cut.solver, cut.object = 'DIFFERENCE', 'EXACT', cutter
    bpy.context.view_layer.update()
    base.data = bpy.data.meshes.new_from_object(base.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    base.modifiers.clear()
    bpy.data.objects.remove(cutter)
    for p in base.data.polygons:
        p.use_smooth = False
        p.material_index = 0
    bpy.ops.object.select_all(action='DESELECT')
    base.select_set(True)
    concrete.select_set(True)
    bpy.context.view_layer.objects.active = concrete
    bpy.ops.object.join()


for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
bpy.ops.import_scene.gltf(filepath=FILE)
old = bpy.data.objects.get(NAME)
if old:
    bpy.data.objects.remove(old)
else:
    carve()
boxes(NAME, BOXES)
bpy.ops.export_scene.gltf(filepath=FILE, export_format='GLB', export_yup=True, export_animations=False)
print('wrote', FILE, os.path.getsize(FILE) // 1024, 'KB')
