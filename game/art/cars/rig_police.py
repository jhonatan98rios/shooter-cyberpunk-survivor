"""Makes the two police cars drivable: turns their downloaded GLBs into the shape the game wants.

Run from the game/ folder:
    blender -b --factory-startup --python art/cars/rig_police.py
        writes public/3D/cars/<file>_rigged.glb for both cars

The sources are one mesh each. The result is in metres, front at +Z in the GLB, origin at the car's centre on the
ground, with the wheels as nodes of their own (Wheel_FL, Wheel_FR, Wheel_RL, Wheel_RR), their origin at the hub.
Materials and textures stay as they are. The sources stay too: build_wreck.py makes the wrecks from them.
Both are CC-BY-4.0 (authors in build_wreck.py): the credit is due for these files too.
Units: metres. Blender axes: -Y is the front of the car, +Z up, +X its left.
"""
import math
import os

import bpy
from mathutils import Matrix, Vector

FOLDER = os.path.join(os.environ.get("CARS_ROOT") or os.getcwd(), "public/3D/cars")

# file: degrees around Z that bring its front to -Y, scale, and its middle on the ground after both.
# The same numbers as in build_wreck.py, so car and wreck stand in the same place.
CARS = {
    "police_car": (-90, 1.0, (0.0, -0.156, -0.227)),
    "ford_ranger_raptor_police": (0, 0.0259, (0.0, 0.17, -0.76)),
}


def pieces(mesh):
    """Lists of faces that hang together. Corners at the same place count as joined: the file splits them at UV seams."""
    parent = {}

    def find(a):
        while parent.setdefault(a, a) != a:
            parent[a] = a = parent[parent[a]]
        return a

    spot = [tuple(round(c, 4) for c in v.co) for v in mesh.vertices]
    for p in mesh.polygons:
        first = find(spot[p.vertices[0]])
        for v in p.vertices[1:]:
            parent[find(spot[v])] = first
    groups = {}
    for p in mesh.polygons:
        groups.setdefault(find(spot[p.vertices[0]]), []).append(p)
    return groups.values()


def box(mesh, faces):
    points = [mesh.vertices[v].co for p in faces for v in p.vertices]
    return [Vector(f(p[i] for p in points) for i in range(3)) for f in (min, max)]


def is_wheel(lo, hi):
    size = hi - lo
    return lo.z < 0.1 and 0.6 < size.z < 1 and abs(size.y - size.z) < 0.05 and size.x < 0.5


def rig(file, turn, scale, centre):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(FOLDER, file + ".glb"))
    (body,) = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    placed = Matrix.Translation(-Vector(centre)) @ Matrix.Rotation(math.radians(turn), 4, "Z") @ Matrix.Scale(scale, 4) @ body.matrix_world
    body.parent = None
    body.matrix_world = Matrix.Identity(4)
    body.data.transform(placed)
    for o in [o for o in bpy.context.scene.objects if o != body]:
        bpy.data.objects.remove(o)

    wheels = []
    bpy.context.view_layer.objects.active = body
    while found := next((f for f in pieces(body.data) if is_wheel(*box(body.data, f))), None):
        for kind in (body.data.vertices, body.data.edges, body.data.polygons):
            kind.foreach_set("select", [False] * len(kind))
        for p in found:
            p.select = True
        bpy.ops.object.select_all(action="DESELECT")
        body.select_set(True)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_mode(type="FACE")
        bpy.ops.mesh.separate(type="SELECTED")
        bpy.ops.object.mode_set(mode="OBJECT")
        (wheel,) = [o for o in bpy.context.selected_objects if o != body]
        lo, hi = box(wheel.data, wheel.data.polygons)
        hub = (lo + hi) / 2
        wheel.data.transform(Matrix.Translation(-hub))
        wheel.location = hub
        wheel.name = wheel.data.name = "Wheel_" + ("F" if hub.y < 0 else "R") + ("L" if hub.x > 0 else "R")
        wheels.append(wheel)
        print(file, wheel.name, "hub", tuple(round(c, 3) for c in hub), "radius", round((hi.z - lo.z) / 2, 3))
    assert sorted(w.name for w in wheels) == ["Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR"], [w.name for w in wheels]
    body.name = body.data.name = "Body"
    lo, hi = box(body.data, body.data.polygons)
    print(file, "body from", tuple(round(c, 2) for c in lo), "to", tuple(round(c, 2) for c in hi))

    out = os.path.join(FOLDER, file + "_rigged.glb")
    bpy.ops.export_scene.gltf(filepath=out, export_yup=True, export_animations=False)
    print("exported:", out, os.path.getsize(out) // 1024, "KB")


for name, how in CARS.items():
    rig(name, *how)
