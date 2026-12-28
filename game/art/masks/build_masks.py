"""The five oxygen masks, made from mask_base.blend: three the police buy new, two the gangs keep alive.

Run from the game/ folder (all of them, or only the ones named after --):
    blender -b --factory-startup --python-exit-code 1 --python art/masks/build_masks.py -- patrol mohawk
        writes art/masks/out/mask_<name>.glb and mask_<name>_low.glb, the one for the game

Steps: take the parts of the base a mask uses, model what is new on it, join, drop the faces nobody can see, one UV
layout, bake the procedural materials to colour, normal and roughness/metal. Each mask ends with two materials:
"mask" and "mask_neon_lens" (load-skinned.ts lets a material with "neon" in its name keep its own colour and glow).

The low one is modelled again from simpler shapes, and what they lack (grilles, ribs, bevels, bolts) is baked onto it
from the full one, mostly as a normal map.

The base is by DenisKorablyov, CC-BY-4.0, see clean_mask.py.
Units: metres. Blender axes: -Y is the front of the face, +Z up, +X his left. Origin: the middle of the head.
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.join(os.environ.get("MASK_ROOT") or os.getcwd(), "art/masks"))
from clean_mask import HEAD_INSET, HERE, RAYS, SHARP, directions, drop_hidden, tris  # noqa: E402

OUT = os.path.join(HERE, "out")
SIZE = 1024  # pixels of the baked textures
LOW_SIZE = 512  # the same for the low masks
FINE = 2.2  # how much bigger the grilles are on the texture of a low mask
# triangles of the base parts on the low masks. The valve is only baked: the cover is closed there
LOW_TRIS = {"hood": 480, "face": 420, "eye": 120, "cheek": 130, "filter": 60, "snout": 80, "snout_trim": 60,
            "snout_cover": 90, "lens": 18}

# ---------------------------------------------------------------- finishes: edit these
# wear: bare edges and scratches, 0 to 1, from 0.7 also rust in patches. dirt: grime in the corners, 0 to 1. under: the colour below the paint
STEEL = dict(color=(0.42, 0.43, 0.45), metal=1, rough=0.32, wear=0.05, dirt=0.2, under=(0.7, 0.7, 0.7))
FINISHES = {
    "patrol": {
        "rubber": dict(color=(0.018, 0.019, 0.022), metal=0, rough=0.38, wear=0.0, dirt=0.1, under=(0.07, 0.07, 0.07)),
        "plastic": dict(color=(0.035, 0.037, 0.042), metal=0, rough=0.5, wear=0.05, dirt=0.1, under=(0.2, 0.2, 0.2)),
        "accent": dict(color=(0.02, 0.09, 0.32), metal=0.2, rough=0.35, wear=0.05, dirt=0.1, under=(0.5, 0.5, 0.5)),
        "trim": STEEL,
        "neon": ((0.03, 0.28, 1.0), 1.3),
    },
    "panorama": {
        "rubber": dict(color=(0.02, 0.02, 0.024), metal=0, rough=0.45, wear=0.0, dirt=0.1, under=(0.07, 0.07, 0.07)),
        "shell": dict(color=(0.62, 0.64, 0.66), metal=0, rough=0.28, wear=0.05, dirt=0.15, under=(0.12, 0.12, 0.12)),
        "plastic": dict(color=(0.05, 0.05, 0.055), metal=0, rough=0.45, wear=0.0, dirt=0.1, under=(0.2, 0.2, 0.2)),
        "accent": dict(color=(0.02, 0.09, 0.32), metal=0.2, rough=0.35, wear=0.05, dirt=0.1, under=(0.5, 0.5, 0.5)),
        "trim": STEEL,
        "neon": ((0.01, 0.30, 0.55), 0.7),
    },
    "assault": {
        "rubber": dict(color=(0.02, 0.02, 0.022), metal=0, rough=0.55, wear=0.0, dirt=0.15, under=(0.07, 0.07, 0.07)),
        "shell": dict(color=(0.035, 0.05, 0.085), metal=0.6, rough=0.36, wear=0.25, dirt=0.2, under=(0.5, 0.52, 0.55)),
        "plastic": dict(color=(0.04, 0.04, 0.045), metal=0.3, rough=0.45, wear=0.05, dirt=0.2, under=(0.3, 0.3, 0.3)),
        "trim": STEEL,
        "neon": ((0.12, 0.16, 1.0), 1.5),
    },
    "patched": {
        "rubber": dict(color=(0.19, 0.155, 0.095), metal=0, rough=0.78, wear=0.5, dirt=0.85, under=(0.36, 0.31, 0.22)),
        "plastic": dict(color=(0.07, 0.075, 0.06), metal=0, rough=0.75, wear=0.7, dirt=0.8, under=(0.3, 0.29, 0.25)),
        "patch": dict(color=(0.13, 0.03, 0.025), metal=0, rough=0.9, wear=0.4, dirt=0.6, under=(0.3, 0.2, 0.15)),
        "tape": dict(color=(0.36, 0.36, 0.34), metal=0.1, rough=0.55, wear=0.3, dirt=0.7, under=(0.6, 0.58, 0.5)),
        "strap": dict(color=(0.09, 0.05, 0.028), metal=0, rough=0.85, wear=0.5, dirt=0.5, under=(0.25, 0.16, 0.09)),
        "tin": dict(color=(0.42, 0.40, 0.36), metal=0.9, rough=0.5, wear=0.8, dirt=0.7, under=(0.24, 0.085, 0.03)),
        "trim": dict(color=(0.3, 0.27, 0.23), metal=0.9, rough=0.6, wear=0.8, dirt=0.7, under=(0.24, 0.085, 0.03)),
        "neon": ((1.0, 0.24, 0.01), 0.7),
    },
    "mohawk": {
        "rubber": dict(color=(0.03, 0.03, 0.032), metal=0, rough=0.7, wear=0.6, dirt=0.55, under=(0.16, 0.15, 0.14),
                       paint=(0.55, 0.02, 0.03)),
        "plastic": dict(color=(0.04, 0.04, 0.042), metal=0, rough=0.7, wear=0.7, dirt=0.5, under=(0.25, 0.24, 0.23),
                        paint=(0.6, 0.55, 0.45)),
        "strap": dict(color=(0.05, 0.03, 0.022), metal=0, rough=0.8, wear=0.5, dirt=0.5, under=(0.2, 0.13, 0.08)),
        "tape": dict(color=(0.5, 0.03, 0.04), metal=0, rough=0.6, wear=0.4, dirt=0.5, under=(0.6, 0.4, 0.35)),
        "trim": dict(color=(0.36, 0.35, 0.34), metal=1, rough=0.42, wear=0.7, dirt=0.5, under=(0.24, 0.1, 0.04)),
        "neon": ((1.0, 0.015, 0.03), 1.3),
    },
}


# ---------------------------------------------------------------- modelling
class Mask:
    """The parts of one mask, and the head they are laid on."""

    def __init__(self, low=False):
        self.low = low
        self.base = {o.name: o for o in bpy.context.scene.objects if o.type == "MESH"}
        bm = bmesh.new()
        bm.from_mesh(self.base["hood"].data)
        self.skin = BVHTree.FromBMesh(bm)
        self.parts = []

    def take(self, name, finish, move=None):
        obj = self.base[name].copy()
        obj.data = obj.data.copy()
        obj.parent = None
        if move:
            obj.data.transform(move)
        if self.low:
            if name == "valve":
                return None
            kind = name.removesuffix("_left").removesuffix("_right")
            self.simplify(obj, LOW_TRIS[kind], kind in ("snout_cover", "filter"))
            if kind in ("snout_cover", "filter"):  # their grilles are thin: more texture for them
                obj.data.attributes.new("fine", "INT", "FACE").data.foreach_set("value", [1] * len(obj.data.polygons))
        elif name == "valve":  # tiny: half the triangles do
            bpy.context.scene.collection.objects.link(obj)
            bpy.context.view_layer.objects.active = obj
            obj.modifiers.new("d", "DECIMATE").ratio = 0.5
            bpy.ops.object.modifier_apply(modifier="d")
            obj.data.set_sharp_from_angle(angle=SHARP)
            bpy.context.scene.collection.objects.unlink(obj)
        return self.finish(obj, finish)

    def simplify(self, obj, target, closed):
        """Fewer triangles; closed also shuts slits and hollows."""
        if closed:
            bm = bmesh.new()
            bm.from_mesh(obj.data)
            hull = bmesh.ops.convex_hull(bm, input=bm.verts)
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f not in set(hull["geom"])], context="FACES")
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
            bm.to_mesh(obj.data)
            bm.free()
        bpy.context.scene.collection.objects.link(obj)
        bpy.context.view_layer.objects.active = obj
        if obj.name.startswith("face"):  # its wings lie just under the hood: keep them from poking through
            for v in obj.data.vertices:
                near, normal, _, distance = self.skin.find_nearest(v.co)
                if distance < 0.004 and normal.dot(near) > 0 and v.co.y > -0.06:
                    v.co = near - normal * 0.004
        if tris(obj.data) > target:
            obj.modifiers.new("d", "DECIMATE").ratio = target / tris(obj.data)
            bpy.ops.object.modifier_apply(modifier="d")
        if "custom_normal" in obj.data.attributes:
            obj.data.attributes.remove(obj.data.attributes["custom_normal"])
        obj.data.shade_smooth()
        obj.data.set_sharp_from_angle(angle=math.radians(65))
        bpy.context.scene.collection.objects.unlink(obj)

    def add(self, verts, faces, finish, smooth=40):
        mesh = bpy.data.meshes.new(finish)
        mesh.from_pydata([tuple(v) for v in verts], [], faces)
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
        mesh.shade_smooth()
        mesh.set_sharp_from_angle(angle=math.radians(smooth))
        return self.finish(bpy.data.objects.new(finish, mesh), finish)

    def finish(self, obj, finish):
        obj.data.materials.clear()
        obj.data.materials.append(bpy.data.materials.get(finish) or bpy.data.materials.new(finish))
        bpy.context.scene.collection.objects.link(obj)
        self.parts.append(obj)
        return obj

    def on_head(self, a, b=0.0, off=0.0):
        """A point over the head, in degrees. a: 0 front, 90 top, 180 back. b: 0 the middle, 90 his left ear."""
        a, b = math.radians(a), math.radians(b)
        d = Vector((math.sin(b), -math.cos(b) * math.cos(a), math.cos(b) * math.sin(a)))
        hit = self.skin.ray_cast(d * 0.5, -d)[0]
        return (hit or d * 0.1) + d * off, d

    def plate(self, a, b, finish, off=0.003, thick=0.004, cells=(8, 8), corner=0.12, bevel=0.002):
        """A curved plate over the head: a and b are (from, to)."""
        if self.low:
            cells = [max(3, c // 2) for c in cells]
        na, nb = cells
        verts, faces = [], []
        levels = 2 if self.low else 3
        for level in ((0, 2) if self.low else (0, 1, 2)):
            up = (off, off + thick - bevel, off + thick)[level]
            inset = (0, 0, bevel / 0.1)[level]
            for i in range(na + 1):
                for j in range(nb + 1):
                    u, v = 2 * i / na - 1, 2 * j / nb - 1
                    u, v = u * (1 - corner * v ** 4), v * (1 - corner * u ** 4)
                    da, db = math.radians(a[1] - a[0]) / 2, math.radians(b[1] - b[0]) / 2
                    u, v = u * (1 - inset / abs(da)), v * (1 - inset / abs(db))
                    verts.append(self.on_head((a[0] + a[1]) / 2 + math.degrees(da * u),
                                              (b[0] + b[1]) / 2 + math.degrees(db * v), up)[0])
        w, n = nb + 1, (na + 1) * (nb + 1)
        rim = [j for j in range(nb)] + [i * w + nb for i in range(na)] + \
              [na * w + j for j in range(nb, 0, -1)] + [i * w for i in range(na, 0, -1)]
        for i in range(na):
            for j in range(nb):
                k = (levels - 1) * n + i * w + j
                faces.append((k, k + 1, k + w + 1, k + w))
        for level in range(levels - 1):
            for k, l in zip(rim, rim[1:] + rim[:1]):
                faces.append((level * n + k, level * n + l, (level + 1) * n + l, (level + 1) * n + k))
        used = sorted({v for f in faces for v in f})
        new = {v: i for i, v in enumerate(used)}
        return self.add([verts[v] for v in used], [tuple(new[v] for v in f) for f in faces], finish, 50)

    def band(self, points, ups, width, finish, thick=0.003):
        """A flat strap along the points; ups point away from what it lies on."""
        verts, faces = [], []
        for i, (p, up) in enumerate(zip(points, ups)):
            along = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
            side = along.cross(up).normalized() * width / 2
            up = side.cross(along).normalized() * thick
            verts += [p - side, p - side * 0.9 + up, p + side * 0.9 + up, p + side]
        for i in range(len(points) - 1):
            for k in range(4):
                l = (k + 1) % 4
                faces.append((i * 4 + k, i * 4 + l, i * 4 + 4 + l, i * 4 + 4 + k))
        end = len(verts) - 4
        faces += [(0, 1, 2, 3), (end, end + 1, end + 2, end + 3)]
        return self.add(verts, faces, finish, 50)

    def strap(self, path, width, finish, off=0.001, thick=0.003):
        got = [self.on_head(a, b, off) for a, b in path]
        return self.band([p for p, _ in got], [d for _, d in got], width, finish, thick)

    def turned(self, centre, axis, profile, finish, sides=16, smooth=40):
        """A turned part: profile is (radius, height along the axis), radius 0 closes it."""
        if self.low:
            sides = max(6, round(sides * 0.6))
        axis = Vector(axis).normalized()
        x = axis.orthogonal().normalized()
        y = axis.cross(x)
        verts, faces, rings = [], [], []
        for r, h in profile:
            if r == 0:
                rings.append([len(verts)] * sides)
                verts.append(Vector(centre) + axis * h)
                continue
            rings.append(list(range(len(verts), len(verts) + sides)))
            for k in range(sides):
                t = 2 * math.pi * k / sides
                verts.append(Vector(centre) + axis * h + (x * math.cos(t) + y * math.sin(t)) * r)
        for low, high in zip(rings, rings[1:]):
            for k in range(sides):
                l = (k + 1) % sides
                face = []
                for v in (low[k], low[l], high[l], high[k]):
                    if v not in face:
                        face.append(v)
                if len(face) > 2:
                    faces.append(tuple(face))
        return self.add(verts, faces, finish, smooth)

    def hose(self, knots, radius, finish, rings=26, sides=8):
        """A ribbed hose through the knots."""
        if self.low:
            rings, sides = rings // 2, 6
        k = [Vector(p) for p in knots]
        k = [2 * k[0] - k[1]] + k + [2 * k[-1] - k[-2]]
        points = []
        for i in range(rings + 1):
            t = i / rings * (len(k) - 3)
            s = min(int(t), len(k) - 4)
            t -= s
            p0, p1, p2, p3 = k[s:s + 4]
            points.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                                 + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
        verts, faces, x = [], [], None
        for i, p in enumerate(points):
            along = (points[min(i + 1, rings)] - points[max(i - 1, 0)]).normalized()
            x = (x - along * x.dot(along)).normalized() if x else along.orthogonal().normalized()
            y = along.cross(x)
            r = radius * (0.95 if self.low else 1 if i % 2 else 0.84)
            verts += [p + (x * math.cos(2 * math.pi * s / sides) + y * math.sin(2 * math.pi * s / sides)) * r
                      for s in range(sides)]
        for i in range(rings):
            for s in range(sides):
                l = (s + 1) % sides
                faces.append((i * sides + s, i * sides + l, (i + 1) * sides + l, (i + 1) * sides + s))
        return self.add(verts, faces, finish, 60)

    def port(self, side):
        """Middle of the round part on a cheek and the direction it faces. side: left or right."""
        co = np.array([v.co[:] for v in self.base["filter_" + side].data.vertices])
        middle = (co.min(0) + co.max(0)) / 2
        axis = Vector(np.linalg.eigh(np.cov((co - co.mean(0)).T))[1][:, 0])
        if axis.x * middle[0] < 0:
            axis.negate()
        return Vector(middle), axis

    def lens(self, side):
        co = np.array([v.co[:] for v in self.base["lens_" + side].data.vertices])
        return Vector((co.min(0) + co.max(0)) / 2)

    def lens_ring(self, side, finish, r=0.0225, out=0.004):
        profile = [(r, -0.002), (r, out), (r + 0.0035, out + 0.001), (r + 0.0055, out - 0.002), (r + 0.0055, -0.004)]
        self.turned(self.lens(side), (0, -1, 0), profile, finish, 20)

    def bolt(self, at, axis, finish, r=0.003):
        if self.low:
            return
        self.turned(at, axis, [(r, -0.002), (r, 0.0012), (r * 0.6, 0.002), (0, 0.002)], finish, 6)


BODY = ("face", "snout")
SNOUT = ("snout_cover", "valve")


def common(m, sides=("left", "right"), filters=True):
    for name in BODY:
        m.take(name, "rubber")
    for name in SNOUT:
        m.take(name, "plastic")
    m.take("snout_trim", "trim")
    for side in sides:
        m.take("cheek_" + side, "rubber")
        if filters:
            m.take("filter_" + side, "plastic")


def eyes(m):
    for side in ("left", "right"):
        m.take("eye_" + side, "rubber")
        m.take("lens_" + side, "neon")


def patrol(m):
    """The standard model: whole hood, two filters, steel rims, a blue stripe over the head."""
    common(m)
    eyes(m)
    m.take("hood", "rubber")
    m.strap([(a, 0) for a in range(38, 186, 8)], 0.022, "plastic", 0, 0.0035)
    m.strap([(a, 0) for a in range(42, 182, 7)], 0.008, "accent", 0.002, 0.0035)
    for side, s in (("left", 1), ("right", -1)):
        m.lens_ring(side, "trim")
        at, axis = m.port(side)
        m.turned(at, axis, [(0.0225, 0), (0.0225, 0.013), (0.0265, 0.014), (0.029, 0.011), (0.029, 0)], "accent", 20)
        ear, out = m.on_head(100, s * 72)
        m.turned(ear, out, [(0.026, -0.006), (0.026, 0.004), (0.022, 0.008), (0.012, 0.008), (0.010, 0.006),
                            (0, 0.006)], "plastic", 18)


def panorama(m):
    """The expensive model: one wide visor, a white shell, two long cartridges."""
    common(m, filters=False)
    m.take("hood", "rubber")
    m.plate((-14, 27), (-56, 56), "plastic", 0.004, 0.010, (6, 16), 0.16, 0.003)
    m.plate((-9, 22), (-50, 50), "neon", 0.012, 0.0045, (5, 16), 0.16, 0.002)
    m.plate((30, 178), (-34, 34), "shell", 0.002, 0.007, (18, 8), 0.1, 0.003)
    m.strap([(a, 0) for a in range(36, 174, 7)], 0.007, "accent", 0.0075, 0.003)
    for s, side in ((1, "left"), (-1, "right")):
        m.plate((40, 165), tuple(sorted((s * 38, s * 66))), "shell", 0.002, 0.006, (14, 5), 0.12, 0.003)
        at, axis = m.port(side)
        m.turned(at, axis, [(0.027, -0.012), (0.027, 0.012), (0.024, 0.014), (0.024, 0.017), (0.027, 0.019),
                            (0.027, 0.036), (0.023, 0.040), (0.017, 0.040), (0.015, 0.037), (0, 0.037)], "shell", 20)
        m.turned(at, axis, [(0.0275, 0.022), (0.0282, 0.023), (0.0282, 0.027), (0.0275, 0.028)], "accent", 20)


def assault(m):
    """The armoured model: plates on the skull, a brow guard, hoses to a pack on the nape."""
    common(m, filters=False)
    eyes(m)
    m.take("hood", "rubber")
    m.plate((36, 84), (-26, 26), "shell", 0.003, 0.008, (8, 8), 0.14, 0.003)
    m.plate((88, 134), (-26, 26), "shell", 0.003, 0.008, (8, 8), 0.1, 0.003)
    m.plate((20, 33), (-42, 42), "shell", 0.012, 0.012, (4, 14), 0.1, 0.004)
    m.plate((138, 176), (-24, 24), "plastic", 0.002, 0.024, (6, 8), 0.12, 0.004)
    for s, side in ((1, "left"), (-1, "right")):
        m.plate((42, 128), tuple(sorted((s * 30, s * 60))), "shell", 0.003, 0.008, (11, 6), 0.12, 0.003)
        m.lens_ring(side, "trim", out=0.006)
        at, axis = m.port(side)
        m.turned(at, axis, [(0.024, -0.004), (0.024, 0.006), (0.020, 0.009), (0.0155, 0.009), (0.0155, 0.013),
                            (0, 0.013)], "trim", 16)
        out = at + axis * 0.009
        ear, d = m.on_head(150, s * 66, 0.022)
        back, up = m.on_head(158, s * 22, 0.016)
        m.hose([out, out + axis * 0.015 + Vector((0, 0.010, 0)), out + axis * 0.015 + Vector((0, 0.045, 0.014)), ear, back], 0.0115, "plastic", 32)
        for a in (48, 122):
            at, d = m.on_head(a, s * 45, 0.011)
            m.bolt(at, d, "trim")


def head_straps(m, finish, width=0.016):
    """What holds an open mask: one strap round the back of the head, two over it, buckles."""
    m.strap([(180 - 0.01, b) for b in range(-126, 127, 9)], width, finish)
    for s in (1, -1):
        m.strap([(a, s * 40) for a in range(12, 181, 8)], width * 0.8, finish, 0.0012)
        at, d = m.on_head(100, s * 40, 0.003)
        m.turned(at, d, [(0.0095, -0.002), (0.0095, 0.002), (0.0065, 0.002), (0.0065, -0.002)], "trim", 8, 30)


def patched(m):
    """Handmade: a dead mask kept alive with tape, a food can for a filter and a steel plate for the lost lens."""
    common(m, filters=False)
    m.take("filter_left", "plastic")
    m.take("eye_left", "rubber")
    m.take("eye_right", "rubber")
    m.take("lens_left", "neon")
    m.lens_ring("left", "trim", out=0.002)
    head_straps(m, "strap")
    # the lost lens: a disc with three drilled holes and four bolts
    at, front = m.lens("right"), Vector((0, -1, 0))
    m.turned(at, front, [(0.0275, -0.002), (0.0275, 0.0055), (0.0265, 0.0065), (0, 0.0065)], "tin", 12, 30)
    for x, z in ((0, 0.006), (-0.008, -0.005), (0.008, -0.005)):
        m.turned(at + Vector((x, 0, z)), front, [(0.0032, 0.0055), (0.0032, 0.0070), (0, 0.0070)], "neon", 8)
    for k in range(4):
        t = math.radians(45 + 90 * k)
        m.bolt(at + Vector((math.cos(t) * 0.022, -0.0065, math.sin(t) * 0.022)), front, "trim", 0.0028)
    # the can
    at, axis = m.port("right")
    axis = (axis + Vector((0, -0.25, -0.2))).normalized()
    rib = [(0.0295 + (0.0012 if k % 2 else 0), 0.004 + 0.005 * k) for k in range(10)]
    m.turned(at, axis, [(0.0295, -0.016)] + rib + [(0.031, 0.053), (0.031, 0.056), (0.028, 0.056), (0.028, 0.051),
                                                  (0, 0.051)], "tin", 18, 50)
    for k in range(7):  # nail holes in the lid
        t = 2 * math.pi * k / 6
        x = axis.orthogonal().normalized()
        p = at + (x * math.cos(t) + axis.cross(x) * math.sin(t)) * (0.015 if k < 6 else 0)
        m.turned(p, axis, [(0.003, 0.050), (0.003, 0.0516), (0, 0.0516)], "plastic", 6)
    tape(m, at + axis * 0.002, axis, 0.0315, 0.014, "tape")
    tape(m, m.port("left")[0] + m.port("left")[1] * 0.004, m.port("left")[1], 0.027, 0.012, "tape")
    # tape round the snout and a patch on the cheek
    snout_tape(m, "tape", -0.060, 0.014, 0.10)
    snout_tape(m, "tape", -0.098, 0.011, -0.16)
    cheek_patch(m)


def tape(m, at, axis, r, width, finish):
    """Tape wound round a turned part, its end sticking out a little."""
    m.turned(at, axis, [(r - 0.003, -width / 2), (r, -width / 2), (r + 0.0006, 0), (r, width / 2),
                        (r - 0.003, width / 2)], finish, 14, 50)


def whole_tree(m):
    bm = bmesh.new()
    for obj in m.parts:
        bm.from_mesh(obj.data)
    tree = BVHTree.FromBMesh(bm)
    bm.free()
    return tree


def snout_tape(m, finish, z, width, tilt):
    """A strip across the snout, from cheek to cheek, laid on what is there."""
    tree, points, ups = whole_tree(m), [], []
    for k in range(-7, 8):
        x = k * 0.0052
        hit, normal, *_ = tree.ray_cast(Vector((x, -0.4, z + x * tilt)), Vector((0, 1, 0)))
        if hit:
            points.append(hit)
            ups.append((normal + Vector((0, -1.5, 0))).normalized())
    for i in range(1, len(points) - 1):  # it spans dips instead of following them
        points[i].y = min(points[i].y, (points[i - 1].y + points[i + 1].y) / 2)
    m.band([p + u * 0.0006 for p, u in zip(points, ups)], ups, width, finish, 0.0012)


def cheek_patch(m):
    """A sewn piece of cloth on the left cheek cushion."""
    tree = whole_tree(m)
    at, axis = m.port("left")
    side = Vector((0, 0, 1)).cross(axis).normalized()
    up = axis.cross(side)
    middle = at + up * 0.036 + side * 0.004
    verts, n = [], 5
    for i in range(n):
        for j in range(n):
            p = middle + side * (i / (n - 1) - 0.5) * 0.034 + up * (j / (n - 1) - 0.5) * 0.024
            hit = tree.ray_cast(p + axis * 0.1, -axis)[0]
            verts.append((hit or p) + axis * 0.0014)
    m.add(verts, [(i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j)
                  for i in range(n - 1) for j in range(n - 1)], "patch", 60)
    for i in range(n - 1):
        for j in (0, n - 1):
            p = (verts[i * n + j] + verts[(i + 1) * n + j]) / 2
            m.band([p - up * 0.003, p + up * 0.003], [axis, axis], 0.0016, "strap", 0.0014)


def mohawk(m):
    """Taken from a dead policeman and made their own: hood cut away, paint, a crest of steel spikes."""
    common(m, filters=False)
    eyes(m)
    for side in ("left", "right"):
        m.lens_ring(side, "trim")
    m.take("filter_left", "plastic")
    head_straps(m, "strap", 0.018)
    m.strap([(a, 0) for a in range(12, 181, 6)], 0.030, "strap", 0.001, 0.0045)
    count = 10
    for k in range(count):
        a = 32 + k * 15
        at, d = m.on_head(a, 0, 0.004)
        tall = 0.034 + 0.040 * math.sin(math.pi * (k + 1.5) / (count + 2))
        lean = Vector((0, math.sin(math.radians(a)), math.cos(math.radians(a)))) * 0.22
        m.turned(at, d + lean, [(0.0115, -0.003), (0.0115, 0.002), (0.0085, 0.004), (0.0060, tall * 0.5), (0, tall)],
                 "trim", 8, 50)
    for s in (1, -1):
        for k in range(8):
            at, d = m.on_head(40 + k * 15, s * 7.2, 0.0045)
            m.bolt(at, d, "trim", 0.0026)
    # the right filter is gone: a hose runs from there under the ear to a small bottle at the back
    at, axis = m.port("right")
    m.turned(at, axis, [(0.023, -0.004), (0.023, 0.010), (0.018, 0.014), (0.014, 0.014), (0.014, 0.020), (0, 0.020)],
             "trim", 14)
    out = at + axis * 0.017
    bottle = Vector((-0.088, 0.075, -0.045))
    m.hose([out, out + axis * 0.018 + Vector((0, 0.010, -0.002)), out + axis * 0.016 + Vector((0, 0.040, -0.014)), Vector((-0.112, 0.022, -0.082)),
            bottle + Vector((0, 0, -0.036))], 0.0105, "plastic", 30)
    m.turned(bottle, (0, 0.12, 1), [(0, -0.036), (0.012, -0.036), (0.019, -0.028), (0.019, 0.030), (0.013, 0.042),
                                    (0.007, 0.045), (0.007, 0.052), (0, 0.052)], "trim", 14)
    m.turned(bottle, (0, 0.12, 1), [(0.0185, -0.010), (0.0202, -0.010), (0.0202, 0.004), (0.0185, 0.004)], "tape", 14)
    tape(m, m.port("left")[0] + m.port("left")[1] * 0.004, m.port("left")[1], 0.027, 0.012, "tape")
    snout_tape(m, "tape", -0.052, 0.012, -0.12)


MASKS = {f.__name__: f for f in (patrol, panorama, assault, patched, mohawk)}


# ---------------------------------------------------------------- joining
def join(m):
    head = bmesh.new()
    head.from_mesh(m.base["hood"].data)
    for v in head.verts:
        v.co -= v.normal * HEAD_INSET
    head_tree = BVHTree.FromBMesh(head)
    for obj in m.parts:  # deleting faces spoils split normals, so they travel as plain numbers
        mesh = obj.data
        normals = np.empty(len(mesh.loops) * 3, np.float32)
        mesh.corner_normals.foreach_get("vector", normals)
        mesh.attributes.new("kept", "FLOAT_VECTOR", "CORNER").data.foreach_set("vector", normals)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in m.parts:
        obj.select_set(True)
    obj = bpy.context.view_layer.objects.active = m.parts[0]
    bpy.ops.object.join()
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.normal_update()
    before = len(bm.faces)
    drop_hidden(bm, [BVHTree.FromBMesh(bm), head_tree], list(directions(RAYS)))
    for layer in list(bm.loops.layers.uv):
        bm.loops.layers.uv.remove(layer)
    bm.to_mesh(mesh)
    normals = np.empty(len(mesh.loops) * 3, np.float32)
    mesh.attributes["kept"].data.foreach_get("vector", normals)
    mesh.attributes.remove(mesh.attributes["kept"])
    mesh.normals_split_custom_set(normals.reshape(-1, 3))
    print(f"MASK {before} -> {tris(mesh)} triangles")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004)
    bpy.ops.object.mode_set(mode="OBJECT")
    if "fine" in mesh.attributes:
        uv = mesh.uv_layers[0].data
        for p in mesh.polygons:
            if mesh.attributes["fine"].data[p.index].value:
                for i in p.loop_indices:
                    uv[i].uv = uv[i].uv * FINE
        mesh.attributes.remove(mesh.attributes["fine"])
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.select_all(action="SELECT")
        bpy.ops.uv.pack_islands(rotate=False, scale=True, margin=0.004)
        bpy.ops.object.mode_set(mode="OBJECT")
    return obj


# ---------------------------------------------------------------- materials and baking
class Nodes:
    def __init__(self, tree):
        self.tree = tree

    def new(self, kind, inputs=None, out=0, **settings):
        node = self.tree.nodes.new(kind)
        for key, value in settings.items():
            setattr(node, key, value)
        for key, value in (inputs or {}).items():
            if isinstance(value, bpy.types.NodeSocket):
                self.tree.links.new(value, node.inputs[key])
            else:
                node.inputs[key].default_value = value
        return node.outputs[out]

    def math(self, op, a, b=0.0):
        return self.new("ShaderNodeMath", {0: a, 1: b}, operation=op, use_clamp=op in ("ADD", "MULTIPLY"))

    def step(self, value, low, high):
        return self.new("ShaderNodeMapRange", {"Value": value, "From Min": low, "From Max": high})

    def noise(self, at, scale, detail=4.0):
        return self.new("ShaderNodeTexNoise", {"Vector": at, "Scale": scale, "Detail": detail})

    def mix(self, factor, a, b):
        colour = self.new("ShaderNodeMix", data_type="RGBA").node
        for socket, value in zip([s for s in colour.inputs if s.type == "RGBA"], (a, b)):
            if isinstance(value, bpy.types.NodeSocket):
                self.tree.links.new(value, socket)
            else:
                socket.default_value = (*value, 1)
        self.tree.links.new(factor, colour.inputs[0])
        return next(s for s in colour.outputs if s.type == "RGBA")


def finish_nodes(material, spec, image):
    """Procedural finish. Returns the sockets to bake and the image node they are baked to."""
    if material.node_tree is None:
        material.use_nodes = True
    tree = material.node_tree
    tree.nodes.clear()
    n = Nodes(tree)
    at = n.new("ShaderNodeTexCoord", out=3)  # object space, metres
    wear, dirt = spec["wear"], spec["dirt"]
    broad, fine = n.noise(at, 45), n.noise(at, 260, 6)
    stretched = n.new("ShaderNodeMapping", {"Vector": at, "Scale": (1, 1, 7), "Rotation": (0.5, 0.9, 0.3)})
    scratch = n.step(n.noise(stretched, 120, 2), 0.74 - 0.06 * wear, 0.77 - 0.05 * wear)
    round_normal = n.new("ShaderNodeBevel", {"Radius": 0.0014}, samples=4)
    flat_normal = n.new("ShaderNodeNewGeometry", out=1)
    edge = n.new("ShaderNodeVectorMath", {0: round_normal, 1: flat_normal}, out=1, operation="DOT_PRODUCT")
    edge = n.step(edge, 0.985, 0.93)
    edge = n.math("MULTIPLY", edge, n.step(fine, 0.62 - 0.3 * wear, 0.72 - 0.2 * wear))
    bare = n.math("MULTIPLY", n.math("ADD", edge, n.math("MULTIPLY", scratch, wear)), min(1, 0.35 + wear))
    if wear >= 0.7:  # old: rust or lost paint in patches
        patches = n.math("MULTIPLY", n.step(n.noise(at, 75, 6), 0.54, 0.60), n.step(fine, 0.3, 0.5))
        bare = n.math("ADD", bare, n.math("MULTIPLY", patches, 0.85))
    hollow = n.new("ShaderNodeAmbientOcclusion", {"Distance": 0.012}, out=1, samples=4)
    grime = n.math("ADD", n.math("SUBTRACT", 1.0, hollow), n.math("MULTIPLY", n.step(broad, 0.48, 0.75), dirt))
    grime = n.math("MULTIPLY", n.math("MULTIPLY", grime, n.step(fine, 0.25, 0.6)), dirt)

    colour = spec["color"]
    shade = n.mix(n.step(broad, 0.3, 0.7), tuple(c * (1 - 0.25 * dirt) for c in colour),
                  tuple(min(1, c * (1 + 0.2 * dirt)) for c in colour))
    if "paint" in spec:  # a sprayed stripe down one side of the face, thin and broken
        x = n.new("ShaderNodeSeparateXYZ", {0: at})
        x = n.math("ABSOLUTE", n.math("SUBTRACT", x, -0.030))
        blur = n.new("ShaderNodeMath", {0: fine, 1: 0.012}, operation="MULTIPLY")
        spray = n.step(n.new("ShaderNodeMath", {0: x, 1: blur}, operation="ADD"), 0.023, 0.017)
        shade = n.mix(n.math("MULTIPLY", spray, n.step(fine, 0.32, 0.45)), shade, spec["paint"])
    shade = n.mix(bare, shade, spec["under"])
    shade = n.mix(grime, shade, (0.045, 0.036, 0.026))
    base = n.math("ADD", n.new("ShaderNodeMath", {0: fine, 1: 0.18}, operation="MULTIPLY"), spec["rough"] - 0.09)
    rough = n.math("ADD", base, n.math("MULTIPLY", grime, 0.35))
    metal = n.math("MULTIPLY", n.math("SUBTRACT", 1.0, grime), spec["metal"])
    orm = n.new("ShaderNodeCombineColor", {0: hollow, 1: rough, 2: metal})
    height = n.math("ADD", n.math("MULTIPLY", fine, 0.5 * (0.3 + dirt)), n.math("MULTIPLY", bare, -0.4))
    bump = n.new("ShaderNodeBump", {"Height": height, "Strength": 0.35, "Distance": 0.0008})
    sockets = {"colour": n.new("ShaderNodeEmission", {"Color": shade}), "orm": n.new("ShaderNodeEmission", {"Color": orm}),
               "normal": n.new("ShaderNodeBsdfDiffuse", {"Normal": bump})}
    output = tree.nodes.new("ShaderNodeOutputMaterial")
    target = tree.nodes.new("ShaderNodeTexImage")
    tree.nodes.active = target
    return tree, sockets, output, target


def bake(obj, name):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 6
    scene.render.bake.margin = 6
    finishes = FINISHES[name]
    setups = []
    for slot in obj.material_slots:
        spec = finishes.get(slot.material.name.split(".")[0])
        if isinstance(spec, tuple):
            spec = dict(color=(0, 0, 0), metal=0, rough=0.2, wear=0, dirt=0, under=(0, 0, 0))
        setups.append(finish_nodes(slot.material, spec, None))
    images = {}
    for what, kind in (("colour", "EMIT"), ("orm", "EMIT"), ("normal", "NORMAL")):
        image = images[what] = bpy.data.images.new(f"{name}_{what}", SIZE, SIZE)
        if what != "colour":
            image.colorspace_settings.name = "Non-Color"
        for tree, sockets, output, target in setups:
            tree.links.new(sockets[what], output.inputs["Surface"])
            target.image = image
        bpy.ops.object.bake(type=kind)
        image.pack()
    return images


def bake_from(high, low, name):
    """What the full mask looks like, baked onto the low one."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 8
    settings = scene.render.bake
    settings.use_selected_to_active = True
    settings.cage_extrusion = 0.008
    settings.max_ray_distance = 0.018
    settings.margin = 12
    bpy.ops.object.select_all(action="DESELECT")
    high.select_set(True)
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    trees = [slot.material.node_tree for slot in high.material_slots]
    images = {}
    for what in ("colour", "orm", "normal"):
        image = images[what] = bpy.data.images.new(f"{name}_low_{what}", 2 * LOW_SIZE, 2 * LOW_SIZE)
        if what != "colour":
            image.colorspace_settings.name = "Non-Color"
        for slot in low.material_slots:
            if slot.material.node_tree is None:
                slot.material.use_nodes = True
            nodes = slot.material.node_tree.nodes
            target = nodes.get("target") or nodes.new("ShaderNodeTexImage")
            target.name = "target"
            target.image = image
            nodes.active = target
        for tree in trees:  # show the texture itself as light; the normals need the real shader
            output = next(x for x in tree.nodes if x.type == "OUTPUT_MATERIAL")
            shader = next(x for x in tree.nodes if x.type == "BSDF_PRINCIPLED")
            source = next((x for x in tree.nodes if x.type == "TEX_IMAGE" and x.image.name.endswith(what)), None)
            if what == "normal" or source is None:
                tree.links.new(shader.outputs[0], output.inputs["Surface"])
            else:
                tree.links.new(Nodes(tree).new("ShaderNodeEmission", {"Color": source.outputs[0]}),
                               output.inputs["Surface"])
        bpy.ops.object.bake(type="NORMAL" if what == "normal" else "EMIT", use_selected_to_active=True)
        image.scale(LOW_SIZE, LOW_SIZE)  # baked twice as big, so thin slits do not come out jagged
        image.pack()
    return images


def final_materials(obj, name, images):
    skin = bpy.data.materials.new("mask")
    glow = bpy.data.materials.new("mask_neon_lens")
    for material in (skin, glow):
        if material.node_tree is None:
            material.use_nodes = True
    n = Nodes(skin.node_tree)
    shader = next(x for x in skin.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
    link = skin.node_tree.links.new
    textures = {}
    for what, image in images.items():
        textures[what] = n.new("ShaderNodeTexImage", image=image)
    link(textures["colour"], shader.inputs["Base Color"])
    split = n.new("ShaderNodeSeparateColor", {0: textures["orm"]}).node
    link(split.outputs[1], shader.inputs["Roughness"])
    link(split.outputs[2], shader.inputs["Metallic"])
    link(n.new("ShaderNodeNormalMap", {"Color": textures["normal"]}), shader.inputs["Normal"])
    colour, strength = FINISHES[name]["neon"]
    shader = next(x for x in glow.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = (*(c * 0.1 for c in colour), 1)
    shader.inputs["Roughness"].default_value = 0.12
    shader.inputs["Emission Color"].default_value = (*colour, 1)
    shader.inputs["Emission Strength"].default_value = strength

    mesh = obj.data
    lit = [mesh.materials[p.material_index].name.split(".")[0] == "neon" for p in mesh.polygons]
    mesh.materials.clear()
    mesh.materials.append(skin)
    mesh.materials.append(glow)
    for p, on in zip(mesh.polygons, lit):
        p.material_index = int(on)


def export(obj, path):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True,
                              export_image_format="WEBP", export_image_quality=88)
    print(f"DONE {os.path.basename(path)}: {tris(obj.data)} triangles, {os.path.getsize(path) // 1024} KB")


def model(name, low):
    bpy.ops.wm.open_mainfile(filepath=os.path.join(HERE, "mask_base.blend"))
    for material in list(bpy.data.materials):
        material.name = "base_" + material.name
    m = Mask(low)
    MASKS[name](m)
    obj = join(m)
    obj.name = obj.data.name = "mask_" + name + ("_low" if low else "")
    return obj


def main():
    names = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else list(MASKS)
    os.makedirs(OUT, exist_ok=True)
    for name in names:
        path = os.path.join(OUT, f"mask_{name}.glb")
        obj = model(name, False)
        final_materials(obj, name, bake(obj, name))
        export(obj, path)
        low = model(name, True)
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=path)
        high = next(o for o in bpy.data.objects if o not in before and o.type == "MESH")
        final_materials(low, name, bake_from(high, low, name))
        export(low, path.replace(".glb", "_low.glb"))


if __name__ == "__main__":
    main()
