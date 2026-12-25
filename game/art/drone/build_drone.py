"""The combat drone, built from scratch: no downloaded parts, nothing to credit.

Run from the game/ folder:
    blender -b --factory-startup --python art/drone/build_drone.py -- preview --out DIR
        renders DIR/drone_*.png
    blender -b --factory-startup --python art/drone/build_drone.py -- export
        writes public/3D/drone.glb

In the GLB: metres, front at +Z, origin at the middle of the body. Nodes: Body, and Rotor_0 to Rotor_3 with their origin
at the hub so the game can spin them. The material DR_eye is the light the game turns red before it shoots. The muzzle
and the hitbox are in app/city/config/drones.ts. Blender axes here: -Y is the front, +Z up, +X its left.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

MATERIALS = {  # name: (linear rgb, metallic, roughness, emission strength)
    "DR_hull": ((0.16, 0.17, 0.25), 0.1, 0.6, 0.35),
    "DR_panel": ((0.38, 0.39, 0.48), 0.1, 0.55, 0.30),
    "DR_eye": ((0.05, 0.8, 1.0), 0.0, 0.5, 2.5),
}
ARM = 0.42  # m from the middle to each hub, sideways and lengthways
ROTOR = 0.24  # radius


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


def ring(y, w, z0, z1):
    c, h = (z0 + z1) / 2, (z1 - z0) / 2
    k = 0.55
    return [Vector((sx * w, y, c + sz * h)) for sx, sz in ((k, -1), (1, -k), (1, k), (k, 1), (-k, 1), (-1, k), (-1, -k), (-k, -1))]


def hubs():
    return [Vector((sx * ARM, sy * ARM, 0.12)) for sx, sy in ((1, -1), (-1, -1), (-1, 1), (1, 1))]


def body():
    p = Part("Body")
    p.loft([ring(-0.36, 0.09, -0.05, 0.05), ring(-0.24, 0.17, -0.09, 0.10), ring(0.12, 0.19, -0.09, 0.12), ring(0.34, 0.10, -0.03, 0.09)], "DR_hull")
    p.box((0.2, 0.3, 0.05), (0, 0.02, 0.135), "DR_panel", taper=0.7)
    # the eye: one wide slit across the nose, and a stripe on the back, seen from behind
    p.box((0.2, 0.05, 0.05), (0, -0.345, 0.03), "DR_eye")
    p.box((0.12, 0.03, 0.035), (0, 0.34, 0.04), "DR_eye")
    # gun under the nose
    p.box((0.08, 0.2, 0.08), (0, -0.14, -0.13), "DR_panel")
    p.tube((0, -0.2, -0.16), (0, -0.46, -0.16), 0.022, "DR_panel", sides=6)
    for h in hubs():
        side, end = math.copysign(1, h.x), math.copysign(1, h.y)
        p.tube((side * 0.13, end * 0.14, 0.03), (h.x, h.y, 0.05), 0.035, "DR_hull", sides=6, end=0.028)
        p.tube((h.x, h.y, -0.03), (h.x, h.y, 0.11), 0.05, "DR_panel", sides=6)
        p.tube((h.x, h.y, -0.03), (h.x, h.y, -0.06), 0.035, "DR_eye", sides=6)
        # a skid under each motor
        p.tube((h.x, h.y, -0.06), (h.x * 1.05, h.y * 1.05, -0.2), 0.014, "DR_hull", sides=4)
    return p.build()


def rotor(i, hub):
    p = Part(f"Rotor_{i}", hub)
    p.tube(hub, hub + Vector((0, 0, 0.03)), 0.03, "DR_panel", sides=6)
    for k in range(2):
        a = Matrix.Rotation(k * math.pi + i, 3, "Z")
        p.box((0.05, ROTOR * 0.95, 0.012), hub + a @ Vector((0, ROTOR * 0.52, 0.02)), "DR_panel", turn=a @ Matrix.Rotation(math.radians(9), 3, "Y"), taper=0.7)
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
    s.render.resolution_x, s.render.resolution_y = 700, 450
    s.render.engine = "CYCLES"
    s.cycles.samples = 16
    for name, eye in {"front": (1.1, -2.0, 0.7), "below": (0.8, -1.7, -1.4)}.items():
        cam.location = eye
        cam.rotation_euler = (-Vector(eye)).to_track_quat("-Z", "Y").to_euler()
        s.render.filepath = os.path.join(out, f"drone_{name}.png")
        bpy.ops.render.render(write_still=True)


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    parts = [body()] + [rotor(i, h) for i, h in enumerate(hubs())]
    for o in parts:
        o.data.calc_loop_triangles()
        print(o.name, "triangles", len(o.data.loop_triangles), "size", tuple(round(v, 2) for v in o.dimensions))
    if "preview" in args:
        preview(os.path.abspath(args[args.index("--out") + 1]))
    if "export" in args:
        path = os.path.join(os.getcwd(), "public/3D/drone.glb")
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_yup=True, export_texcoords=False, export_animations=False)
        print("wrote", path)


main()
