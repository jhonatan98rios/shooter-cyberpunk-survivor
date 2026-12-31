"""The robots of the desert. Without a window, from the game/ folder:

  blender -b --factory-startup -P art/desert/build_robots.py -- <what> <out folder> [dt75_kazah.glb]

what: rover, crawler, stalker (built from scratch), or dozer, dozer_armed, monster (these need the tractor).
Writes <what>.glb and pictures of it. The tractor is "DT75_Kazah" by T 150 (CC BY 4.0,
https://sketchfab.com/3d-models/dt75-kazah-7a1bd9ab6cbb4656a05a90234d2724e6), not in the repository.

Vertex colours only. Metres. Here +X is the front and +Y the left; build() turns it, so the GLB looks along +Z.
Nodes: Body, and what moves by itself with its origin on its axis (Turret*, Blade).
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

ORANGE, RUST, STEEL, DARK, TRACK, RED = (0.50, 0.19, 0.03), (0.20, 0.07, 0.03), (0.20, 0.20, 0.21), (0.035, 0.035, 0.045), (0.075, 0.055, 0.055), (0.26, 0.05, 0.035)
CHROME, BONE, SOLAR, CONCRETE, LAMP, EYE = (0.45, 0.47, 0.5), (0.42, 0.37, 0.29), (0.02, 0.035, 0.10), (0.23, 0.20, 0.19), (1, 0.85, 0.6), (1, 0.03, 0.01)
GLOW = {LAMP: 3, EYE: 6}
rnd = random.Random(7)
FRONT = Matrix.Rotation(-math.pi / 2, 4, "Z")


def turn(x=0, y=0, z=0):
    return Matrix.Rotation(math.radians(z), 3, "Z") @ Matrix.Rotation(math.radians(y), 3, "Y") @ Matrix.Rotation(math.radians(x), 3, "X")


class Part:
    def __init__(self, name, origin=(0, 0, 0)):
        self.name, self.origin = name, Vector(origin)
        self.bm = bmesh.new()
        self.col = self.bm.loops.layers.float_color.new("Color")
        self.scale = 1
        self.old = 0  # above 0: patches of rust this many metres wide

    def paint(self, faces, color):
        k = 1 if color in GLOW else rnd.uniform(0.86, 1.1)
        for f in faces:
            f.material_index = 1 + list(GLOW).index(color) if color in GLOW else 0
            for l in f.loops:
                l[self.col] = (*(c * k for c in color), 1)

    def loft(self, rings, color):
        vs = [[self.bm.verts.new(Vector(p)) for p in ring] for ring in rings]
        faces = [self.bm.faces.new(vs[0]), self.bm.faces.new(reversed(vs[-1]))]
        for a, b in zip(vs, vs[1:]):
            faces += [self.bm.faces.new((a[i], b[i], b[(i + 1) % len(a)], a[(i + 1) % len(a)])) for i in range(len(a))]
        self.paint(faces, color)

    def box(self, at, size, color, r=None, top=(1, 1)):  # top: the share of the size its upper side keeps, along x and y
        x, y, z = (s / 2 for s in size)
        ring = lambda h, kx, ky: [Vector(at) + (r or Matrix.Identity(3)) @ Vector((a * x * kx, b * y * ky, h)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        self.loft([ring(-z, 1, 1), ring(z, *top)], color)

    def tube(self, a, b, radius, color, sides=8, end=None):
        a, b = Vector(a), Vector(b)
        q = (b - a).to_track_quat("Z", "Y")
        self.loft([[p + q @ Vector((math.cos(k * math.tau / sides) * r, math.sin(k * math.tau / sides) * r, 0)) for k in range(sides)] for p, r in ((a, radius), (b, radius if end is None else end))], color)

    def side(self, outline, y0, y1, color):  # an outline in x and z, as thick as from y0 to y1
        self.loft([[(x, y, z) for x, z in outline] for y in (y0, y1)], color)

    def mesh(self, o, color, move):
        for poly in o.data.polygons:
            vs = [self.bm.verts.new(move(o.matrix_world @ o.data.vertices[i].co)) for i in poly.vertices]
            self.paint([self.bm.faces.new(vs)], color)

    def build(self):
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=0.0005)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        if self.old:  # corners for the rust to change at
            for _ in range(2):
                bmesh.ops.subdivide_edges(self.bm, edges=[e for e in self.bm.edges if e.calc_length() > 2.2], cuts=1)
            bmesh.ops.triangulate(self.bm, faces=self.bm.faces)
            for f in self.bm.faces:
                for l in f.loops:
                    if f.material_index == 0:
                        n = noise.noise(l.vert.co / self.old) + 0.5 * noise.noise(l.vert.co * 2.7 / self.old)
                        k, soot = min(0.9, max(0, 0.45 + n * 1.3)), max(0, min(0.5, noise.noise(l.vert.co / self.old + Vector((9, 9, 9)))))
                        l[self.col] = (*((a * (1 - k) + b * k) * (1 - soot) for a, b in zip(l[self.col][:3], (0.15, 0.05, 0.022))), 1)
        for f in self.bm.faces:  # sand and grime from below
            if f.material_index == 0:
                for l in f.loops:
                    c, k = l[self.col], 0.45 * max(0, 1 - (l.vert.co.z + self.lift) / 1.1) if hasattr(self, "lift") else 0
                    worn = random.Random(str([round(x, 2) for x in l.vert.co])).uniform(0, 0.4)  # the same in every face of a corner
                    c = [a * (1 - worn) + b * worn for a, b in zip(c[:3], RUST)]
                    l[self.col] = (*(a * (1 - k) + b * k for a, b in zip(c, (0.17, 0.085, 0.05))), 1)
        for v in self.bm.verts:
            v.co = FRONT @ (v.co - self.origin) * self.scale
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        me.color_attributes.active_color = me.color_attributes["Color"]
        for m in materials():
            me.materials.append(m)
        o = bpy.data.objects.new(self.name, me)
        o.location = FRONT @ self.origin * self.scale
        bpy.context.scene.collection.objects.link(o)
        return o


def materials():
    if not bpy.data.materials.get("R_body"):
        for name, glow in [("R_body", None), ("R_lamp", LAMP), ("R_eye", EYE)]:
            m = bpy.data.materials.new(name)
            m.use_nodes = True
            n = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
            n.inputs["Roughness"].default_value = 0.75
            if glow:
                n.inputs["Base Color"].default_value = n.inputs["Emission Color"].default_value = (*glow, 1)
                n.inputs["Emission Strength"].default_value = GLOW[glow]
            else:
                a = m.node_tree.nodes.new("ShaderNodeVertexColor")
                a.layer_name = "Color"
                m.node_tree.links.new(a.outputs["Color"], n.inputs["Base Color"])
    return [bpy.data.materials[n] for n in ("R_body", "R_lamp", "R_eye")]


# ---- shared pieces ----

def track(p, wheels, y, width, plate=0.17, color=TRACK):
    """Plates around the outside of wheels: (x, z, radius)."""
    pts = [Vector((x + math.cos(a) * r, z + math.sin(a) * r)) for x, z, r in wheels for a in (k * math.tau / 48 for k in range(48))]
    pts = sorted(set((round(q.x, 5), round(q.y, 5)) for q in pts))
    cross = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    hull = []
    for seq in (pts, pts[::-1]):
        half = []
        for q in seq:
            while len(half) > 1 and cross(half[-2], half[-1], q) <= 0:
                half.pop()
            half.append(q)
        hull += half[:-1]
    hull = [Vector(q) for q in hull]
    lengths = [(hull[(i + 1) % len(hull)] - hull[i]).length for i in range(len(hull))]
    n = round(sum(lengths) / plate)
    step, i, done = sum(lengths) / n, 0, 0
    for k in range(n):
        while done + lengths[i] < k * step:
            done += lengths[i]
            i += 1
        d = (hull[(i + 1) % len(hull)] - hull[i]).normalized()
        at, out = hull[i] + d * (k * step - done), Vector((d.y, -d.x))
        t, h = plate * 0.46, plate * 0.16
        # a plate with a rib across it
        q = [at - d * t, at + d * t, at + d * t + out * h, at + d * t * 0.2 + out * h, at + d * t * 0.05 + out * h * 2.6, at - d * t * 0.3 + out * h * 2.6, at - d * t * 0.45 + out * h, at - d * t + out * h]
        p.side([(v.x, v.y) for v in q], y - width / 2, y + width / 2, color)


def wheel(p, x, y, z, r, width, color, hub, sides=14):
    p.tube((x, y - width / 2, z), (x, y + width / 2, z), r, color, sides)
    s = math.copysign(1, y)
    p.tube((x, y, z), (x, y + s * (width / 2 + r * 0.08), z), r * 0.62, hub, 10, r * 0.5)
    p.tube((x, y, z), (x, y + s * (width / 2 + r * 0.2), z), r * 0.2, DARK, 6)


def gun(p, at, length, k=1.0, barrels=6):
    """A machine gun along +X. Several barrels: a rotary one."""
    x, y, z = at
    p.box((x, y, z), (0.42 * k, 0.17 * k, 0.2 * k), DARK)
    p.box((x - 0.02 * k, y, z + 0.12 * k), (0.3 * k, 0.1 * k, 0.05 * k), STEEL)
    front = x + 0.2 * k
    if barrels == 1:
        p.tube((front, y, z), (front + length * 0.6, y, z), 0.05 * k, STEEL, 8)
        p.tube((front + length * 0.6, y, z), (front + length, y, z), 0.026 * k, DARK, 6)
        p.tube((front + length, y, z), (front + length + 0.1 * k, y, z), 0.045 * k, DARK, 6)
        return
    p.tube((front, y, z), (front + 0.12 * k, y, z), 0.1 * k, STEEL, 10)
    for i in range(barrels):
        a = i * math.tau / barrels
        dy, dz = math.cos(a) * 0.055 * k, math.sin(a) * 0.055 * k
        p.tube((front, y + dy, z + dz), (front + length, y + dy, z + dz), 0.021 * k, DARK, 5)
    for u in (0.55, 0.92):
        p.tube((front + length * u, y, z), (front + length * u + 0.04 * k, y, z), 0.088 * k, STEEL, 10)


def belt(p, a, b, sag, k=1.0):  # ammunition from a box to a gun
    a, b = Vector(a), Vector(b)
    at = lambda t: a.lerp(b, t) + Vector((0, 0, -sag * 4 * t * (1 - t)))
    for i in range(6):
        p.tube(at(i / 6), at((i + 1) / 6), 0.035 * k, (0.30, 0.19, 0.05), 4)


# ---- star 2: three ideas ----

def rover():
    """Six wheels on rocking arms, a mast with one eye: a survey robot with a gun bolted on."""
    b = Part("Body")
    b.lift = 0
    b.box((0, 0, 0.80), (1.15, 0.72, 0.3), BONE, top=(0.94, 0.9))
    b.box((0, 0, 0.61), (0.95, 0.55, 0.12), DARK)
    b.box((0.585, 0, 0.8), (0.06, 0.5, 0.18), ORANGE)
    for s in (1, -1):
        b.box((-0.28, s * 0.56, 1.0), (0.66, 0.44, 0.03), SOLAR, turn(x=-s * 14))
        b.box((-0.28, s * 0.56, 0.98), (0.7, 0.47, 0.025), STEEL, turn(x=-s * 14))
        y = s * 0.52
        # rocker and bogie
        b.tube((0.1, s * 0.3, 0.72), (0.1, y, 0.72), 0.06, STEEL)
        b.tube((0.1, y, 0.72), (0.72, y, 0.45), 0.04, ORANGE, 6)
        b.tube((0.1, y, 0.72), (-0.42, y, 0.5), 0.04, ORANGE, 6)
        b.tube((-0.42, y, 0.5), (-0.08, y, 0.28), 0.035, ORANGE, 6)
        b.tube((-0.42, y, 0.5), (-0.74, y, 0.28), 0.035, ORANGE, 6)
        b.tube((0.72, y, 0.45), (0.72, y, 0.26), 0.035, STEEL, 6)
        for x in (0.72, -0.05, -0.74):
            wheel(b, x, s * 0.68, 0.26, 0.24, 0.24, TRACK, STEEL)
            for k in range(8):  # cleats
                a = k * math.tau / 8
                b.box((x + math.cos(a) * 0.245, s * 0.68, 0.26 + math.sin(a) * 0.245), (0.03, 0.24, 0.05), DARK, turn(y=-math.degrees(a)))
    b.box((-0.68, 0, 0.88), (0.22, 0.4, 0.34), RUST)  # power
    b.tube((-0.62, 0.24, 0.95), (-0.68, 0.3, 1.95), 0.012, DARK, 4)
    b.box((0.05, -0.28, 1.02), (0.34, 0.2, 0.2), RUST)  # ammunition
    t = Part("Turret", (0.18, 0, 0.95))
    t.tube((0.18, 0, 0.94), (0.18, 0, 1.06), 0.19, STEEL, 12)
    t.box((0.16, 0.0, 1.16), (0.3, 0.3, 0.2), BONE, top=(0.8, 0.8))
    gun(t, (0.3, -0.24, 1.18), 0.62, 1.0)
    t.tube((0.14, 0.08, 1.2), (0.14, 0.08, 1.62), 0.035, STEEL, 6)
    t.box((0.16, 0.08, 1.7), (0.2, 0.36, 0.17), BONE, top=(0.85, 0.9))
    t.tube((0.24, 0.14, 1.7), (0.3, 0.14, 1.7), 0.065, DARK, 10)
    t.tube((0.29, 0.14, 1.7), (0.31, 0.14, 1.7), 0.045, EYE, 10)
    t.tube((0.24, -0.02, 1.7), (0.29, -0.02, 1.7), 0.035, DARK, 8)
    belt(t, (0.1, -0.24, 1.1), (0.28, -0.24, 1.12), 0.05)
    return [b, t]


def crawler():
    """Low, on two tracks, a turret with two guns: tough and slow."""
    b = Part("Body")
    b.lift = 0
    b.side([(-0.72, 0.3), (0.55, 0.3), (0.86, 0.52), (0.6, 0.78), (-0.68, 0.84), (-0.82, 0.6)], -0.36, 0.36, ORANGE)
    b.box((0.80, 0, 0.44), (0.06, 0.6, 0.2), STEEL, turn(y=35))
    b.box((-0.5, 0, 0.9), (0.4, 0.5, 0.12), DARK)
    for x in (-0.62, -0.5, -0.38):
        b.box((x, 0, 0.97), (0.05, 0.44, 0.03), STEEL)
    for s in (1, -1):
        wheels = [(0.62, 0.36, 0.17), (0.38, 0.17, 0.12), (-0.5, 0.17, 0.12), (-0.68, 0.42, 0.2)]
        track(b, wheels, s * 0.56, 0.32, 0.13)
        for x, z, r in wheels + [(0.1, 0.17, 0.12), (-0.2, 0.17, 0.12)]:
            wheel(b, x, s * 0.56, z, r - 0.01, 0.2, RED, RUST, 10)
        b.box((-0.02, s * 0.54, 0.74), (1.1, 0.36, 0.035), RUST)
        b.box((0.66, s * 0.3, 0.66), (0.07, 0.1, 0.07), LAMP)
    t = Part("Turret", (0.0, 0, 0.84))
    t.tube((0, 0, 0.82), (0, 0, 0.92), 0.27, STEEL, 14)
    t.side([(-0.3, 0.92), (0.24, 0.92), (0.34, 1.06), (0.12, 1.24), (-0.26, 1.24), (-0.38, 1.08)], -0.23, 0.23, BONE)
    t.box((0.275, 0, 1.12), (0.05, 0.34, 0.07), DARK, turn(y=-39))
    t.box((0.30, 0.0, 1.125), (0.03, 0.22, 0.03), EYE, turn(y=-39))
    for s in (1, -1):
        gun(t, (0.08, s * 0.36, 1.08), 0.62, 0.95, 1)
        t.box((-0.24, s * 0.35, 1.08), (0.24, 0.2, 0.26), RUST)
    t.tube((-0.25, 0.15, 1.24), (-0.3, 0.17, 1.9), 0.01, DARK, 4)
    return [b, t]


def stalker():
    """Four big wheels on long legs and a gun on an arm: tall, quick, falls easily."""
    b = Part("Body")
    b.lift = 0
    b.loft([[(x, y * k, z) for y, z in ((-0.24, 0.8), (0.24, 0.8), (0.32, 0.95), (0.22, 1.12), (-0.22, 1.12), (-0.32, 0.95))] for x, k in ((-0.6, 0.7), (-0.35, 1), (0.35, 1), (0.6, 0.6))], BONE)
    b.box((0, 0, 1.135), (0.7, 0.3, 0.04), SOLAR)
    b.box((-0.45, 0, 1.16), (0.24, 0.36, 0.2), RUST)
    for s in (1, -1):
        for x, foot in ((0.3, 0.68), (-0.3, -0.68)):
            b.tube((x, s * 0.26, 0.95), (x + foot * 0.3, s * 0.5, 1.06), 0.055, ORANGE, 6)
            b.tube((x + foot * 0.3, s * 0.5, 1.06), (foot, s * 0.52, 0.36), 0.05, ORANGE, 6, 0.035)
            b.tube((x + foot * 0.12, s * 0.42, 0.85), (foot * 0.86, s * 0.5, 0.62), 0.022, CHROME, 6)
            wheel(b, foot, s * 0.66, 0.36, 0.35, 0.22, TRACK, ORANGE)
            for k in range(10):
                a = k * math.tau / 10
                b.box((foot + math.cos(a) * 0.35, s * 0.66, 0.36 + math.sin(a) * 0.35), (0.04, 0.22, 0.06), DARK, turn(y=-math.degrees(a)))
    t = Part("Turret", (0.1, 0, 1.15))
    t.tube((0.1, 0, 1.14), (0.1, 0, 1.24), 0.15, STEEL, 10)
    t.tube((0.1, 0, 1.22), (-0.08, 0, 1.52), 0.055, ORANGE, 6)
    t.tube((-0.08, 0, 1.52), (0.12, 0, 1.66), 0.05, STEEL, 6)
    gun(t, (0.2, 0, 1.7), 0.66, 1.05)
    t.box((0.2, 0.17, 1.76), (0.24, 0.16, 0.16), BONE)
    t.tube((0.32, 0.17, 1.76), (0.34, 0.17, 1.76), 0.055, EYE, 10)
    t.box((0.12, -0.18, 1.68), (0.26, 0.16, 0.22), RUST)
    return [b, t]


# ---- star 5: the tractor ----

CAB, HOOD = range(64, 87), [127, *range(130, 141), 142]
WALLS = {65, 68, 73, 76, 81, 84}


def tractor(src, armed):
    bpy.ops.import_scene.gltf(filepath=src)
    objects = {int(o.data.name.split("_")[1].split(".")[0]): o for o in bpy.data.objects if o.type == "MESH"}
    b = Part("Body")
    b.lift = 0
    OUT = 0.36  # the tracks go out by this, to stand beside the cab
    paint = {"metal": DARK, "steel": STEEL, "material": ORANGE, "dred": RUST, "black": DARK, "glass": (0.03, 0.045, 0.06), "white": LAMP}
    color = lambda i: paint[objects[i].material_slots[0].material.name.split(".")[0]]
    wheels = [(1.5, 0.45, 0.43), (-1.3, 0.45, 0.43), (-0.92, 1.22, 0.36)]
    for s, first in ((-1, 2), (1, 32)):  # glTF +Z is -Y here: 2 to 29 are on +Y
        y = lambda v, dx=0, dz=0, k=1.0: v
        side = 1 if first == 2 else -1
        out = Vector((0, side * OUT, 0))
        for i in range(first, first + 28):
            local = i - first
            if local in (18, 19, 20, 21):  # the rollers that carried the upper run
                continue
            b.mesh(objects[i], RED if color(i) == ORANGE else color(i), lambda v: v + out)
        # the driving wheel, up behind the cab; the one that was it now only leads the track
        c = Vector((-1.345, 0, 0.52))
        for i in range(first, first + 3):
            b.mesh(objects[i], ORANGE if color(i) == ORANGE else color(i), lambda v: Vector((-0.92 + (v.x - c.x) * 0.92, v.y + out.y, 1.22 + (v.z - c.z) * 0.92)))
        track(b, wheels + [(0.8, 0.12, 0.1), (-0.8, 0.12, 0.1)], side * 1.03, 0.56, 0.19)
        b.side([(-1.0, 0.34), (1.1, 0.34), (1.1, 0.62), (0.3, 0.72), (-0.62, 1.12), (-0.98, 1.12)], side * 0.86, side * 0.93, RED)
        b.side([(-1.3, 1.62), (0.2, 1.3), (0.2, 1.35), (-1.3, 1.67)], side * 0.74, side * 1.3, ORANGE)  # mudguard
        b.box((1.0, side * 0.52, 0.72), (0.2, 0.7, 0.16), DARK)
    for i in (60, 61, 62, 63):
        b.mesh(objects[i], DARK if i != 63 else ORANGE, lambda v: v)

    # cab: narrower, leaning back in front, dark frame, orange roof
    def cab(v):
        lean = 0.14 * max(0, (v.z - 1.7) / 0.9) if v.x > -0.2 else 0
        return Vector((v.x - lean, v.y * 0.86, v.z + 0.02))
    for i in CAB:
        if armed and i in (67, 70, 75, 78, 83, 86, 72, 80):
            continue
        b.mesh(objects[i], (0.055, 0.05, 0.055) if i in WALLS else color(i), cab)
    for s in (1, -1):  # lower half of the doors, and the roll bar
        b.box((-0.62, s * 0.69, 1.36), (1.36, 0.05, 0.54), ORANGE)
        b.box((-1.5, s * 0.6, 2.0), (0.16, 0.14, 1.5), ORANGE)
        b.box((-1.42, s * 0.62, 2.8), (0.12, 0.14, 0.1), LAMP)
        b.box((-0.02, s * 0.5, 2.78), (0.1, 0.16, 0.1), LAMP)
        b.box((-1.72, s * 0.42, 1.5), (0.62, 0.62, 0.5), ORANGE, top=(0.8, 0.9))
        b.box((-1.72, s * 0.74, 1.5), (0.5, 0.02, 0.1), DARK)
    b.box((-1.48, 0, 2.76), (0.22, 1.5, 0.14), ORANGE)

    # bonnet: closed sides, a dark grille, two bent exhausts
    for i in HOOD:
        b.mesh(objects[i], DARK if i in (137, 139) else color(i), lambda v: Vector((v.x, v.y * 1.12, v.z)))
    for s in (1, -1):
        b.box((1.18, s * 0.45, 1.28), (1.8, 0.04, 0.86), ORANGE)
        b.box((0.62, s * 0.475, 1.4), (0.34, 0.02, 0.34), RUST)
        for k in range(4):
            b.box((1.2 + k * 0.14, s * 0.475, 1.42), (0.05, 0.02, 0.36), DARK, turn(y=20))
        b.tube((0.62, s * 0.26, 1.7), (0.62, s * 0.26, 2.3), 0.055, DARK, 8)
        b.tube((0.62, s * 0.26, 2.28), (0.5, s * 0.26, 2.52), 0.055, DARK, 8, 0.065)
        b.box((2.2, s * 0.34, 1.84), (0.12, 0.2, 0.15), DARK)
        b.box((2.265, s * 0.34, 1.84), (0.02, 0.15, 0.1), LAMP)

    # blade on its arms: hollow in front, with ears and a worn edge
    blade = Part("Blade", (0.1, 0, 0.5))
    W = 1.72
    face = [(2.92, 0.12), (2.74, 0.34), (2.66, 0.62), (2.68, 0.9), (2.8, 1.16)]
    back = [(2.7, 1.16), (2.57, 0.9), (2.55, 0.6), (2.63, 0.3), (2.8, 0.1)]
    blade.side(face + back, -W, W, ORANGE)
    blade.side([(2.99, 0.0), (2.76, 0.32), (2.72, 0.3), (2.88, 0.0)], -W, W, RUST)
    blade.box((2.82, 0, 1.19), (0.1, 2 * W, 0.06), DARK)
    for k in range(9):
        blade.box((2.56, (k - 4) * 0.4, 0.62), (0.08, 0.05, 0.8), RUST)
    for s in (1, -1):
        blade.side([(3.02, 0.02), (3.0, 0.5), (2.94, 1.2), (2.84, 1.4), (2.7, 1.4), (2.56, 1.1), (2.54, 0.3), (2.78, 0.02)], s * W, s * (W + 0.06), ORANGE)
        blade.side([(0.0, 0.4), (2.62, 0.24), (2.62, 0.44), (0.0, 0.6)], s * 1.36, s * 1.48, RUST)
        blade.tube((1.5, s * 1.38, 0.5), (2.6, s * 1.0, 0.95), 0.05, ORANGE, 6)
        # the pistons that lift it
        top, foot = Vector((1.75, s * 0.6, 2.02)), Vector((2.6, s * 0.78, 0.82))
        blade.box(top, (0.26, 0.24, 0.24), ORANGE, turn(y=35))
        blade.tube(top, top.lerp(foot, 0.62), 0.085, ORANGE, 8)
        blade.tube(top.lerp(foot, 0.6), foot, 0.045, CHROME, 8)
        b.box((1.75, s * 0.5, 1.85), (0.2, 0.2, 0.2), DARK)
    if not armed:
        return [b, blade]

    # hacked: nobody inside. Plates over the windows, one eye, guns, and slabs of facade as armour
    for s in (1, -1):
        b.box((-0.62, s * 0.7, 2.08), (1.42, 0.06, 0.9), STEEL)
        b.box((-0.9, s * 0.735, 2.02), (0.5, 0.03, 0.62), RUST, turn(y=6))
        b.box((-0.25, s * 0.735, 2.2), (0.42, 0.03, 0.4), RUST, turn(y=-4))
        # a piece of wall with its windows, hung beside the track
        at, r = Vector((0.12, s * 1.46, 1.0)), turn(x=-s * 7, y=2)
        b.loft([[at + r @ Vector((x, y, z)) for x, z in ((-1.1, -0.45), (0.75, -0.48), (1.12, -0.2), (1.05, 0.3), (0.6, 0.5), (-0.2, 0.42), (-0.75, 0.54), (-1.14, 0.35))] for y in (-0.06, 0.06)], CONCRETE)
        for x, z in ((-0.72, 0.17), (-0.08, 0.17), (0.56, 0.17), (-0.72, -0.27), (-0.08, -0.27), (0.56, -0.27)):  # windows with their sills
            b.box(at + r @ Vector((x, s * 0.062, z)), (0.36, 0.02, 0.22), DARK, r)
            b.box(at + r @ Vector((x, s * 0.075, z - 0.13)), (0.42, 0.06, 0.035), STEEL, r)
        for x in (-0.8, 0.8):
            b.tube((x, s * 0.9, 1.3), (x, s * 1.45, 1.3), 0.04, STEEL, 5)
        for k in range(3):  # teeth on the blade
            blade.box((3.0, s * (0.35 + k * 0.55), 0.2), (0.4, 0.12, 0.12), STEEL, turn(y=-12), top=(0.6, 0.6))
    b.box((0.1, 0, 2.12), (0.08, 1.24, 0.86), STEEL, turn(y=-9))
    b.box((0.17, 0, 2.2), (0.06, 0.9, 0.2), DARK, turn(y=-9))
    b.box((0.205, 0, 2.2), (0.03, 0.62, 0.07), EYE, turn(y=-9))
    b.tube((-1.3, -0.5, 2.8), (-1.5, -0.55, 4.1), 0.02, DARK, 4)
    b.tube((-1.3, 0.5, 2.8), (-1.42, 0.52, 3.6), 0.02, DARK, 4)
    guns = []
    for name, s in (("Turret_L", 1), ("Turret_R", -1)):
        g = Part(name, (-0.55, s * 0.98, 2.2))
        g.box((-0.55, s * 0.86, 2.2), (0.3, 0.34, 0.3), DARK)
        g.box((-0.55, s * 1.12, 2.25), (0.5, 0.3, 0.42), RUST, top=(0.8, 0.8))
        gun(g, (-0.2, s * 1.14, 2.22), 1.0, 1.7)
        guns.append(g)
    t = Part("Turret_Top", (-0.6, 0, 2.75))
    t.tube((-0.6, 0, 2.72), (-0.6, 0, 2.86), 0.36, STEEL, 12)
    t.side([(-1.0, 2.86), (-0.3, 2.86), (-0.16, 3.0), (-0.42, 3.24), (-0.9, 3.24)], -0.27, 0.27, ORANGE)
    t.box((-0.25, 0, 3.12), (0.05, 0.2, 0.05), EYE, turn(y=-45))
    for s in (1, -1):
        gun(t, (-0.4, s * 0.4, 3.02), 0.95, 1.2, 1)
    return [b, blade, *guns, t]


SMALLER = 0.9


def monster(src):
    """The boss: a demolition machine far too large for its cab. In the metres of the game, before SMALLER."""
    bpy.ops.import_scene.gltf(filepath=src)
    objects = {int(o.data.name.split("_")[1].split(".")[0]): o for o in bpy.data.objects if o.type == "MESH"}
    name = lambda i: objects[i].material_slots[0].material.name.split(".")[0]
    b = Part("Body")
    b.lift, b.old = 0, 1.6
    PAINT, PALE = (0.42, 0.17, 0.035), (0.36, 0.24, 0.12)

    # tracks as high as a house, the driving wheel up behind
    big = [(5.6, 1.95, 1.5), (-5.8, 1.7, 1.55), (-4.0, 4.7, 1.35)]
    for s, first in ((1, 2), (-1, 32)):
        y = s * 4.7
        track(b, big + [(4.2, 0.55, 0.45), (-4.6, 0.55, 0.45)], y, 3.1, 0.74)
        for (x, z, r), i in zip(big, (first + 3, first, first)):  # the spoked wheels of the tractor, enlarged
            source = Vector((1.495, 0, 0.44)) if i == first + 3 else Vector((-1.345, 0, 0.52))
            k = r / (0.325 if i == first + 3 else 0.355)
            for j in range(i, i + 3):
                b.mesh(objects[j], RED if name(j) == "material" else DARK, lambda v: Vector((x + (v.x - source.x) * k, y + (v.y - s * 0.66) * 7.6, z + (v.z - source.z) * k)))
        for x in (-3.3, -1.7, -0.1, 1.5, 3.1):
            wheel(b, x, y, 0.85, 0.72, 2.3, RED, RUST, 12)
        # the frame between the wheels
        b.side([(-5.4, 1.3), (5.2, 1.3), (5.0, 2.3), (1.6, 2.7), (-2.6, 4.5), (-4.6, 4.5)], y - 0.9, y + 0.9, RED)
        b.side([(-4.2, 1.7), (3.6, 1.7), (3.4, 2.1), (1.2, 2.3), (-2.8, 3.8), (-3.9, 3.8)], y + s * 0.9, y + s * 1.2, RUST)
        for x, z in ((-3.4, 2.5), (-2.2, 2.4), (-1.0, 2.2), (0.2, 2.0), (2.2, 1.9)):
            b.tube((x, y + s * 1.2, z), (x, y + s * 1.34, z), 0.16, STEEL, 6)
        # mudguard in torn pieces
        for x, z, a, w in ((-3.6, 6.45, 3, 2.4), (-1.3, 5.75, 21, 2.2), (0.95, 4.95, 19, 2.0)):
            b.box((x, y - s * 0.2, z), (w, 2.7, 0.12), rnd.choice((PAINT, RUST, PALE)), turn(y=a, x=rnd.uniform(-3, 3)))
        # slabs of facade as armour, chained to it
        for x, z, w, h, a in ((-2.9, 3.0, 3.5, 3.6, 5), (1.0, 2.45, 3.3, 2.7, -4)):
            at, q = Vector((x, s * 6.75, z)), turn(x=-s * 5, y=a)
            u, v = w / 2, h / 2
            b.loft([[at + q @ Vector((X, Y, Z)) for X, Z in ((-u, -v * 0.8), (-u * 0.3, -v), (u * 0.8, -v * 0.9), (u, -v * 0.2), (u * 0.9, v * 0.8), (u * 0.2, v), (-u * 0.4, v * 0.75), (-u * 0.9, v))] for Y in (-0.18, 0.18)], CONCRETE)
            for X in (-0.5, 0.15) if w < 3.4 else (-0.6, 0.0, 0.58):
                for Z in (-0.42, 0.28):
                    b.box(at + q @ Vector((X * u, s * 0.185, Z * v)), (0.62, 0.03, 0.72), DARK, q)
                    b.box(at + q @ Vector((X * u, s * 0.24, Z * v - 0.42)), (0.76, 0.16, 0.09), STEEL, q)
            for X in (-0.7, 0.7):
                belt(b, at + q @ Vector((X * u, 0, v * 0.7)), (x + X * u * 0.7, s * 5.4, z + v + 0.9), 0.1, 2.2)

    # hull between the tracks, and the engine on top, too large for its bonnet
    b.side([(-6.4, 2.2), (-5.6, 1.2), (5.2, 1.2), (6.3, 2.4), (6.2, 4.4), (-6.0, 5.2)], -3.0, 3.0, RUST)
    b.side([(-6.7, 4.4), (-3.0, 4.6), (-3.0, 6.2), (-6.2, 6.2)], -2.6, 2.6, PAINT)
    bonnet = lambda v: Vector(((v.x - 0.2) * 3.75 - 1.6, v.y * 4.9, (v.z - 1.05) * 3.4 + 4.35))
    for i in (127, *range(130, 141)):
        b.mesh(objects[i], {"metal": DARK, "steel": STEEL, "material": PAINT, "dred": RUST, "black": DARK}[name(i)], bonnet)
    for s in (1, -1):
        b.box((1.7, s * 1.86, 5.5), (5.9, 0.12, 2.2), PAINT)
        for x, z, w, h, c, a in ((-0.4, 5.6, 1.3, 1.4, RUST, 4), (0.9, 5.2, 1.0, 1.1, PALE, -6), (4.0, 5.9, 0.9, 0.9, STEEL, 9)):  # patches
            b.box((x, s * 1.95, z), (w, 0.08, h), c, turn(y=a))
        for k in range(5):
            b.box((1.9 + k * 0.36, s * 1.94, 5.7), (0.14, 0.08, 1.3), DARK, turn(y=20))
        b.tube((-1.0, s * 1.95, 4.75), (4.8, s * 1.95, 4.6), 0.13, STEEL, 6)  # pipes
        b.tube((4.8, s * 1.95, 4.6), (5.3, s * 1.6, 3.9), 0.13, STEEL, 6)
        # chimneys, no two the same
        for k, x in enumerate((-0.6, 0.55, 1.7)):
            h = (10.3, 9.4, 8.7)[k] + (0 if s > 0 else -0.45)
            b.tube((x, s * 1.15, 6.5), (x, s * 1.15, h - 0.6), 0.27, DARK, 8)
            b.tube((x, s * 1.15, 7.1), (x, s * 1.15, 7.7), 0.36, RUST, 8)
            b.tube((x, s * 1.15, h - 0.65), (x - 0.55, s * 1.25, h + 0.25), 0.27, DARK, 8, 0.33)
        for x in (5.15,):
            b.box((x, s * 1.35, 7.0), (0.5, 0.75, 0.6), DARK)
        # tanks at the back
        b.tube((-7.0, s * 0.3, 5.5), (-7.0, s * 2.7, 5.5), 0.72, PALE if s > 0 else RUST, 10)
        b.tube((-7.0, s * 1.4, 5.5), (-7.0, s * 1.6, 5.5), 0.78, DARK, 10)
        # hooks that tear up the ground
        b.side([(-6.2, 2.6), (-7.6, 3.1), (-8.7, 2.2), (-9.1, 0.4), (-8.4, 1.5), (-7.5, 2.2), (-6.2, 1.8)], s * 1.9 - 0.22, s * 1.9 + 0.22, STEEL)
    b.side([(-6.2, 2.8), (-7.8, 3.3), (-9.0, 2.3), (-9.4, 0.3), (-8.6, 1.5), (-7.6, 2.3), (-6.2, 1.8)], -0.25, 0.25, STEEL)
    b.box((5.42, 1.35, 7.0), (0.05, 0.55, 0.42), LAMP)  # the other one is broken

    # the cab: made for a man, lost on top of it, and nobody inside
    cab = lambda v: Vector(((v.x + 0.6) * 1.3 - 3.7 - 0.18 * max(0, v.z - 1.7) * (v.x > -0.2), v.y * 1.15 + 0.7, (v.z - 1.08) * 1.3 + 6.2))
    for i in range(64, 87):
        if i not in (67, 70, 75, 78, 72, 80, 83):
            b.mesh(objects[i], DARK if i in WALLS else {"material": PAINT, "metal": DARK, "steel": STEEL, "black": DARK, "glass": (0.03, 0.045, 0.06)}[name(i)], cab)
    for s in (1, -1):
        b.box((-3.75, 0.7 + s * 0.93, 7.4), (1.8, 0.07, 1.25), STEEL)
        b.box((-3.3, 0.7 + s * 0.98, 7.2), (0.7, 0.05, 0.8), RUST, turn(y=8))
    b.box((-2.72, 0.7, 7.45), (0.1, 1.75, 1.3), STEEL, turn(y=-8))
    b.box((-2.64, 0.7, 7.55), (0.08, 1.3, 0.36), DARK, turn(y=-8))
    b.box((-2.59, 0.7, 7.55), (0.05, 1.0, 0.16), EYE, turn(y=-8))
    for x, y, h in ((-4.6, 0.0, 11.4), (-4.7, 1.4, 10.2)):
        b.tube((x, y, 8.2), (x - 0.3, y, h), 0.035, DARK, 4)

    # the blade: wider than a street, patched, with the teeth of an excavator
    blade = Part("Blade", (0.4, 0, 2.2))
    blade.lift, blade.old = 0, 1.9
    W = 8.2
    front = [(9.5, 0.25), (8.7, 1.1), (8.25, 2.3), (8.2, 3.5), (8.5, 4.7), (9.1, 5.7)]
    behind = [(8.7, 5.8), (8.05, 4.8), (7.75, 3.5), (7.8, 2.2), (8.3, 0.9), (9.1, 0.2)]
    cuts = 8
    for k in range(cuts):  # plates that no longer sit in line
        y0, d = -W + k * 2 * W / cuts, rnd.uniform(-0.1, 0.1)
        blade.side([(x + d, z + d) for x, z in front + behind], y0 + 0.02, y0 + 2 * W / cuts - 0.02, (PAINT, PAINT, RUST, PAINT, PALE, PAINT, PAINT, RUST)[k])
        # the upper edge is torn
        h = (0.7, 0.35, 0.95, 0.5, 0.2, 0.8, 0.45, 0.9)[k]
        blade.side([(9.0, 5.6), (9.1 + h * 0.5, 5.7 + h), (8.95 + h * 0.5, 5.75 + h), (8.7, 5.7)], y0 + 0.15, y0 + 2 * W / cuts - 0.25, RUST)
        blade.box((7.7, y0 + 1, 3.2), (0.35, 0.3, 4.6), RUST)
    blade.side([(9.8, 0.0), (8.75, 1.05), (8.6, 0.95), (9.3, 0.0)], -W, W, STEEL)
    for k in range(11):
        blade.side([(9.0, 0.75), (9.7, 0.75), (11.0, 0.05), (9.3, 0.0)], (k - 5) * 1.5 - 0.27, (k - 5) * 1.5 + 0.27, STEEL)
    for y, z, w, h, c, a in ((-5.6, 3.3, 1.9, 1.6, STEEL, 7), (-1.2, 2.9, 2.3, 1.3, RUST, -5), (3.4, 3.6, 1.6, 2.0, PALE, 9), (6.3, 2.8, 1.7, 1.5, DARK, -8)):
        blade.box((8.36, y, z), (0.16, w, h), c, turn(x=a, y=-3))
        for dy in (-1, 1):
            for dz in (-1, 1):
                blade.tube((8.4, y + dy * w * 0.4, z + dz * h * 0.4), (8.52, y + dy * w * 0.4, z + dz * h * 0.4), 0.08, STEEL, 5)
    for s in (1, -1):
        blade.side([(10.4, 0.0), (10.2, 2.0), (9.7, 5.2), (9.2, 6.9), (8.4, 6.9), (7.6, 5.2), (7.5, 1.2), (8.6, 0.0)], s * W, s * (W + 0.3), PAINT if s > 0 else RUST)
        blade.side([(-0.8, 1.7), (0.4, 1.2), (7.9, 0.9), (7.9, 2.1), (0.4, 2.7), (-0.8, 2.5)], s * 7.0, s * 7.65, RUST)
        blade.tube((0.0, s * 6.2, 2.1), (0.0, s * 7.8, 2.1), 0.5, STEEL, 10)
        blade.tube((3.6, s * 7.3, 2.3), (7.8, s * 5.6, 4.4), 0.24, PAINT, 6)
        for y, top in ((2.3, Vector((4.6, s * 2.3, 7.5))),):
            foot = Vector((7.8, s * 3.6, 3.6))
            blade.box(top, (1.0, 0.9, 1.0), PAINT, turn(y=40))
            blade.tube(top, top.lerp(foot, 0.6), 0.42, PAINT, 10)
            blade.tube(top.lerp(foot, 0.56), top.lerp(foot, 0.62), 0.48, DARK, 10)
            blade.tube(top.lerp(foot, 0.6), foot, 0.2, CHROME, 8)
        b.box((4.4, s * 2.2, 6.4), (0.9, 0.8, 1.8), DARK)

    guns = []
    for side, s in (("L", 1), ("R", -1)):
        g = Part(f"Turret_{side}", (-3.4, s * 4.3, 6.6))
        g.old = 1.2
        g.tube((-3.4, s * 4.3, 6.4), (-3.4, s * 4.3, 6.9), 0.95, DARK, 12)
        g.box((-3.5, s * 4.3, 7.4), (1.7, 1.5, 1.1), PAINT if s > 0 else RUST, top=(0.75, 0.8))
        g.box((-4.5, s * 4.3, 7.35), (0.9, 1.1, 0.9), RUST)
        gun(g, (-2.5, s * 4.3, 7.4), 2.7, 4.2)
        guns.append(g)
    t = Part("Turret_Top", (-3.9, -1.5, 6.2))
    t.old = 1.0
    t.tube((-3.9, -1.5, 6.1), (-3.9, -1.5, 6.6), 0.7, STEEL, 12)
    t.side([(-4.7, 6.6), (-3.3, 6.6), (-3.05, 7.0), (-3.5, 7.5), (-4.5, 7.5)], -2.0, -1.0, PAINT)
    t.box((-3.2, -1.5, 7.25), (0.08, 0.5, 0.12), EYE, turn(y=-45))
    for y in (-2.25, -0.75):
        gun(t, (-3.5, y, 7.05), 2.1, 2.3, 1)
    parts = [b, blade, *guns, t]
    for p in parts:
        p.scale = SMALLER
    return parts


# ---- pictures ----

def pictures(name, out, k):
    s = bpy.context.scene
    objects = [o for o in s.objects if o.type == "MESH"]
    pts = [o.matrix_world @ Vector(c) for o in objects for c in o.bound_box]
    lo, hi = Vector(map(min, *pts)), Vector(map(max, *pts))
    print("SIZE", name, [round(v, 2) for v in hi - lo], "triangles", sum(len(p.vertices) - 2 for o in objects for p in o.data.polygons), "nodes", [o.name for o in objects])
    # a man of 1.8 m beside it
    man = Part("Man")
    x, y = -hi.y * 0.2, hi.x + 0.45 / k
    for at, size in (((0, 0.1, 0.42), (0.15, 0.15, 0.84)), ((0, -0.1, 0.42), (0.15, 0.15, 0.84)), ((0, 0, 1.14), (0.22, 0.44, 0.62)), ((0, 0, 1.65), (0.2, 0.18, 0.26)), ((0, 0.28, 1.1), (0.12, 0.1, 0.65)), ((0, -0.28, 1.1), (0.12, 0.1, 0.65))):
        man.box(Vector(at) / k + Vector((x, y, 0)), Vector(size) / k, (0.12, 0.16, 0.24))
    man.build()
    bpy.ops.mesh.primitive_plane_add(size=400)
    g = bpy.data.materials.new("sand")
    g.use_nodes = True
    next(n for n in g.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (0.36, 0.2, 0.13, 1)
    bpy.context.object.data.materials.append(g)
    w = s.world = bpy.data.worlds.new("w")
    w.use_nodes = True
    next(n for n in w.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (0.42, 0.38, 0.5, 1)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.angle, sun.rotation_euler = 3.4, 0.15, (0.75, 0.15, 0.5)
    cam = s.camera = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    s.collection.objects.link(sun)
    s.collection.objects.link(cam)
    cam.data.lens = 60
    s.render.engine = "CYCLES"
    s.cycles.samples, s.cycles.use_denoising = 12, True
    s.render.resolution_x, s.render.resolution_y = 800, 600
    s.render.threads_mode, s.render.threads = "FIXED", 6
    middle, size = (lo + hi) / 2, (hi - lo).length
    views = {"front": (0.75, -1, 0.42), "side": (1, 0.0, 0.12), "back": (-0.8, 1, 0.55)}
    if name == "monster":
        views["low"] = (0.62, -1, -0.06)  # from the eyes of the player
    for view, d in views.items():
        d = Vector(d).normalized()
        cam.location = middle + d * size * 2.0
        if view == "low":
            cam.location.z = 1.7
            d = (cam.location - middle).normalized()
        cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
        s.render.filepath = os.path.join(out, f"{name}_{view}.png")
        bpy.ops.render.render(write_still=True)


def main():
    what, out, *src = sys.argv[sys.argv.index("--") + 1:]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts = monster(src[0]) if what == "monster" else tractor(src[0], what == "dozer_armed") if src else {"rover": rover, "crawler": crawler, "stalker": stalker}[what]()
    for o in [o for o in bpy.data.objects]:
        bpy.data.objects.remove(o)
    for p in parts:
        p.build()
    os.makedirs(out, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(out, f"{what}.glb"), export_format="GLB", export_texcoords=False, export_animations=False, export_vertex_color="MATERIAL")  # ACTIVE puts a white layer first, the only one the game shows
    pictures(what, out, 2.4 if what.startswith("dozer") else 1)  # k: how much larger the game draws it


main()
