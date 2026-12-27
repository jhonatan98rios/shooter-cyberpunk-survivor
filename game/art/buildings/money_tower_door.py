"""
Puts an entrance under the canopy of the money tower: writes public/3D/cyberpunk_money_tower_v2.glb over itself.

    blender -b --factory-startup -P art/buildings/money_tower_door.py

The door is an object of its own, so running it again replaces it. Plain boxes in the colours the building already has:
the game merges them with the rest of each material, which costs no draw call, and draws the ink around them. Dark glass
and one thin light, with nothing painted behind it: the lit windows around it make it stand out. The ruin has no door
(fracture_city.py leaves it out).
"""

import os

import bpy

GAME = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FILE = os.path.join(GAME, 'public/3D/cyberpunk_money_tower_v2.glb')
NAME = 'SM_MoneyTower_Door'

# Fields of the palette of MAT_MoneyTower_Props, 16 in a row
DARK, STEEL, LIGHT, CYAN = 0, 2, 3, 4
# Glass takes the black of the signs, from an empty place in their texture: the black of the palette is a mirror, and
# every lamp on the street left a white spot in it
GLASS = -1
GLASS_UV = (0.9, 0.1)

WALL = 9.93  # m from the middle of the building to its front, a little inside the wall
FLOOR = 0.3  # top of the ledge around the building
TOP = 4.75  # the canopy starts at 5
HALF = 4.7  # half the width of the portal
DOOR = 1.4  # half the width of the opening
DOOR_TOP = 2.95

# colour, x from and to, height from and to, how far out from the middle of the building. Metres.
BOXES = [
    (GLASS, -HALF + 0.1, HALF - 0.1, FLOOR, TOP - 0.1, 10.12),
    # the portal
    (DARK, -HALF, -HALF + 0.5, 0, TOP, 10.5),
    (DARK, HALF - 0.5, HALF, 0, TOP, 10.5),
    (DARK, -HALF + 0.5, HALF - 0.5, TOP - 0.45, TOP, 10.5),
    # bars between the panes
    (STEEL, -DOOR - 0.3, -DOOR - 0.1, FLOOR, TOP - 0.45, 10.36),
    (STEEL, DOOR + 0.1, DOOR + 0.3, FLOOR, TOP - 0.45, 10.36),
    (STEEL, -HALF + 0.5, -DOOR - 0.3, DOOR_TOP + 0.1, DOOR_TOP + 0.25, 10.32),
    (STEEL, -DOOR - 0.1, DOOR + 0.1, DOOR_TOP + 0.1, DOOR_TOP + 0.25, 10.32),
    (STEEL, DOOR + 0.3, HALF - 0.5, DOOR_TOP + 0.1, DOOR_TOP + 0.25, 10.32),
    (STEEL, -HALF + 0.5, -DOOR - 0.3, FLOOR, FLOOR + 0.35, 10.32),
    (STEEL, DOOR + 0.3, HALF - 0.5, FLOOR, FLOOR + 0.35, 10.32),
    # the light around the door
    (CYAN, -DOOR - 0.1, -DOOR - 0.03, FLOOR, DOOR_TOP + 0.1, 10.28),
    (CYAN, DOOR + 0.03, DOOR + 0.1, FLOOR, DOOR_TOP + 0.1, 10.28),
    (CYAN, -DOOR - 0.03, DOOR + 0.03, DOOR_TOP + 0.03, DOOR_TOP + 0.1, 10.28),
    # the two leaves meet, a handle on each
    (STEEL, -0.04, 0.04, FLOOR, DOOR_TOP + 0.03, 10.18),
    (LIGHT, -0.24, -0.18, FLOOR + 0.75, FLOOR + 1.85, 10.24),
    (LIGHT, 0.18, 0.24, FLOOR + 0.75, FLOOR + 1.85, 10.24),
    # a step in front
    (STEEL, -HALF, HALF, -0.2, FLOOR / 2, 11.1),
]


def door(palette, signs):
    verts, faces, colors = [], [], []
    for color, x0, x1, low, high, out in BOXES:
        n = len(verts)
        # Blender axes: -y is the front, z the height
        verts += [(x, -d, z) for z in (low, high) for x, d in ((x0, out), (x1, out), (x1, WALL), (x0, WALL))]
        # no back: it is inside the wall
        faces += [[n + i for i in f] for f in ((0, 1, 5, 4), (1, 2, 6, 5), (3, 0, 4, 7), (4, 5, 6, 7), (3, 2, 1, 0))]
        colors += [color] * 5
    mesh = bpy.data.meshes.new(NAME)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(palette)
    mesh.materials.append(signs)
    uv = mesh.uv_layers.new(name='UVMap')
    for poly, color in zip(mesh.polygons, colors):
        for loop in poly.loop_indices:
            uv.data[loop].uv = GLASS_UV if color == GLASS else ((color + 0.5) / 16, 0.5)
        poly.material_index = 1 if color == GLASS else 0
    mesh.validate()
    return bpy.data.objects.new(NAME, mesh)


for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
bpy.ops.import_scene.gltf(filepath=FILE)
for o in list(bpy.data.objects):
    if o.name.startswith(NAME):
        bpy.data.objects.remove(o)
palette, signs = (bpy.data.objects[f'SM_MoneyTower_{n}'].data.materials[0] for n in ('Props', 'Signs'))
bpy.context.scene.collection.objects.link(door(palette, signs))
bpy.ops.export_scene.gltf(filepath=FILE, export_format='GLB', export_yup=True, export_animations=False)
print('wrote', FILE, os.path.getsize(FILE) // 1024, 'KB')
