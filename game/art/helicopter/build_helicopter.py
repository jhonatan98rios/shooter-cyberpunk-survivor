"""The attack helicopter of five stars, built from scratch: no downloaded parts, nothing to credit.

Run from the game/ folder:
    blender -b --factory-startup --python art/helicopter/build_helicopter.py -- preview --out DIR
        renders DIR/helicopter_*.png
    blender -b --factory-startup --python art/helicopter/build_helicopter.py -- export
        writes public/3D/helicopter.glb

In the GLB: metres, front at +Z, origin at the middle of the cabin. Three nodes: Body, Rotor_Main and Rotor_Tail, the
rotors with their origin at the hub so the game can spin them. The positions the game needs (guns, hitboxes) are in
app/city/config/helicopter.ts. Blender axes here: -Y is the front, +Z up, +X its left.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

# The hull glows a little by itself: only the moon lights it, and it has to stand out against a dark sky.
MATERIALS = {  # name: (linear rgb, metallic, roughness, emission strength)
    "HE_hull": ((0.20, 0.21, 0.30), 0.1, 0.6, 0.30),
    "HE_panel": ((0.36, 0.37, 0.45), 0.1, 0.55, 0.30),
    "HE_glass": ((0.02, 0.22, 0.30), 0.2, 0.35, 0.8),
    "HE_red": ((1.0, 0.04, 0.10), 0.0, 0.5, 2.0),
    "HE_blue": ((0.03, 0.35, 1.0), 0.0, 0.5, 2.0),
}
MAIN_HUB = Vector((0, 0.3, 1.95))
TAIL_HUB = Vector((0.42, 6.75, 1.35))
MAIN_RADIUS = 5.4
TAIL_RADIUS = 1.05

# The hull, nose to tail: y, half width, bottom, top. Every ring is an octagon.
HULL = [
    (-3.9, 0.22, -0.55, -0.15), (-3.3, 0.55, -0.80, 0.18), (-2.2, 0.82, -0.98, 0.78), (-0.9, 1.02, -1.02, 1.22),
    (0.9, 1.05, -0.98, 1.30), (2.0, 0.78, -0.62, 1.18), (2.9, 0.36, 0.05, 0.92), (6.3, 0.17, 0.42, 0.82), (7.0, 0.10, 0.52, 0.80),
]


def material(name):
    m = bpy.data.materials.get(name)
    if m:
        return m
    rgb, metallic, roughness, glow = MATERIALS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    n.inputs["Base Color"].default_value = (*rgb, 1)
    n.inputs["Metallic"].default_value = metallic
    n.inputs["Roughness"].default_value = roughness
    if glow:
        n.inputs["Emission Color"].default_value = (*rgb, 1)
        n.inputs["Emission Strength"].default_value = glow
    return m


class Part:
    """One node of the GLB: solids of several materials in one mesh."""

    def __init__(self, name, origin=(0, 0, 0)):
        self.name, self.origin = name, Vector(origin)
        self.bm = bmesh.new()
        self.mats = []

    def paint(self, faces, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        for f in faces:
            f.material_index = self.mats.index(mat)

    def loft(self, rings, mat):
        """A closed solid through rings of the same number of points."""
        vs = [[self.bm.verts.new(Vector(p) - self.origin) for p in ring] for ring in rings]
        faces = [self.bm.faces.new(vs[0]), self.bm.faces.new(reversed(vs[-1]))]
        for a, b in zip(vs, vs[1:]):
            for i in range(len(a)):
                j = (i + 1) % len(a)
                faces.append(self.bm.faces.new((a[i], b[i], b[j], a[j])))
        self.paint(faces, mat)

    def box(self, size, at, mat, turn=None, taper=1.0):
        """taper: how wide the +Y end is, as a share of the -Y end."""
        x, y, z = (s / 2 for s in size)
        rings = []
        for side, k in ((-1, 1), (1, taper)):
            pts = [Vector((cx * x * k, side * y, cz * z * k)) for cx, cz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            rings.append([(turn @ p if turn else p) + Vector(at) for p in pts])
        self.loft(rings, mat)

    def tube(self, a, b, radius, mat, sides=8, end=None):
        a, b = Vector(a), Vector(b)
        turn = (b - a).to_track_quat("Z", "Y")
        rings = []
        for at, r in ((a, radius), (b, radius if end is None else end)):
            rings.append([at + turn @ Vector((math.cos(k * math.tau / sides) * r, math.sin(k * math.tau / sides) * r, 0)) for k in range(sides)])
        self.loft(rings, mat)

    def build(self):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        for m in self.mats:
            mesh.materials.append(material(m))
        o = bpy.data.objects.new(self.name, mesh)
        o.location = self.origin
        bpy.context.scene.collection.objects.link(o)
        return o


def octagon(y, w, z0, z1):
    c, h = (z0 + z1) / 2, (z1 - z0) / 2
    k = 0.52
    return [Vector((sx * w, y, c + sz * h)) for sx, sz in ((k, -1), (1, -k), (1, k), (k, 1), (-k, 1), (-1, k), (-1, -k), (-k, -1))]


def body():
    p = Part("Body")
    p.loft([octagon(*r) for r in HULL], "HE_hull")
    # two stepped canopies, gunner in front
    p.loft([octagon(-3.15, 0.30, 0.0, 0.32), octagon(-2.5, 0.56, 0.2, 0.92), octagon(-1.75, 0.58, 0.4, 1.0)], "HE_glass")
    p.loft([octagon(-1.95, 0.44, 0.6, 1.02), octagon(-1.25, 0.66, 0.6, 1.52), octagon(-0.35, 0.60, 0.8, 1.44)], "HE_glass")
    # engines, exhausts, mast
    p.box((0.62, 1.5, 0.36), (0, 0.35, 1.5), "HE_panel", taper=0.7)
    p.tube((0, 0.3, 1.5), MAIN_HUB, 0.13, "HE_panel")
    for s in (-1, 1):
        # side pods of the engines
        p.loft([[v + Vector((s * 0.82, 0, 0)) for v in octagon(*r)] for r in ((-0.5, 0.22, 0.72, 1.2), (0, 0.32, 0.6, 1.34), (1.6, 0.30, 0.64, 1.3), (2.35, 0.2, 0.76, 1.18))], "HE_panel")
        p.box((0.3, 0.05, 0.3), (s * 0.82, 2.36, 0.97), "HE_red")
        # stub wing with a rocket pod and a missile rail
        p.loft([[Vector((s * x, y, z)) for y, z in ((a, h), (a, h + t), (b, h + t), (b, h))] for x, a, b, h, t in ((0.8, -0.35, 1.0, -0.22, 0.2), (2.5, 0.05, 0.85, -0.36, 0.1))], "HE_hull")
        p.tube((s * 1.75, -0.75, -0.62), (s * 1.75, 0.95, -0.62), 0.27, "HE_panel")
        p.tube((s * 1.75, -0.79, -0.62), (s * 1.75, -0.74, -0.62), 0.19, "HE_red")
        p.box((0.08, 0.7, 0.2), (s * 1.75, 0.3, -0.32), "HE_hull")
        p.tube((s * 2.42, -0.65, -0.5), (s * 2.42, 0.95, -0.5), 0.09, "HE_panel", sides=6)
        p.tube((s * 2.42, -0.95, -0.5), (s * 2.42, -0.65, -0.5), 0.01, "HE_red", sides=6, end=0.09)
        p.box((0.05, 0.3, 0.1), (s * 2.55, 0.45, -0.31), "HE_blue" if s > 0 else "HE_red")
        # light strip along the cabin
        p.box((0.05, 1.7, 0.07), (s * 1.045, 0.0, 0.02), "HE_red")
        # landing gear
        p.tube((s * 0.7, -1.2, -0.85), (s * 1.05, -1.35, -1.5), 0.07, "HE_panel", sides=6)
        p.tube((s * 0.97, -1.35, -1.55), (s * 1.17, -1.35, -1.55), 0.27, "HE_hull", sides=10)
        # tailplane
        p.box((1.25, 0.62, 0.07), (s * 0.72, 5.7, 0.62), "HE_panel", taper=0.8)
    # chin turret and its gun
    p.tube((0, -2.75, -0.82), (0, -2.75, -1.18), 0.27, "HE_panel")
    p.tube((0, -2.75, -1.12), (0, -4.2, -1.16), 0.055, "HE_panel", sides=6)
    p.box((0.2, 0.3, 0.2), (0, -3.15, -1.13), "HE_panel")
    # sensor on the nose
    p.box((0.34, 0.24, 0.2), (0, -3.82, -0.28), "HE_panel")
    p.box((0.24, 0.04, 0.08), (0, -3.95, -0.28), "HE_blue")
    # fin, swept back, and the skid under it
    p.loft([[Vector((x, y + dy, z)) for x, dy in ((-t, 0), (t, 0), (t, d), (-t, d))] for z, y, d, t in ((0.55, 5.9, 1.1, 0.09), (2.25, 6.75, 0.65, 0.05))], "HE_hull")
    p.box((0.13, 0.5, 0.07), (0, 7.1, 2.24), "HE_red")
    p.loft([[Vector((x, y + dy, z)) for x, dy in ((-t, 0), (t, 0), (t, d), (-t, d))] for z, y, d, t in ((0.55, 6.0, 0.8, 0.07), (-0.3, 6.6, 0.4, 0.04))], "HE_hull")
    p.tube((0, TAIL_HUB.y, TAIL_HUB.z), TAIL_HUB, 0.1, "HE_red")
    return p.build()


def main_rotor():
    p = Part("Rotor_Main", MAIN_HUB)
    p.tube(MAIN_HUB + Vector((0, 0, -0.1)), MAIN_HUB + Vector((0, 0, 0.16)), 0.26, "HE_panel", end=0.16)
    for k in range(4):
        a = Matrix.Rotation(k * math.tau / 4, 3, "Z")
        pitch = Matrix.Rotation(math.radians(7), 3, "Y")
        mid = MAIN_RADIUS * 0.52
        p.box((0.32, MAIN_RADIUS * 0.92, 0.045), MAIN_HUB + a @ Vector((0, mid, 0.03)), "HE_hull", turn=a @ pitch, taper=0.85)
        p.box((0.29, 0.22, 0.05), MAIN_HUB + a @ Vector((0, MAIN_RADIUS * 0.96, 0.03)), "HE_red", turn=a @ pitch)
    return p.build()


def tail_rotor():
    p = Part("Rotor_Tail", TAIL_HUB)
    p.tube(TAIL_HUB, TAIL_HUB + Vector((0.12, 0, 0)), 0.12, "HE_panel")
    for k in range(4):
        a = Matrix.Rotation(k * math.tau / 4, 3, "X")
        p.box((0.035, TAIL_RADIUS * 0.9, 0.17), TAIL_HUB + a @ Vector((0.08, TAIL_RADIUS * 0.52, 0)), "HE_hull", turn=a)
    return p.build()


def preview(out):
    s = bpy.context.scene
    s.world = bpy.data.worlds.new("w")
    s.world.use_nodes = True
    next(n for n in s.world.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (0.35, 0.35, 0.5, 1)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 4
    sun.rotation_euler = (0.7, 0.3, 0.4)
    s.collection.objects.link(sun)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    s.collection.objects.link(cam)
    s.camera = cam
    s.render.resolution_x, s.render.resolution_y = 800, 500
    s.cycles.samples = 24
    s.render.engine = "CYCLES"
    for name, eye in {"front": (7, -13, 2), "below": (6, -12, -9), "side": (17, 1.5, 1), "back": (-9, 14, 5)}.items():
        cam.location = eye
        cam.rotation_euler = (Vector((0, 1.3, 0.4)) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
        s.render.filepath = os.path.join(out, f"helicopter_{name}.png")
        bpy.ops.render.render(write_still=True)


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    parts = [body(), main_rotor(), tail_rotor()]
    for o in parts:
        o.data.calc_loop_triangles()
        print(o.name, "triangles", len(o.data.loop_triangles), "size", tuple(round(v, 2) for v in o.dimensions))
    if "preview" in args:
        preview(os.path.abspath(args[args.index("--out") + 1]))
    if "export" in args:
        path = os.path.join(os.getcwd(), "public/3D/helicopter.glb")
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_yup=True, export_texcoords=False, export_animations=False)
        print("wrote", path)


main()
