"""Garbage of the suburb: nobody has collected it for a long time, on purpose (docs/suburb.md).

Skip01: a skip that overflows, 3.3 x 1.8 m, for the parking strip. The notice on it is from the city, the words under it are not.
Pile01: bags around a dead fridge, 2.4 x 1.3 m, for the sidewalk.
Run inside Blender (exec, or the text editor), then build("Skip01") and, for the pictures, stage("Skip01"). Each has a
scene of its own. Materials and mesh helpers come from buildings/suburb_houses.py.
Units: metres. Front towards -Y, ground at z = 0, the origin in the middle of the skip or the pile.
"""
import math
import os
import random

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

SOURCE = os.path.join(globals().get("ART", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")), "buildings", "suburb_houses.py")
H = {"__name__": "suburb_houses"}
exec(compile(open(SOURCE).read(), SOURCE, "exec"), H)

PROPS = {
    "Skip01": {"floors": 1, "paint": (0.50, 0.23, 0.03), "dirt": (0.07, 0.045, 0.03), "shift": 17, "lit": set()},
    "Pile01": {"floors": 1, "paint": (0.55, 0.55, 0.50), "dirt": (0.10, 0.07, 0.04), "shift": 53, "lit": set()},
}
H["HOUSES"].update(PROPS)
RUST = (0.13, 0.045, 0.018)


class Heap:
    """Bags that lie on each other: each one comes to rest on what is under it."""

    def __init__(self, kit, seed, ground):
        self.kit, self.rng, self.ground, self.lying = kit, random.Random(seed), ground, []
        self.meshes = {}

    def rest(self, x, y, r):
        z = self.ground(x, y)
        for px, py, pz, pr in self.lying:
            d = math.hypot(px - x, py - y)
            if d < 0.8 * (r + pr):
                z = max(z, pz + 0.62 * math.sqrt((0.8 * (r + pr)) ** 2 - d * d))
        self.lying.append((x, y, z, r))
        return z

    def bag(self, x, y, r, kind="black", lean=0.35):
        rng, bm = self.rng, self.meshes.setdefault(kind, bmesh.new())
        z = self.rest(x, y, r)
        seg, rings = 18, 12
        phase, folds = rng.uniform(0, 6.28), rng.choice((7, 8, 9))
        seed = Vector((rng.uniform(0, 90), rng.uniform(0, 90), 0))
        turn = Matrix.Translation((x, y, z)) @ Matrix.Rotation(rng.uniform(0, 6.28), 4, "Z") @ Matrix.Rotation(rng.uniform(-lean, lean), 4, "X")
        wide = rng.uniform(0.92, 1.12)
        rows = []
        # its outline from the ground up: a sack that sags, then the neck, the knot and the open end above it
        outline = [(0.0, 0.0), (0.62, 0.0), (0.93, 0.13), (1.0, 0.36), (0.95, 0.62), (0.80, 0.88), (0.56, 1.08), (0.30, 1.21), (0.13, 1.30), (0.085, 1.36), (0.17, 1.47), (0.24, 1.60)]
        for i, (rad, up) in enumerate(outline):
            row = []
            for k in range(seg):
                a = 2 * math.pi * k / seg
                p = Vector((math.cos(a) * rad, math.sin(a) * rad, up))
                pull = max(0.0, (up - 0.55)) * 0.16 if i < 9 else 0.22  # the folds run together at the neck
                p.xy *= 1 + pull * math.sin(folds * a + phase) + 0.20 * noise.noise(p * 1.7 + seed) * (0 < i < 9)
                p.z += 0.10 * noise.noise(p * 2.3 - seed) * (2 < i < 8) + (0.09 * math.sin(3 * a + phase) if i == 11 else 0)
                row.append(bm.verts.new(turn @ Vector((p.x * r * wide, p.y * r / wide, p.z * r * 0.78))))
                if i == 0:
                    row *= seg
                    break
            rows.append(row)
        for i, (lo, hi) in enumerate(zip(rows, rows[1:])):
            for k in range(seg):
                q = [lo[k], lo[(k + 1) % seg], hi[(k + 1) % seg], hi[k]]
                bm.faces.new(q[1:] if i == 0 else q)

    def finish(self):
        colors = {"black": ((0.012, 0.012, 0.014), 0.26), "blue": ((0.02, 0.06, 0.16), 0.32), "white": ((0.42, 0.41, 0.38), 0.4)}
        for kind, bm in self.meshes.items():
            self.kit.add(f"Bags_{kind}", bm, self.kit.material(f"bag_{kind}", *colors[kind]), smooth=True)


def turned(kit, name, mat, items, at, spin=0.0, tilt=0.0, roll=0.0):
    """boxes() that are then turned about the origin and put at a place."""
    o = kit.boxes(name, mat, items)
    o.data.transform(Matrix.Translation(at) @ Matrix.Rotation(spin, 4, "Z") @ Matrix.Rotation(tilt, 4, "X") @ Matrix.Rotation(roll, 4, "Y"))
    return o


def carton(kit, mat, tape, w, d, h, at, spin, tilt=0.0, roll=0.0):
    """A cardboard box with its flaps open."""
    t, bm = 0.008, bmesh.new()
    sheet = lambda *p: bm.faces.new([bm.verts.new(q) for q in p])
    a, b = w / 2, d / 2
    ring = ((-a, -b), (a, -b), (a, b), (-a, b))
    sheet(*((x, y, t) for x, y in ring))
    for (x0, y0), (x1, y1), out in zip(ring, ring[1:] + ring[:1], (0.8, 1.15, 0.65, 0.95)):
        sheet((x0, y0, 0), (x1, y1, 0), (x1, y1, h), (x0, y0, h))
        nx, ny = (y1 - y0) / math.hypot(x1 - x0, y1 - y0), -(x1 - x0) / math.hypot(x1 - x0, y1 - y0)
        f = 0.42 * min(w, d)
        sheet((x0, y0, h), (x1, y1, h), (x1 + nx * f * math.sin(out), y1 + ny * f * math.sin(out), h + f * math.cos(out)), (x0 + nx * f * math.sin(out), y0 + ny * f * math.sin(out), h + f * math.cos(out)))
    m = Matrix.Translation(at) @ Matrix.Rotation(spin, 4, "Z") @ Matrix.Rotation(tilt, 4, "X") @ Matrix.Rotation(roll, 4, "Y")
    bm.transform(m)
    kit.add("Carton", bm, mat)
    turned(kit, "Tape", tape, [(-0.03, 0.03, -b - 0.003, -b - 0.001, 0, h)], at, spin, tilt, roll)


def screen(kit, at, spin, tilt):
    """An old television with its glass broken."""
    case = kit.material("tv", (0.10, 0.075, 0.055), 0.6)
    turned(kit, "Tv", case, [(-0.31, 0.31, -0.02, 0.24, 0, 0.5), (-0.22, 0.22, 0.24, 0.42, 0.06, 0.4), (-0.31, 0.31, -0.05, -0.02, 0, 0.05), (-0.31, 0.31, -0.05, -0.02, 0.45, 0.5), (-0.31, -0.26, -0.05, -0.02, 0.05, 0.45), (0.17, 0.31, -0.05, -0.02, 0.05, 0.45)], at, spin, tilt)
    turned(kit, "Tv_glass", kit.GLASS, [(-0.26, 0.17, -0.03, -0.02, 0.05, 0.45)], at, spin, tilt)
    turned(kit, "Tv_knobs", kit.METAL, [(0.215, 0.265, -0.075, -0.05, z, z + 0.05) for z in (0.36, 0.27)] + [(0.2, 0.28, -0.055, -0.05, z, z + 0.012) for z in (0.09, 0.12, 0.15, 0.18)], at, spin, tilt)
    m = Matrix.Translation(at) @ Matrix.Rotation(spin, 4, "Z") @ Matrix.Rotation(tilt, 4, "X")
    bm, hole = bmesh.new(), []
    for a, r in ((0.1, 0.11), (0.5, 0.06), (0.9, 0.15), (1.5, 0.07), (2.2, 0.10), (2.5, 0.05), (3.3, 0.17), (3.7, 0.08), (4.4, 0.12), (4.8, 0.06), (5.6, 0.16), (5.9, 0.07)):  # the hole in it
        hole.append(bm.verts.new(m @ Vector((-0.02 + r * math.cos(a), -0.032, 0.23 + r * math.sin(a)))))
    bm.faces.new(hole)
    kit.add("Tv_hole", bm, kit.material("dark", (0.002, 0.002, 0.002), 1.0))


def skip(kit):
    boxes, tube, add, material = kit.boxes, kit.tube, kit.add, kit.material
    PAINT = material("paint", kit.spec["paint"], 0.6, 0.0, wear=(kit.spec["dirt"], 0.95, RUST))
    INSIDE = material("inside", RUST, 0.9)
    L, B, Y, TOP, LOW = 1.6, 0.95, 0.85, 1.25, 0.12  # half its length at the rim and at the bottom, half its width, heights
    reach = lambda z: B + (L - B) * max(0.0, z - 0.45) / (TOP - 0.45)  # its ends: straight up at first, then outwards

    # ---- the tub ----
    outline = [(-reach(LOW), LOW), (reach(LOW), LOW), (reach(0.45), 0.45), (L, TOP), (-L, TOP), (-reach(0.45), 0.45)]
    out, inn = bmesh.new(), bmesh.new()
    for s in (-1, 1):
        out.faces.new([out.verts.new((x, s * Y, z)) for x, z in (outline if s < 0 else reversed(outline))])
        inn.faces.new([inn.verts.new((x * 0.97, s * (Y - 0.03), max(z, LOW + 0.02))) for x, z in (reversed(outline) if s < 0 else outline)])
    for (x0, z0), (x1, z1) in list(zip(outline, outline[1:] + outline[:1])):
        if z0 == z1 == TOP:
            continue
        out.faces.new([out.verts.new(p) for p in ((x0, -Y, z0), (x0, Y, z0), (x1, Y, z1), (x1, -Y, z1))])
        inn.faces.new([inn.verts.new(p) for p in ((x0 * 0.97, -Y, z0 + 0.01), (x1 * 0.97, -Y, z1), (x1 * 0.97, Y, z1), (x0 * 0.97, Y, z0 + 0.01))])
    bmesh.ops.remove_doubles(out, verts=out.verts, dist=0.001)
    add("Tub", out, PAINT)
    add("Tub_inside", inn, INSIDE)
    e = 0.05
    boxes("Rim", PAINT, [(-L - e, L + e, s * Y - e, s * Y + e, TOP - 0.04, TOP + 0.05) for s in (-1, 1)] + [(s * L - e, s * L + e, -Y + e, Y - e, TOP - 0.04, TOP + 0.05) for s in (-1, 1)])
    ribs = bmesh.new()

    def beam(p, q, side, w=0.05, deep=0.05):
        """A flat bar along the outside of a wall. side: where it sticks out to"""
        p, q, side = Vector(p), Vector(q), Vector(side)
        a = (q - p).normalized().cross(side) * w
        c = [v + d + o for o in (Vector(), side * deep) for v, d in ((p, -a), (p, a), (q, a), (q, -a))]
        v = [ribs.verts.new(x) for x in c]
        for f in ((0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)):
            ribs.faces.new([v[i] for i in f])
    for s in (-1, 1):
        for x in (-0.82, 0.82):
            beam((x, s * Y, LOW), (x, s * Y, TOP - 0.04), (0, s, 0))
        n = Vector((s * (TOP - 0.45), 0, -(L - B))).normalized()
        for y in (-0.42, 0.42):
            beam((s * B, y, 0.45), (s * L, y, TOP - 0.04), n)
    add("Ribs", ribs, PAINT)
    boxes("Runners", kit.IRON, [(-B, B, s * 0.55 - 0.06, s * 0.55 + 0.06, 0, LOW) for s in (-1, 1)])
    pins = bmesh.new()  # the lorry lifts it by these
    for s in (-1, 1):
        for x in (-1.12, 1.12):
            tube(pins, (x, s * Y, 0.98), (x, s * (Y + 0.05), 0.98), 0.12, 16)
            tube(pins, (x, s * (Y + 0.05), 0.98), (x, s * (Y + 0.17), 0.98), 0.04, 12)
            tube(pins, (x, s * (Y + 0.17), 0.98), (x, s * (Y + 0.19), 0.98), 0.065, 12)
    add("Pins", pins, material("steel", (0.16, 0.12, 0.10), 0.5, 0.6), smooth=True)
    # red and white at the corners, for the headlights
    red, white = material("red", (0.42, 0.02, 0.015), 0.4), material("white", (0.62, 0.60, 0.56), 0.4)
    for s, side in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
        for i in range(4):
            x = side * (0.90 + i * 0.105)
            boxes("Stripe", red if i % 2 else white, [(min(x, x + side * 0.105), max(x, x + side * 0.105), s * Y + (-0.006 if s < 0 else 0.001), s * Y + (-0.001 if s < 0 else 0.006), 0.66, 0.76)])

    # ---- the notice of the city, and the answer to it ----
    boxes("Notice", white, [(-0.62, 0.62, -Y - 0.012, -Y - 0.002, 0.80, 1.14)])
    ink = material("ink", (0.02, 0.022, 0.03), 0.6)
    kit.text("Notice_words", "COLLECTION SUSPENDED", ink, 0.092, 0, -Y - 0.016, 1.045)
    kit.text("Notice_small", "THIS AREA IS NO LONGER SERVED", ink, 0.052, 0, -Y - 0.016, 0.945)
    kit.text("Notice_smaller", "SECTOR 9 URBAN SERVICES", ink, 0.04, 0, -Y - 0.016, 0.862)
    kit.text("Answer", "WE STILL LIVE HERE", material("brush", (0.66, 0.64, 0.58), 0.8), 0.152, 0.0, -Y - 0.004, 0.53, 0.035)

    # ---- what is in it. The bags hide that it is full only on top ----
    boxes("Fill", material("fill", (0.02, 0.018, 0.016), 1.0), [(-1.25, 1.25, -Y + 0.04, Y - 0.04, 0.9, 0.98)])
    heap = Heap(kit, 5, lambda x, y: 0.95 if abs(x) < 1.58 and abs(y) < Y else 0.0)
    for x, y, r, kind in ((-1.12, -0.42, 0.34, "black"), (-0.42, -0.5, 0.36, "black"), (0.32, -0.46, 0.34, "blue"), (1.02, -0.45, 0.36, "black"), (-1.05, 0.38, 0.36, "black"), (-0.25, 0.42, 0.38, "black"),
                          (1.1, 0.4, 0.36, "white"), (-0.72, 0.0, 0.34, "black"), (0.02, -0.08, 0.36, "black"), (-0.36, -0.12, 0.27, "white")):
        heap.bag(x, y, r, kind)
    # and around it
    for x, y, r, kind in ((-1.62, -0.98, 0.33, "black"), (-1.98, -0.45, 0.36, "black"), (-1.72, 0.25, 0.32, "blue"), (-1.92, -0.72, 0.24, "black"), (1.75, -0.72, 0.36, "black"), (1.38, -1.12, 0.27, "white")):
        heap.bag(x, y, r, kind)
    heap.finish()
    CLOTH = material("mattress", (0.44, 0.39, 0.30), 0.95, wear=((0.16, 0.10, 0.05), 0.9, (0.27, 0.20, 0.12)))
    lean = dict(at=(0.98, 0.3, 0.98), spin=-0.12, tilt=0.0, roll=0.62)  # a mattress that sticks out
    o = turned(kit, "Mattress", CLOTH, [(-0.09, 0.09, -0.44, 0.44, 0, 1.55)], **lean)
    b = o.modifiers.new("Round", "BEVEL"); b.width, b.segments = 0.05, 3
    turned(kit, "Mattress_seams", material("seam", (0.10, 0.12, 0.20), 0.9), [(x - 0.008, x + 0.008, -0.445, 0.445, -0.005, 1.555) for x in (-0.055, 0.055)], **lean)
    CARD, TAPE = material("card", (0.33, 0.20, 0.10), 0.95), material("tape", (0.42, 0.30, 0.16), 0.5)
    carton(kit, CARD, TAPE, 0.5, 0.4, 0.36, (0.5, -0.52, 1.22), 0.35, 0.28, 0.12)
    carton(kit, CARD, TAPE, 0.52, 0.42, 0.34, (2.0, 0.05, 0.0), 0.9)
    WOOD = material("plank", (0.23, 0.15, 0.09), 0.85)
    for i, (x, y, spin, tilt, long) in enumerate(((-0.95, 0.52, 0.5, 0.5, 1.75), (-0.62, 0.6, 0.2, 0.72, 1.5), (-1.2, 0.3, 0.9, 0.62, 1.4))):  # what is left of a wardrobe
        turned(kit, f"Plank", WOOD, [(-0.06 - 0.03 * i, 0.06 + 0.03 * i, -0.012, 0.012, 0, long)], (x, y, 0.95), spin, -tilt, -0.3)
    screen(kit, (-0.18, -1.32, 0.0), 0.22, -0.16)
    bm = bmesh.new()
    H["tire"](bm, Vector((0.74, -1.2, 0.09)), "z")
    add("Tire", bm, material("rubber", (0.018, 0.018, 0.018), 0.85), smooth=True)
    litter(kit, 9, [(-1.3, -1.45), (0.32, -1.5), (1.05, -1.5), (-0.75, -1.25), (1.6, -1.5), (-2.3, -0.9), (2.25, -0.55)])


def litter(kit, seed, places):
    """Cans, bottles and sheets of paper."""
    rng, cans, bottles, paper = random.Random(seed), bmesh.new(), bmesh.new(), bmesh.new()
    for i, (x, y) in enumerate(places):
        a = rng.uniform(0, 6.28)
        u = Vector((math.cos(a), math.sin(a), 0))
        p = Vector((x, y, 0))
        if i % 3 == 0:
            kit.tube(cans, p + Vector((0, 0, 0.034)), p + u * 0.12 + Vector((0, 0, 0.034)), 0.033, 10)
        elif i % 3 == 1:
            z = Vector((0, 0, 0.04))
            for r0, r1, a0, a1 in ((0.038, 0.038, 0, 0.17), (0.038, 0.014, 0.17, 0.22), (0.014, 0.014, 0.22, 0.28)):
                kit.tube(bottles, p + z + u * a0, p + z + u * a1, r0, 10, r1)
        else:
            v = Vector((-u.y, u.x, 0))
            paper.faces.new([paper.verts.new(p + u * s * 0.15 + v * t * 0.105 + Vector((0, 0, 0.006 + rng.uniform(0, 0.03)))) for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    kit.add("Cans", cans, kit.material("can", (0.45, 0.10, 0.06), 0.35, 0.4))
    kit.add("Bottles", bottles, kit.material("bottle", (0.02, 0.09, 0.035), 0.1), smooth=True)
    kit.add("Paper", paper, kit.material("paper", (0.55, 0.53, 0.47), 0.95))


def pile(kit):
    boxes, tube, add, material = kit.boxes, kit.tube, kit.add, kit.material
    ENAMEL = material("enamel", kit.spec["paint"], 0.45, 0.0, wear=(kit.spec["dirt"], 0.9, RUST))
    # ---- a fridge that died, its door half open and hanging ----
    at, spin = (0.42, 0.22, 0.0), -0.16
    w, d, h, t = 0.31, 0.29, 1.42, 0.045
    turned(kit, "Fridge", ENAMEL, [(-w, w, d - t, d, 0.05, h), (-w, -w + t, -d, d - t, 0.05, h), (w - t, w, -d, d - t, 0.05, h), (-w + t, w - t, -d, d - t, 0.05, 0.05 + t), (-w + t, w - t, -d, d - t, h - t, h), (-w + t, w - t, -d, d - t, 0.98, 1.02)], at, spin)
    turned(kit, "Fridge_feet", kit.IRON, [(sx * 0.25 - 0.03, sx * 0.25 + 0.03, sy * 0.22 - 0.03, sy * 0.22 + 0.03, 0, 0.05) for sx in (-1, 1) for sy in (-1, 1)], at, spin)
    lining = material("lining", (0.30, 0.31, 0.27), 0.6, wear=((0.05, 0.045, 0.02), 0.9, (0.10, 0.09, 0.04)))
    turned(kit, "Fridge_inside", lining, [(-w + t, w - t, d - t - 0.012, d - t, 0.1, h - t), (-w + t, w - t, -d + 0.05, d - t, 0.42, 0.435), (-w + t, w - t, -d + 0.05, d - t, 0.70, 0.715)], at, spin)
    turned(kit, "Fridge_top", ENAMEL, [(-w, w, -d - 0.05, -d - 0.005, 1.0, h)], at, spin)  # the freezer is shut
    turned(kit, "Fridge_handles", kit.METAL, [(-w + 0.04, -w + 0.07, -d - 0.09, -d - 0.05, 1.06, 1.24)], at, spin)
    m = Matrix.Translation(at) @ Matrix.Rotation(spin, 4, "Z")
    hinge = m @ Vector((w, -d - 0.005, 0))
    turned(kit, "Fridge_door", ENAMEL, [(-2 * w, 0, -0.045, 0, 0.06, 0.98)], hinge, spin + 1.9, 0.0, 0.055)
    turned(kit, "Fridge_door_handle", kit.METAL, [(-2 * w + 0.04, -2 * w + 0.07, -0.085, -0.045, 0.7, 0.92)], hinge, spin + 1.9, 0.0, 0.055)

    heap = Heap(kit, 23, lambda x, y: 0.0)
    for x, y, r, kind in ((-0.28, 0.24, 0.36, "black"), (-0.86, 0.22, 0.34, "black"), (-0.55, -0.24, 0.33, "blue"), (-1.06, -0.24, 0.28, "white"), (0.02, -0.34, 0.27, "black"), (-0.60, 0.16, 0.33, "black"), (1.02, 0.28, 0.30, "black"), (-0.24, 0.06, 0.24, "white")):
        heap.bag(x, y, r, kind)
    heap.finish()
    CARD, TAPE = material("card", (0.33, 0.20, 0.10), 0.95), material("tape", (0.42, 0.30, 0.16), 0.5)
    carton(kit, CARD, TAPE, 0.44, 0.34, 0.3, (0.42, 0.2, 1.42), 0.3)
    crate = material("crate", (0.42, 0.05, 0.03), 0.6)  # for bottles
    turned(kit, "Crate", crate, [(-0.2, 0.2, -0.15, 0.15, 0, 0.02)] + [(-0.2, 0.2, y - 0.01, y + 0.01, z, z + 0.05) for y in (-0.15, 0.15) for z in (0.02, 0.1, 0.19)] + [(x - 0.01, x + 0.01, -0.15, 0.15, z, z + 0.05) for x in (-0.2, 0.2) for z in (0.02, 0.1, 0.19)]
           + [(sx * 0.2 - 0.02, sx * 0.2 + 0.02, sy * 0.15 - 0.02, sy * 0.15 + 0.02, 0, 0.24) for sx in (-1, 1) for sy in (-1, 1)], (1.02, -0.3, 0), 0.4)
    bottles = bmesh.new()
    for x, y in ((0.92, -0.36), (1.04, -0.32), (1.08, -0.2)):
        for r0, r1, a, b in ((0.036, 0.036, 0.02, 0.2), (0.036, 0.013, 0.2, 0.26), (0.013, 0.013, 0.26, 0.32)):
            tube(bottles, (x, y, a), (x, y, b), r0, 10, r1)
    add("Crate_bottles", bottles, material("green", (0.02, 0.10, 0.04), 0.1), smooth=True)
    litter(kit, 31, [(-0.3, -0.72), (0.32, -0.66), (0.62, -0.58), (-0.95, -0.66), (1.22, 0.0)])


def build(NAME):
    kit = H["kit"](NAME)
    {"Skip01": skip, "Pile01": pile}[NAME](kit)
    deps = kit.scene.view_layers[0]
    deps.update()
    own = [o for o in kit.scene.collection.objects if not o.name.startswith(("Stage", "Cam"))]
    for o in own:  # the bake wants plain meshes
        if o.modifiers:
            me = bpy.data.meshes.new_from_object(o.evaluated_get(deps.depsgraph))
            o.modifiers.clear()
            o.data = me
    print(NAME, "objects", len(own), "triangles", sum(len(p.vertices) - 2 for o in own for p in o.data.polygons))
    return own


def stage(NAME):
    """The studio of the houses, closer."""
    H["stage"](NAME)
    scene = bpy.data.scenes[NAME]
    for o in scene.collection.objects:
        if o.name.startswith(("Stage_key", "Stage_back")):
            o.data.energy *= 0.24
            o.location *= 0.45
            o.data.size *= 0.45
    small = NAME == "Pile01"
    for name, loc, to, lens in (("Cam_front", (1.6, -4.6, 1.7) if small else (2.1, -6.2, 2.3), (0, 0, 0.7) if small else (0.05, 0, 0.88), 35), ("Cam_back", (-3.6, 3.6, 2.9) if small else (-4.6, -3.9, 3.3), (0, 0, 0.6), 35)):
        cam = next(o for o in scene.collection.objects if o.name.startswith(name))
        cam.location, cam.data.lens = loc, lens
        cam.rotation_euler = (Vector(to) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
