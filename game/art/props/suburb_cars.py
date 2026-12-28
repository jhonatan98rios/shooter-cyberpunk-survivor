"""Old street cars of the suburb (docs/suburb.md): older than their owners, repaired with whatever there was.

OldCar01: a sedan of no brand, 4.2 x 1.7 m, faded blue, with one door from another car and drums of water on the roof.
Run inside Blender (exec, or the text editor), then build("OldCar01") and, for the pictures, stage("OldCar01"). Each has a
scene of its own. Materials and mesh helpers come from buildings/suburb_houses.py, the small ones from suburb_trash.py.
Every wheel is an object of its own (Wheel_FL ...), so the car could also be made to drive.
Units: metres. Front towards -Y, ground at z = 0, the origin in the middle of the car.
"""
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

SOURCE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "suburb_trash.py")
T = {"__name__": "suburb_trash", "__file__": SOURCE}
exec(compile(open(SOURCE).read(), SOURCE, "exec"), T)
H, turned = T["H"], T["turned"]

H["HOUSES"].update({"OldCar01": {"floors": 1, "paint": (0.10, 0.24, 0.33), "dirt": (0.10, 0.065, 0.04), "shift": 31, "lit": set()}})
RUST = (0.13, 0.045, 0.018)
FRONT, REAR, R, ARCH = -1.27, 1.23, 0.30, 0.365  # the axles, a wheel and the hole around it
LONG, LOW = 2.1, 0.23                            # half its length; the sill


def curve(points, t):
    """Smooth between the points of a table."""
    for (a, p), (b, q) in zip(points, points[1:]):
        if t <= b:
            k = min(1, max(0, (t - a) / (b - a)))
            return p + (q - p) * k * k * (3 - 2 * k)
    return points[-1][1]


def belt(y):
    """How high the body is there: bonnet, foot of the windows, boot."""
    return curve(((-2.1, 0.74), (-2.0, 0.79), (-0.8, 0.90), (1.3, 0.93), (2.0, 0.89), (2.1, 0.85)), y)


def flank(y, z):
    """Half its width there."""
    ends = curve(((-2.1, 0.925), (-2.02, 0.955), (-1.5, 1.0), (1.4, 1.0), (2.02, 0.95), (2.1, 0.92)), y)
    return 0.83 * ends * curve(((0.2, 0.93), (0.48, 1.0), (0.66, 0.995), (0.95, 0.93)), z)


def top(x, y):
    """Height of the bonnet and the boot, a little higher in the middle."""
    half = flank(y, belt(y))
    return belt(y) + 0.03 * (1 - min(1, abs(x) / half) ** 2)


def ribbon(bm, points, width, at, closed=False):
    """A line of this width along points of a surface. at(a, b): where they are in space"""
    p = [Vector(q) for q in points]
    if closed:
        p.append(p[0])
    fine = [a.lerp(b, i / n) for a, b in zip(p, p[1:]) for n in [max(1, round((b - a).length / 0.09))] for i in range(n)] + [p[-1]]
    rows = []
    for i, q in enumerate(fine):
        d = fine[min(i + 1, len(fine) - 1)] - fine[max(i - 1, 0)]
        n = Vector((-d.y, d.x)).normalized() * width / 2
        rows.append([bm.verts.new(at(*(q + s * n))) for s in (-1, 1)])
    for a, b in zip(rows, rows[1:]):
        bm.faces.new((a[0], b[0], b[1], a[1]))


def sheet(bm, a0, a1, b0, b1, at, step=0.12):
    """A patch that lies on a surface."""
    n, m = max(1, round(abs(a1 - a0) / step)), max(1, round(abs(b1 - b0) / step))
    v = [[bm.verts.new(at(a0 + (a1 - a0) * i / n, b0 + (b1 - b0) * j / m)) for j in range(m + 1)] for i in range(n + 1)]
    for i in range(n):
        for j in range(m):
            bm.faces.new((v[i][j], v[i + 1][j], v[i + 1][j + 1], v[i][j + 1]))


def side(s, off=0.003):
    return lambda y, z: Vector((s * (flank(y, z) + off), y, z))


def lid(off=0.003):
    return lambda x, y: Vector((x, y, top(x, y) + off))


def round_off(o, width, segments=2):
    b = o.modifiers.new("Round", "BEVEL")
    b.width, b.segments, b.limit_method, b.angle_limit = width, segments, "ANGLE", 0.6
    return o


def shell(kit, PAINT):
    """The body in one piece, with the holes for the wheels."""
    ys = [-LONG, -2.07, -2.02] + [-1.92 + i * 0.12 for i in range(33)] + [2.02, 2.07, LONG]
    bm, rows = bmesh.new(), []
    for y in ys:
        h = belt(y)
        half = [(flank(y, z), z) for z in (LOW, 0.32, 0.48, 0.60, h - 0.10, h - 0.035)]
        w = flank(y, h)
        half += [(w - 0.015, h - 0.008)] + [(w * k, top(w * k, y)) for k in (0.90, 0.6, 0.3)]
        ring = half + [(0, top(0, y))] + [(-x, z) for x, z in reversed(half)]
        rows.append([bm.verts.new((x, y, z)) for x, z in ring])
    n = len(rows[0])
    for a, b in zip(rows, rows[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.faces.new(rows[0]); bm.faces.new(list(reversed(rows[-1])))
    body = kit.add("Body_shell", bm, PAINT)
    cut = bmesh.new()
    for y in (FRONT, REAR):
        for s in (-1, 1):
            kit.tube(cut, (s * 0.52, y, R), (s * 1.0, y, R), ARCH, 28)
    cutter = kit.add("Cutter", cut, PAINT)
    b = body.modifiers.new("Holes", "BOOLEAN")
    b.operation, b.object, b.solver = "DIFFERENCE", cutter, "EXACT"
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(body.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    body.modifiers.clear()
    body.data = me
    bpy.data.objects.remove(cutter, do_unlink=True)


def cabin(kit, PAINT, SEAL, GLASS, MILK, TAPE):
    """Pillars, roof and windows."""
    base, roof = ((-0.86, 0.88), (1.36, 0.90)), ((-0.24, 1.36), (0.92, 1.37))
    B, W = 0.745, 0.60
    c = {(s, e, up): Vector((s * (W if up else B), *(roof if up else base)[e])) for s in (-1, 1) for e in (0, 1) for up in (0, 1)}
    faces = {"left": (c[-1, 0, 0], c[-1, 1, 0], c[-1, 1, 1], c[-1, 0, 1]), "right": (c[1, 0, 0], c[1, 1, 0], c[1, 1, 1], c[1, 0, 1]),
             "front": (c[-1, 0, 0], c[1, 0, 0], c[1, 0, 1], c[-1, 0, 1]), "back": (c[-1, 1, 0], c[1, 1, 0], c[1, 1, 1], c[-1, 1, 1])}
    bm = bmesh.new()
    v = {k: bm.verts.new(p) for k, p in c.items()}
    for f in (((-1, 0, 0), (-1, 1, 0), (-1, 1, 1), (-1, 0, 1)), ((1, 0, 0), (1, 0, 1), (1, 1, 1), (1, 1, 0)), ((-1, 0, 0), (-1, 0, 1), (1, 0, 1), (1, 0, 0)), ((-1, 1, 0), (1, 1, 0), (1, 1, 1), (-1, 1, 1)),
              ((-1, 0, 1), (-1, 1, 1), (1, 1, 1), (1, 0, 1)), ((-1, 0, 0), (1, 0, 0), (1, 1, 0), (-1, 1, 0))):
        bm.faces.new([v[k] for k in f])
    round_off(kit.add("Cabin", bm, PAINT), 0.05, 3)

    def on(name, off):
        p00, p10, p11, p01 = faces[name]
        out = (p10 - p00).cross(p01 - p00).normalized()
        if out.dot(p00 - Vector((0, 0.3, 1.1))) < 0:
            out = -out
        return lambda u, t: p00.lerp(p10, u).lerp(p01.lerp(p11, u), t) + out * off

    seals, glass, milk = bmesh.new(), bmesh.new(), bmesh.new()

    def pane(name, corners, target=glass, edge=0.018):
        """corners: (u, v) around it"""
        mid = Vector((sum(q[0] for q in corners) / 4, sum(q[1] for q in corners) / 4))
        grow = [(u + math.copysign(edge, u - mid.x), t + math.copysign(edge * 2.6, t - mid.y)) for u, t in corners]
        seals.faces.new([seals.verts.new(on(name, 0.004)(*q)) for q in grow])
        target.faces.new([target.verts.new(on(name, 0.009)(*q)) for q in corners])
    for name in ("left", "right"):
        pane(name, ((0.10, 0.12), (0.47, 0.12), (0.47, 0.86), (0.10, 0.86)))
        pane(name, ((0.53, 0.12), (0.84, 0.12), (0.84, 0.86), (0.53, 0.86)), milk if name == "right" else glass)
    pane("front", ((0.07, 0.12), (0.93, 0.12), (0.93, 0.88), (0.07, 0.88)))
    pane("back", ((0.08, 0.14), (0.92, 0.14), (0.92, 0.86), (0.08, 0.86)))
    kit.add("Window_seals", seals, SEAL)
    kit.add("Windows", glass, GLASS)
    kit.add("Plastic", milk, MILK)  # instead of the glass that broke
    tape = bmesh.new()
    for a, b in (((0.50, 0.10), (0.87, 0.10)), ((0.50, 0.89), (0.87, 0.89)), ((0.515, 0.05), (0.515, 0.95)), ((0.855, 0.06), (0.855, 0.95)), ((0.53, 0.2), (0.84, 0.8))):
        ribbon(tape, (a, b), 0.032 if a[1] != b[1] else 0.09, on("right", 0.012))
    kit.add("Tape", tape, TAPE)
    crack = bmesh.new()  # where a stone hit the windscreen
    hit = (0.30, 0.42)
    for a, l in ((0.3, 0.16), (1.2, 0.24), (2.0, 0.12), (2.9, 0.15), (3.8, 0.10), (4.6, 0.16), (5.5, 0.22)):
        far = (hit[0] + 0.5 * l * math.cos(a), hit[1] + 1.4 * l * math.sin(a))
        bend = (hit[0] + 0.25 * l * math.cos(a + 0.25), hit[1] + 0.7 * l * math.sin(a + 0.25))
        ribbon(crack, (hit, bend, far), 0.005, on("front", 0.012))
    kit.add("Crack", crack, kit.material("crack", (0.5, 0.52, 0.52), 0.5))
    wipers = bmesh.new()
    for u in (0.12, 0.52):
        a, b = on("front", 0.02)(u + 0.02, 0.06), on("front", 0.02)(u + 0.33, 0.24)
        kit.tube(wipers, a, b, 0.007, 5)
    kit.add("Wipers", wipers, SEAL)
    return on


def wheel(kit, name, s, y, RUBBER, hub):
    """hub: the cap, or None for the bare rim"""
    x = s * 0.70
    bm = bmesh.new()
    H["tire"](bm, (x, y, R), "x", R, 0.18, 24)
    kit.add(f"Wheel_{name}_tire", bm, RUBBER, smooth=True)
    bm = bmesh.new()
    out = lambda d: (x + s * d, y, R)
    kit.tube(bm, out(-0.05), out(0.045), R * 0.60, 20)
    if hub:
        kit.tube(bm, out(0.045), out(0.075), R * 0.56, 20, R * 0.40)
        kit.tube(bm, out(0.075), out(0.09), R * 0.18, 14, R * 0.12)
    else:
        kit.tube(bm, out(0.045), out(0.06), R * 0.26, 14)
        for k in range(4):
            a = k * math.pi / 2 + 0.4
            c = Vector((0, math.cos(a), math.sin(a))) * R * 0.17
            kit.tube(bm, Vector(out(0.06)) + c, Vector(out(0.075)) + c, 0.014, 6)
    kit.add(f"Wheel_{name}_hub", bm, hub or kit.material("rim", RUST, 0.8, 0.2))


def old_car(kit):
    boxes, tube, add, material = kit.boxes, kit.tube, kit.add, kit.material
    PAINT = material("paint", kit.spec["paint"], 0.5, 0.0, wear=(kit.spec["dirt"], 0.95, RUST))
    OTHER = material("other_door", (0.13, 0.125, 0.12), 0.8, 0.0, wear=(kit.spec["dirt"], 0.7, None))
    CHROME = material("chrome", (0.42, 0.41, 0.39), 0.35, 0.45, wear=((0.16, 0.08, 0.04), 0.8, None))
    SEAL, RUBBER = material("seal", (0.012, 0.012, 0.013), 0.7), material("rubber", (0.018, 0.018, 0.018), 0.85)
    GLASS, MILK, TAPE = kit.GLASS, material("plastic", (0.42, 0.43, 0.41), 0.35), material("tape", (0.30, 0.30, 0.31), 0.45)
    BRUSH = material("brush", (0.70, 0.67, 0.58), 0.8)

    named = lambda name: next(o for o in kit.scene.collection.objects if o.name.startswith(name))

    shell(kit, PAINT)
    boxes("Underside", SEAL, [(-0.55, 0.55, -1.9, 1.9, 0.17, 0.24)])
    wells = bmesh.new()
    for y in (FRONT, REAR):
        for s in (-1, 1):
            ring = [(y + (ARCH - 0.004) * math.cos(t), R + (ARCH - 0.004) * math.sin(t)) for t in (math.pi * (i / 16 * 1.14 - 0.07) for i in range(17))]
            rows = [[wells.verts.new((s * (0.525 if x == 0 else flank(b, max(c, LOW)) - 0.02), b, c)) for b, c in ring] for x in (0, 1)]
            for i in range(16):
                wells.faces.new((rows[0][i], rows[0][i + 1], rows[1][i + 1], rows[1][i]))
            wells.faces.new([wells.verts.new((s * 0.525, b, c)) for b, c in ring])
    add("Wheel_wells", wells, SEAL)
    on = cabin(kit, PAINT, SEAL, GLASS, MILK, TAPE)

    # ---- the doors: one of them from another car ----
    odd = bmesh.new()
    sheet(odd, -0.70, 0.18, LOW + 0.05, 0.862, side(1, 0.002), 0.09)
    add("Odd_door", odd, OTHER)
    gaps, trim, arches = bmesh.new(), bmesh.new(), bmesh.new()
    for s in (-1, 1):
        at = side(s, 0.004)
        ribbon(gaps, ((-0.71, 0.875), (-0.71, 0.27), (0.19, 0.27), (0.19, 0.885)), 0.010, at)
        ribbon(gaps, ((0.19, 0.27), (0.80, 0.27), (0.98, 0.62), (0.98, 0.89)), 0.010, at)
        ribbon(gaps, ((-0.71, 0.60), (-0.90, 0.60)), 0.006, at)
        for a, b in ((-1.98, -1.66), (-0.88, -0.72), (0.20, 0.84), (1.62, 2.0)) if s > 0 else ((-1.98, -1.66), (-0.88, 0.84), (1.62, 2.0)):  # the strip along its flank. The other door has none
            ribbon(trim, ((a, 0.575), (b, 0.575)), 0.028, side(s, 0.010))
        for y in (FRONT, REAR):
            lip = [(y + (ARCH + 0.012) * math.cos(t), R + (ARCH + 0.012) * math.sin(t)) for t in (math.pi * (i / 18 * 1.1 - 0.05) for i in range(19))]
            ribbon(arches, lip, 0.03, lambda a, b, s=s: side(s, 0.009)(a, max(b, LOW)))
        # handles, keyholes
        for y in (0.05, 0.78):
            x = flank(y, 0.76)
            boxes("Handles", CHROME, [(min(s * x, s * (x + 0.03)), max(s * x, s * (x + 0.03)), y - 0.07, y + 0.07, 0.755, 0.785)])
    ribbon(gaps, ((-0.70, -0.93), (0.70, -0.93)), 0.012, lid())  # bonnet
    for s in (-1, 1):
        ribbon(gaps, ((s * 0.70, -0.93), (s * 0.68, -2.0)), 0.010, lid())
        ribbon(gaps, ((s * 0.66, 1.46), (s * 0.64, 2.04)), 0.010, lid())
    ribbon(gaps, ((-0.66, 1.46), (0.66, 1.46)), 0.010, lid())  # boot
    add("Gaps", gaps, SEAL)
    add("Trim", trim, CHROME)
    add("Arch_lips", arches, material("lip", RUST, 0.85))
    bonnet = bmesh.new()  # a repair nobody painted
    sheet(bonnet, 0.12, 0.50, -1.62, -1.22, lid(0.002), 0.08)
    add("Filler", bonnet, material("filler", (0.33, 0.20, 0.17), 0.9))

    # ---- its face ----
    f = -LONG
    boxes("Grille", SEAL, [(-0.70, 0.70, f - 0.012, f + 0.02, 0.50, 0.70)])
    boxes("Grille_bars", CHROME, [(-0.38, 0.38, f - 0.022, f - 0.01, z, z + 0.010) for z in (0.525, 0.555, 0.585, 0.615, 0.645, 0.675)] + [(-0.72, 0.72, f - 0.026, f - 0.006, z, z + 0.014) for z in (0.49, 0.698)] + [(s * 0.39 - 0.007, s * 0.39 + 0.007, f - 0.026, f - 0.006, 0.50, 0.70) for s in (-1, 1)])
    rings, lens = bmesh.new(), bmesh.new()
    for x in (-0.47, -0.63, 0.47, 0.63):
        tube(rings, (x, f - 0.005, 0.60), (x, f - 0.035, 0.60), 0.078, 18)
        if x != 0.63:  # that one is gone
            tube(lens, (x, f - 0.034, 0.60), (x, f - 0.042, 0.60), 0.066, 18, 0.05)
    add("Lamp_rings", rings, CHROME)
    add("Lamp_glass", lens, material("headlamp", (0.55, 0.56, 0.50), 0.12))
    hole = bmesh.new()
    tube(hole, (0.63, f - 0.034, 0.60), (0.63, f - 0.037, 0.60), 0.066, 18)
    add("Lamp_hole", hole, SEAL)
    boxes("Indicators", material("amber", (0.55, 0.20, 0.02), 0.25), [(s * 0.55 - 0.09, s * 0.55 + 0.09, f - 0.105, f - 0.09, 0.385, 0.425) for s in (-1, 1)])

    def bumper(name, y, d, tilt):
        """d: outwards. It bends around the corners."""
        bm, rows = bmesh.new(), []
        for x, k in ((-0.80, 0.34), (-0.79, 0.02), (-0.72, -0.075), (0.72, -0.075), (0.79, 0.02), (0.80, 0.34)):
            rows.append([bm.verts.new((x * q, y - d * k + d * o, z)) for q, o, z in ((1, 0, 0.35), (1.012, 0.02, 0.37), (1.012, 0.02, 0.44), (1, 0, 0.46))])
        for a, b in zip(rows, rows[1:]):
            for i in range(3):
                bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
        bm.transform(Matrix.Translation((0, 0, 0.4)) @ Matrix.Rotation(tilt, 4, "Y") @ Matrix.Translation((0, 0, -0.4)))
        o = add(name, bm, CHROME)
        m = o.modifiers.new("Thick", "SOLIDIFY")
        m.thickness, m.offset = 0.015, 0
    bumper("Bumper_front", f, -1, 0.0)
    bumper("Bumper_rear", LONG, 1, 0.055)  # it hangs, on a wire
    wire = bmesh.new()
    for x in (0.50, 0.55):
        tube(wire, (x, LONG + 0.105, 0.33), (x, LONG + 0.108, 0.47), 0.006, 5)
        tube(wire, (x, LONG + 0.105, 0.47), (x, LONG + 0.005, 0.66), 0.006, 5)
    add("Bumper_wire", wire, kit.IRON)

    # ---- its back ----
    b = LONG
    RED = material("red", (0.36, 0.015, 0.012), 0.25)
    boxes("Tail_frames", SEAL, [(s * 0.58 - 0.16, s * 0.58 + 0.16, b - 0.02, b + 0.012, 0.56, 0.74) for s in (-1, 1)])
    boxes("Tail_lamps", RED, [(s * 0.62 - 0.105, s * 0.62 + 0.105, b, b + 0.024, 0.575, 0.725) for s in (-1, 1)])
    boxes("Tail_white", material("white", (0.55, 0.54, 0.50), 0.3), [(s * 0.465 - 0.035, s * 0.465 + 0.035, b, b + 0.024, 0.575, 0.725) for s in (-1, 1)])
    mend = bmesh.new()  # tape over a crack
    for x0, z0, x1, z1 in ((0.52, 0.60, 0.70, 0.735), (0.56, 0.565, 0.735, 0.695)):
        ribbon(mend, ((x0, z0), (x1, z1)), 0.034, lambda x, z: Vector((x, b + 0.027, z)))
    add("Tail_tape", mend, TAPE)
    PLATE, INK = material("plate", (0.60, 0.58, 0.50), 0.5, wear=(kit.spec["dirt"], 0.6, None)), material("ink", (0.02, 0.022, 0.03), 0.6)
    boxes("Plates", PLATE, [(-0.20, 0.20, b - 0.005, b + 0.012, 0.575, 0.695), (-0.20, 0.20, f - 0.10, f - 0.088, 0.35, 0.46)])
    back = Matrix.Rotation(math.pi, 4, "Z")
    kit.text("Plate_front", "S9 0417", INK, 0.10, 0, f - 0.103, 0.405)
    kit.text("Plate_rear", "S9 0417", INK, 0.105, 0, -b - 0.014, 0.633)
    named("Plate_rear").data.transform(back)
    pipe = bmesh.new()
    tube(pipe, (-0.45, 1.75, 0.22), (-0.45, 2.17, 0.20), 0.025, 10)
    add("Exhaust", pipe, material("exhaust", RUST, 0.85))

    # ---- what they think of selling ----
    kit.text("Words", "NOT FOR SALE", BRUSH, 0.212, 0.075, 0, 0.425, 0.02)
    at = side(1, 0.006)
    for v in named("Words").data.vertices:
        v.co = at(v.co.x, v.co.z)

    # ---- mirror (the other one is gone), aerial ----
    arm = bmesh.new()
    tube(arm, (-0.74, -0.56, 0.93), (-0.86, -0.58, 0.97), 0.012, 6)
    add("Mirror_arm", arm, SEAL)
    round_off(boxes("Mirror", CHROME, [(-0.95, -0.82, -0.62, -0.57, 0.93, 1.03)]), 0.012)
    hanger = bmesh.new()  # a coat hanger
    q = [(-0.62, -0.98, 0.90), (-0.62, -0.96, 1.42), (-0.62, -0.84, 1.50), (-0.62, -1.08, 1.50), (-0.62, -0.96, 1.42)]
    for p0, p1 in zip(q, q[1:]):
        tube(hanger, p0, p1, 0.005, 5)
    add("Aerial", hanger, kit.IRON)

    # ---- the rack, and the water they fetch themselves ----
    rack = bmesh.new()
    for y in (-0.10, 0.34, 0.78):
        tube(rack, (-0.60, y, 1.44), (0.60, y, 1.44), 0.013, 8)
        for s in (-1, 1):
            tube(rack, (s * 0.565, y, 1.36), (s * 0.565, y, 1.44), 0.012, 6)
    for x in (-0.60, -0.2, 0.2, 0.60):
        tube(rack, (x, -0.18, 1.455), (x, 0.88, 1.455), 0.011, 8)
    add("Rack", rack, kit.IRON)
    drums, caps = bmesh.new(), bmesh.new()
    for x, y, long in ((-0.33, 0.34, 0.84), (0.13, 0.30, 0.80)):
        r, z = 0.20, 1.665
        for a, c, r0, r1 in ((0, 0.03, r * 0.9, r), (0.03, 0.27, r, r), (0.27, 0.30, r * 1.04, r * 1.04), (0.30, long - 0.30, r, r), (long - 0.30, long - 0.27, r * 1.04, r * 1.04), (long - 0.27, long - 0.03, r, r), (long - 0.03, long, r, r * 0.9)):
            tube(drums, (x, y - long / 2 + a, z), (x, y - long / 2 + c, z), r0, 20, r1)
        for dx in (-0.11, 0.11):
            tube(caps, (x + dx, y - long / 2 - 0.018, z), (x + dx, y - long / 2, z), 0.032, 10)
    add("Drums", drums, material("drum", (0.025, 0.09, 0.30), 0.45), smooth=True)
    add("Drum_caps", caps, SEAL)
    CAN = material("jerry", (0.50, 0.48, 0.40), 0.55)
    round_off(boxes("Jerrycan", CAN, [(0.37, 0.57, 0.02, 0.36, 1.47, 1.86)]), 0.03)
    boxes("Jerrycan_top", CAN, [(0.45, 0.49, 0.08, 0.26, 1.90, 1.925), (0.45, 0.49, 0.08, 0.10, 1.85, 1.90), (0.45, 0.49, 0.24, 0.26, 1.85, 1.90)])
    cap = bmesh.new()
    tube(cap, (0.47, 0.31, 1.85), (0.47, 0.31, 1.90), 0.03, 10)
    add("Jerrycan_cap", cap, RED)
    rope = bmesh.new()
    for y in (0.12, 0.52):
        over = [(-0.60, 1.45), (-0.545, 1.66), (-0.47, 1.82), (-0.33, 1.883), (-0.10, 1.872), (0.13, 1.883), (0.30, 1.84)] + ([(0.36, 1.88), (0.58, 1.88), (0.60, 1.45)] if y < 0.4 else [(0.42, 1.68), (0.60, 1.45)])
        for (x0, z0), (x1, z1) in zip(over, over[1:]):
            tube(rope, (x0, y, z0), (x1, y, z1), 0.011, 6)
    add("Rope", rope, material("rope", (0.42, 0.33, 0.18), 0.95))

    HUB = material("hub", (0.36, 0.35, 0.33), 0.45, 0.45)
    for name, s, y, hub in (("FL", 1, FRONT, HUB), ("FR", -1, FRONT, HUB), ("RL", 1, REAR, None), ("RR", -1, REAR, HUB)):
        wheel(kit, name, s, y, RUBBER, hub)


def build(NAME):
    kit = H["kit"](NAME)
    {"OldCar01": old_car}[NAME](kit)
    bpy.context.view_layer.update()
    own = [o for o in kit.scene.collection.objects if not o.name.startswith(("Stage", "Cam"))]
    for o in own:  # the bake wants plain meshes
        if o.modifiers:
            me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
            o.modifiers.clear()
            o.data = me
    for o in own:
        if o.name in ("Body_shell", "Cabin", "Odd_door"):  # round, but for its edges
            bpy.ops.object.select_all(action="DESELECT")
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.shade_smooth_by_angle(angle=0.6)
    print(NAME, "objects", len(own), "triangles", sum(len(p.vertices) - 2 for o in own for p in o.data.polygons))
    return own


def stage(NAME):
    """The studio of the houses, closer."""
    H["stage"](NAME)
    scene = bpy.data.scenes[NAME]
    for o in scene.collection.objects:
        if o.name.startswith(("Stage_key", "Stage_back")):
            o.data.energy *= 0.3
            o.location *= 0.5
            o.data.size *= 0.5
    for name, loc, to in (("Cam_front", (4.3, -4.7, 1.9), (0.05, 0.0, 0.82)), ("Cam_back", (-4.0, 5.0, 2.3), (0.0, 0.1, 0.8))):
        cam = next(o for o in scene.collection.objects if o.name.startswith(name))
        cam.location, cam.data.lens = loc, 38
        cam.rotation_euler = (Vector(to) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    side_on = bpy.data.objects.new("Cam_side", bpy.data.cameras.new("Cam_side"))
    scene.collection.objects.link(side_on)
    side_on.location, side_on.data.lens = (7.5, 0.0, 1.0), 45
    side_on.rotation_euler = (Vector((0, 0, 0.92)) - side_on.location).to_track_quat("-Z", "Y").to_euler()
